// Every download goes through one queue: at most LANES at once, the nearest first. A request that falls silent is stopped and asked again, so nothing can hang for ever.
import * as THREE from '../vendor/three.module.js';

const LANES = 6, QUIET = 15000, WAITS = [800, 2500], SEG = 262144, sleep = ms => new Promise(done => setTimeout(done, ms)); // QUIET: ms without a single byte; WAITS: the pauses before the second and third try
// The place that is loaded first, and what the loading page shows: bytes so far and the time of the last one.
export const net = { focus: { x: 0, z: 0 }, bytes: 0, moved: 0, running: 0, waiting: [], failed: [] };

function next() {
  while (net.running < LANES && net.waiting.length) { let best = 0, low = Infinity; net.waiting.forEach((j, i) => { const r = j.rank(); if (r < low) { low = r; best = i; } }); const [job] = net.waiting.splice(best, 1); net.running++; run(job); }
}
async function run(job) {
  let silent = 0; const stop = new AbortController(), timer = setInterval(() => { if (++silent >= QUIET / 1000) stop.abort(new Error('no bytes for ' + QUIET / 1000 + ' s')); }, 1000); // counts ticks, so a long step of the game itself is no silence
  let error = null, value; try {
    const res = await fetch(job.url, { signal: stop.signal, headers: job.range ? { Range: `bytes=${job.range[0]}-${job.range[1] - 1}` } : undefined }); if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { final: res.status === 404 || res.status === 410 });
    const reader = res.body.getReader(), parts = job.take ? null : []; let at = res.status === 206 ? job.range[0] : 0;
    for (;;) { silent = 0; const { done, value: part } = await reader.read(); if (done) break; net.bytes += part.length; net.moved = performance.now(); if (parts) parts.push(part); else job.take(part, at); at += part.length; }
    value = parts && new Blob(parts, { type: res.headers.get('Content-Type') || '' });
  } catch (e) { error = e; }
  clearInterval(timer); net.running--;
  if (!error) job.done(value); else if (error.final || job.tries >= WAITS.length) { net.failed.push(job.url); job.fail(error); } else sleep(WAITS[job.tries++]).then(() => { net.waiting.push(job); next(); });
  next();
}
// rank: a function, the smallest number goes first; without one the start is waiting for it. take(part, at) gets the bytes as they come, else the answer is a Blob. range: [from, to).
export const load = (url, { rank = () => -2500, range, take } = {}) => new Promise((done, fail) => { net.waiting.push({ url: String(url), rank, range, take, tries: 0, done, fail }); queueMicrotask(next); });
export const json = async (url, o) => JSON.parse(await (await load(url, o)).text());
export const buffer = async (url, o) => (await load(url, o)).arrayBuffer();

// What stands in for a picture that has not come: a plain colour. 'clear' is for leaves and cut-out shapes, which would else show as solid cards.
const plains = new Map(), known = new Map(), PLAIN = { stone: [154, 151, 143, 255], ground: [139, 131, 115, 255], tar: [92, 93, 93, 255], tile: [140, 92, 72, 255], relief: [128, 128, 255, 255], clear: [150, 150, 140, 0] };
function plain(name) { if (!plains.has(name)) { const c = document.createElement('canvas'); c.width = c.height = 2; const q = c.getContext('2d'), d = q.createImageData(2, 2); for (let i = 0; i < 4; i++) d.data.set(PLAIN[name], i * 4); q.putImageData(d, 0, 0); plains.set(name, new THREE.Source(c)); } return plains.get(name); }
// Gives an <img> that is ready to draw. When it cannot be had: a small plain canvas if a colour is named, else null.
export async function image(url, { plain: name, ...o } = {}) {
  const none = () => name ? plain(name).data : null, src = await load(url, o).then(b => URL.createObjectURL(b), e => { console.warn('missing picture', String(url), String(e)); return null; }); if (!src) return none();
  const img = new Image(); img.src = src; try { await img.decode(); return img; } catch { console.warn('unreadable picture', String(url)); return none(); } finally { URL.revokeObjectURL(src); }
}

// Does the server send parts of a file? Asked once. GitHub Pages does, the small Python test server does not.
let parts = null; const ranges = url => parts ||= (async () => { const stop = new AbortController(), t = setTimeout(() => stop.abort(), 5000); try { const r = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: stop.signal }); return r.status === 206; } catch { return true; } finally { clearTimeout(t); stop.abort(); } })();
// One large file whose bytes lie at their final place in `data` from the start on; has(a, b) tells which of them have come.
export function bigFile(url, size) {
  const data = new Uint8Array(size), n = Math.ceil(size / SEG), have = new Uint8Array(n), asked = new Uint8Array(n); let streaming = null;
  // Counts a part as there once an unbroken run of bytes has passed its end.
  const taker = from => { let first = from / SEG; return (part, at) => { if (at < size) data.set(at + part.length > size ? part.subarray(0, size - at) : part, at); const end = at + part.length; while (first < n && end >= Math.min(size, (first + 1) * SEG)) { have[first++] = 1; } }; };
  const file = {
    data, size, get missing() { return have.reduce((k, h) => k - h, n) / n; }, // share that has not come
    has(a, b) { for (let k = Math.floor(a / SEG); k * SEG < b; k++) if (!have[k]) return false; return true; },
    // Asks for the parts that cover these runs of bytes. Settles when each has come or has failed.
    async want(runs, rank) {
      if (!await ranges(url)) return file.stream(rank);
      const need = new Set(); for (const [a, b] of runs) for (let k = Math.floor(a / SEG); k * SEG < b; k++) if (!have[k] && !asked[k]) { need.add(k); asked[k] = 1; }
      const list = [...need].sort((a, b) => a - b), jobs = []; for (let i = 0, j; i < list.length; i = j) { j = i + 1; while (j < list.length && list[j] === list[j - 1] + 1 && j - i < 4) j++; const mine = list.slice(i, j), from = mine[0] * SEG; jobs.push(load(url, { rank, range: [from, Math.min(size, (mine.at(-1) + 1) * SEG)], take: taker(from) }).catch(() => { for (const k of mine) asked[k] = 0; })); }
      await Promise.all(jobs);
    },
    // The whole file in one answer, which the server can send compressed.
    stream(rank) { return streaming ||= load(url, { rank, take: taker(0) }).catch(e => { console.warn('stopped', String(url), String(e)); }).finally(() => { streaming = null; }); },
  };
  return file;
}

// A texture that is plain until its picture has come. Changing it costs time in the frame that draws it next, so the new pictures wait in a line that swaps.run() works off bit by bit.
const line = []; export const swaps = { get left() { return line.length; }, run(n = Infinity) { while (n-- > 0 && line.length) line.shift()(); } };
export function picture(url, { plain: name = 'stone', srgb = true, repeat = false, scale = null, sharp = 8, rank } = {}) {
  const href = String(url), key = [href, srgb, repeat, scale].join('|'); if (known.has(key)) return known.get(key);
  const t = new THREE.Texture(); t.source = plain(name); t.anisotropy = sharp; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (scale) t.repeat.set(...scale); t.needsUpdate = true; known.set(key, t);
  t.userData.came = image(href, { rank }).then(img => new Promise(done => { const end = () => { t.userData.settled = true; done(t); }; if (!img) return end(); line.push(() => { t.dispose(); t.source = new THREE.Source(img); t.needsUpdate = true; end(); }); }));
  return t;
}
