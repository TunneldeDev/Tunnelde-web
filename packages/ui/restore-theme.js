(() => {
  const key = 'tunnelde-theme';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: light)');
  const shared =
    location.protocol === 'https:' &&
    ['tunnelde.dev', 'docs.tunnelde.dev', 'plugins.tunnelde.dev'].includes(location.hostname);
  const valid = (value) => ['dark', 'light', 'system'].includes(value);
  function read() {
    if (shared) {
      try {
        const choice = /(?:^|; )__Secure-td-theme=(dark|light|system)(?:;|$)/.exec(document.cookie);
        if (choice) return choice[1];
      } catch {}
    }
    try {
      const choice = localStorage.getItem(key);
      if (valid(choice)) return choice;
    } catch {}
    return root.dataset.mode || 'dark';
  }
  let restoreTransitions;
  function apply(mode) {
    const light = mode === 'light' || (mode === 'system' && system.matches);
    const theme = light ? 'light' : 'dark';
    if (document.body && root.dataset.theme !== theme) {
      // Let the new colors paint together, including on rapid or system-driven changes.
      // A second frame avoids forcing layout in the click handler.
      root.setAttribute('data-switching-theme', '');
      cancelAnimationFrame(restoreTransitions);
      restoreTransitions = requestAnimationFrame(() => {
        restoreTransitions = requestAnimationFrame(() => root.removeAttribute('data-switching-theme'));
      });
    }
    root.dataset.mode = mode;
    root.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', light ? '#ffffff' : '#0d1117');
    for (const button of document.querySelectorAll('[data-theme-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === mode));
    }
  }
  // Run before the first paint, then mark the active option once it exists.
  apply(read());
  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.mode);
    for (const button of document.querySelectorAll('[data-theme-choice]')) {
      button.addEventListener('click', () => {
        const choice = button.dataset.themeChoice;
        if (!valid(choice)) return;
        apply(choice);
        if (shared) {
          try {
            document.cookie =
              '__Secure-td-theme=' +
              choice +
              '; Domain=tunnelde.dev; Path=/; Max-Age=31536000; SameSite=Lax; Secure';
          } catch {}
        }
        try {
          localStorage.setItem(key, choice);
        } catch {}
      });
    }
  });
  system.addEventListener('change', () => {
    if (root.dataset.mode === 'system') apply('system');
  });
  for (const event of ['pageshow', 'focus', 'storage']) {
    window.addEventListener(event, () => apply(read()));
  }
})();
