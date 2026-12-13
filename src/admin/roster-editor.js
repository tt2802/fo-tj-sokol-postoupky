(function () {
  if (!window.CMS || !window.createClass || !window.h) return;
  var listWidget = window.CMS.getWidget("list");
  if (!listWidget || !listWidget.control) throw new Error("Editor hráčů vyžaduje seznamový widget Decapu.");
  var categories = [
    ["men", "Muži"], ["dorostenci", "Dorostenci"], ["dorostenky-d19", "Dorostenkyně D19"],
    ["starsi-zaci", "Starší žáci"], ["mlads-zaci", "Mladší žáci"],
    ["mlads-zaci-b", "Mladší žáci B"], ["skolicka", "Školička"]
  ];

  function normalize(value) {
    return String(value == null ? "" : value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  var RosterList = window.createClass({
    getInitialState: function () { return { query: "", error: "" }; },
    componentDidMount: function () { this.applyFilter(); },
    componentDidUpdate: function () { this.applyFilter(); },
    applyFilter: function () {
      if (!this.root) return;
      var nodes = Array.from(this.root.querySelectorAll('[class*="ListItem-listControlItem"]')).filter(function (node) {
        return !node.parentElement.closest('[class*="ListItem-listControlItem"]');
      });
      var value = this.props.value;
      var players = value && value.toJS ? value.toJS() : [];
      var query = normalize(this.state.query);
      if (nodes.length !== players.length) {
        nodes.forEach(function (node) { node.hidden = false; node.style.display = ""; });
        if (query && !this.state.error) this.setState({ error: "Seznam se nepodařilo bezpečně filtrovat. Zkuste obnovit administraci." });
        return;
      }
      var count = 0;
      nodes.forEach(function (node, index) {
        var player = players[index] || {};
        var show = !query || normalize(player.name).includes(query) || normalize(player.number).includes(query);
        node.hidden = !show;
        node.style.display = show ? "" : "none";
        if (show) count++;
      });
      if (this.status) this.status.textContent = query ? "Nalezeno hráčů: " + count : "";
    },
    changeQuery: function (event) { this.setState({ query: event.target.value, error: "" }); },
    changeCategory: function (event) {
      var name = event.target.value;
      var target = document.querySelector('[data-roster-category="' + name + '"]');
      if (target && target.getClientRects().length) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else this.setState({ error: "Nejprve rozbalte sekci Mládež." });
    },
    render: function () {
      var self = this;
      var name = this.props.field.get("name");
      return window.h("div", { "data-roster-category": name },
        window.h("label", null, "Přejít na kategorii",
          window.h("select", { value: name, onChange: this.changeCategory },
            categories.map(function (item) { return window.h("option", { key: item[0], value: item[0] }, item[1]); }))),
        window.h("label", null, "Hledat hráče podle jména nebo čísla",
          window.h("input", { type: "search", value: this.state.query, onChange: this.changeQuery })),
        window.h("p", { role: "status", ref: function (node) { self.status = node; } }),
        this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null,
        window.h("div", { ref: function (node) { self.root = node; } }, window.h(listWidget.control, this.props))
      );
    }
  });
  window.CMS.registerWidget("roster-list", RosterList, listWidget.preview, listWidget.schema);
})();
