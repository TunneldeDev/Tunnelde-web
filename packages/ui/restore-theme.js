try {
  if (localStorage.getItem('tunnelde-theme') === 'light') {
    document.documentElement.dataset.theme = 'light';
  }
} catch {}
