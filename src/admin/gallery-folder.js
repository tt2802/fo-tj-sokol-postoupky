(function () {
  if (!window.CMS || !window.createClass || !window.h) return;

  var imageWidget = window.CMS.getWidget("image");
  if (!imageWidget || !imageWidget.control) {
    throw new Error("Nahrávání složek vyžaduje obrazový widget Decapu.");
  }

  function values(value) {
    if (!value) return [];
    if (typeof value.toArray === "function") return value.toArray();
    return Array.isArray(value) ? value.slice() : [value];
  }

  var FolderControl = window.createClass({
    getInitialState: function () {
      return { busy: false, message: "", error: "", folderSupported: "webkitdirectory" in document.createElement("input") };
    },
    shouldComponentUpdate: function (nextProps, nextState) {
      return (nextState && nextState !== this.state) ||
        this.props.value !== nextProps.value ||
        this.props.mediaPaths !== nextProps.mediaPaths ||
        this.props.classNameWrapper !== nextProps.classNameWrapper ||
        this.props.hasActiveStyle !== nextProps.hasActiveStyle;
    },
    isValid: function () {
      return this.state.busy
        ? { error: { message: "Počkejte na dokončení nahrávání fotografií." } }
        : true;
    },
    async upload(event) {
      var selected = Array.from(event.target.files || []);
      event.target.value = "";
      if (!selected.length || this.state.busy) return;

      var unsupported = selected.filter(function (file) { return /\.(heic|heif)$/i.test(file.name); });
      if (unsupported.length) {
        this.setState({ error: "Složka obsahuje HEIC/HEIF. Převeďte tyto fotky na JPG a vyberte složku znovu.", message: "" });
        return;
      }
      var files = selected.filter(function (file) { return /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name); });
      if (!files.length) {
        this.setState({ error: "Nebyla nalezena žádná fotografie JPG, PNG, WebP, GIF nebo AVIF.", message: "" });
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
        this.setState({ error: "Složka obsahuje více fotografií se stejným názvem: " + duplicate.name + ". Přejmenujte je a zkuste to znovu.", message: "" });
        return;
      }
      var maxSize = this.props.config.max_file_size;
      var tooLarge = maxSize && files.find(function (file) { return file.size > maxSize; });
      if (tooLarge) {
        this.setState({ error: "Fotografie " + tooLarge.name + " překračuje povolenou velikost souboru.", message: "" });
        return;
      }

      var current = values(this.props.value);
      var uploaded = 0;
      this.setState({ busy: true, error: "", message: "Připravuji fotografie 0/" + files.length + "…" });
      try {
        for (var i = 0; i < files.length; i++) {
          var result = await this.props.onPersistMedia(files[i], { field: this.props.field });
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
          if (current.indexOf(publicPath) === -1) current.push(publicPath);
          this.props.onChange(current.slice());
          uploaded++;
          this.setState({ message: "Připravuji fotografie " + uploaded + "/" + files.length + "…" });
        }
        var skipped = selected.length - files.length;
        this.setState({ message: "Připraveno " + uploaded + " fotografií." + (skipped ? " Ostatní soubory přeskočeny: " + skipped + "." : "") });
      } catch (error) {
        console.error("Nahrávání složky selhalo:", error);
        this.setState({ message: "", error: error.message + " Připraveno " + uploaded + " z " + files.length + " fotografií." });
      } finally {
        this.setState({ busy: false });
      }
    },
    render: function () {
      var self = this;
      return window.h("div", null,
        window.h("fieldset", { disabled: this.state.busy, style: { border: 0, padding: 0, margin: 0 } },
          window.h(imageWidget.control, this.props)),
        window.h("div", { style: { margin: "12px 0" } },
          window.h("button", {
            type: "button", disabled: this.state.busy || !this.state.folderSupported,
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
          !this.state.folderSupported ? window.h("p", { role: "alert" }, "Tento prohlížeč výběr složky nepodporuje. Použijte počítač s Chrome nebo Edge.") : null,
          this.state.message ? window.h("p", { role: "status" }, this.state.message) : null,
          this.state.error ? window.h("p", { role: "alert", style: { color: "#b91c1c" } }, this.state.error) : null
        )
      );
    }
  });

  window.CMS.registerWidget("gallery-folder", FolderControl, imageWidget.preview, imageWidget.schema);
})();
