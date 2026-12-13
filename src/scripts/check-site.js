const fs = require("fs");
const path = require("path");
const { parseDocument, DomUtils } = require("htmlparser2");
const yaml = require("js-yaml");

function checkSite(results, options) {
  const root = path.resolve(options.outputDir);
  const origin = new URL(options.siteUrl);
  const prefix = "/" + String(options.pathPrefix || "").replace(/^\/+|\/+$/g, "");
  const errors = [];
  const anchors = new Map();
  const documents = results.filter(result => result.outputPath && /\.html$/i.test(result.outputPath));
  const generated = new Set(results.filter(result => result.outputPath).map(result => path.resolve(result.outputPath)));

  function checkUrl(raw, source) {
    if (!raw || /^(?:data:|mailto:|tel:|javascript:)/i.test(raw)) return;
    let url;
    try { url = new URL(raw, new URL((prefix === "/" ? "" : prefix) + (source.url || "/"), origin)); }
    catch (error) { errors.push(`${source.inputPath}: neplatná adresa ${raw}`); return; }
    if (url.origin !== origin.origin) return;
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch (error) { errors.push(`${source.inputPath}: neplatné kódování adresy ${raw}`); return; }
    if (prefix !== "/") {
      if (pathname !== prefix && !pathname.startsWith(prefix + "/")) return;
      pathname = pathname.slice(prefix.length) || "/";
    }
    let target = path.resolve(root, "." + pathname);
    if (target !== root && !target.startsWith(root + path.sep)) {
      errors.push(`${source.inputPath}: adresa mimo web ${raw}`);
      return;
    }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, "index.html");
    const isPage = /\.html$/i.test(target);
    if (!fs.existsSync(target) || (isPage && !generated.has(target))) {
      errors.push(`${source.inputPath}: chybí ${raw}`);
      return;
    }
    if (isPage && url.hash.length > 1) {
      let id;
      try { id = decodeURIComponent(url.hash.slice(1)); }
      catch (error) { errors.push(`${source.inputPath}: neplatná kotva ${raw}`); return; }
      if (!anchors.has(target)) {
        const document = parseDocument(fs.readFileSync(target, "utf8"));
        const names = DomUtils.findAll(element => element.attribs && (element.attribs.id || (element.name === "a" && element.attribs.name)), document.children);
        anchors.set(target, new Set(names.map(element => element.attribs.id || element.attribs.name)));
      }
      if (!anchors.get(target).has(id)) errors.push(`${source.inputPath}: chybí kotva ${raw}`);
    }
  }

  for (const result of documents) {
    const html = fs.readFileSync(result.outputPath, "utf8");
    const dom = parseDocument(html);
    const elements = DomUtils.findAll(element => element.attribs && (
      (element.name === "a" && element.attribs.href) ||
      ((element.name === "img" || element.name === "source") && (element.attribs.src || element.attribs.srcset))
    ), dom.children);
    for (const element of elements) {
      if (element.attribs.href) checkUrl(element.attribs.href, result);
      if (element.attribs.src) checkUrl(element.attribs.src, result);
      if (element.attribs.srcset) {
        element.attribs.srcset.split(",").forEach(candidate => checkUrl(candidate.trim().split(/\s+/)[0], result));
      }
    }
  }

  const matches = require("../_data/matchesArray.js").filter(match => match.matchType === "played");
  const albums = require("../_data/galleryComputed.js").albums;
  for (const album of albums) {
    if (album.match && !matches.some(match => match.slug === album.match)) {
      errors.push(`Album ${album.slug || album.title}: neexistuje odehraný zápas ${album.match}`);
    }
  }
  for (const result of results.filter(item => /[\\/]news[\\/].*\.md$/i.test(item.inputPath || ""))) {
    const source = fs.readFileSync(result.inputPath, "utf8");
    const frontMatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
    if (!frontMatter) continue;
    const data = yaml.load(frontMatter[1]) || {};
    const match = data.match && matches.find(item => item.slug === data.match);
    const album = data.album && albums.find(item => item.slug === data.album);
    if (data.match && !match) errors.push(`${result.inputPath}: neexistuje odehraný zápas ${data.match}`);
    if (data.album && !album) errors.push(`${result.inputPath}: neexistuje album ${data.album}`);
    if (match && album && album.match && match.slug !== album.match) {
      errors.push(`${result.inputPath}: report a album odkazují na různé zápasy`);
    }
  }
  if (errors.length) throw new Error("Kontrola webu selhala:\n" + [...new Set(errors)].join("\n"));
  console.log(`[kontrola webu] Ověřeno ${documents.length} stránek a vazby reportů, zápasů a alb.`);
}

module.exports = { checkSite };
