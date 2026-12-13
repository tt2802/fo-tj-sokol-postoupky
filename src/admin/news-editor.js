(function () {
  if (!window.CMS || !window.createClass || !window.h) return;

  var selectWidget = window.CMS.getWidget("select");
  if (!selectWidget || !selectWidget.control) throw new Error("Editor novinek vyžaduje výběrový widget Decapu.");
  var ArticleTypeControl = window.createClass({
    componentDidMount: function () {
      if (!/^#\/collections\/news\/new(?:[/?]|$)/.test(window.location.hash)) return;
      this.prefillTimer = window.setTimeout(this.prefillReport, 0);
    },
    componentWillUnmount: function () { window.clearTimeout(this.prefillTimer); },
    prefillReport: function () {
      try {
        var raw = window.sessionStorage.getItem("sokol-pending-match-report");
        if (!raw) return;
        var pending = JSON.parse(raw);
        var editor = window.CMS.editor;
        var current = editor && editor.getCurrentEntry();
        if (!pending.match || typeof pending.match !== "string" || !current || current.collection !== "news" || !current.newRecord) {
          throw new Error("Nelze ověřit nový report.");
        }
        if (current.data.match || current.data.body || current.data.title) {
          throw new Error("Rozepsaná novinka již obsahuje údaje; předvyplnění bylo zastaveno.");
        }
        window.sessionStorage.removeItem("sokol-pending-match-report");
        var result = editor.applyFieldPatch([
          { path: "articleType", value: "report" },
          { path: "match", value: pending.match }
        ]);
        if (result.rejected.length) throw new Error("Pole reportu nelze vyplnit: " + result.rejected.map(function (item) { return item.path + " (" + item.reason + ")"; }).join(", "));
        this.notify("report");
      } catch (error) {
        console.error("Příprava reportu:", error);
        window.alert("Report se nepodařilo předvyplnit: " + error.message + " Zkontrolujte typ a zápas ručně.");
      }
    },
    componentDidUpdate: function (previous) {
      if (previous.value !== this.props.value) this.notify(this.props.value);
    },
    notify: function (value) {
      window.dispatchEvent(new CustomEvent("sokol-news-type", { detail: value || "news" }));
    },
    render: function () {
      var self = this;
      return window.h(selectWidget.control, Object.assign({}, this.props, {
        onChange: function (value) {
          self.props.onChange(value);
          self.notify(value);
        }
      }));
    }
  });
  window.CMS.registerWidget("news-article-type", ArticleTypeControl, selectWidget.preview, selectWidget.schema);

  [
    { name: "news-report-match", widget: "relation", articleType: "report" },
    { name: "news-invitation-date", widget: "datetime", articleType: "invitation" },
    { name: "news-invitation-text", widget: "string", articleType: "invitation" }
  ].forEach(function (definition) {
    var widget = window.CMS.getWidget(definition.widget);
    if (!widget || !widget.control) throw new Error("Editor novinek vyžaduje widget " + definition.widget + ".");
    var ConditionalControl = window.createClass({
      getInitialState: function () {
        var entry = this.props.entry;
        return { type: entry && entry.getIn && entry.getIn(["data", "articleType"]) || "news" };
      },
      componentDidMount: function () { window.addEventListener("sokol-news-type", this.onTypeChange); },
      componentWillUnmount: function () { window.removeEventListener("sokol-news-type", this.onTypeChange); },
      onTypeChange: function (event) { this.setState({ type: event.detail }); },
      render: function () {
        if (this.state.type !== definition.articleType) return window.h("span", { "data-news-field-hidden": "" });
        if (definition.name !== "news-report-match" || !this.props.value) return window.h(widget.control, this.props);
        return window.h("div", null, window.h(widget.control, this.props),
          window.h("small", null, "Vybraný zápas: " + this.props.value));
      }
    });
    window.CMS.registerWidget(definition.name, ConditionalControl, widget.preview, widget.schema);
  });

  var outlines = [
    { id: "club-report", label: "Osnova: Report ze zápasu", text: "## Průběh zápasu\n\n\n## Hodnocení\n\n" },
    { id: "club-invitation", label: "Osnova: Pozvánka", text: "## Na co se můžete těšit\n\n\n## Důležité informace\n\n" },
    { id: "club-news", label: "Osnova: Běžná novinka", text: "## Co se stalo\n\n\n## Další informace\n\n" }
  ];

  outlines.forEach(function (outline) {
    window.CMS.registerEditorComponent({
      id: outline.id,
      label: outline.label,
      fields: [{ label: "Text osnovy", name: "text", widget: "text", default: outline.text }],
      pattern: new RegExp("^<!-- " + outline.id + " -->\\n([\\s\\S]*?)\\n<!-- /" + outline.id + " -->$"),
      fromBlock: function (match) { return { text: match[1] }; },
      toBlock: function (data) { return "<!-- " + outline.id + " -->\n" + (data.text || "") + "\n<!-- /" + outline.id + " -->"; },
      toPreview: function (data) { return window.h("pre", { style: { whiteSpace: "pre-wrap" } }, data.text || ""); }
    });
  });

  var NewsPreview = window.createClass({
    getInitialState: function () { return { albums: [], matches: [], loadError: false }; },
    componentDidMount: function () {
      var self = this;
      Promise.all([this.props.getCollection("content", "gallery"), this.props.getCollection("matches", "played_matches")])
        .then(function (entries) {
          var gallery = entries[0] && entries[0].get("data");
          var matches = entries[1] && entries[1].get("data");
          self.setState({ albums: gallery && gallery.albums || [], matches: matches && matches.items || [] });
        })
        .catch(function (error) {
          console.error("Náhled novinky: nepodařilo se načíst související data.", error);
          self.setState({ loadError: true });
        });
    },
    render: function () {
      var data = this.props.entry.get("data");
      var title = data.get("title") || "Nová novinka";
      var excerpt = data.get("excerpt") || "";
      var album = this.state.albums.find(function (item) { return item.slug === data.get("album"); });
      var match = this.state.matches.find(function (item) { return item.slug === data.get("match"); });
      var image = data.get("thumbnail") || (album && album.cover);
      var asset = image && this.props.getAsset(image);
      var imageUrl = asset && asset.toString();
      var imageNode = imageUrl ? window.h("img", { src: imageUrl, alt: title, style: { width: "100%", aspectRatio: "16 / 9", objectFit: "cover" } }) : null;
      var report = data.get("articleType") === "report" && match
        ? window.h("p", null, match.home + " – " + match.away + " " + match.homeScore + ":" + match.awayScore + " · " + match.date) : null;
      var invitation = data.get("articleType") === "invitation"
        ? window.h("p", null, [data.get("eventDate"), data.get("eventTime"), data.get("eventVenue")].filter(Boolean).join(" · ")) : null;
      return window.h("div", { style: { padding: "20px", fontFamily: "system-ui, sans-serif" } },
        this.state.loadError ? window.h("p", { role: "alert" }, "Související alba a zápasy se nepodařilo načíst.") : null,
        window.h("h2", null, "Náhled karty"),
        window.h("div", { style: { maxWidth: "360px", border: "1px solid #ddd", borderRadius: "12px", overflow: "hidden" } },
          imageNode, window.h("div", { style: { padding: "16px" } }, window.h("h3", null, title), window.h("p", null, excerpt))),
        window.h("h2", null, "Náhled článku"),
        window.h("article", null, window.h("h1", null, title), imageNode, report, invitation, this.props.widgetFor("body"))
      );
    }
  });
  window.CMS.registerPreviewTemplate("news", NewsPreview);
})();
