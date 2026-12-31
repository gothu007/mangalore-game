// Unpacks the map data. fetch.mjs runs it in workers of its own, so the game never waits for it, and on the page itself where a browser has no such workers.
// { id, picture } gives the picture back as a PNG file.
// The answer to { id, blob, grid } is { id, data } or { id, error }. grid: [corners, squares] of a ground file, whose maps of walls shrink from a byte to a bit for each square.
export async function unpack(blob, grid) {
  const data = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); if (!grid) return data;
  const [n, m] = grid, whole = n * 4 + m, two = data.byteLength > whole, bits = from => { const src = new Uint8Array(data, from, m), out = new Uint8Array(Math.ceil(m / 8)); for (let i = 0; i < m; i++) if (src[i]) out[i >> 3] |= 1 << (i & 7); return out; };
  return { drawn: new Int16Array(data.slice(0, n * 2)), felt: new Int16Array(data.slice(n * 2, n * 4)), blocked: bits(n * 4), low: two ? { felt: new Int16Array(data.slice(whole, whole + n * 2)), blocked: bits(whole + n * 2) } : null };
}
if (typeof WorkerGlobalScope === 'function' && self instanceof WorkerGlobalScope) {
  const parts = d => d instanceof ArrayBuffer ? [d] : [d.drawn, d.felt, d.blocked, d.low?.felt, d.low?.blocked].filter(Boolean).map(a => a.buffer);
  self.onmessage = async e => { const { id, blob, grid, picture } = e.data; try {
    if (picture) { const c = new OffscreenCanvas(picture.width, picture.height); c.getContext('bitmaprenderer').transferFromImageBitmap(picture); return self.postMessage({ id, data: await c.convertToBlob({ type: 'image/png' }) }); }
    const data = await unpack(blob, grid); self.postMessage({ id, data }, parts(data)); } catch (error) { self.postMessage({ id, error: String(error) }); } }; self.postMessage({ ready: true });
}
