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

    async function listDraftRefs() {
      var refs = [];
      for (var page = 1; page <= 100; page++) {
        var current = await github("/git/matching-refs/heads/cms/?per_page=100&page=" + page);
        if (!Array.isArray(current) || current.length > 100) throw new Error("Nepodařilo se ověřit úplný seznam konceptů.");
        refs = refs.concat(current);
        if (current.length < 100) return refs;
      }
      throw new Error("Seznam konceptů překročil limit bezpečné kontroly.");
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

    function normalizeReferences(value) {
      var text = String(value).replace(/\\u([0-9a-f]{4})/gi, function (_, code) {
        return String.fromCharCode(parseInt(code, 16));
      }).replace(/\\([ !"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1")
        .replace(/&#(x[0-9a-f]+|[0-9]+);/gi, function (_, code) {
          var number = code.charAt(0).toLowerCase() === "x" ? parseInt(code.slice(1), 16) : parseInt(code, 10);
          return number <= 0x10ffff ? String.fromCodePoint(number) : _;
        }).replace(/&amp;/gi, "&");
      for (var i = 0; i < 2; i++) {
        text = text.replace(/(?:%[0-9a-f]{2})+/gi, function (encoded) {
          try { return decodeURIComponent(encoded); } catch (error) { return encoded; }
        });
      }
      return text.normalize("NFC").toLocaleLowerCase("cs");
    }

    async function findUsage(targets, progress) {
      if (proxy) throw new Error("Místní proxy neumožňuje bezpečně prověřit celý obsah a koncepty. Mazání je zde vypnuto.");
      var ref = await github("/git/ref/heads/" + pathUrl(branch));
      var head = ref.object.sha;
      var drafts = await listDraftRefs();
      var refs = [{ label: "Publikovaný obsah", sha: head }].concat(drafts.map(function (draft) {
        if (!draft.object || !draft.object.sha || !draft.ref) throw new Error("Neplatný seznam konceptů.");
        return { label: "Koncept " + draft.ref.replace(/^refs\/heads\//, ""), sha: draft.object.sha };
      }));
      var result = {};
      targets.forEach(function (file) { result[file.path] = []; });
      var needles = targets.map(function (file) {
        return { path: file.path, name: normalizeReferences(file.name) };
      });
      var cache = new Map();
      for (var r = 0; r < refs.length; r++) {
        var commit = await github("/git/commits/" + refs[r].sha);
        var tree = await github("/git/trees/" + commit.tree.sha + "?recursive=1");
        if (tree.truncated || !Array.isArray(tree.tree)) throw new Error("Výpis obsahu je neúplný; mazání bylo zastaveno.");
        if (tree.tree.some(function (entry) {
          return entry.path.indexOf("src/") === 0 && (entry.type === "commit" || entry.mode === "120000");
        })) throw new Error("Obsah obsahuje odkazy nebo podmoduly, které nelze bezpečně prověřit.");
        var sources = tree.tree.filter(function (entry) {
          return entry.type === "blob" && (entry.path.indexOf("src/") === 0 || entry.path === ".eleventy.cjs") &&
            entry.path !== INDEX_PATH &&
            !/\.(?:jpe?g|png|webp|gif|avif|ico|bmp|tiff?|woff2?|ttf|otf|eot|pdf|zip|mp4|webm|mp3|ogg)$/i.test(entry.path);
        });
        for (var start = 0; start < sources.length; start += 8) {
          var batch = sources.slice(start, start + 8);
          await Promise.all(batch.map(async function (entry) {
            if (typeof entry.size !== "number" || entry.size > 1024 * 1024) throw new Error("Soubor " + entry.path + " nelze bezpečně prověřit kvůli velikosti.");
            var content = cache.get(entry.sha);
            if (content === undefined) {
              var blob = await github("/git/blobs/" + entry.sha);
              if (blob.encoding !== "base64" || typeof blob.content !== "string") {
                throw new Error("Nelze přečíst obsah " + entry.path + ".");
              }
              var binary = atob(blob.content.replace(/\s/g, ""));
              var bytes = Uint8Array.from(binary, function (char) { return char.charCodeAt(0); });
              content = normalizeReferences(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
              cache.set(entry.sha, content);
            }
            needles.forEach(function (needle) {
              if (content.indexOf(needle.name) !== -1) result[needle.path].push(refs[r].label + ": " + entry.path);
            });
          }));
          progress(refs[r].label + " " + Math.min(start + batch.length, sources.length) + "/" + sources.length);
        }
      }
      return { head: head, drafts: drafts.map(function (draft) { return draft.ref + ":" + draft.object.sha; }).sort(), references: result };
    }

    async function findReports(matchSlug) {
      if (proxy) throw new Error("Místní proxy neumožňuje bezpečně prověřit publikované články a koncepty. Použijte přihlášenou administraci.");
      if (!root.jsyaml || typeof root.jsyaml.load !== "function") throw new Error("Chybí parser článků. Obnovte administraci.");
      var head = await github("/git/ref/heads/" + pathUrl(branch));
      if (!head.object || !head.object.sha) throw new Error("Nepodařilo se ověřit publikované články a koncepty.");
      var drafts = await listDraftRefs();
      var refs = [{ sha: head.object.sha, name: null }].concat(drafts.map(function (draft) {
        if (!draft.ref || !draft.object || !draft.object.sha) throw new Error("Neplatný seznam konceptů.");
        return { sha: draft.object.sha, name: draft.ref };
      }));
      var reports = new Map();
      var cache = new Map();
      for (var r = 0; r < refs.length; r++) {
        var commit = await github("/git/commits/" + refs[r].sha);
        if (!commit.tree || !commit.tree.sha) throw new Error("Nelze načíst obsah článků.");
        var tree = await github("/git/trees/" + commit.tree.sha + "?recursive=1");
        if (tree.truncated || !Array.isArray(tree.tree)) throw new Error("Výpis článků je neúplný.");
        var entries = tree.tree.filter(function (entry) {
          return entry.path && entry.path.indexOf("src/news/") === 0;
        });
        for (var i = 0; i < entries.length; i++) {
          var entry = entries[i];
          if (entry.type === "tree") continue;
          if (entry.path === "src/news/news.json" && entry.type === "blob" && entry.mode !== "120000") continue;
          if (entry.type !== "blob" || entry.mode === "120000" || !/^src\/news\/[^/]+\.md$/i.test(entry.path) ||
              typeof entry.size !== "number" || entry.size > 1024 * 1024 || !entry.sha) {
            throw new Error("Článek " + entry.path + " nelze bezpečně prověřit.");
          }
          var data = cache.get(entry.sha);
          if (data === undefined) {
            var blob = await github("/git/blobs/" + entry.sha);
            if (blob.encoding !== "base64" || typeof blob.content !== "string") throw new Error("Nelze přečíst článek " + entry.path + ".");
            var raw = decodeText(blob.content);
            var frontmatter = raw.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
            if (!frontmatter) throw new Error("Článek " + entry.path + " nemá platnou hlavičku.");
            data = root.jsyaml.load(frontmatter[1]);
            if (!data || typeof data !== "object" || Array.isArray(data) ||
                (data.match !== undefined && data.match !== null && typeof data.match !== "string")) {
              throw new Error("Článek " + entry.path + " má neplatnou vazbu na zápas.");
            }
            cache.set(entry.sha, data);
          }
          if (data.match !== matchSlug) continue;
          var slug = entry.path.slice("src/news/".length, -3);
          var draftRef = "refs/heads/cms/news/" + slug;
          if (refs[r].name && refs[r].name !== draftRef) {
            if (!reports.has(slug)) throw new Error("Report je součástí neobvyklého konceptu " + refs[r].name + ". Ověřte ho ručně.");
            continue;
          }
          var previous = reports.get(slug);
          reports.set(slug, { slug: slug, title: String(data.title || slug), draft: !!refs[r].name || !!(previous && previous.draft) });
        }
      }
      return Array.from(reports.values());
    }

    async function removeBatch(targets, index, revision, usage) {
      if (!usage || !usage.head || !Array.isArray(usage.drafts)) throw new Error("Před mazáním je nutné zkontrolovat použití souborů.");
      var ref = await github("/git/ref/heads/" + pathUrl(branch));
      var head = ref.object.sha;
      if (head !== usage.head) throw new Error("Obsah webu se od kontroly změnil. Zkontrolujte použití fotografií znovu.");
      var drafts = await listDraftRefs();
      if (drafts.some(function (draft) { return !draft.ref || !draft.object || !draft.object.sha; }) ||
          JSON.stringify(drafts.map(function (draft) { return draft.ref + ":" + draft.object.sha; }).sort()) !== JSON.stringify(usage.drafts)) {
        throw new Error("Koncepty se od kontroly změnily. Zkontrolujte použití fotografií znovu.");
      }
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
      uploadBatch: proxy ? null : uploadBatch, findUsage: findUsage, findReports: findReports,
      removeBatch: proxy ? null : removeBatch, remove: remove };
  }

  root.SokolMediaStorage = { create: create, parseIndex: parseIndex };
})(typeof window === "undefined" ? globalThis : window);
