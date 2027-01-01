const dialog = document.querySelector<HTMLDialogElement>('#film')!;
const player = dialog.querySelector('video')!;
const subtitles = dialog.querySelector<HTMLSelectElement>('#film-subtitles')!;
const chapters = [...dialog.querySelectorAll<HTMLButtonElement>('[data-seek]')];
const list = dialog.querySelector<HTMLElement>('.film-chapters')!;
const formats = [...dialog.querySelectorAll<HTMLButtonElement>('[data-shape]')];
const error = dialog.querySelector<HTMLElement>('#film-error')!;
let position = 0;
let shape = '';
let formatChosen = false;
let currentChapter = -1;
let autoplay = true;
let invoker: HTMLElement | null = null;
const language = dialog.dataset.lang;
subtitles.value =
  language === 'zh-cn'
    ? 'off'
    : language === 'en-us'
      ? 'en'
      : ([...subtitles.options].find((option) => option.value.toLowerCase() === language)?.value ??
        'en');

function applyCaptions() {
  for (const track of Array.from(player.textTracks)) {
    track.mode = track.language === subtitles.value ? 'showing' : 'disabled';
  }
}
function play() {
  // Browsers may decline autoplay after a source switch. Native controls stay available.
  if (dialog.open) void player.play().catch(() => {});
}
function loadFilm(next: string, time: number, resume: boolean) {
  position = time;
  autoplay = resume;
  shape = next;
  error.hidden = true;
  dialog.dataset.aspect = next;
  for (const button of formats)
    button.setAttribute('aria-pressed', String(button.dataset.shape === next));
  player.poster = next === 'wide' ? '/media/poster.webp' : '/media/portrait.webp';
  player.src = next === 'wide' ? '/media/encore-wide.mp4' : '/media/encore-tall.mp4';
  player.load();
  if (resume) play();
}
function jump(time: number) {
  position = time;
  autoplay = true;
  if (player.readyState >= 1) player.currentTime = time;
  play();
}
function followChapter() {
  if (
    !dialog.open ||
    currentChapter < 0 ||
    list.matches(':hover') ||
    list.querySelector(':focus-visible')
  )
    return;
  const button = chapters[currentChapter];
  if (
    button.offsetTop < list.scrollTop ||
    button.offsetTop + button.offsetHeight > list.scrollTop + list.clientHeight
  ) {
    list.scrollTop = Math.max(0, button.offsetTop - list.clientHeight / 3);
  }
}
function updateChapter() {
  const next = chapters.findLastIndex((button) => Number(button.dataset.seek) <= player.currentTime);
  if (next < 0 || !Number.isFinite(player.duration)) return;
  const button = chapters[next];
  const start = Number(button.dataset.seek);
  const end = Number(chapters[next + 1]?.dataset.seek ?? player.duration);
  button.style.setProperty(
    '--elapsed',
    String(Math.min(1, (player.currentTime - start) / Math.max(0.01, end - start))),
  );
  if (next === currentChapter) return;
  chapters[currentChapter]?.removeAttribute('aria-current');
  currentChapter = next;
  button.setAttribute('aria-current', 'true');
  followChapter();
}
new ResizeObserver(followChapter).observe(list);
list.addEventListener('pointerleave', followChapter);
list.addEventListener('focusout', () => requestAnimationFrame(followChapter));
player.addEventListener('loadedmetadata', () => {
  if (!dialog.open) return;
  player.currentTime = Math.min(position, player.duration);
  applyCaptions();
  followChapter();
  if (autoplay) play();
  updateChapter();
});
player.addEventListener('error', () => {
  if (dialog.open && player.hasAttribute('src')) error.hidden = false;
});
player.addEventListener('timeupdate', updateChapter);
player.addEventListener('ended', () => {
  position = 0;
});
subtitles.addEventListener('change', applyCaptions);
player.textTracks.addEventListener('change', () => {
  if (player.readyState >= 1)
    subtitles.value =
      Array.from(player.textTracks).find((t) => t.mode === 'showing')?.language ?? 'off';
});
chapters.forEach((button) => button.addEventListener('click', () => jump(Number(button.dataset.seek))));
formats.forEach((button) =>
  button.addEventListener('click', () => {
    const next = button.dataset.shape!;
    formatChosen = true;
    if (next === shape) return;
    loadFilm(next, player.readyState >= 1 ? player.currentTime : position, !player.paused);
  }),
);
document.querySelectorAll<HTMLElement>('[data-film]').forEach((button) => {
  button.addEventListener('click', (event) => {
    if (button instanceof HTMLAnchorElement) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
    }
    invoker = button;
    const time = button.dataset.film ? Number(button.dataset.film) : position;
    dialog.showModal();
    document.documentElement.classList.add('td-playing');
    const automatic = matchMedia('(max-width: 600px) and (orientation: portrait)').matches
      ? 'tall'
      : 'wide';
    const next = formatChosen ? shape : automatic;
    if (!player.hasAttribute('src') || player.error || next !== shape) loadFilm(next, time, true);
    else jump(time);
  });
});
function finishClose() {
  // The native close event is queued. A later opening owns the player and focus.
  if (dialog.open || !invoker) return;
  const button = invoker;
  invoker = null;
  autoplay = false;
  if (player.ended) position = 0;
  else if (player.readyState >= 1) position = player.currentTime;
  player.pause();
  document.documentElement.classList.remove('td-playing');
  button.focus({ preventScroll: true });
}
function closeFilm() {
  dialog.close();
  finishClose();
}
dialog.querySelector('#film-exit')!.addEventListener('click', closeFilm);
dialog.querySelector('#film-retry')!.addEventListener('click', () => loadFilm(shape, position, true));
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) closeFilm();
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeFilm();
});
dialog.addEventListener('close', finishClose);
player.addEventListener('play', () => {
  if (!dialog.open) player.pause();
});
export {};
