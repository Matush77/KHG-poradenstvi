/* The site header's menu on the client's cancel page (zruseni.html). scripts/sync.py writes the header
   (partials/header.html) and the site CSS it needs into the page as a declarative shadow root, so the site CSS and the
   page's own CSS cannot touch each other. Space for the fixed header is reserved by .site-header-host (no layout shift). */
(function () {
  var host = document.querySelector('.site-header-host');
  if (!host) return;
  var root = host.shadowRoot;
  if (!root) {   // a browser without declarative shadow DOM (older than Safari 16.4, Chrome 111, Firefox 123)
    var t = host.querySelector('template');
    if (!t) return;
    root = host.attachShadow({ mode: 'open' });
    root.appendChild(t.content);
    t.remove();
  }
  wireMenu();

  // same behaviour as the site's js/script.js
  function wireMenu() {
    var toggle = root.querySelector('.nav-toggle'), menu = root.querySelector('.nav-menu');
    if (!toggle || !menu) return;
    var lines = toggle.querySelectorAll('span');
    function set(open) {
      menu.classList.toggle('active', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Zavřít navigaci' : 'Otevřít navigaci');
      lines[0].style.transform = open ? 'rotate(45deg) translate(5px, 5px)' : 'none';
      lines[1].style.opacity = open ? '0' : '1';
      lines[2].style.transform = open ? 'rotate(-45deg) translate(7px, -6px)' : 'none';
    }
    set(false);
    toggle.addEventListener('click', function () { set(!menu.classList.contains('active')); });
    menu.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
    document.addEventListener('click', function (e) { if (menu.classList.contains('active') && !e.composedPath().includes(host)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('active')) { set(false); toggle.focus(); } });
  }
})();
