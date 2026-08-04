/**
 * Swiss Theme — Light/Dark Toggle
 * Syncs preference across pages via localStorage.
 *
 * Usage:
 *   import '@lukeslp/swiss-theme'
 *   import '@lukeslp/swiss-theme/toggle'
 *
 * Or in a <script> tag:
 *   <script src="node_modules/@lukeslp/swiss-theme/src/theme-toggle.js"></script>
 *
 * Exports: initTheme(), toggleTheme(), injectThemeToggle(containerSelector)
 */
(function () {
  const STORAGE_KEY = 'swiss-theme';

  function getPreferred() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEY, theme);
    document.querySelectorAll('.theme-toggle').forEach(function (btn) {
      btn.textContent = theme === 'dark' ? 'Light' : 'Dark';
    });
  }

  function toggle() {
    var current = document.documentElement.getAttribute('data-theme') || 'light';
    apply(current === 'dark' ? 'light' : 'dark');
  }

  function inject(containerSelector) {
    var container = document.querySelector(containerSelector);
    if (!container) return;
    var btn = document.createElement('button');
    btn.className = 'theme-toggle';
    btn.setAttribute('aria-label', 'Toggle theme');
    btn.addEventListener('click', toggle);
    container.appendChild(btn);
    var theme = document.documentElement.getAttribute('data-theme') || 'light';
    btn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  }

  // Auto-init
  apply(getPreferred());

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      var theme = document.documentElement.getAttribute('data-theme') || 'light';
      document.querySelectorAll('.theme-toggle').forEach(function (btn) {
        btn.textContent = theme === 'dark' ? 'Light' : 'Dark';
        if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', 'Toggle theme');
        btn.addEventListener('click', toggle);
      });
    });
  }

  // Exports for both module and script contexts
  if (typeof window !== 'undefined') {
    window.initTheme = function () { apply(getPreferred()); };
    window.toggleTheme = toggle;
    window.injectThemeToggle = inject;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { initTheme: function () { apply(getPreferred()); }, toggleTheme: toggle, injectThemeToggle: inject };
  }
})();
