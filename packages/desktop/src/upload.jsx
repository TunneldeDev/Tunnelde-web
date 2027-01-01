import { useSyncExternalStore } from 'react';
import { TransferTask } from '@/features/sftp/transfers/TransferTask';
import { domainEvents } from '@/lib/events/domain';
import { api } from '@/lib/api/ipc';
import { listing, filePath } from './data.mjs';

let amount = -1;
const changes = new Set();
const subscribe = (callback) => {
  changes.add(callback);
  return () => changes.delete(callback);
};
const read = () => amount;

// Use the live desktop row as the drag image, keeping the original file
// present locally. The remote listing changes through the normal file event.
let drag;
function moveFile(value) {
  const t = (value - 0.15) / 0.36;
  if (t < 0 || t > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drag?.image.remove();
    drag = null;
    return;
  }
  if (!drag) {
    const from = document.querySelector('.sftp-row[data-path="' + filePath('atlas.zip', false) + '"]');
    const to = document.querySelector('.sftp-row[data-path="' + filePath('deploy.sh') + '"]');
    if (!from || !to || !from.offsetWidth) return;
    const image = from.cloneNode(true);
    for (const attr of ['id', 'role', 'data-path']) image.removeAttribute(attr);
    image.classList.add('file-in-flight');
    image.setAttribute('aria-hidden', 'true');
    const start = from.getBoundingClientRect();
    const end = to.getBoundingClientRect();
    drag = { start, end, image };
    document.body.append(image);
  }
  const { start, end, image } = drag;
  const arc = Math.sin(t * Math.PI);
  const x = start.x + (end.x - start.x) * t;
  const y = start.y + (end.y - start.y) * t - arc * Math.min(56, innerHeight * 0.09);
  image.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + (1 + arc * 0.1) + ')';
  image.style.opacity = String(Math.min(1, arc * 3));
}

export function upload(value) {
  moveFile(value);
  const next = value < 0.48 ? -1 : Math.min(1, (value - 0.48) / 0.44);
  if (amount === next) return;
  const complete = next === 1;
  if (complete !== (amount === 1)) {
    api.sftpList = async () => listing(true, complete);
    domainEvents.filesChanged({ source: { kind: 'remote', sessionId: 'atlas' }, origin: 'preview' });
  }
  amount = next;
  changes.forEach((notify) => notify());
}

export function Upload() {
  const progress = useSyncExternalStore(subscribe, read);
  if (progress < 0) return null;
  const total = 2 ** 28;
  const item = {
    id: 'atlas',
    direction: 'transfer',
    name: 'atlas.zip',
    total,
    transferred: Math.round(total * progress),
    fromPath: filePath('atlas.zip', false),
    toPath: filePath('atlas.zip'),
    status: progress === 1 ? 'done' : 'running',
    updatedAt: 12000,
    error: null,
  };
  return (
    <div className="upload">
      <TransferTask item={item} now={12000} onResume={() => {}} />
    </div>
  );
}
