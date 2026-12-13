(function () {
  var filters = document.querySelector("[data-content-filters]");
  if (!filters) return;
  var team = filters.querySelector("[data-filter-team]");
  var type = filters.querySelector("[data-filter-type]");
  var empty = filters.querySelector("[data-filter-empty]");
  var items = document.querySelectorAll("[data-filter-item]");

  function update() {
    var visible = 0;
    items.forEach(function (item) {
      var show = (!team.value || item.dataset.team === team.value) &&
        (!type.value || item.dataset.type === type.value);
      item.hidden = !show;
      if (show) visible++;
    });
    empty.hidden = visible > 0;
  }
  team.addEventListener("change", update);
  type.addEventListener("change", update);
  filters.hidden = false;
  update();
})();
