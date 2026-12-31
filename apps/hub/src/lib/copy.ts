document.querySelectorAll<HTMLButtonElement>('[data-hub-copy]').forEach((button) => {
  const status = button.closest('[data-copy-group]')?.querySelector<HTMLElement>('[data-copy-status]');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.hubCopy ?? '');
      if (status) status.textContent = button.dataset.copied ?? '';
    } catch {
      if (status) status.textContent = button.dataset.copyFailed ?? '';
    }
  });
});
