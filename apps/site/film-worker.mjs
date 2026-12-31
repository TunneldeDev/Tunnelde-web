// Static Assets can return the entire MP4 for a Range request. Handle the single
// byte ranges used by media players and leave other representations untouched.
function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return { first, last };
}

// Copy only the requested window, respecting backpressure. Leaving the loop
// cancels the remainder of the asset, including when the player disconnects.
async function copyRange(body, writer, first, last) {
  let offset = 0;
  try {
    for await (const chunk of body) {
      const next = offset + chunk.byteLength;
      if (next > first) {
        await writer.write(chunk.subarray(Math.max(0, first - offset), last + 1 - offset));
      }
      if (next > last) break;
      offset = next;
    }
    await writer.close();
  } catch (error) {
    await writer.abort(error);
  }
}

export default {
  async fetch(request, env, ctx) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 200 || asset.headers.get('content-type') !== 'video/mp4') return asset;
    const size = Number(asset.headers.get('content-length') ?? asset.headers.get('x-film-length'));
    if (!Number.isSafeInteger(size) || size <= 0 || asset.headers.has('content-encoding')) return asset;

    const headers = new Headers(asset.headers);
    headers.delete('x-film-length');
    headers.set('content-length', String(size));
    headers.set('accept-ranges', 'bytes');
    const range = byteRange(request.headers.get('range'), size);
    const validator = request.headers.get('if-range');
    const changed = validator && (validator.startsWith('W/') || validator !== headers.get('etag'));
    if (request.method !== 'GET' || !range || changed) {
      return new Response(asset.body, { headers });
    }

    const { first, last } = range;
    if (first > last) {
      await asset.body.cancel();
      headers.set('content-range', 'bytes */' + size);
      headers.set('content-length', '0');
      return new Response(null, { status: 416, headers });
    }

    const length = last - first + 1;
    headers.set('content-range', `bytes ${first}-${last}/${size}`);
    headers.set('content-length', String(length));
    // The common "bytes=0-" request can stream directly from the binding.
    if (length === size) return new Response(asset.body, { status: 206, headers });
    const { readable, writable } = new FixedLengthStream(length);
    ctx.waitUntil(copyRange(asset.body, writable.getWriter(), first, last));
    return new Response(readable, { status: 206, headers });
  },
};
