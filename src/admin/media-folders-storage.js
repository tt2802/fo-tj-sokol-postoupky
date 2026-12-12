(function (root) {
  "use strict";

  var INDEX_PATH = "src/_data/media-folders.json";
  var MEDIA_PATH = "src/assets/img/uploads";

  function parseIndex(raw) {
    var index = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!index || !Array.isArray(index.folders) || !index.files ||
        typeof index.files !== "object" || Array.isArray(index.files) ||
        (index.names !== undefined && (!index.names || typeof index.names !== "object" || Array.isArray(index.names) ||
          Object.values(index.names).some(function (name) { return typeof name !== "string" || !name.trim(); }))) ||
        index.folders.some(function (name) { return typeof name !== "string" || !name.trim(); }) ||
        Object.values(index.files).some(function (folder) { return index.folders.indexOf(folder) === -1; })) {
      throw new Error("Seznam složek médií má neplatný formát.");
    }
    return index;
  }

  function encodeText(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    bytes.forEach(function (byte) { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function decodeText(encoded) {
    var binary = atob(encoded.replace(/\s/g, ""));
    var bytes = Uint8Array.from(binary, function (char) { return char.charCodeAt(0); });
    return new TextDecoder().decode(bytes);
  }

  function create(context) {
    var config = context.backendConfig || {};
    var proxy = context.backendName === "proxy";
    var branch = config.branch || "main";
    if (!proxy && (context.backendName !== "github" || !context.token || !config.repo)) {
      throw new Error("Správce médií vyžaduje přihlášení k backendu GitHub.");
    }
    var repoUrl = !proxy ? "https://api.github.com/repos/" + config.repo : "";
    var headers = { Accept: "application/vnd.github+json" };
    if (!proxy) headers.Authorization = "Bearer " + context.token;

    async function github(path, options, allowNotFound) {
      var response = await fetch(repoUrl + path, Object.assign({ headers: headers, cache: "no-store" }, options || {}));
      if (response.status === 404 && allowNotFound) return null;
      if (!response.ok) throw new Error("GitHub: " + response.status + " " + response.statusText);
      return response.json();
    }

    async function local(action, params) {
      var response = await fetch(config.proxy_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch: branch, action: action, params: Object.assign({ branch: branch }, params) })
      });
      var result = await response.json();
      if (!response.ok) throw new Error("Místní úložiště: " + (result.error || response.status));
      return result;
    }

    function pathUrl(path) {
      return path.split("/").map(encodeURIComponent).join("/");
    }

    async function readIndex() {
      if (proxy) {
        var entry = await local("getEntry", { path: INDEX_PATH });
        return { index: parseIndex(entry.data), revision: entry.data };
      }
      var data = await github("/contents/" + pathUrl(INDEX_PATH) + "?ref=" + encodeURIComponent(branch), undefined, true);
      if (!data) return { index: { folders: [], files: {} }, revision: null };
      return { index: parseIndex(decodeText(data.content)), revision: data.sha };
    }

    async function writeIndex(index, revision) {
      var raw = JSON.stringify(parseIndex(index), null, 2) + "\n";
      if (proxy) {
        var latest = await local("getEntry", { path: INDEX_PATH });
        if (latest.data !== revision) throw new Error("Složky mezitím změnil jiný uživatel. Obnovte seznam a opakujte akci.");
        await local("persistEntry", {
          dataFiles: [{ path: INDEX_PATH, raw: raw, slug: "media-folders" }],
          assets: [],
          options: { commitMessage: "chore(cms): upravit složky médií", useWorkflow: false, status: "draft" }
        });
      } else {
        await github("/contents/" + pathUrl(INDEX_PATH), {
          method: "PUT",
          headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
          body: JSON.stringify({ message: "chore(cms): upravit složky médií", content: encodeText(raw), sha: revision === null ? undefined : revision, branch: branch })
        });
      }
    }

    async function listFiles() {
      if (proxy) {
        return (await local("getMedia", { mediaFolder: MEDIA_PATH })).map(function (file) {
          return { path: file.path, name: file.name, url: "data:image/*;base64," + file.content, sha: file.id };
        });
      }
      var files = await github("/contents/" + pathUrl(MEDIA_PATH) + "?ref=" + encodeURIComponent(branch));
      if (!Array.isArray(files) || files.length >= 1000) throw new Error("Výpis médií je neúplný; nelze bezpečně pokračovat.");
      return files.filter(function (file) { return file.type === "file"; }).map(function (file) {
        return { path: file.path, name: file.name, url: file.download_url, sha: file.sha };
      });
    }

    function encodeFile(file) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = function () { reject(new Error("Soubor " + file.name + " se nepodařilo přečíst.")); };
        reader.onload = function () { resolve(String(reader.result).split(",")[1]); };
        reader.readAsDataURL(file);
      });
    }

    async function upload(file) {
      var encoded = await encodeFile(file);
      var path = MEDIA_PATH + "/" + file.name;
      if (proxy) {
        await local("persistMedia", {
          asset: { path: path, content: encoded, encoding: "base64" },
          options: { commitMessage: "chore(cms): nahrát " + file.name }
        });
      } else {
        await github("/contents/" + pathUrl(path), {
          method: "PUT",
          headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
          body: JSON.stringify({ message: "chore(cms): nahrát " + file.name, content: encoded, branch: branch })
        });
      }
      return path;
    }

    async function uploadBatch(images, folder, index, revision, progress) {
      var ref = await github("/git/ref/heads/" + pathUrl(branch));
      var head = ref.object.sha;
      var current = await github("/contents/" + pathUrl(INDEX_PATH) + "?ref=" + encodeURIComponent(head), undefined, true);
      if ((current ? current.sha : null) !== revision) throw new Error("Složky mezitím změnil jiný uživatel. Obnovte seznam a opakujte akci.");
      var existing = await github("/contents/" + pathUrl(MEDIA_PATH) + "?ref=" + encodeURIComponent(head));
      if (!Array.isArray(existing) || existing.length >= 1000) throw new Error("Výpis médií je neúplný; nelze bezpečně pokračovat.");
      if (existing.length + images.length >= 1000) throw new Error("Nahrání by překročilo bezpečný limit správce médií (méně než 1000 položek).");
      var names = new Set(existing.map(function (file) { return file.name.toLowerCase(); }));
      images.forEach(function (file) {
        if (names.has(file.name.toLowerCase())) throw new Error("Soubor " + file.name + " již existuje.");
        names.add(file.name.toLowerCase());
      });
      var assignments = Object.assign({}, index.files);
      var namesByPath = Object.assign({}, index.names);
      var tree = [];
      for (var i = 0; i < images.length; i++) {
        var image = images[i];
        var path = MEDIA_PATH + "/" + image.name;
        var blob = await github("/git/blobs", {
          method: "POST",
          headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
          body: JSON.stringify({ content: await encodeFile(image), encoding: "base64" })
        });
        tree.push({ path: path, mode: "100644", type: "blob", sha: blob.sha });
        if (folder) assignments[path] = folder;
        else delete assignments[path];
        delete namesByPath[path];
        progress(i + 1);
      }
      var raw = JSON.stringify(parseIndex({ folders: index.folders.slice(), files: assignments, names: namesByPath }), null, 2) + "\n";
      var metadataBlob = await github("/git/blobs", {
        method: "POST",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify({ content: encodeText(raw), encoding: "base64" })
      });
      tree.push({ path: INDEX_PATH, mode: "100644", type: "blob", sha: metadataBlob.sha });
      await commitTree(head, tree, "chore(cms): nahrát fotografie");
    }

    async function commitTree(head, tree, message) {
      var parent = await github("/git/commits/" + head);
      var newTree = await github("/git/trees", {
        method: "POST",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify({ base_tree: parent.tree.sha, tree: tree })
      });
      var commit = await github("/git/commits", {
        method: "POST",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify({ message: message, tree: newTree.sha, parents: [head] })
      });
      await github("/git/refs/heads/" + pathUrl(branch), {
        method: "PATCH",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify({ sha: commit.sha, force: false })
      });
    }

    async function removeBatch(targets, index, revision) {
      var ref = await github("/git/ref/heads/" + pathUrl(branch));
      var head = ref.object.sha;
      var current = await github("/contents/" + pathUrl(INDEX_PATH) + "?ref=" + encodeURIComponent(head), undefined, true);
      if ((current ? current.sha : null) !== revision) throw new Error("Složky mezitím změnil jiný uživatel. Obnovte seznam a opakujte akci.");
      var existing = await github("/contents/" + pathUrl(MEDIA_PATH) + "?ref=" + encodeURIComponent(head));
      if (!Array.isArray(existing) || existing.length >= 1000) throw new Error("Výpis médií je neúplný; nelze bezpečně pokračovat.");
      var byPath = new Map(existing.map(function (file) { return [file.path, file]; }));
      var assignments = Object.assign({}, index.files);
      var names = Object.assign({}, index.names);
      var tree = targets.map(function (file) {
        var original = byPath.get(file.path);
        if (!original || original.type !== "file" || original.sha !== file.sha) {
          throw new Error("Soubor " + file.name + " se mezitím změnil. Obnovte seznam a opakujte akci.");
        }
        delete assignments[file.path];
        delete names[file.path];
        return { path: file.path, mode: "100644", type: "blob", sha: null };
      });
      var raw = JSON.stringify(parseIndex({ folders: index.folders.slice(), files: assignments, names: names }), null, 2) + "\n";
      var metadataBlob = await github("/git/blobs", {
        method: "POST",
        headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
        body: JSON.stringify({ content: encodeText(raw), encoding: "base64" })
      });
      tree.push({ path: INDEX_PATH, mode: "100644", type: "blob", sha: metadataBlob.sha });
      await commitTree(head, tree, "chore(cms): smazat fotografie");
    }

    async function remove(file) {
      if (proxy) {
        await local("deleteFiles", { paths: [file.path], options: { commitMessage: "chore(cms): smazat " + file.name } });
      } else {
        await github("/contents/" + pathUrl(file.path), {
          method: "DELETE",
          headers: Object.assign({}, headers, { "Content-Type": "application/json" }),
          body: JSON.stringify({ message: "chore(cms): smazat " + file.name, sha: file.sha, branch: branch })
        });
      }
    }

    return { readIndex: readIndex, writeIndex: writeIndex, listFiles: listFiles, upload: upload,
      uploadBatch: proxy ? null : uploadBatch, removeBatch: proxy ? null : removeBatch, remove: remove };
  }

  root.SokolMediaStorage = { create: create, parseIndex: parseIndex };
})(typeof window === "undefined" ? globalThis : window);
