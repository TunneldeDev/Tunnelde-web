import { samples } from '../../ui/command-samples.ts';
import { Terminal as Xterm } from 'native-xterm';

let active;
let last;
let progress = 1;
let sample;

export function sampleCommand(index, run) {
  const { command: line, result } = samples[index === 1 ? 1 : 0];
  sample = index === undefined ? '' : line + (run ? '\r\n' + result : '');
  write(1);
}

export class Terminal extends Xterm {
  // Scrolling through the page must never move keyboard focus.
  focus() {}
  open(node) {
    super.open(node);
    active = this;
    last = undefined;
    this.onResize(() => write(progress));
    write(progress);
  }
  dispose() {
    if (active === this) active = undefined;
    super.dispose();
  }
}

const prompt = '\x1b[1;32mdev@atlas\x1b[0m:\x1b[1;34m/srv/atlas\x1b[0m $ ';
export function write(value) {
  progress = value;
  if (!active) return;
  const scene = document.getElementById('root').dataset.scene;
  const compact = active.cols < 54;
  const command = compact ? 'ls -h' : 'ls -lah';
  const rows = [
    '\x1b[36mWelcome to Ubuntu 24.04 LTS\x1b[0m',
    'Last login: Tue Dec 29 14:13:08 from 192.0.2.18',
    '',
    prompt + command.slice(0, Math.floor(Math.min(1, value * 2) * command.length)),
    'total 128K',
    'drwxr-xr-x  4 dev dev 4.0K Dec 29 14:08 \x1b[1;34massets/\x1b[0m',
    'drwxr-xr-x  2 dev dev 4.0K Dec 29 11:06 \x1b[1;34mlogs/\x1b[0m',
    'drwxr-xr-x  3 dev dev 4.0K Dec 29 13:52 \x1b[1;34mpublic/\x1b[0m',
    '-rw-r--r--  1 dev dev 2.1K Dec 29 11:03 app.yml',
    '-rwxr-xr-x  1 dev dev 1.2K Dec 29 13:58 \x1b[1;32mdeploy.sh\x1b[0m',
    '-rw-r--r--  1 dev dev 8.2K Dec 29 10:11 README.md',
    '-rw-r--r--  1 dev dev 4.6K Dec 29 14:03 routes.json',
    '-rw-r--r--  1 dev dev  92K Dec 29 14:06 worker.js',
    '',
    prompt,
  ];
  if (compact) {
    rows.splice(
      0,
      rows.length,
      '\x1b[36mUbuntu 24.04 LTS\x1b[0m',
      '',
      prompt + command.slice(0, Math.floor(Math.min(1, value * 2) * command.length)),
      '',
      '\x1b[1;34massets/     logs/     public/\x1b[0m',
      'app.yml     \x1b[1;32mdeploy.sh\x1b[0m README.md',
      'routes.json worker.js',
      '',
      prompt,
    );
  }
  if (scene === 'commands') {
    rows.splice(0, rows.length, '\x1b[1;32mdev@atlas\x1b[0m $ ' + sample);
  }
  if (scene === 'studio') {
    rows.splice(
      0,
      rows.length,
      prompt + 'node worker.js',
      '\x1b[1;32m✓\x1b[0m  http://localhost:3000',
      '\x1b[1;36mGET\x1b[0m /api/health  \x1b[32m200 OK\x1b[0m  12 ms',
    );
  }
  const visible = rows.slice(0, 4 + Math.floor(Math.max(0, value * 2 - 1) * (rows.length - 4)));
  const content = visible.join('\r\n');
  if (last === content) return;
  last = content;
  active.write('\x1b[2J\x1b[H' + content);
}
