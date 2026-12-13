const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { TextEncoder, TextDecoder } = require("node:util");

function setup(fetch) {
  const context = {
    fetch, TextEncoder, TextDecoder, Uint8Array, Set, jsyaml: require("js-yaml"),
    atob: text => Buffer.from(text, "base64").toString("binary"),
    btoa: text => Buffer.from(text, "binary").toString("base64"),
    FileReader: class {
      readAsDataURL(file) {
        this.result = "data:image/jpeg;base64," + Buffer.from(file.content).toString("base64");
        this.onload();
      }
    }
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "media-folders-storage.js"), "utf8"), context);
  return context.SokolMediaStorage;
}

test("report lookup finds published and draft articles and rejects incomplete trees", async () => {
  let truncated = false;
  const contents = {
    published: "---\ntitle: Publikovaný\nmatch: zapas\n---\nText",
    draft: "---\ntitle: Koncept\nmatch: 'zapas'\n---\nText",
    other: "---\ntitle: Jiný\nmatch: jiny\n---\nText"
  };
  const file = (slug, sha) => ({ path: `src/news/${slug}.md`, type: "blob", mode: "100644", sha, size: 100 });
  const api = setup(async url => {
    if (url.endsWith("/git/ref/heads/main")) return response({ object: { sha: "main" } });
    if (url.includes("/git/matching-refs/heads/cms/")) return response([
      { ref: "refs/heads/cms/news/draft-report", object: { sha: "draft-commit" } }
    ]);
    if (url.includes("/git/commits/")) return response({ tree: { sha: url.endsWith("main") ? "main-tree" : "draft-tree" } });
    if (url.includes("/git/trees/")) return response({ truncated, tree: url.includes("main-tree")
      ? [file("published-report", "published"), file("other", "other"),
        { path: "src/news/news.json", type: "blob", mode: "100644", sha: "metadata", size: 20 }]
      : [file("published-report", "published"), file("draft-report", "draft"), file("other", "other")] });
    const blob = url.split("/").pop();
    return response({ encoding: "base64", content: Buffer.from(contents[blob]).toString("base64") });
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const reports = await store.findReports("zapas");
  assert.deepEqual(JSON.parse(JSON.stringify(reports)), [
    { slug: "published-report", title: "Publikovaný", draft: false },
    { slug: "draft-report", title: "Koncept", draft: true }
  ]);
  truncated = true;
  await assert.rejects(store.findReports("zapas"), /neúplný/);
  truncated = false;
  contents.draft = "---\ntitle: [neplatný\nmatch: zapas\n---\nText";
  await assert.rejects(store.findReports("zapas"), /unexpected|expected|end|flow/i);
  const proxy = api.create({ backendName: "proxy", backendConfig: {} });
  await assert.rejects(proxy.findReports("zapas"), /proxy/);
});

test("report lookup paginates all draft branches before claiming no duplicate exists", async () => {
  const pages = [];
  const api = setup(async url => {
    if (url.endsWith("/git/ref/heads/main")) return response({ object: { sha: "main" } });
    if (url.includes("/git/matching-refs/heads/cms/")) {
      const page = Number(new URL(url).searchParams.get("page"));
      pages.push(page);
      return response(page === 1
        ? Array.from({ length: 100 }, (_, index) => ({
          ref: "refs/heads/cms/news/draft-" + index, object: { sha: "empty" }
        }))
        : [{ ref: "refs/heads/cms/news/last-draft", object: { sha: "last" } }]);
    }
    if (url.includes("/git/commits/")) return response({ tree: { sha: url.endsWith("/last") ? "last-tree" : "empty-tree" } });
    if (url.includes("/git/trees/")) return response({
      truncated: false,
      tree: url.includes("/last-tree?")
        ? [{ path: "src/news/last-draft.md", type: "blob", mode: "100644", sha: "report", size: 80 }]
        : []
    });
    return response({ encoding: "base64", content: Buffer.from("---\ntitle: Pozdní koncept\nmatch: zapas\n---\nText").toString("base64") });
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const reports = await store.findReports("zapas");
  assert.deepEqual(pages, [1, 2]);
  assert.deepEqual(JSON.parse(JSON.stringify(reports)), [
    { slug: "last-draft", title: "Pozdní koncept", draft: true }
  ]);
});

function response(data, status = 200) {
  return { ok: status < 400, status, statusText: "test", json: async () => data };
}

test("folder index is validated and writes use the GitHub file revision", async () => {
  const calls = [];
  const raw = JSON.stringify({ folders: ["Zápas"], files: {} });
  const api = setup(async (url, options) => {
    calls.push({ url, options });
    if (options.method === "PUT") return response({});
    return response({ sha: "original-sha", content: Buffer.from(raw).toString("base64") });
  });
  const store = api.create({ backendName: "github", token: "test-token", backendConfig: { repo: "owner/repo", branch: "main" } });
  const current = await store.readIndex();
  await store.writeIndex(current.index, current.revision);
  const body = JSON.parse(calls[1].options.body);
  assert.equal(body.sha, "original-sha");
  assert.equal(body.branch, "main");
  assert.equal(JSON.parse(Buffer.from(body.content, "base64").toString()).folders[0], "Zápas");
  assert.ok(calls.every(call => call.url.startsWith("https://api.github.com/repos/owner/repo/")));
  assert.throws(() => api.parseIndex('{"folders":[],"files":{"a":"missing"}}'), /neplatný formát/);
  assert.throws(() => api.parseIndex('{"folders":[],"files":{},"names":{"a":""}}'), /neplatný formát/);
});

test("a missing folder index is initialized only when a folder is saved", async () => {
  const calls = [];
  const api = setup(async (url, options) => {
    calls.push({ url, options });
    if (options.method === "PUT") return response({});
    return response({}, 404);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const current = await store.readIndex();
  assert.equal(current.revision, null);
  assert.equal(current.index.folders.length, 0);
  assert.equal(calls.length, 1);
  await store.writeIndex({ folders: ["Zápas"], files: {} }, current.revision);
  const body = JSON.parse(calls[1].options.body);
  assert.equal(Object.hasOwn(body, "sha"), false);
  assert.deepEqual(JSON.parse(Buffer.from(body.content, "base64").toString()).folders, ["Zápas"]);
});

test("a folder index created concurrently is not overwritten", async () => {
  const calls = [];
  const api = setup(async (url, options) => {
    calls.push({ url, options });
    if (options.method === "PUT") return response({}, 422);
    return response({}, 404);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const current = await store.readIndex();
  await assert.rejects(store.writeIndex({ folders: ["Zápas"], files: {} }, current.revision), /422/);
});

test("other GitHub errors are not mistaken for a missing folder index", async () => {
  const api = setup(async url => response({}, url.includes("/contents/src/_data/") ? 403 : 404));
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.readIndex(), /403/);
  await assert.rejects(store.listFiles(), /404/);
});

test("batch upload creates one non-forced commit with media and folder assignments", async () => {
  const calls = [];
  let blobs = 0;
  const api = setup(async (url, options) => {
    calls.push({ url, method: options.method || "GET", body: options.body && JSON.parse(options.body) });
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    if (url.includes("/contents/src/_data/")) return response({ sha: "revision" });
    if (url.includes("/contents/src/assets/")) return response([{ name: "existing.jpg" }]);
    if (url.endsWith("/git/blobs")) return response({ sha: "blob-" + ++blobs });
    if (url.endsWith("/git/commits/head")) return response({ tree: { sha: "base-tree" } });
    if (url.endsWith("/git/trees")) return response({ sha: "new-tree" });
    if (url.endsWith("/git/commits")) return response({ sha: "new-commit" });
    if (url.includes("/git/refs/heads/")) return response({});
    throw new Error("Unexpected request: " + url);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const progress = [];
  await store.uploadBatch([{ name: "one.jpg", content: "one" }, { name: "two.jpg", content: "two" }],
    "Zápas", { folders: ["Zápas"], files: {}, names: { "src/assets/img/uploads/existing.jpg": "Portrét" } }, "revision", count => progress.push(count));
  const tree = calls.find(call => call.url.endsWith("/git/trees")).body;
  assert.deepEqual(tree.tree.map(item => item.path), [
    "src/assets/img/uploads/one.jpg", "src/assets/img/uploads/two.jpg", "src/_data/media-folders.json"
  ]);
  assert.deepEqual(progress, [1, 2]);
  const update = calls.find(call => call.method === "PATCH");
  assert.equal(update.body.force, false);
  assert.equal(update.body.sha, "new-commit");
  const metadata = calls.filter(call => call.url.endsWith("/git/blobs"))[2].body;
  assert.equal(JSON.parse(Buffer.from(metadata.content, "base64").toString()).files["src/assets/img/uploads/one.jpg"], "Zápas");
  assert.equal(JSON.parse(Buffer.from(metadata.content, "base64").toString()).names["src/assets/img/uploads/existing.jpg"], "Portrét");
});

test("batch upload rejects stale folder metadata before uploading", async () => {
  const calls = [];
  const api = setup(async url => {
    calls.push(url);
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    return response({ sha: "changed" });
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.uploadBatch([{ name: "one.jpg", content: "one" }], "", { folders: [], files: {} }, "old", () => {}), /mezitím změnil/);
  assert.equal(calls.length, 2);
});

test("batch upload accepts a missing index but rejects one created concurrently", async () => {
  for (const existingIndex of [false, true]) {
    const calls = [];
    let blobs = 0;
    const api = setup(async (url, options) => {
      calls.push({ url, method: options.method || "GET", body: options.body && JSON.parse(options.body) });
      if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
      if (url.includes("/contents/src/_data/")) return existingIndex ? response({ sha: "new" }) : response({}, 404);
      if (url.includes("/contents/src/assets/")) return response([]);
      if (url.endsWith("/git/blobs")) return response({ sha: "blob-" + ++blobs });
      if (url.endsWith("/git/commits/head")) return response({ tree: { sha: "base" } });
      if (url.endsWith("/git/trees")) return response({ sha: "tree" });
      if (url.endsWith("/git/commits")) return response({ sha: "commit" });
      if (url.includes("/git/refs/heads/")) return response({});
      throw new Error("Unexpected request: " + url);
    });
    const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
    const upload = store.uploadBatch([{ name: "one.jpg", content: "one" }], "", { folders: [], files: {} }, null, () => {});
    if (existingIndex) {
      await assert.rejects(upload, /mezitím změnil/);
      assert.equal(calls.length, 2);
    } else {
      await upload;
      assert.ok(calls.find(call => call.url.endsWith("/git/trees")).body.tree.some(item => item.path === "src/_data/media-folders.json"));
      assert.equal(calls.find(call => call.method === "PATCH").body.force, false);
    }
  }
});

test("incomplete or conflicting media lists stop the upload before creating blobs", async () => {
  for (const files of [
    [{ name: "ONE.jpg" }],
    Array.from({ length: 999 }, (_, i) => ({ name: i + ".jpg" })),
    Array.from({ length: 1000 }, (_, i) => ({ name: i + ".jpg" }))
  ]) {
    const calls = [];
    const api = setup(async url => {
      calls.push(url);
      if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
      if (url.includes("/contents/src/_data/")) return response({ sha: "revision" });
      return response(files);
    });
    const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
    await assert.rejects(store.uploadBatch([{ name: "one.jpg", content: "one" }], "", { folders: [], files: {} }, "revision", () => {}));
    assert.equal(calls.length, 3);
  }
});

test("GitHub conflicts and unsupported backends are reported", async () => {
  const api = setup(async () => response({ message: "conflict" }, 409));
  assert.throws(() => api.create({ backendName: "other", token: "token", backendConfig: { repo: "owner/repo" } }), /backend/i);
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.writeIndex({ folders: [], files: {} }, "old"), /409/);
});

test("bulk deletion removes selected files and their metadata in one commit", async () => {
  const calls = [];
  const paths = ["src/assets/img/uploads/one.jpg", "src/assets/img/uploads/two.jpg"];
  const api = setup(async (url, options) => {
    calls.push({ url, method: options.method || "GET", body: options.body && JSON.parse(options.body) });
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    if (url.includes("/git/matching-refs/")) return response([]);
    if (url.includes("/contents/src/_data/")) return response({ sha: "revision" });
    if (url.includes("/contents/src/assets/")) return response(paths.map((path, i) => ({ path, type: "file", sha: "sha-" + i })));
    if (url.endsWith("/git/blobs")) return response({ sha: "metadata" });
    if (url.endsWith("/git/commits/head")) return response({ tree: { sha: "base" } });
    if (url.endsWith("/git/trees")) return response({ sha: "tree" });
    if (url.endsWith("/git/commits")) return response({ sha: "commit" });
    if (url.includes("/git/refs/heads/")) return response({});
    throw new Error("Unexpected request: " + url);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const index = { folders: ["Album"], files: { [paths[0]]: "Album", [paths[1]]: "Album" }, names: { [paths[0]]: "První", [paths[1]]: "Druhý" } };
  await store.removeBatch([{ path: paths[0], name: "one.jpg", sha: "sha-0" }], index, "revision", { head: "head", drafts: [] });
  const tree = calls.find(call => call.url.endsWith("/git/trees")).body.tree;
  assert.equal(tree[0].path, paths[0]);
  assert.equal(tree[0].sha, null);
  const metadata = JSON.parse(Buffer.from(calls.find(call => call.url.endsWith("/git/blobs")).body.content, "base64").toString());
  assert.equal(metadata.files[paths[0]], undefined);
  assert.equal(metadata.names[paths[0]], undefined);
  assert.equal(metadata.names[paths[1]], "Druhý");
  assert.equal(calls.find(call => call.method === "PATCH").body.force, false);
  assert.equal(calls.filter(call => call.method === "DELETE").length, 0);
});

test("bulk deletion stops when a selected file changed", async () => {
  const calls = [];
  const api = setup(async url => {
    calls.push(url);
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    if (url.includes("/git/matching-refs/")) return response([]);
    if (url.includes("/contents/src/_data/")) return response({ sha: "revision" });
    return response([{ path: "src/assets/img/uploads/one.jpg", type: "file", sha: "new" }]);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.removeBatch([{ path: "src/assets/img/uploads/one.jpg", name: "one.jpg", sha: "old" }], { folders: [], files: {} }, "revision", { head: "head", drafts: [] }), /mezitím změnil/);
  assert.equal(calls.length, 4);
});

test("usage scan finds encoded references in published content and drafts but leaves unused files free", async () => {
  const content = {
    published: '![foto](/assets/img/uploads/z%C3%A1pas%20%281%29.jpg)',
    draft: '{"cover":"/assets/img/uploads/z\\u00e1pas (1).jpg"}',
    unrelated: "Jiný článek"
  };
  const api = setup(async url => {
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    if (url.includes("/git/matching-refs/")) return response([{ ref: "refs/heads/cms/news/draft", object: { sha: "draft-head" } }]);
    if (url.endsWith("/git/commits/head")) return response({ tree: { sha: "main-tree" } });
    if (url.endsWith("/git/commits/draft-head")) return response({ tree: { sha: "draft-tree" } });
    if (url.includes("/git/trees/")) {
      const draft = url.includes("draft-tree");
      return response({ truncated: false, tree: [
        { type: "blob", path: draft ? "src/news/draft.md" : "src/news/report.md", sha: draft ? "draft" : "published", size: 100 },
        { type: "blob", path: "src/_data/gallery.yml", sha: "unrelated", size: 20 }
      ] });
    }
    const blob = url.split("/").pop();
    if (content[blob]) return response({ encoding: "base64", content: Buffer.from(content[blob]).toString("base64") });
    throw new Error("Unexpected request: " + url);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  const targets = [
    { path: "src/assets/img/uploads/zápas (1).jpg", name: "zápas (1).jpg" },
    { path: "src/assets/img/uploads/unused.jpg", name: "unused.jpg" }
  ];
  const result = await store.findUsage(targets, () => {});
  assert.equal(result.references[targets[0].path].length, 2);
  assert.match(result.references[targets[0].path][0], /report\.md/);
  assert.match(result.references[targets[0].path][1], /Koncept.*draft\.md/);
  assert.equal(result.references[targets[1].path].length, 0);
});

test("usage scan rejects incomplete trees and deletion rejects changes since scanning", async () => {
  const api = setup(async url => {
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "new-head" } });
    if (url.includes("/git/matching-refs/")) return response([]);
    if (url.includes("/git/commits/")) return response({ tree: { sha: "tree" } });
    if (url.includes("/git/trees/")) return response({ truncated: true, tree: [] });
    throw new Error("Unexpected request: " + url);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.findUsage([{ path: "a.jpg", name: "a.jpg" }], () => {}), /neúplný/);
  await assert.rejects(store.removeBatch([], { folders: [], files: {} }, null, { head: "old-head", drafts: [] }), /od kontroly změnil/);
  await assert.rejects(store.removeBatch([], { folders: [], files: {} }, null), /nutné zkontrolovat/);
});

test("deletion stops if draft branches changed after the usage scan", async () => {
  const calls = [];
  const api = setup(async url => {
    calls.push(url);
    if (url.includes("/git/ref/heads/")) return response({ object: { sha: "head" } });
    if (url.includes("/git/matching-refs/")) return response([{ ref: "refs/heads/cms/news/new", object: { sha: "new-draft" } }]);
    throw new Error("Deletion must not proceed: " + url);
  });
  const store = api.create({ backendName: "github", token: "token", backendConfig: { repo: "owner/repo" } });
  await assert.rejects(store.removeBatch([], { folders: [], files: {} }, null, { head: "head", drafts: [] }), /Koncepty se od kontroly změnily/);
  assert.equal(calls.length, 2);
});
