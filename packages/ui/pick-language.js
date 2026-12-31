(() => {
  // Only use server-generated alternates. Neither storage nor navigator
  // values can supply a destination.
  const links = new Map(Array.from(
    document.querySelectorAll('link[rel=alternate][hreflang]'),
    (link) => [link.hreflang.toLowerCase(), link.href],
  ));
  let selected;
  try {
    selected = /(?:^|; )__Secure-td-language=([a-z]{2}-[a-z]{2})(?:;|$)/.exec(document.cookie)?.[1];
  } catch {}
  if (!links.has(selected)) {
    try { selected = localStorage.getItem('tunnelde-language'); } catch {}
  }
  if (!links.has(selected)) {
    for (const candidate of navigator.languages || [navigator.language]) {
      const value = candidate.toLowerCase().replaceAll('_', '-');
      if (value === 'zh' || value.startsWith('zh-')) {
        selected = /-(?:hant|tw|hk|mo)(?:-|$)/.test(value) ? 'zh-tw' : 'zh-cn';
      } else {
        selected = [...links.keys()].find((key) => key.split('-')[0] === value.split('-')[0]);
      }
      if (links.has(selected)) break;
    }
  }
  const path = links.get(selected) || links.get('en-us');
  if (path) location.replace(path + location.search + location.hash);
})();
