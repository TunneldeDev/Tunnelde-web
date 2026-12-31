import { emptyState, matchesSearch, parseSearch, readSearch, writeSearch, type SearchEntry, type SearchState } from './search';

const catalog = document.querySelector<HTMLElement>('[data-hub-catalog]');
if (catalog) enableSearch(catalog);

function enableSearch(catalog: HTMLElement) {
  const form = catalog.querySelector<HTMLFormElement>('form')!;
  const search = form.querySelector<HTMLInputElement>('input[name=q]')!;
  const tag = form.querySelector<HTMLSelectElement>('select[name=tag]')!;
  const runtime = form.querySelector<HTMLSelectElement>('select[name=runtime]')!;
  const count = catalog.querySelector<HTMLElement>('.result-count')!;
  const blank = catalog.querySelector<HTMLElement>('[data-empty]')!;
  const clearQuery = form.querySelector<HTMLButtonElement>('[data-clear-query]')!;
  const shortcut = form.querySelector<HTMLElement>('[data-shortcut]')!;
  const compact = matchMedia('(max-width: 760px)');
  const toggle = form.querySelector<HTMLButtonElement>('.filter-toggle')!;
  const badge = toggle.querySelector<HTMLElement>('[data-filter-count]')!;
  const filters = form.querySelector<HTMLElement>('#plugin-filters')!;
  const resetButtons = [...catalog.querySelectorAll<HTMLButtonElement>('[data-reset-filters]')];
  const categoryLinks = [...catalog.querySelectorAll<HTMLAnchorElement>('[data-category]')];
  const examples = [...catalog.querySelectorAll<HTMLAnchorElement>('[data-search-example]')];
  const results = [...catalog.querySelectorAll<HTMLElement>('[data-search-entry]')].map((element) => ({
    element, entry: JSON.parse(element.dataset.searchEntry ?? '{}') as SearchEntry,
  }));
  const choices = {
    category: categoryLinks.map((link) => link.dataset.category ?? ''),
    tag: [...tag.options].map((option) => option.value),
    runtime: [...runtime.options].map((option) => option.value),
  };
  const currentParams = () => new URLSearchParams(window.location.search);
  let state = readSearch(currentParams(), choices);
  let editing = false;

  function showFilters(open: boolean) {
    toggle.hidden = !compact.matches;
    filters.hidden = compact.matches && !open;
    toggle.setAttribute('aria-expanded', String(!filters.hidden));
  }

  showFilters(false);
  compact.addEventListener('change', () => {
    const focused = document.activeElement;
    showFilters(filters.contains(focused));
    if (toggle.hidden && focused === toggle) search.focus({ preventScroll: true });
  });
  toggle.addEventListener('click', () => showFilters(filters.hasAttribute('hidden')));

  function draw() {
    const tokens = parseSearch(state.q);
    let visible = 0;
    for (const { element, entry } of results) {
      const match = matchesSearch(entry, state, tokens);
      element.hidden = !match;
      if (match) visible++;
    }
    const template = visible === 1 ? catalog.dataset.singular : catalog.dataset.count;
    const label = template?.replace('{count}', String(visible)) ?? String(visible);
    if (count.textContent !== label) count.textContent = label;
    blank.hidden = visible > 0;
    clearQuery.hidden = state.q.length === 0;
    shortcut.hidden = !clearQuery.hidden;
    resetButtons[0].hidden = !Object.values(state).some(Boolean);
    const activeFilters = [state.category, state.tag, state.runtime].filter(Boolean).length;
    badge.hidden = activeFilters === 0;
    badge.textContent = String(activeFilters);
    if (search.value !== state.q) search.value = state.q;
    tag.value = state.tag;
    runtime.value = state.runtime;
    for (const example of examples) {
      if (!state.category && !state.tag && !state.runtime && state.q === example.dataset.searchExample)
        example.setAttribute('aria-current', 'true');
      else example.removeAttribute('aria-current');
    }
    for (const link of categoryLinks) {
      const category = link.dataset.category ?? '';
      if (category === state.category) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
      const params = writeSearch(currentParams(), { ...state, category });
      link.search = params.toString();
    }
  }

  function update(next: SearchState, mode: 'push' | 'replace' = 'push') {
    state = next;
    const url = new URL(window.location.href);
    url.search = writeSearch(url.searchParams, state).toString();
    if (url.href !== window.location.href) {
      if (mode === 'push') history.pushState(null, '', url);
      else history.replaceState(null, '', url);
    }
    draw();
  }

  draw();
  window.addEventListener('popstate', () => {
    editing = false;
    state = readSearch(currentParams(), choices);
    draw();
  });
  search.addEventListener('input', (event) => {
    if (event instanceof InputEvent && event.isComposing) return;
    update({ ...state, q: search.value }, editing ? 'replace' : 'push');
    editing = true;
  });
  search.addEventListener('blur', () => { editing = false; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    editing = false;
    update({ ...state, q: search.value });
    if (compact.matches) {
      showFilters(false);
      search.blur();
    }
  });
  tag.addEventListener('change', () => update({ ...state, tag: tag.value }));
  runtime.addEventListener('change', () => update({ ...state, runtime: runtime.value }));
  const clearSearch = () => {
    editing = false;
    search.focus();
    update({ ...state, q: '' });
  };
  clearQuery.addEventListener('click', clearSearch);
  resetButtons.forEach((button) => button.addEventListener('click', () => {
    editing = false;
    showFilters(false);
    if (compact.matches) toggle.focus();
    else search.focus();
    update({ ...emptyState });
  }));
  catalog.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
      || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-category], a[data-hub-tag], a[data-search-example]');
    if (!link) return;
    event.preventDefault();
    const { category, hubTag, searchExample } = link.dataset;
    if (category !== undefined) update({ ...state, category });
    if (hubTag !== undefined) {
      showFilters(true);
      tag.focus();
      update({ ...state, tag: hubTag });
    }
    if (searchExample !== undefined) {
      // Match the link's standalone search even when a previous filter excludes the example.
      editing = false;
      showFilters(false);
      update({ ...emptyState, q: searchExample });
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Escape' && !toggle.hidden && !filters.hidden &&
      (filters.contains(document.activeElement) || document.activeElement === toggle)) {
      event.preventDefault();
      showFilters(false);
      toggle.focus();
      return;
    }
    if (event.key === 'Escape' && document.activeElement === search && state.q) {
      event.preventDefault();
      clearSearch();
    }
    if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey
      && event.target instanceof Element && !event.target.closest('input, textarea, select, [contenteditable]')) {
      event.preventDefault();
      search.focus();
    }
  });
}
