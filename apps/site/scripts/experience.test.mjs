import { langs } from '../../../packages/ui/languages.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  magneticTarget,
  wheelStep,
  between,
  approach,
  chapterProgress,
  swipeTarget,
  valueAt,
} from '../src/lib/progress.mjs';
import { releaseNotes } from '../src/lib/notes.mjs';
import { releaseSummary } from '../src/lib/translated-notes.mjs';
import { readFile } from 'node:fs/promises';

test('release summaries distinguish cumulative beta notes without guessing missing changes', () => {
  const previous = { highlights: ['ssh: one'], notes: '- **ssh:** one ([#1](https://example.org))' };
  const current = {
    ...previous,
    notes: previous.notes + '\n- **sftp:** two ([#2](https://example.org))',
  };
  assert.equal(releaseSummary(current, previous), 'sftp: two');
  assert.equal(releaseSummary(current, current), 'ssh: one');
  assert.equal(releaseSummary(current), 'ssh: one');
  assert.equal(releaseSummary({ highlights: [], notes: 'No summary' }, current), undefined);
});

test('a gentle snap never reverses user scroll or traps the first/last chapter', () => {
  for (const p of [-1, -0.1, 0, 3, 3.1, 4]) assert.equal(magneticTarget(p, 1, 3), null);
  assert.equal(magneticTarget(0.15, 1, 3), null);
  assert.equal(magneticTarget(0.83, 1, 3), 1);
  assert.equal(magneticTarget(1.15, -1, 3), 1);
  assert.equal(magneticTarget(2.87, -1, 3), null);
  assert.equal(magneticTarget(1.5, 1, 3), null);
  assert.equal(magneticTarget(0.998, 1, 3), null);
  assert.equal(magneticTarget(1.91, 0, 3), null);
  assert.equal(between(0.5, 0, 1), 0.5);
  assert.equal(between(-2, 0, 1), 0);
  assert.equal(between(1.1, 0, 1), 1);
});
test('chapter poses land on complete frames across fractional heights and frame rates', () => {
  for (const height of [667, 795, 840, 937, 1024]) {
    const distance = height * 0.68;
    for (let step = 0; step <= 3; step++) {
      assert.equal(chapterProgress(Math.round(step * distance), distance), step);
      assert.equal(chapterProgress(Math.round((step + 0.5) * distance), distance), step + 0.5);
    }
    assert.ok(Math.abs(chapterProgress(distance * 1.5, distance) - 1.5) < 1e-9);
  }
  let x = 0;
  for (let i = 0; i < 6; i++) x = approach(x, 1, 10, 70);
  assert.ok(Math.abs(x - approach(0, 1, 60, 70)) < 1e-10);
  assert.equal(approach(1.00001, 1, 8, 70), 1);
});
test('wheel damping follows the same curve at 60, 120, 144 and 240 Hz', () => {
  for (const goal of [-120, 100, 120, 360]) {
    const samples = [60, 120, 144, 240].map((hz) => {
      let position = 0;
      let velocity = 0;
      const checkpoints = [];
      for (let frame = 1; frame <= hz; frame++) {
        const last = position;
        ({ position, velocity } = wheelStep(position, goal, velocity, 1000 / hz, 900));
        assert.ok((position - last) * goal >= 0 && Math.abs(position) <= Math.abs(goal));
        if (frame % (hz / 12) === 0) checkpoints.push(position);
      }
      assert.equal(position, goal);
      assert.equal(velocity, 0);
      return checkpoints;
    });
    for (const curve of samples.slice(1))
      curve.forEach((x, i) => assert.ok(Math.abs(x - samples[0][i]) < 1, [goal, x, samples[0][i]]));
  }
});

test('workbench swipes respect vertical scrolling, taps, and both ends', () => {
  assert.equal(swipeTarget(-90, 6, 390, 0, 3), 1);
  assert.equal(swipeTarget(50, 18, 390, 1, 3), 0);
  assert.equal(swipeTarget(69, 3, 800, 1, 3), 1);
  assert.equal(swipeTarget(3, 1, 320, 1, 3), 1);
  assert.equal(swipeTarget(65, 84, 390, 1, 3), 1);
  assert.equal(swipeTarget(140, 8, 320, 0, 3), 0);
  assert.equal(swipeTarget(-190, 2, 375, 3, 3), 3);
});
test('chart samples interpolate different curves at the same cursor time', () => {
  const curve = [
    { x: 0, y: 75 },
    { x: 25, y: 5 },
    { x: 50, y: 25 },
  ];
  assert.equal(valueAt(curve, -10), 75);
  assert.equal(valueAt(curve, 12.5), 40);
  assert.equal(valueAt(curve, 40), 17);
  assert.equal(valueAt(curve, 250), 25);
});
test('release content keeps project links and removes active HTML and external links', () => {
  const html = releaseNotes(
    '**New** [PR](https://github.com/TunneldeDev/Tunnelde/pull/8)\n\n' +
      '<script>abc</script><a href="javascript:alert(1)">unsafe</a><img onerror="bad" src="x"><a href="https://other.example">test</a>',
  );
  assert.match(html, /pull\/8/);
  assert.match(html, /<strong>New<\/strong>/);
  assert.doesNotMatch(html, /script|onerror|other\.example|<img|javascript/);
});
test('release notes keep project references but never provide a second installer link', () => {
  const base = 'https://github.com/TunneldeDev/Tunnelde/';
  for (const path of [
    'pull/8#issuecomment-1234',
    'issues/9',
    'commit/abcdef0',
    'compare/v1.2.0...v1.3.0-beta.1',
    'releases/tag/v1.2.3',
  ]) {
    assert.ok(releaseNotes('[label](' + base + path + ')').includes('href="' + base + path + '"'));
  }
  for (const path of [
    'releases/download/v1.2.3/file.exe',
    'releases/latest/download/file.exe',
    'pull/8/../../releases/download/v1.2.3/file.exe',
    'issues/1/%2e%2e/%2e%2e/releases/download/v1.2.3/file.exe',
    'commit/abcdef0\\..\\..\\releases\\download\\v1.2.3\\file.exe',
    'releases/tag/v1.2.3?next=download',
  ]) {
    const html = releaseNotes('<a href="' + base + path + '">label</a> @author');
    assert.match(html, /label @author/);
    assert.doesNotMatch(html, /href=/);
  }
});
test('video variants are streamable and captions share the same cue times', async () => {
  const captions = [];
  for (const lang of langs) {
    const text = await readFile(new URL('../public/media/' + lang + '.vtt', import.meta.url), 'utf8');
    assert.ok(text.startsWith('WEBVTT'));
    captions.push(text.split(/\r?\n/).filter((line) => line.includes('-->')));
  }
  assert.ok(captions[0].length > 0);
  for (const cues of captions.slice(1)) assert.deepEqual(cues, captions[0]);
  for (const shape of ['wide', 'tall']) {
    const file = await readFile(new URL('../public/media/encore-' + shape + '.mp4', import.meta.url));
    assert.ok(file.length < 25 * 1024 * 1024 && file.length > 1024);
    assert.equal(file.toString('ascii', 4, 8), 'ftyp');
    assert.ok(file.indexOf('moov') > 0 && file.indexOf('moov') < file.indexOf('mdat'));
  }
});
