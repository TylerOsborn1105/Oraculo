// Country-aware legal copy for Doña Lupe static pages. Missing geo keeps the Mexico text already in the HTML.
(function () {
  function apply(us) {
    if (!us) return;
    document.documentElement.lang = 'es-US';
    document.querySelectorAll('[data-us]').forEach(function (el) {
      var html = el.getAttribute('data-us');
      if (html != null) el.innerHTML = html;
    });
    document.querySelectorAll('[data-us-hide]').forEach(function (el) {
      el.setAttribute('hidden', '');
    });
    document.querySelectorAll('[data-us-show]').forEach(function (el) {
      el.removeAttribute('hidden');
    });
  }
  var host = location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    var q = new URLSearchParams(location.search).get('geo');
    if (q && q.toUpperCase() === 'US') {
      apply(true);
      return;
    }
  }
  fetch('/api/geo', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : { country: null }; })
    .then(function (j) { apply(j && j.country === 'US'); })
    .catch(function () { /* Mexico copy stays */ });
})();
