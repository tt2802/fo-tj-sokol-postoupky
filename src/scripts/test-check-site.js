const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { checkSite } = require("./check-site.js");

test("post-build check reports missing links and images instead of accepting stale pages", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sokol-check-"));
  const index = path.join(root, "index.html");
  const stale = path.join(root, "stale");
  const news = path.join(root, "news");
  const report = path.join(news, "report.md");
  try {
    fs.mkdirSync(stale);
    fs.mkdirSync(news);
    fs.writeFileSync(path.join(stale, "index.html"), "stale");
    fs.writeFileSync(index, '<a href="/club/stale/">Old</a><img src="/club/missing.jpg"><a href="#missing">Missing anchor</a>');
    const results = [{ inputPath: "src/index.njk", outputPath: index, url: "/" }];
    const options = { outputDir: root, siteUrl: "https://example.test", pathPrefix: "/club/" };
    assert.throws(() => checkSite(results, options), error => {
      assert.match(error.message, /stale/);
      assert.match(error.message, /missing\.jpg/);
      assert.match(error.message, /missing anchor|#missing/);
      return true;
    });
    fs.writeFileSync(index, '<a href="/club/">Home</a><img src="https://example.org/external.jpg">');
    assert.doesNotThrow(() => checkSite(results, options));
    fs.writeFileSync(report, "---\narticleType: report\nmatch: nonexistent-match\nalbum: nonexistent-album\n---\nTest");
    assert.throws(() => checkSite([{ inputPath: report, outputPath: index, url: "/" }], options), error => {
      assert.match(error.message, /neexistuje odehraný zápas nonexistent-match/);
      assert.match(error.message, /neexistuje album nonexistent-album/);
      return true;
    });
  } finally {
    fs.rmSync(report, { force: true });
    fs.rmdirSync(news);
    fs.rmSync(index, { force: true });
    fs.rmSync(path.join(stale, "index.html"), { force: true });
    fs.rmdirSync(stale);
    fs.rmdirSync(root);
  }
});
