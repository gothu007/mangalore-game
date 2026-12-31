// Every download goes through one queue: at most LANES at once, the nearest first. A request that falls silent is stopped and asked again, so nothing can hang for ever.
import * as THREE from '../vendor/three.module.js';
import { unpack } from './unpack.mjs';

const STRIP = 262144, LANES = 6, QUIET = 15000, WAITS = [800, 2500], sleep = ms => new Promise(done => setTimeout(done, ms)); // QUIET: ms without a single byte; WAITS: the pauses before the second and third try
// The place that is loaded first, and what the loading page shows: bytes so far and the time of the last one.
export const net = { focus: { x: 0, z: 0 }, bytes: 0, moved: 0, running: 0, waiting: [], failed: [] };

function next() {
  net.waiting = net.waiting.filter(j => !j.wanted || j.wanted() || void j.fail(new Error('not needed any more')));
  while (net.running < LANES && net.waiting.length) { let best = 0, low = Infinity; net.waiting.forEach((j, i) => { const r = j.rank(); if (r < low) { low = r; best = i; } }); const [job] = net.waiting.splice(best, 1); net.running++; run(job); }
}
async function run(job) {
  let silent = 0; const stop = new AbortController(), timer = setInterval(() => { if (++silent >= QUIET / 1000) stop.abort(new Error('no bytes for ' + QUIET / 1000 + ' s')); }, 1000); // counts ticks, so a long step of the game itself is no silence
  let error = null, value; try {
    const res = await fetch(job.url, { signal: stop.signal, headers: job.range ? { Range: `bytes=${job.range[0]}-${job.range[1] - 1}` } : undefined }); if (res.status === 416) throw Object.assign(new Error('no such part of the file'), { final: true, noParts: true }); if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { final: res.status === 404 || res.status === 410 });
    // GitHub Pages packs files on the way for those who allow it, and then counts the bytes of the packed form. Browsers do not allow it when they ask for a part; one that does gets the whole file.
    if (res.status === 206 && job.size && (res.headers.get('Content-Encoding') || +(res.headers.get('Content-Range') || '').split('/')[1] !== job.size)) throw Object.assign(new Error('parts of another form of the file'), { final: true, noParts: true });
    const reader = res.body.getReader(), parts = [], whole = !job.range || res.status !== 206; let size = 0;
    for (;;) { silent = 0; const { done, value: part } = await reader.read(); if (done) break; net.bytes += part.length; net.moved = performance.now(); parts.push(part); size += part.length; }
    if (!whole && size !== job.range[1] - job.range[0]) throw new Error(`${size} bytes in place of ${job.range[1] - job.range[0]}`);
    value = new Blob(parts, { type: res.headers.get('Content-Type') || '' }); if (job.range) value.whole = whole; // the server sent all of the file although a part was asked
  } catch (e) { error = e; stop.abort(); } // else an answer that nobody reads keeps its connection
  clearInterval(timer); net.running--;
  if (!error) job.done(value); else if (error.final || job.tries >= WAITS.length) { net.failed.push(job.url); job.fail(error); } else sleep(WAITS[job.tries++]).then(() => { net.waiting.push(job); next(); });
  next();
}
// rank: a function, the smallest number goes first; without one the start is waiting for it. range: [from, to) of a file of `size` bytes. wanted: a function; a request that still waits is called off when it says no.
export const load = (url, { rank = () => -2500, range, size, wanted } = {}) => new Promise((done, fail) => { net.waiting.push({ url: String(url), rank, range, size, wanted, tries: 0, done, fail }); queueMicrotask(next); });
export const json = async (url, o) => JSON.parse(await (await load(url, o)).text());

// Two helpers beside the page unpack gzip. When they cannot start, the page does it itself.
let helpers = null; const jobs = new Map(); let turn = 0;
const helper = () => new Promise(done => { try { const w = new Worker(new URL('./unpack.mjs', import.meta.url), { type: 'module' }), no = setTimeout(() => done(null), 8000); w.onerror = () => { done(null); for (const [id, q] of jobs) if (q.w === w) { jobs.delete(id); unpack(q.blob, q.grid).then(q.done, q.fail); } }; w.onmessage = e => { if (e.data.ready) { clearTimeout(no); return done(w); } const { id, data, error } = e.data, q = jobs.get(id); jobs.delete(id); error ? q?.fail(new Error(error)) : q?.done(data); }; } catch { done(null); } });
export async function unzip(blob, grid) { const all = (await (helpers ||= Promise.all([helper(), helper()]))).filter(Boolean); if (!all.length) return unpack(blob, grid); const id = ++turn, w = all[id % all.length]; return new Promise((done, fail) => { jobs.set(id, { w, blob, grid, done, fail }); w.postMessage({ id, blob, grid }); }); }

