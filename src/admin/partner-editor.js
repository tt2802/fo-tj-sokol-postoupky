(function () {
  if (!window.CMS || !window.createClass || !window.h) return;
  var stringWidget = window.CMS.getWidget("string");
  if (!stringWidget || !stringWidget.control) throw new Error("Editor partnerů vyžaduje textový widget Decapu.");

  var PartnerUrl = window.createClass({
    getInitialState: function () { return { error: "" }; },
    checkLink: function () {
      var value = String(this.props.value || "").trim();
      var url;
      try {
        url = new URL(value);
        if (!/^https?:$/.test(url.protocol) || !url.hostname || /\s/.test(value) || url.username || url.password) {
          throw new Error("Neplatná adresa.");
        }
      } catch (error) {
        this.setState({ error: "Zadejte úplnou adresu http:// nebo https:// bez mezer a přihlašovacích údajů." });
        return;
      }
      this.setState({ error: "" });
      window.open(url.href, "_blank", "noopener,noreferrer");
    },
    render: function () {
      return window.h("div", null,
        window.h(stringWidget.control, this.props),
        window.h("button", { type: "button", onClick: this.checkLink, disabled: !this.props.value },
          "Otevřít a zkontrolovat odkaz"),
        this.state.error ? window.h("p", { role: "alert" }, this.state.error) : null
      );
    }
  });
  window.CMS.registerWidget("partner-url", PartnerUrl, stringWidget.preview, stringWidget.schema);
})();
