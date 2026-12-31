(() => {
  // Links and error messages are generated at build time. A preference
  // can only select one of them, never supply its own redirect target.
  const alternates = new Map(
    Array.from(document.querySelectorAll('link[rel=alternate][hreflang]'), (link) => [
      link.hreflang.toLowerCase(),
      link,
    ]),
  );
  const errorPage = !alternates.size;
  if (errorPage) {
    for (const message of document.querySelectorAll('#td-error [data-locale]')) {
      alternates.set(message.dataset.locale, message);
    }
  }

  let selected = errorPage ? location.pathname.split('/')[1]?.toLowerCase() : undefined;
  if (!alternates.has(selected)) {
    try {
      selected = /(?:^|;\s*)__Secure-td-language=([a-z]{2}-[a-z]{2})(?:;|$)/.exec(
        document.cookie,
      )?.[1];
    } catch {}
  }
  if (!alternates.has(selected)) {
    try {
      selected = localStorage.getItem('tunnelde-language');
    } catch {}
  }
  if (!alternates.has(selected)) {
    const preferences = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const candidate of preferences) {
      try {
        const { language, script, region } = new Intl.Locale(candidate.replaceAll('_', '-'));
        if (language === 'zh') {
          const traditional = script ? script === 'Hant' : ['TW', 'HK', 'MO'].includes(region);
          selected = traditional ? 'zh-tw' : 'zh-cn';
        } else {
          selected = [...alternates.keys()].find((key) => key.startsWith(language + '-'));
        }
        if (alternates.has(selected)) break;
      } catch {
        // Skip malformed browser preferences and try the next language.
      }
    }
  }
  if (!alternates.has(selected)) selected = 'en-us';
  const target = alternates.get(selected);
  if (!target) return;
  if (!errorPage) {
    location.replace(target.href + location.search + location.hash);
    return;
  }
  for (const message of alternates.values()) message.hidden = message !== target;
  document.documentElement.lang = target.lang;
  document.querySelector('nav a[hreflang="' + selected + '"]')?.setAttribute('aria-current', 'true');
})();