// Makes files of drawn pictures (canvases), so that they can be sent again later without reading them back, which stops the game for a tenth of a second. For the loading page: it waits for the reading only.
// The packing goes on beside the game. Gives a Map of canvas and Blob that fills up; it stays empty where the browser cannot do it.
export async function filed(canvases) {
  const files = new Map(); if (!canvases.length) return files; const w = await helper(); if (!w) return files; let left = canvases.length; const end = () => { if (!--left) w.terminate(); }; w.onmessage = e => { if (e.data.data) files.set(canvases[e.data.id], e.data.data); end(); };
  for (const [id, c] of canvases.entries()) try { const picture = await createImageBitmap(c, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); w.postMessage({ id, picture }, [picture]); } catch { end(); } return files;
}

// What stands in for a picture that has not come: a plain colour. 'clear' is for leaves and cut-out shapes, which would else show as solid cards.
const plains = new Map(), known = new Map(), PLAIN = { stone: [154, 151, 143, 255], ground: [139, 131, 115, 255], tar: [92, 93, 93, 255], tile: [140, 92, 72, 255], relief: [128, 128, 255, 255], clear: [150, 150, 140, 0] };
function plain(name) { if (!plains.has(name)) { const c = document.createElement('canvas'); c.width = c.height = 2; const q = c.getContext('2d'), d = q.createImageData(2, 2); for (let i = 0; i < 4; i++) d.data.set(PLAIN[name], i * 4); q.putImageData(d, 0, 0); plains.set(name, new THREE.Source(c)); } return plains.get(name); }
// Gives an <img> that is ready to draw. When it cannot be had: a small plain canvas if a colour is named, else null.
export async function image(url, { plain: name, ...o } = {}) {
  const none = () => name ? plain(name).data : null, src = await load(url, o).then(b => URL.createObjectURL(b), e => { console.warn('missing picture', String(url), String(e)); return null; }); if (!src) return none();
  const img = new Image(); img.src = src; try { await img.decode(); return img; } catch { console.warn('unreadable picture', String(url)); return none(); } finally { URL.revokeObjectURL(src); }
}

// Does the server send parts of a file? Asked once. GitHub Pages does, the small Python test server does not.
// A browser that asks for a part also asks the server not to compress it on the way, so the bytes counted are those of the file.
let ranges = null; const inParts = url => ranges ||= (async () => { const stop = new AbortController(), t = setTimeout(() => stop.abort(), 5000); try { const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: stop.signal }); return r.status === 206; } catch { return true; } finally { clearTimeout(t); stop.abort(); } })();
// One large file of gzip chunks (tools/bake-krr/pack.mjs), of which only those in use are in memory. chunks: [first byte, packed bytes, unpacked bytes].
// raw[k] is the unpacked chunk or null. ask(k, rank, wanted) fetches it, drop(k) forgets it.
export function chunkFile(url, chunks) {
  const raw = chunks.map(() => null), asked = chunks.map(() => null), rest = chunks.map(() => 0); let whole = null, bytes = 0; const total = chunks.length ? chunks.at(-1)[0] + chunks.at(-1)[1] : 0;
  // The way for a server that only sends whole files. The browser may keep a Blob on the disk.
  const all = () => whole ||= load(url, { rank: () => -900 }).catch(e => { whole = null; throw e; });
  return {
    raw, get bytes() { return bytes; }, get asked() { return asked.some(Boolean); },
    ask(k, rank, wanted) {
      if (raw[k] || asked[k] || performance.now() < rest[k]) return asked[k]; const [from, packed, size] = chunks[k];
      return asked[k] = (async () => {
        const got = !whole && await inParts(url) ? await load(url, { rank, wanted, range: [from, from + packed], size: total }).catch(e => { if (!e.noParts) throw e; ranges = Promise.resolve(false); return all(); }) : await all(); if (got.whole) whole ||= Promise.resolve(got);
        const data = await unzip(got.whole === false ? got : got.slice(from, from + packed)); if (data.byteLength !== size) throw new Error('a chunk has the wrong size'); if (wanted && !wanted()) return; raw[k] = data; bytes += size;
      })().catch(e => { if (wanted && !wanted()) return; console.warn('a part of the map did not come', String(url), k, String(e)); rest[k] = performance.now() + 5000; }).finally(() => { asked[k] = null; });
    },
    drop(k) { if (raw[k]) { bytes -= raw[k].byteLength; raw[k] = null; } },
  };
}

