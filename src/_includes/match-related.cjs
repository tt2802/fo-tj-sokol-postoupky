function escapeHtml(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function relatedMatchLinks(match, news, albums, pathPrefix) {
  const slug = match && match.slug;
  if (!slug) return "";
  const reports = (Array.isArray(news) ? news : []).filter((item) =>
    item && item.data && item.data.articleType === "report" && item.data.match === slug &&
    typeof item.url === "string" && item.url.startsWith("/") && !item.url.startsWith("//")
  );
  const albumSlugs = new Set(reports.map((item) => item.data.album).filter(Boolean));
  const linkedAlbums = (Array.isArray(albums) ? albums : []).filter((album) =>
    album && album.slug && (album.match === slug || albumSlugs.has(album.slug))
  );
  if (!reports.length && !linkedAlbums.length) return "";
  const prefix = "/" + String(pathPrefix || "/").replace(/^\/+|\/+$/g, "");
  const url = (value) => escapeHtml((prefix === "/" ? "" : prefix) + value);
  const links = reports.map((item) =>
    `<li><a href="${url(item.url)}">Report: ${escapeHtml(item.data.title)}</a></li>`
  ).concat(linkedAlbums.map((album) =>
    `<li><a href="${url("/galerie/" + encodeURIComponent(album.slug) + "/")}">Album: ${escapeHtml(album.title)}</a></li>`
  ));
  return `<section><h2>Report a fotografie</h2><ul>${links.join("")}</ul></section>`;
}

module.exports = relatedMatchLinks;
