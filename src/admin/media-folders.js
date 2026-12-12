(function () {
  "use strict";
  if (!window.CMS || !window.SokolMediaStorage) return;

  var SOURCE = "src/assets/img/uploads/";
  var style = document.createElement("style");
  style.textContent = [
    ".sokol-media{width:min(1100px,94vw);height:min(820px,90vh);border:0;border-radius:12px;padding:20px;color:#222;font:15px system-ui;box-sizing:border-box}",
    ".sokol-media[open]{display:flex;flex-direction:column}",
    ".sokol-media::backdrop{background:#0009}.sokol-media header,.sokol-media .toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}",
    ".sokol-media header h2{flex:1;margin:0}.sokol-media button,.sokol-media select,.sokol-media input{font:inherit;padding:8px;border:1px solid #aaa;border-radius:6px;background:#fff}",
    ".sokol-media button{cursor:pointer}.sokol-media button:disabled{opacity:.5;cursor:default}.sokol-media .grid{overflow:auto;flex:1;min-height:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));grid-auto-rows:max-content;align-content:start;gap:10px}",
    ".sokol-media .card{padding:5px;text-align:left;overflow:hidden;overflow-wrap:anywhere}.sokol-media .card[aria-pressed=true]{border:3px solid #6d28d9;padding:3px}",
    ".sokol-media .card img{display:block;width:100%;aspect-ratio:4/3;object-fit:contain;background:#eee}.sokol-media .card span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;margin-top:5px;line-height:1.3}.sokol-media .status{min-height:1.5em;margin:4px 0}.sokol-media .error{color:#b91c1c}",
    "@media(max-width:600px){.sokol-media{width:100vw;height:100dvh;max-height:none;max-width:none;border-radius:0;padding:12px}.sokol-media .grid{grid-template-columns:repeat(2,minmax(0,1fr))}}"
  ].join("");
  document.head.appendChild(style);

  function element(tag, text, attrs) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function button(text, action) {
    var node = element("button", text, { type: "button" });
    node.addEventListener("click", action);
    return node;
  }

  window.CMS.registerMediaLibrary({
    name: "sokol-folders",
    init: function (api) {
      var dialog = element("dialog", "", { class: "sokol-media", "aria-label": "Média" });
      var header = element("header");
      var folderBar = element("div", "", { class: "toolbar" });
      var actionBar = element("div", "", { class: "toolbar" });
      var status = element("p", "", { class: "status", role: "status" });
      var grid = element("div", "", { class: "grid" });
      var folderSelect = element("select", "", { "aria-label": "Složka médií" });
      var search = element("input", "", { type: "search", placeholder: "Hledat soubor", "aria-label": "Hledat soubor" });
      var fileInput = element("input", "", { type: "file", multiple: "", accept: "image/jpeg,image/png,image/webp,image/gif,image/avif" });
      var directoryInput = element("input", "", { type: "file", multiple: "" });
      var selectedCount = element("span", "", { "aria-live": "polite" });
      directoryInput.setAttribute("webkitdirectory", "");
      fileInput.hidden = true;
      directoryInput.hidden = true;
      var store, index, revision, files = [], selected = new Set(), mode = {}, busy = false;

      function message(text, error) {
        status.textContent = text;
        status.classList.toggle("error", !!error);
        status.setAttribute("role", error ? "alert" : "status");
      }

      function close() {
        if (!busy && dialog.open) dialog.close();
      }

      function refreshFolders(current) {
        folderSelect.replaceChildren();
        folderSelect.appendChild(element("option", "Všechny obrázky", { value: "*" }));
        folderSelect.appendChild(element("option", "Nezařazené", { value: "" }));
        index.folders.forEach(function (folder) {
          folderSelect.appendChild(element("option", folder, { value: folder }));
        });
        folderSelect.value = current;
      }

      function visibleFiles() {
        var folder = folderSelect.value;
        var query = search.value.toLocaleLowerCase("cs").trim();
        return files.filter(function (file) {
          var assigned = index.files[file.path] || "";
          var label = (index.names && index.names[file.path]) || file.name;
          return (folder === "*" || assigned === folder) &&
            (file.name.toLocaleLowerCase("cs").includes(query) || label.toLocaleLowerCase("cs").includes(query)) &&
            (!mode.imagesOnly || /\.(jpe?g|png|gif|webp|svg|bmp|tiff?|avif)$/i.test(file.name));
        });
      }

      function draw() {
        grid.replaceChildren();
        Array.from(folderBar.querySelectorAll("button,select,input")).forEach(function (control) {
          control.disabled = busy || !index;
        });
        Array.from(actionBar.querySelectorAll("button")).forEach(function (control) {
          control.disabled = busy || !index;
        });
        selectedCount.textContent = "Označeno: " + selected.size;
        if (!index) return;
        var folder = folderSelect.value;
        var visible = visibleFiles();
        var visiblePaths = new Set(visible.map(function (file) { return file.path; }));
        var hiddenCount = Array.from(selected).filter(function (path) { return !visiblePaths.has(path); }).length;
        if (hiddenCount) selectedCount.textContent += " (skryto: " + hiddenCount + ")";
        visible.forEach(function (file) {
          var card = button("", function () {
            if (selected.has(file.path)) selected.delete(file.path);
            else {
              if (mode.id && !mode.multiple) selected.clear();
              selected.add(file.path);
            }
            draw();
          });
          card.className = "card";
          card.setAttribute("aria-pressed", selected.has(file.path) ? "true" : "false");
          card.title = file.name;
          var img = element("img", "", { src: file.url || "", alt: "", loading: "lazy" });
          card.appendChild(img);
          card.appendChild(element("span", (index.names && index.names[file.path]) || file.name));
          grid.appendChild(card);
        });
        insertButton.disabled = busy || !mode.id || !selected.size;
        moveButton.disabled = busy || !selected.size;
        deleteButton.disabled = busy || !selected.size;
        downloadButton.disabled = busy || selected.size !== 1;
        copyButton.disabled = busy || selected.size !== 1;
        renameButton.disabled = busy || selected.size !== 1;
        selectAllButton.disabled = busy || !visible.length || !!(mode.id && !mode.multiple);
        clearButton.disabled = busy || !selected.size;
        removeFolderButton.disabled = busy || folder === "*" || !folder;
      }

      async function run(work) {
        if (busy) return;
        busy = true;
        draw();
        try { await work(); }
        catch (error) {
          console.error("Správce médií:", error);
          message(error.message || "Operace se nezdařila.", true);
        } finally {
          busy = false;
          draw();
        }
      }

      async function load() {
        var result = await Promise.all([store.readIndex(), store.listFiles()]);
        index = result[0].index;
        revision = result[0].revision;
        files = result[1];
        selected.clear();
        refreshFolders("*");
        message("Načteno " + files.length + " souborů." +
          (revision === null ? " Seznam složek na GitHubu zatím chybí a vytvoří se při první změně." : ""));
      }

      async function save(next) {
        if (!Object.prototype.hasOwnProperty.call(next, "names") && index.names) {
          next.names = Object.assign({}, index.names);
        }
        await store.writeIndex(next, revision);
        var result = await store.readIndex();
        index = result.index;
        revision = result.revision;
      }

      var newButton = button("Nová složka", function () {
        var name = window.prompt("Název nové složky:");
        if (name === null) return;
        name = name.trim();
        if (!name || name.length > 100) { message("Zadejte název složky (nejvýše 100 znaků).", true); return; }
        if (index.folders.some(function (value) { return value.toLocaleLowerCase("cs") === name.toLocaleLowerCase("cs"); })) {
          message("Složka s tímto názvem již existuje.", true); return;
        }
        run(async function () {
          await save({ folders: index.folders.concat(name), files: Object.assign({}, index.files) });
          refreshFolders(name);
          message("Složka byla vytvořena.");
        });
      });

      var moveButton = button("Přesunout označené", function () {
        var target = folderSelect.value;
        if (target === "*") { message("Nejdřív vyberte cílovou složku.", true); return; }
        run(async function () {
          var assignments = Object.assign({}, index.files);
          selected.forEach(function (path) {
            if (target) assignments[path] = target;
            else delete assignments[path];
          });
          await save({ folders: index.folders.slice(), files: assignments });
          selected.clear();
          message("Obrázky byly přesunuty ve správci. Jejich adresy zůstaly stejné.");
        });
      });

      var removeFolderButton = button("Smazat složku", function () {
        var target = folderSelect.value;
        if (Object.values(index.files).indexOf(target) !== -1) {
          message("Složka není prázdná. Nejprve přesuňte její obrázky.", true);
          return;
        }
        if (!window.confirm("Smazat prázdnou složku " + target + "?")) return;
        run(async function () {
          await save({ folders: index.folders.filter(function (name) { return name !== target; }), files: Object.assign({}, index.files) });
          refreshFolders("*");
          message("Prázdná složka byla smazána.");
        });
      });

      var deleteButton = button("Smazat označené", function () {
        var visiblePaths = new Set(visibleFiles().map(function (file) { return file.path; }));
        var hidden = Array.from(selected).filter(function (path) { return !visiblePaths.has(path); }).length;
        if (!window.confirm("Opravdu smazat " + selected.size + " označených souborů" +
          (hidden ? " (z toho " + hidden + " skrytých aktuálním filtrem)" : "") +
          "? Mohou být použity na webu a jejich odkazy přestanou fungovat.")) return;
        run(async function () {
          var targets = files.filter(function (file) { return selected.has(file.path); });
          if (store.removeBatch) {
            try {
              await store.removeBatch(targets, index, revision);
              selected.clear();
              var refreshed = await store.readIndex();
              index = refreshed.index;
              revision = refreshed.revision;
              files = await store.listFiles();
              message("Označené soubory byly smazány.");
            } catch (error) {
              throw new Error(error.message + " Před opakováním obnovte správce médií a ověřte, které soubory zůstaly.");
            }
            return;
          }
          var assignments = Object.assign({}, index.files);
          var names = Object.assign({}, index.names);
          var removed = 0;
          var removalError;
          try {
            for (var i = 0; i < targets.length; i++) {
              await store.remove(targets[i]);
              selected.delete(targets[i].path);
              delete assignments[targets[i].path];
              delete names[targets[i].path];
              removed++;
            }
          } catch (error) {
            removalError = error;
          }
          try {
            if (removed) await save({ folders: index.folders.slice(), files: assignments, names: names });
          } catch (error) {
            throw new Error("Smazáno " + removed + " souborů, ale nepodařilo se aktualizovat složky: " + error.message);
          } finally {
            files = await store.listFiles();
          }
          if (removalError) throw new Error("Smazáno " + removed + " z " + targets.length + " souborů: " + removalError.message);
          message("Označené soubory byly smazány.");
        });
      });

      var insertButton = button("Vybrat označené", function () {
        var paths = Array.from(selected);
        try {
          api.handleInsert(mode.multiple ? paths : paths[0]);
          close();
        } catch (error) {
          console.error("Výběr médií:", error);
          message(error.message || "Výběr se nezdařil.", true);
        }
      });

      var selectAllButton = button("Vybrat vše zobrazené", function () {
        visibleFiles().forEach(function (file) { selected.add(file.path); });
        draw();
      });
      var clearButton = button("Zrušit výběr", function () {
        selected.clear();
        draw();
      });
      var renameButton = button("Přejmenovat", function () {
        var file = files.find(function (item) { return selected.has(item.path); });
        var current = (index.names && index.names[file.path]) || file.name;
        var name = window.prompt("Název ve správci médií (adresa souboru zůstane stejná):", current);
        if (name === null) return;
        name = name.trim();
        if (name.length > 200) { message("Název může mít nejvýše 200 znaků.", true); return; }
        run(async function () {
          var names = Object.assign({}, index.names);
          if (!name || name === file.name) delete names[file.path];
          else names[file.path] = name;
          await save({ folders: index.folders.slice(), files: Object.assign({}, index.files), names: names });
          message("Název ve správci byl změněn. Adresa souboru zůstala stejná.");
        });
      });

      var downloadButton = button("Stáhnout", function () {
        var file = files.find(function (item) { return selected.has(item.path); });
        if (!file || !file.url) return;
        var link = element("a", "", { href: file.url, download: file.name, target: "_blank", rel: "noopener" });
        link.click();
      });
      var copyButton = button("Kopírovat adresu", function () {
        var path = Array.from(selected)[0];
        run(async function () {
          if (!navigator.clipboard) throw new Error("Kopírování není v tomto prohlížeči dostupné.");
          await navigator.clipboard.writeText(location.origin + "/assets/img/uploads/" + encodeURIComponent(path.slice(SOURCE.length)));
          message("Adresa byla zkopírována.");
        });
      });

      async function upload(event) {
        var incoming = Array.from(event.target.files || []);
        event.target.value = "";
        if (!incoming.length) return;
        if (incoming.some(function (file) { return /\.(heic|heif)$/i.test(file.name); })) {
          message("Složka obsahuje HEIC/HEIF. Převeďte fotky na JPG a zkuste to znovu.", true); return;
        }
        var images = incoming.filter(function (file) { return /\.(jpe?g|png|gif|webp|avif)$/i.test(file.name); });
        if (!images.length) { message("Nebyly nalezeny podporované obrázky.", true); return; }
        var names = new Set(files.map(function (file) { return file.name.toLowerCase(); }));
        for (var i = 0; i < images.length; i++) {
          var name = images[i].name;
          if (/[\\/\u0000-\u001f]/.test(name) || name === "." || name === ".." || names.has(name.toLowerCase())) {
            message("Neplatný nebo již existující název: " + name + ". Přejmenujte soubor.", true); return;
          }
          if (images[i].size > 100 * 1024 * 1024) { message("Soubor " + name + " je příliš velký. Zmenšete jej.", true); return; }
          names.add(name.toLowerCase());
        }
        run(async function () {
          var target = folderSelect.value === "*" ? "" : folderSelect.value;
          var assignments = Object.assign({}, index.files);
          var names = Object.assign({}, index.names);
          var uploaded = 0;
          try {
            if (store.uploadBatch) {
              await store.uploadBatch(images, target, index, revision, function (count) {
                message("Připravuji " + count + " / " + images.length + "…");
              });
              uploaded = images.length;
              var refreshed = await store.readIndex();
              index = refreshed.index;
              revision = refreshed.revision;
            } else {
              for (var j = 0; j < images.length; j++) {
                var path = await store.upload(images[j]);
                if (target) assignments[path] = target;
                else delete assignments[path];
                delete names[path];
                uploaded++;
                message("Nahrávám " + uploaded + " / " + images.length + "…");
              }
              await save({ folders: index.folders.slice(), files: assignments, names: names });
            }
            files = await store.listFiles();
            message("Nahráno " + uploaded + " obrázků. Jejich náhled na webu může být dostupný až po dokončení nasazení." +
              (incoming.length > images.length ? " Ostatní soubory byly přeskočeny." : ""));
          } catch (error) {
            files = await store.listFiles();
            if (store.uploadBatch && !uploaded) {
              throw new Error(error.message + " Nahrání se nepodařilo potvrdit; před opakováním obnovte správce médií.");
            }
            throw new Error(error.message + " Nahráno " + uploaded + " z " + images.length + "; případně zůstaly nezařazené.");
          }
        });
      }

      fileInput.addEventListener("change", upload);
      directoryInput.addEventListener("change", upload);
      folderSelect.addEventListener("change", draw);
      search.addEventListener("input", draw);
      dialog.addEventListener("cancel", function (event) { if (busy) event.preventDefault(); });
      header.append(element("h2", "Média"), button("Zavřít", close));
      folderBar.append(folderSelect, newButton, removeFolderButton, search, moveButton);
      actionBar.append(
        button("Nahrát fotky", function () { if (!busy) fileInput.click(); }),
        button("Nahrát složku", function () {
          if (!("webkitdirectory" in directoryInput)) { message("Výběr složky podporuje Chrome nebo Edge na počítači.", true); return; }
          if (!busy) directoryInput.click();
        }),
        selectAllButton, clearButton, renameButton, insertButton, copyButton, downloadButton, deleteButton, selectedCount
      );
      dialog.append(header, folderBar, actionBar, status, grid, fileInput, directoryInput);
      document.body.appendChild(dialog);

      return {
        show: function (options) {
          mode = options || {};
          mode.multiple = !!(mode.allowMultiple && mode.config && mode.config.multiple);
          search.value = "";
          index = undefined;
          files = [];
          selected.clear();
          if (!dialog.open) dialog.showModal();
          run(async function () {
            message("Načítám média…");
            store = window.SokolMediaStorage.create(await api.getMediaLibraryContext());
            await load();
          });
        },
        hide: close,
        enableStandalone: function () { return true; }
      };
    }
  });
})();
