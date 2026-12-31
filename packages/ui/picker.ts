// Keep the native disclosure usable with Tab, touch, and without JavaScript.
export function initPickers() {
  for (const picker of document.querySelectorAll<HTMLDetailsElement>('.td-picker')) {
    const trigger = picker.querySelector('summary')!;
    const items = [...picker.querySelectorAll<HTMLElement>('button, a[href]')];
    function dismiss() {
      picker.open = false;
      trigger.focus({ preventScroll: true });
    }
    const outside = (event: Event) => {
      if (picker.open && event.target instanceof Node && !picker.contains(event.target)) {
        picker.open = false;
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    picker.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('button')) dismiss();
    });
    picker.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && picker.open) {
        event.preventDefault();
        dismiss();
        return;
      }
      const previous = event.key === 'ArrowUp';
      const next = event.key === 'ArrowDown';
      if (!(previous || next || (picker.open && ['Home', 'End'].includes(event.key)))) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      picker.open = true;
      const last = items.length - 1;
      const target =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? last
            : previous
              ? index <= 0
                ? last
                : index - 1
              : index === last
                ? 0
                : index + 1;
      items[target]?.focus();
    });
  }
}
