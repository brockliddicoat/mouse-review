/* Runs before the first paint (classic script, on purpose): applies a saved light/dark choice
   so the page never flashes the wrong theme.  Everything else lives in ES modules. */
(function () {
  try {
    var t = window.localStorage.getItem('mouse-review:theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* storage blocked: follow the system setting */ }

  // If the page's own code cannot be fetched (a dropped connection, say), say so and offer a way
  // out, instead of sitting on "Loading" for ever.
  function stuck() {
    var main = document.getElementById('main');
    var boot = main && main.querySelector('.boot');
    if (!boot || boot.getAttribute('data-stuck')) return;      // the page is up, or this was said already
    boot.setAttribute('data-stuck', '1');
    boot.setAttribute('role', 'alert');
    boot.textContent = 'The page did not finish loading. Your drafts are safe. ';
    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'link';
    again.textContent = 'Load it again';
    again.addEventListener('click', function () { window.location.reload(); });
    boot.appendChild(again);
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT' && t.getAttribute('type') === 'module') stuck();
  }, true);
  window.setTimeout(stuck, 30000);
})();
