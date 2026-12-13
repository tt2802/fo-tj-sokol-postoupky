(function () {
  if (!window.CMS || !window.createClass || !window.h) return;

  var imageWidget = window.CMS.getWidget("image");
  if (!imageWidget || !imageWidget.control) {
    throw new Error("Nahrávání složek vyžaduje obrazový widget Decapu.");
  }

  function values(value) {
    if (!value) return [];
    var list = typeof value.toArray === "function" ? value.toArray() : Array.isArray(value) ? value.slice() : [value];
    return list.map(function (item) { return item && typeof item.toJS === "function" ? item.toJS() : item; });
  }

  function photoPath(item) {
    return typeof item === "string" ? item : item && item.photo;
  }

  function selectedCover(value) {
    return values(value).find(function (item) { return item && item.galleryCover === true && item.photo; });
  }

  async function resizePhoto(file) {
    var match = file.name.match(/\.(jpe?g|png|webp)$/i);
    if (!match) return file;
    if (!window.createImageBitmap) throw new Error("Tento prohlížeč neumí bezpečně zmenšit fotografie. Vypněte zmenšení nebo použijte jiný prohlížeč.");
    var bitmap = await window.createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      var scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      if (scale === 1) return file;
      var canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      var context = canvas.getContext("2d");
      if (!context) throw new Error("Nelze připravit zmenšenou fotografii " + file.name + ".");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      var format = match[1].toLowerCase();
      var mime = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, mime, 0.85); });
      if (!blob || blob.type !== mime) throw new Error("Fotografii " + file.name + " se nepodařilo zmenšit do původního formátu.");
      return blob.size < file.size ? new File([blob], file.name, { type: mime, lastModified: file.lastModified }) : file;
    } finally {
      bitmap.close();
    }
  }

  var FolderControl = window.createClass({
    getInitialState: function () {
      return { busy: false, message: "", error: "", notice: "", pending: [], resize: false, coverPreview: "",
        folderSupported: "webkitdirectory" in document.createElement("input") };
    },
    componentWillUnmount: function () {
      this.state.pending.forEach(function (item) { URL.revokeObjectURL(item.preview); });
    },
    shouldComponentUpdate: function (nextProps, nextState) {
      return (nextState && nextState !== this.state) ||
        this.props.value !== nextProps.value ||
        this.props.mediaPaths !== nextProps.mediaPaths ||
        this.props.classNameWrapper !== nextProps.classNameWrapper ||
        this.props.hasActiveStyle !== nextProps.hasActiveStyle;
    },
    isValid: function () {
      if (this.state.busy) return { error: { message: "Počkejte na dokončení nahrávání fotografií." } };
      if (this.state.pending.length) return { error: { message: "Nejdříve připravte nebo odeberte vybrané fotografie." } };
      return true;
    },
    selectPhotos: function (event) {
      var selected = Array.from(event.target.files || []);
      event.target.value = "";
      if (!selected.length || this.state.busy) return;
      var unsupported = selected.filter(function (file) { return /\.(heic|heif)$/i.test(file.name); });
      var notice = unsupported.length
        ? "Přeskočeny HEIC/HEIF: " + unsupported.map(function (file) { return file.name; }).join(", ") + ". Převeďte je na JPG."
        : "";
      var files = selected.filter(function (file) { return /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name); });
      if (!files.length) {
        this.setState({ error: "Nebyla nalezena žádná podporovaná fotografie.", notice: notice, message: "" });
        return;
      }
      var seen = new Set(this.state.pending.map(function (item) { return item.file.name.toLowerCase(); }));
      var duplicate = files.find(function (file) {
        var name = file.name.toLowerCase();
        if (seen.has(name)) return true;
        seen.add(name);
        return false;
      });
      if (duplicate) {
        this.setState({ error: "Výběr obsahuje více fotografií se stejným názvem: " + duplicate.name + ".", notice: notice, message: "" });
        return;
      }
      var pending = files.map(function (file) { return { file: file, preview: URL.createObjectURL(file) }; });
      this.setState({ pending: this.state.pending.concat(pending), notice: notice, error: "", message: "" });
    },
    movePhoto: function (index, direction) {
      var pending = this.state.pending.slice();
      var next = index + direction;
      if (next < 0 || next >= pending.length || this.state.busy) return;
      var item = pending[index];
      pending[index] = pending[next];
      pending[next] = item;
      this.setState({ pending: pending });
    },
    removePhoto: function (index) {
      if (this.state.busy) return;
      var pending = this.state.pending.slice();
      var item = pending.splice(index, 1)[0];
      if (item) URL.revokeObjectURL(item.preview);
      this.setState({ pending: pending, coverPreview: item && item.preview === this.state.coverPreview ? "" : this.state.coverPreview });
    },
    uploadPending: function () {
      var self = this;
      var items = this.state.pending.slice();
      return this.upload({ target: { files: items.map(function (item) { return item.file; }), value: "" } }, {
        resize: this.state.resize,
        coverFile: (items.find(function (item) { return item.preview === self.state.coverPreview; }) || {}).file,
        onUploaded: function (file) {
          self.setState(function (state) {
            var item = state.pending.find(function (entry) { return entry.file === file; });
            if (item) URL.revokeObjectURL(item.preview);
            return { pending: state.pending.filter(function (entry) { return entry.file !== file; }) };
          });
        }
      });
    },
    async upload(event, options) {
      options = options || {};
      var selected = Array.from(event.target.files || []);
      event.target.value = "";
      if (!selected.length || this.state.busy) return;

      var unsupported = selected.filter(function (file) { return /\.(heic|heif)$/i.test(file.name); });
      var skippedHeic = unsupported.length
        ? " Přeskočeny HEIC/HEIF: " + unsupported.map(function (file) { return file.name; }).join(", ") + ". Převeďte je na JPG."
        : "";
      var files = selected.filter(function (file) { return /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name); });
      if (!files.length) {
        this.setState({ error: "Nebyla nalezena žádná fotografie JPG, PNG, WebP, GIF nebo AVIF." + skippedHeic, message: "" });
        return;
      }
      var seen = new Set();
      var duplicate = files.find(function (file) {
        var name = file.name.toLowerCase();
        if (seen.has(name)) return true;
        seen.add(name);
        return false;
      });
      if (duplicate) {
        this.setState({ error: "Složka obsahuje více fotografií se stejným názvem: " + duplicate.name + ". Přejmenujte je a zkuste to znovu." + skippedHeic, message: "" });
        return;
      }
      var maxSize = this.props.config.max_file_size;
      var tooLarge = !options.resize && maxSize && files.find(function (file) { return file.size > maxSize; });
      if (tooLarge) {
        this.setState({ error: "Fotografie " + tooLarge.name + " překračuje povolenou velikost souboru." + skippedHeic, message: "" });
        return;
      }

      var current = values(this.props.value);
      var uploaded = 0;
      this.setState({ busy: true, error: "", message: "Připravuji fotografie 0/" + files.length + "…" });
      try {
        for (var i = 0; i < files.length; i++) {
          var prepared = options.resize ? await resizePhoto(files[i]) : files[i];
          if (maxSize && prepared.size > maxSize) throw new Error("Fotografie " + files[i].name + " překračuje povolenou velikost souboru.");
          var result = await this.props.onPersistMedia(prepared, { field: this.props.field });
          if (!result || (result.type !== "ADD_DRAFT_ENTRY_MEDIA_FILE" && result.type !== "MEDIA_PERSIST_SUCCESS")) {
            throw new Error("Nahrávání souboru " + files[i].name + " se nezdařilo nebo bylo zrušeno.");
          }
          var media = result.type === "MEDIA_PERSIST_SUCCESS" ? result.payload.file : result.payload;
          var path = media && media.path;
          var mediaFolder = String(this.props.config.media_folder || "").replace(/\/+$/, "");
          var publicFolder = String(this.props.config.public_folder || "").replace(/\/+$/, "");
          if (!path || !mediaFolder || !publicFolder || path.indexOf(mediaFolder + "/") !== 0) {
            throw new Error("Decap vrátil neplatnou cestu k souboru " + files[i].name + ".");
          }
          var publicPath = publicFolder + "/" + path.slice(mediaFolder.length + 1);
          if (files[i] === options.coverFile) {
            current = current.map(function (item) { return item && item.galleryCover === true ? item.photo : item; });
            var coverIndex = current.findIndex(function (item) { return photoPath(item) === publicPath; });
            var cover = { photo: publicPath, galleryCover: true };
            if (coverIndex === -1) current.push(cover);
            else current[coverIndex] = cover;
          } else if (!current.some(function (item) { return photoPath(item) === publicPath; })) current.push(publicPath);
          this.props.onChange(current.slice());
          uploaded++;
          if (options.onUploaded) options.onUploaded(files[i]);
          this.setState({ message: "Připravuji fotografie " + uploaded + "/" + files.length + "…" });
        }
        var skipped = selected.length - files.length;
        this.setState({ message: "Připraveno " + uploaded + " fotografií." + (skipped ? " Soubory přeskočeny: " + skipped + "." : "") + skippedHeic });
      } catch (error) {
        console.error("Nahrávání složky selhalo:", error);
        this.setState({ message: "", error: error.message + " Připraveno " + uploaded + " z " + files.length + " fotografií." + skippedHeic });
      } finally {
        this.setState({ busy: false });
      }
    },
    render: function () {
      var self = this;
      var cover = selectedCover(this.props.value);
      var imageValue = this.props.value;
      if (imageValue && typeof imageValue.map === "function") {
        imageValue = imageValue.map(function (item) {
          var plain = item && typeof item.toJS === "function" ? item.toJS() : item;
          return plain && plain.galleryCover === true ? plain.photo : item;
        });
      }
      var imageProps = Object.assign({}, this.props, {
        value: imageValue,
        onChange: function (value) {
          var next = values(value);
          if (cover) next = next.map(function (item) { return photoPath(item) === cover.photo ? cover : item; });
          self.props.onChange(next);
        }
      });
      return window.h("div", null,
        window.h("fieldset", { disabled: this.state.busy, style: { border: 0, padding: 0, margin: 0 } },
          window.h(imageWidget.control, imageProps)),
        window.h("div", { style: { margin: "12px 0" } },
          cover ? window.h("p", null, "Po uložení bude úvodní fotkou: " + cover.photo + " ",
            window.h("button", { type: "button", disabled: this.state.busy, onClick: function () {
              self.props.onChange(values(self.props.value).map(function (item) {
                return item && item.galleryCover === true ? item.photo : item;
              }));
            } }, "Zrušit volbu úvodní fotky")) : null,
          window.h("button", {
            type: "button", disabled: this.state.busy,
            onClick: function () { self.photoInput.click(); }
          }, "Přidat fotografie"),
          window.h("input", {
            type: "file", multiple: true, accept: "image/*,.heic,.heif", style: { display: "none" },
            ref: function (input) { self.photoInput = input; },
            onChange: this.selectPhotos
          }),
          window.h("button", {
            type: "button", disabled: this.state.busy || !!this.state.pending.length || !this.state.folderSupported,
            onClick: function () { self.folderInput.click(); }
          }, "Vybrat složku fotek"),
          window.h("input", {
            type: "file", multiple: true, style: { display: "none" },
            ref: function (input) {
              self.folderInput = input;
              if (input) input.setAttribute("webkitdirectory", "");
            },
            onChange: this.upload
          }),
          window.h("p", null, "Vyberte složku z počítače. Fotky z podsložek se přidají do tohoto alba; složky na webu nevzniknou."),
          this.state.pending.length ? window.h("div", null,
            window.h("p", null, "Upravte pořadí, odeberte snímky a případně vyberte titulní fotku."),
            window.h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "12px" } },
              this.state.pending.map(function (item, index) {
                return window.h("div", { key: item.preview, style: { minWidth: 0 } },
                  window.h("img", { src: item.preview, alt: item.file.name, style: { width: "100%", aspectRatio: "4 / 3", objectFit: "contain", background: "#eee" } }),
                  window.h("p", { style: { overflowWrap: "anywhere", margin: "4px 0" } }, item.file.name),
                  window.h("label", { style: { display: "block" } },
                    window.h("input", { type: "radio", checked: self.state.coverPreview === item.preview, disabled: self.state.busy,
                      onChange: function () { self.setState({ coverPreview: item.preview }); } }), " Titulní fotka"),
                  window.h("button", { type: "button", disabled: self.state.busy || index === 0,
                    "aria-label": "Posunout " + item.file.name + " dříve", onClick: function () { self.movePhoto(index, -1); } }, "←"),
                  window.h("button", { type: "button", disabled: self.state.busy || index === self.state.pending.length - 1,
                    "aria-label": "Posunout " + item.file.name + " později", onClick: function () { self.movePhoto(index, 1); } }, "→"),
                  window.h("button", { type: "button", disabled: self.state.busy,
                    "aria-label": "Odebrat " + item.file.name, onClick: function () { self.removePhoto(index); } }, "Odebrat")
                );
              })
            ),
            window.h("label", { style: { display: "block", margin: "12px 0" } },
              window.h("input", { type: "checkbox", checked: this.state.resize, disabled: this.state.busy,
                onChange: function (event) { self.setState({ resize: event.target.checked }); } }),
              " Zmenšit velké JPG, PNG a WebP na nejvýše 2000 px (GIF a AVIF zůstanou beze změny)"
            ),
            window.h("button", { type: "button", disabled: this.state.busy, onClick: this.uploadPending },
              "Připravit fotografie (" + this.state.pending.length + ")")
          ) : null,
          !this.state.folderSupported ? window.h("p", { role: "alert" }, "Tento prohlížeč výběr složky nepodporuje. Použijte počítač s Chrome nebo Edge.") : null,
          this.state.notice ? window.h("p", { role: "status" }, this.state.notice) : null,
          this.state.message ? window.h("p", { role: "status" }, this.state.message) : null,
          this.state.error ? window.h("p", { role: "alert", style: { color: "#b91c1c" } }, this.state.error) : null
        )
      );
    }
  });

  window.CMS.registerWidget("gallery-folder", FolderControl, imageWidget.preview, imageWidget.schema);
})();
