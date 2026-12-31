import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../film-worker.mjs';

// Reproduce the length check on the Workers stream using Node's Web Streams.
globalThis.FixedLengthStream = class extends TransformStream {
  constructor(remaining) {
    super({
      transform(chunk, controller) {
        remaining -= chunk.byteLength;
        controller.enqueue(chunk);
      },
      flush() {
        assert.equal(remaining, 0);
      },
    });
  }
};
after(() => delete globalThis.FixedLengthStream);

const file = 'https://tunnelde.dev/media/encore-wide.mp4';
const bytes = new TextEncoder().encode('0123456789');

async function serve(range, { method = 'GET', validator, status = 200, type = 'video/mp4' } = {}) {
  const headers = new Headers();
  if (range) headers.set('range', range);
  if (validator) headers.set('if-range', validator);
  const request = new Request(file, { method, headers });
  const body = new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.slice(i, i + 3));
      controller.close();
    },
  });
  const asset = new Response(method === 'HEAD' ? null : body, {
    status,
    headers: { 'content-type': type, 'x-film-length': '10', etag: '"current"' },
  });
  const pending = [];
  const response = await worker.fetch(
    request,
    { ASSETS: { fetch: () => asset } },
    {
      waitUntil: (task) => pending.push(task),
    },
  );
  const text = await response.text();
  await Promise.all(pending);
  return { text, response, asset };
}

test('film seeks return exactly the requested bytes across asset chunks', async () => {
  for (const [header, span, expected] of [
    ['bytes=0-0', '0-0', '0'],
    ['bytes=2-7', '2-7', '234567'],
    ['bytes=6-', '6-9', '6789'],
    ['bytes=-2', '8-9', '89'],
    ['bytes=8-99', '8-9', '89'],
    ['bytes=-20', '0-9', '0123456789'],
    ['bytes=0-', '0-9', '0123456789'],
  ]) {
    const { text, response } = await serve(header, { validator: '"current"' });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), 'bytes ' + span + '/10');
    assert.equal(response.headers.get('content-length'), String(expected.length));
    assert.equal(response.headers.get('accept-ranges'), 'bytes');
    assert.equal(response.headers.get('etag'), '"current"');
    assert.equal(response.headers.has('x-film-length'), false);
    assert.equal(text, expected);
  }
});

test('unsatisfiable requests advertise the size without sending film bytes', async () => {
  for (const header of ['bytes=10-', 'bytes=8-3', 'bytes=-0']) {
    const { text, response } = await serve(header);
    assert.equal(response.status, 416);
    assert.equal(response.headers.get('content-range'), 'bytes */10');
    assert.equal(text, '');
  }
});

test('nonmatching If-Range and unsupported ranges fall back to the full representation', async () => {
  for (const [header, validator] of [
    [null],
    ['bytes=1-2', '"previous"'],
    ['bytes=1-2', 'W/"current"'],
    ['bytes=1-2,4-5'],
    ['bytes=-'],
    ['items=1-2'],
  ]) {
    const { text, response } = await serve(header, { validator });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-range'), null);
    assert.equal(text, '0123456789');
  }
});

test('HEAD exposes size and other assets, errors and native partial responses pass through', async () => {
  const { text, response } = await serve('bytes=0-3', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-length'), '10');
  assert.equal(text, '');
  for (const options of [{ type: 'text/html' }, { status: 404 }, { status: 206 }]) {
    const result = await serve('bytes=0-3', options);
    assert.equal(result.response, result.asset);
  }
});
