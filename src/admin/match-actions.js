(function () {
  if (!window.CMS || !window.createClass || !window.h) return;
  if (!window.Immutable) throw new Error("Zkratka pro výsledek vyžaduje knihovnu Immutable.");

  var stringWidget = window.CMS.getWidget("string");
  var listWidget = window.CMS.getWidget("list");
  if (!stringWidget || !stringWidget.control || !listWidget || !listWidget.control) {
    throw new Error("Zkratka pro výsledek vyžaduje textový a seznamový widget Decapu.");
  }
  var pendingKey = "sokol-pending-match-result";
  var pendingReportKey = "sokol-pending-match-report";
  var copiedFields = ["slug", "id", "team", "category", "season", "competition", "round",
    "date", "home", "away", "isHome", "venue", "time", "liveUrl"];

  var UpcomingList = window.createClass({
    getInitialState: function () { return { played: null, error: "" }; },
    componentDidMount: function () { this.loadResults(); },
    loadResults: function () {
      var self = this;
      this.setState({ played: null, error: "" });
      Promise.resolve().then(function () {
        return self.props.loadEntry("matches", "played_matches");
      }).then(function (entry) {
        var data = entry && entry.toJS ? entry.toJS() : entry;
        if (!data || !data.data || !Array.isArray(data.data.items)) {
          throw new Error("Seznam odehraných zápasů nemá očekávaný formát.");
        }
        self.setState({ played: data.data.items, error: "" });
      }).catch(function (error) {
        console.error("Přehled zápasů bez výsledku:", error);
        self.setState({ played: null, error: "Výsledky se nepodařilo načíst: " + error.message });
      });
    },
    render: function () {
      var self = this;
      var items = this.props.value && this.props.value.toJS ? this.props.value.toJS() : [];
      var parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", year: "numeric",
        month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).formatToParts(new Date());
      var now = {};
      parts.forEach(function (part) { now[part.type] = part.value; });
      var today = now.year + "-" + now.month + "-" + now.day;
      var time = now.hour + ":" + now.minute;
      var played = this.state.played;
      var overdue = played && items.filter(function (match) {
        var date = String(match.date || "").slice(0, 10);
        var when = String(match.time || "").trim().match(/^([01]?\d|2[0-3])[:.]([0-5]\d)$/);
        var matchTime = when ? when[1].padStart(2, "0") + ":" + when[2] : "";
        var past = /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          (date < today || (date === today && matchTime && matchTime < time));
        if (!past) return false;
        return !played.some(function (result) {
          var linked = match.slug && (result.slug === match.slug || result.relatedUpcoming === match.slug);
          return linked && result.homeScore !== null && result.homeScore !== undefined && result.homeScore !== "" &&
            result.awayScore !== null && result.awayScore !== undefined && result.awayScore !== "";
        });
      }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
      return window.h("div", null,
        window.h("div", { style: { padding: "12px", marginBottom: "12px", border: "1px solid #999" } },
          window.h("strong", null, "Zápasy po termínu bez výsledku"),
          this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null,
          this.state.error ? window.h("button", { type: "button", onClick: this.loadResults }, "Zkusit znovu") : null,
          !played && !this.state.error ? window.h("p", null, "Načítám uložené výsledky…") : null,
          played ? window.h("p", null, "Načtené výsledky nemusí zahrnovat koncepty ani neuložené změny v jiných oknech.") : null,
          played && !overdue.length ? window.h("p", null, "Žádné zápasy po termínu bez výsledku.") : null,
          overdue && overdue.length ? window.h("ul", null, overdue.map(function (match, index) {
            return window.h("li", { key: match.slug || String(index) },
              (match.date || "?") + " · " + (match.home || "?") + " – " + (match.away || "?"));
          })) : null,
          played ? window.h("button", { type: "button", onClick: self.loadResults }, "Obnovit přehled") : null),
        window.h(listWidget.control, this.props)
      );
    }
  });

  var UpcomingSlug = window.createClass({
    getInitialState: function () { return { error: "" }; },
    startResult: function () {
      try {
        var entry = this.props.getEntry();
        var items = entry && entry.getIn(["data", "items"]);
        var slug = String(this.props.value || "").trim();
        var found = items && items.filter(function (item) { return item.get("slug") === slug; });
        if (!slug || !found || found.size !== 1) throw new Error("Zápas nemá jedinečnou adresu. Nejprve jej zkontrolujte a uložte.");
        if (!window.confirm("Než budete pokračovat, uložte případné změny plánovaného zápasu. Připravit výsledek pro " + slug + "?")) return;
        var source = found.first().toJS();
        var match = { relatedUpcoming: slug };
        copiedFields.forEach(function (field) {
          if (source[field] !== undefined && source[field] !== null) match[field] = source[field];
        });
        window.sessionStorage.setItem(pendingKey, JSON.stringify(match));
        window.location.hash = "#/collections/matches/entries/played_matches";
      } catch (error) {
        console.error("Příprava výsledku:", error);
        this.setState({ error: error.message || "Výsledek se nepodařilo připravit." });
      }
    },
    render: function () {
      return window.h("div", null,
        window.h(stringWidget.control, this.props),
        window.h("button", { type: "button", onClick: this.startResult, disabled: !this.props.value,
          style: { marginTop: "8px" } }, "Zadat výsledek"),
        this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null
      );
    }
  });

  var PlayedList = window.createClass({
    getInitialState: function () {
      try {
        var raw = window.sessionStorage.getItem(pendingKey);
        var match = raw ? JSON.parse(raw) : null;
        if (match && (!match.relatedUpcoming || match.slug !== match.relatedUpcoming)) throw new Error("Neplatné údaje vybraného zápasu.");
        return { match: match, error: "" };
      } catch (error) {
        return { match: null, error: "Nelze načíst vybraný zápas: " + error.message };
      }
    },
    cancel: function () {
      try {
        window.sessionStorage.removeItem(pendingKey);
        this.setState({ match: null, error: "" });
      } catch (error) {
        this.setState({ error: "Nelze zrušit výběr zápasu: " + error.message });
      }
    },
    prepare: function () {
      var match = this.state.match;
      var items = this.props.value;
      if (!match || !items || typeof items.push !== "function" || typeof items.some !== "function") {
        this.setState({ error: "Nelze načíst seznam odehraných zápasů. Obnovte administraci." });
        return;
      }
      var exists = items.some(function (item) {
        return item && (item.get("relatedUpcoming") === match.relatedUpcoming || item.get("slug") === match.slug);
      });
      if (exists) {
        this.setState({ error: "Výsledek tohoto zápasu již v seznamu existuje. Otevřete a upravte jej místo vytváření dalšího." });
        return;
      }
      try {
        this.props.onChange(items.push(window.Immutable.fromJS(match)));
        this.cancel();
      } catch (error) {
        console.error("Příprava výsledku:", error);
        this.setState({ error: "Výsledek se nepodařilo připravit: " + error.message });
      }
    },
    render: function () {
      var match = this.state.match;
      return window.h("div", null,
        match ? window.h("div", { style: { padding: "12px", marginBottom: "12px", border: "1px solid #999" } },
          window.h("p", null, "Připravit výsledek: " + (match.home || "?") + " – " + (match.away || "?") + " · " + (match.date || "?")),
          window.h("button", { type: "button", onClick: this.prepare }, "Přidat předvyplněný výsledek"),
          window.h("button", { type: "button", onClick: this.cancel }, "Zrušit")
        ) : null,
        this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null,
        this.state.error && !match ? window.h("button", { type: "button", onClick: this.cancel }, "Zrušit výběr") : null,
        window.h(listWidget.control, this.props)
      );
    }
  });

  var PlayedSlug = window.createClass({
    getInitialState: function () { return { reports: null, checkedSlug: "", loading: false, error: "" }; },
    componentDidUpdate: function (previous) {
      if (previous.value !== this.props.value) this.setState({ reports: null, checkedSlug: "", error: "" });
    },
    findReports: async function () {
      var slug = String(this.props.value || "").trim();
      var entry = this.props.getEntry();
      var items = entry && entry.getIn(["data", "items"]);
      var found = items && items.filter(function (item) { return item.get("slug") === slug; });
      if (!slug || !found || found.size !== 1) {
        this.setState({ error: "Zápas nemá jedinečnou adresu. Nejprve jej zkontrolujte a uložte." });
        return;
      }
      if (typeof window.SokolFindReports !== "function") {
        this.setState({ error: "Kontrola reportů není dostupná. Obnovte administraci." });
        return;
      }
      this.setState({ loading: true, reports: null, checkedSlug: "", error: "" });
      try {
        var reports = await window.SokolFindReports(slug);
        if (String(this.props.value || "").trim() !== slug) {
          this.setState({ loading: false });
          return;
        }
        this.setState({ loading: false, reports: reports, checkedSlug: slug });
      } catch (error) {
        console.error("Kontrola reportů:", error);
        this.setState({ loading: false, error: "Reporty se nepodařilo ověřit: " + error.message });
      }
    },
    openReport: function (slug) {
      if (!this.state.reports || this.state.checkedSlug !== String(this.props.value || "").trim() ||
          (slug && !this.state.reports.some(function (report) { return report.slug === slug; })) ||
          (!slug && this.state.reports.length)) {
        this.setState({ error: "Výběr reportu již není aktuální. Ověřte reporty znovu." });
        return;
      }
      if (!window.confirm("Než budete pokračovat, uložte případné změny zápasu. Otevřít report?")) return;
      if (slug) {
        window.location.hash = "#/collections/news/entries/" + encodeURIComponent(slug);
        return;
      }
      try {
        window.sessionStorage.setItem(pendingReportKey, JSON.stringify({ match: this.state.checkedSlug }));
        window.location.hash = "#/collections/news/new";
      } catch (error) {
        this.setState({ error: "Report se nepodařilo připravit: " + error.message });
      }
    },
    render: function () {
      var self = this;
      var reports = this.state.reports;
      return window.h("div", null,
        window.h(stringWidget.control, this.props),
        window.h("button", { type: "button", onClick: this.findReports, disabled: !this.props.value || this.state.loading,
          style: { marginTop: "8px" } }, this.state.loading ? "Ověřuji reporty…" : "Napsat report"),
        this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null,
        reports && reports.length ? window.h("div", null,
          window.h("p", null, "K zápasu už existuje report. Otevřete jej k úpravě:"),
          reports.map(function (report) {
            return window.h("button", { key: report.slug, type: "button", onClick: function () { self.openReport(report.slug); } },
              report.title + (report.draft ? " (koncept)" : ""));
          })) : null,
        reports && !reports.length ? window.h("div", null,
          window.h("p", null, "Uložený report ani koncept nebyl nalezen."),
          window.h("button", { type: "button", onClick: function () { self.openReport(null); } }, "Vytvořit report")) : null
      );
    }
  });

  window.CMS.registerWidget("upcoming-match-slug", UpcomingSlug, stringWidget.preview, stringWidget.schema);
  window.CMS.registerWidget("upcoming-match-list", UpcomingList, listWidget.preview, listWidget.schema);
  window.CMS.registerWidget("played-match-list", PlayedList, listWidget.preview, listWidget.schema);
  window.CMS.registerWidget("played-match-slug", PlayedSlug, stringWidget.preview, stringWidget.schema);
})();