// A texture that is plain until its picture has come. Changing it costs time, so the new pictures wait in a line that swaps.run() works off bit by bit: so many bytes at a time, and at least one picture.
// A step in the line is a function that does its work and gives the bytes it sent. When it gives a function as `more`, that is the next step.
const line = []; export const swaps = { bytes: 0, renderer: null, get left() { return line.length; }, run(most = Infinity) { while (most > 0 && line.length) { const [n = 1e6, more] = [].concat(line[0]() ?? 1e6); if (more) line[0] = more; else line.shift(); most -= n; } } };
function texture(name, { srgb, repeat, scale, sharp }) { const t = new THREE.Texture(); t.source = plain(name); t.anisotropy = sharp; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (scale) t.repeat.set(...scale); t.needsUpdate = true; return t; }
export function picture(url, { plain: name = 'stone', srgb = true, repeat = false, scale = null, sharp = 8, rank } = {}) {
  const href = String(url), key = [href, srgb, repeat, scale].join('|'); if (known.has(key)) return known.get(key);
  const t = texture(name, { srgb, repeat, scale, sharp }); known.set(key, t);
  t.userData.came = image(href, { rank }).then(img => new Promise(done => { const end = () => { t.userData.settled = true; done(t); }; if (!img) return end(); line.push(() => { t.dispose(); t.source = new THREE.Source(img); t.needsUpdate = true; end(); }); }));
  return t;
}
// The same for a picture that comes only while somebody needs it. userData.use() asks for it, userData.free() gives it back; after the last free() the texture is plain again and its memory is returned.
// The browser decodes it beside the page, and once it is on the graphics card nothing of it stays in main memory. userData.size: its bytes there. settled: nothing more is to come.
// small: how many dots wide it is at first; full(true) then asks for all of it and full(false) goes back. What is shown stays until the other has come.
export function lazyPicture(url, { plain: name = 'stone', srgb = true, repeat = false, scale = null, sharp = 8, rank, small = 0 } = {}) {
  const href = String(url), key = ['lazy', href, srgb, repeat, scale].join('|'); if (known.has(key)) return known.get(key);
  const t = texture(name, { srgb, repeat, scale, sharp }), u = t.userData; let users = 0, trip = 0, all = !small, again; known.set(key, t); Object.assign(u, { lazy: true, size: 0, settled: false });
  const fetchIt = async mine => {
    const off = () => mine !== trip, form = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let img; try {
      img = await createImageBitmap(await load(href, { rank, wanted: () => !off() }), { ...(all ? null : { resizeWidth: small, resizeHeight: small, resizeQuality: 'medium' }), ...form, imageOrientation: 'flipY' }); // turned over here, as WebGL does not do it for this kind of picture
      const { width: w, height: h } = img, dots = w * h, rows = Math.max(16, Math.floor(STRIP / w)), strips = dots > STRIP * 1.5 ? await Promise.all(Array.from({ length: Math.ceil(h / rows) }, (_, i) => createImageBitmap(img, 0, i * rows, w, Math.min(rows, h - i * rows), form))) : null;
      const shut = () => { img.close(); strips?.forEach(q => q.close()); }, done = source => { t.dispose(); t.source = source; t.version++; swaps.bytes += (dots * 5.33 | 0) - u.size; u.size = dots * 5.33 | 0; u.settled = true; };
      if (off()) return shut(); const R = swaps.renderer;
      line.push(() => {
        if (off()) { shut(); return 0; } const source = new THREE.Source(img); source.needsUpdate = true;
        if (!strips) { done(source); if (R) { R.initTexture(t); source.data = { width: w, height: h }; shut(); } return dots * 4; }
        // A large one goes in strips, into a texture that nobody sees until it is whole. Then t shares its source, and with it the memory on the graphics card.
        source.data = { width: w, height: h }; source.dataReady = false; const next = new THREE.Texture(); next.copy(t); next.userData = {}; next.source = source; next.version = 1; R.initTexture(next); const gl = R.getContext(); let i = 0;
        const step = () => {
          if (off()) { next.dispose(); shut(); return 0; } R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(next).__webglTexture); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i * rows, gl.RGBA, gl.UNSIGNED_BYTE, strips[i]);
          if (++i < strips.length) return [w * rows * 4, step]; gl.generateMipmap(gl.TEXTURE_2D); done(source); R.initTexture(t); next.dispose(); shut(); return w * rows * 4;
        }; return [0, step];
      });
    } catch (e) { img?.close(); if (off()) return; console.warn('missing picture', href, String(e)); u.settled = true; again = setTimeout(() => { if (!off()) fetchIt(mine); }, 30000); }
  };
  u.use = () => { if (!users++) fetchIt(++trip); };
  u.full = on => { if (!small || on === all) return; all = on; if (users) { clearTimeout(again); fetchIt(++trip); } };
  u.free = () => { if (--users) return; trip++; all = !small; clearTimeout(again); u.settled = false; if (u.size) { swaps.bytes -= u.size; u.size = 0; t.dispose(); t.source = plain(name); t.version++; } };
  return t;
}
