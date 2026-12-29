// All sound of the level, synthesised: the player's own vehicle and steps, and sounds placed in the world. No audio files.
// Nothing is created until the player turns sound on.
//   sound.at(kind, x, z, strength 0..1, vehicle) -> true if it is heard. kind: horn, crash, scrape, skid, glass, fall. vehicle: a key of VEHICLES.
import { specOf } from './physics.mjs';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, some = (a, b) => a + Math.random() * (b - a);
const VOLUME = .5, MOST = 10;
// full: heard at full level up to here, m. range: silent from here on. most: voices of this kind at once. gap: seconds before the next one of this kind may start.
const KINDS = {
  horn: { full: 9, range: 110, most: 2, gap: .6 }, crash: { full: 12, range: 170, most: 4, gap: .07 }, scrape: { full: 7, range: 70, most: 2, gap: .25 },
  skid: { full: 8, range: 90, most: 2, gap: .3 }, glass: { full: 7, range: 60, most: 2, gap: .15 }, fall: { full: 8, range: 80, most: 2, gap: .2 },
  own: { most: 5, gap: 0 }, // the player's own steps and knocks, never placed
};
// tones in Hz, bright: low-pass in Hz, beeps: [start, length] in s
const CAR = { tones: [415, 494], bright: 2200, gain: .1, beeps: [[0, .3]] }, BIKE = { tones: [523], bright: 2600, gain: .1, beeps: [[0, .16]] }, AUTO = { tones: [370, 377], bright: 1700, gain: .11, beeps: [[0, .11], [.18, .15]] };
const HORNS = {
  scooter: BIKE, motorbike: { ...BIKE, tones: [440], beeps: [[0, .2]] }, auto: AUTO, autoElectric: { ...AUTO, tones: [466, 472] }, hatchback: { ...CAR, tones: [440, 523] }, sedan: CAR, suv: { ...CAR, tones: [370, 466] },
  minitruck: { tones: [294, 370], bright: 1600, gain: .11, beeps: [[0, .4]] }, bus: { tones: [220, 277, 330], bright: 1300, gain: .1, beeps: [[0, .6]] },
};

export function createSound(ctx) {
  let ac, bus, master, on = false, still = false, voices = [], sleep = 0, engineA, engineB, engineGain, engineTone, skidGain, windGain, hornGain, hornTone, hornTones, hornKind, noise; const last = {};
  const live = () => on && !still && !document.hidden, to = (param, v, t = .06) => param.setTargetAtTime(v, ac.currentTime, t);
  function setup() {
    // everything -> bus -> compressor -> ceiling -> master: the master comes last, so "off" is silence whatever the compressor does
    ac = new AudioContext(); bus = ac.createGain(); master = ac.createGain(); master.gain.value = 0;
    const press = ac.createDynamicsCompressor(), ceiling = ac.createWaveShaper(), curve = new Float32Array(2049);
    press.threshold.value = -16; press.knee.value = 12; press.ratio.value = 8; press.attack.value = .002; press.release.value = .18; bus.gain.value = 1;
    for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < .6 ? a : .6 + .3 * Math.tanh((a - .6) / .3)); } ceiling.curve = curve;
    bus.connect(press).connect(ceiling).connect(master).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noise.getChannelData(0); let brown = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; brown = (brown + .03 * w) / 1.03; d[i] = w * .25 + brown * 2.2; }
    const loop = (type, freq, q, gain) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain; s.connect(f).connect(g).connect(bus); s.start(); return g; };
    const tone = (type, freq, out) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(out); o.start(); return o; };
    const low = freq => { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; return f; }, mute = from => { const g = ac.createGain(); g.gain.value = 0; from.connect(g).connect(bus); return g; };
    loop('lowpass', 420, .3, .075); // quiet street
    skidGain = loop('bandpass', 1300, 2.5, 0); windGain = loop('highpass', 900, .3, 0);
    engineGain = mute(engineTone = low(300)); engineA = tone('sawtooth', 40, engineTone); engineB = tone('triangle', 20, engineTone);
    hornGain = mute(hornTone = low(2200)); hornTones = CAR.tones.map(hz => tone('sawtooth', hz, hornTone)); hornKind = 'sedan';
    document.addEventListener('visibilitychange', settle);
  }
  // Fades to what should be heard now. Silent for good: the voices end and the audio thread sleeps.
  function settle() {
    if (!ac) return; clearTimeout(sleep);
    if (live()) { ac.resume(); to(master.gain, VOLUME, .08); return; }
    to(master.gain, 0, .05); for (const v of voices) end(v, .35); voices = []; sleep = setTimeout(() => { if (!live()) ac.suspend(); }, 450);
  }

  // ---- voices
  function end(v, after = .06) { const t = ac.currentTime; v.out.gain.cancelScheduledValues(t); v.out.gain.setTargetAtTime(0, t, after / 6); for (const s of v.sources) { try { s.stop(t + after); } catch {} } }
  function prune() { const t = ac.currentTime; let n = 0; for (const v of voices) if (v.until > t) voices[n++] = v; else v.out.disconnect(); voices.length = n; }
  // Level, side and dullness of a point as heard from the camera.
  function hear(k, x, z) {
    const e = ctx.camera.matrixWorld.elements, dx = x - e[12], dz = z - e[14], d = Math.hypot(dx, dz), far = clamp(1 - d / k.range, 0, 1);
    return { d, gain: k.full / Math.max(k.full, d) * Math.min(1, far * 1.6), pan: clamp((dx * e[0] + dz * e[2]) / Math.max(d, 6), -1, 1) * .8, air: 900 + 13000 * far * far };
  }
  function voice(kind, x, z, loud, length) {
    if (!live()) return null; const k = KINDS[kind], t = ac.currentTime; if (t - (last[kind] ?? -9) < k.gap) return null;
    const h = x === undefined ? null : hear(k, x, z), level = loud * (h ? h.gain : 1); if (!(level > .012)) return null;
    prune(); const same = voices.filter(v => v.kind === kind), pool = same.length >= k.most ? same : voices.length >= MOST ? voices : null;
    if (pool) { const weak = pool.reduce((a, b) => b.level < a.level ? b : a); if (weak.level > level) return null; end(weak); voices.splice(voices.indexOf(weak), 1); }
    const out = ac.createGain(), v = { kind, x, z, level, out, into: out, sources: [], until: t + length + .1, t: t + .005 }; out.gain.value = h ? h.gain : 1;
    if (h) { v.pan = ac.createStereoPanner(); v.pan.pan.value = h.pan; v.into = ac.createBiquadFilter(); v.into.type = 'lowpass'; v.into.frequency.value = h.air; v.into.connect(out).connect(v.pan).connect(bus); } else out.connect(bus);
    last[kind] = t; voices.push(v); return v;
  }
  // One part of a voice: rises within `attack`, holds, then dies away to nothing, so that it neither starts nor stops with a click.
  function shape(v, source, gain, at, length, attack, hold, filter) {
    const g = ac.createGain(), t = v.t + at; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); if (hold) g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(gain * .003, t + length); g.gain.linearRampToValueAtTime(0, t + length + .012); (filter ? source.connect(filter) : source).connect(g).connect(v.into); v.sources.push(source); source.stop(t + length + .02); return g;
  }
  function hiss(v, type, freq, q, gain, at, length, { attack = .003, hold = 0, glide } = {}) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), t = v.t + at; s.buffer = noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (glide) f.frequency.exponentialRampToValueAtTime(glide, t + length);
    s.start(t, Math.random() * 2.5); return shape(v, s, gain, at, length, attack, hold, f);
  }
  function ring(v, type, freq, gain, at, length, { attack = .003, hold = 0, glide, filter } = {}) {
    const o = ac.createOscillator(), t = v.t + at; o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + length); o.start(t); return shape(v, o, gain, at, length, attack, hold, filter);
  }

  // ---- what each kind is made of. s: strength 0..1
  const shards = (v, s, at) => { hiss(v, 'highpass', 4200, .5, .5 * s, at, .16); for (let i = 0, n = 5 + Math.round(6 * s); i < n; i++) ring(v, 'sine', some(2400, 6200), some(.015, .05) * (.4 + s), at + some(0, .5) ** 1.4, some(.05, .16)); };
  // m: 0 for a scooter, 1 for a full bus. A heavy vehicle sounds lower and longer.
  function blow(v, s, m) {
    const long = .16 + .2 * s + .22 * m; ring(v, 'sine', 170 - 95 * m, (.12 + .5 * s) * (.6 + .4 * m), 0, long, { glide: 60 - 25 * m }); hiss(v, 'lowpass', 520 - 280 * m, .5, .25 + .75 * s, 0, long + .08);
    hiss(v, 'bandpass', 1900 - 900 * m, .9, .3 + 1.1 * s, 0, .09 + .16 * s, { glide: 800 - 300 * m });
    for (let i = 0; i < 3; i++) ring(v, 'triangle', some(420, 1500) * (1 - .45 * m), .02 + .05 * s, some(0, .02), some(.08, .2) + .15 * m); // sheet metal
    if (s > .45) { for (let i = 0; i < 3; i++) hiss(v, 'bandpass', some(900, 3200), 1.6, .5 * s, some(.09, .38), some(.05, .12)); shards(v, s * .6, .05); } // hard: parts and glass follow
  }
  const grind = (v, s, at, length, freq) => { hiss(v, 'bandpass', freq, 3.5, .7 * s, at, length, { attack: .03, hold: length * .45, glide: freq * .7 }); hiss(v, 'bandpass', freq * 2.3, 6, .5 * s, at, length * .85, { attack: .02, hold: length * .3 }); for (let i = 0, n = Math.round(length * 9); i < n; i++) hiss(v, 'bandpass', some(1.1, 1.9) * freq, 2, some(.2, .7) * s, at + some(0, length * .75), some(.03, .08)); };
  const draw = {
    horn(v, s, what) { const h = HORNS[what] || CAR, f = ac.createBiquadFilter(), off = some(.975, 1.025); f.type = 'lowpass'; f.frequency.value = h.bright; f.connect(v.into); const into = v.into; v.into = f; for (const [at, length] of h.beeps) for (const hz of h.tones) ring(v, 'sawtooth', hz * off, h.gain * (.7 + .5 * s) * 2 / (1 + h.tones.length), at, length + .07, { attack: .014, hold: length * (.6 + .4 * s) }); v.into = into; },
    crash(v, s, what) { blow(v, s, clamp(Math.log(specOf(what).mass / 180) / 4.16, 0, 1)); },
    scrape(v, s) { grind(v, .3 + .7 * s, 0, .35 + .6 * s, 1500); },
    skid(v, s) { const length = .4 + .7 * s; hiss(v, 'bandpass', 1250, 7, .5 + 1.1 * s, 0, length, { attack: .04, hold: length * .5, glide: 980 }); hiss(v, 'bandpass', 2300, 9, .3 + .5 * s, 0, length * .8, { attack: .05, hold: length * .4, glide: 1900 }); ring(v, 'triangle', some(880, 960), .012 + .02 * s, 0, length, { attack: .05, hold: length * .5, glide: 760 }); },
    glass(v, s) { shards(v, .35 + .65 * s, 0); },
    fall(v, s) { blow(v, .12 + .25 * s, 0); grind(v, .3 + .5 * s, .07, .45 + .7 * s, 2100); for (let i = 0; i < 3; i++) ring(v, 'triangle', some(700, 1900), .03, some(.05, .5), some(.06, .14)); },
  };
  const LENGTH = { horn: 1.1, crash: 1.1, scrape: 1.2, skid: 1.3, glass: .8, fall: 1.5 };
  function at(kind, x, z, strength = .6, what) {
    if (!live() || !draw[kind]) return false; const s = clamp(strength, 0, 1);
    if (kind === 'horn' && s < .8 && ac.currentTime - (last.horn ?? -99) < 5) return false; // impatient horns stay rare, however long the queue is; only a warning (.8 and more) cuts in
    const v = voice(kind, x, z, .35 + .65 * s, LENGTH[kind]); if (!v) return false; draw[kind](v, s, what); return true;
  }
  const own = (length, loud, make) => { const v = voice('own', undefined, 0, loud, length); if (v) make(v); };
  ctx.honk = (x, z, kind, strength) => at('horn', x, z, strength, kind); // the hook npc.mjs calls for its drivers

  return {
    get on() { return on; }, get voices() { if (ac) prune(); return voices.length; }, at,
    set(next) { on = !!next; if (on && !ac) setup(); settle(); },
    quiet(q) { still = !!q; settle(); },
    step() { own(.12, .2, v => hiss(v, 'lowpass', 700, .5, .16, 0, .09)); },
    thump(n) { own(.32, .5, v => hiss(v, 'lowpass', 240, .5, clamp(n * .09, .08, .7), 0, .28)); },
    crunch(n, what) { own(1.1, 1, v => blow(v, clamp(n / 16, .2, 1), clamp(Math.log(specOf(what).mass / 180) / 4.16, 0, 1))); },
    update(car, inCar, throttle, slip, horn) {
      if (!live() || !ac) return;
      const v = Math.abs(car.speed), gears = [0, 6, 11, 17, 24, 40]; let g = 1; while (v > gears[g] && g < 5) g++;
      const revs = clamp(v < 1 ? .16 + throttle * .25 : .28 + .72 * (v - gears[g - 1] * .55) / (gears[g] - gears[g - 1] * .55), .15, 1), hz = 26 + revs * 105;
      to(engineA.frequency, hz, .05); to(engineB.frequency, hz / 2, .05); to(engineTone.frequency, 180 + revs * 520 + throttle * 420); to(engineGain.gain, inCar ? .05 + revs * .05 + throttle * .05 : 0);
      to(skidGain.gain, inCar && slip > 1.4 ? clamp(slip * .05, 0, .3) : 0, .04); to(windGain.gain, inCar ? clamp(v / 30, 0, 1) ** 2 * .06 : 0);
      if (horn && car.kind !== hornKind) { const h = HORNS[hornKind = car.kind] || CAR; hornTones.forEach((o, i) => o.frequency.setValueAtTime(h.tones[i % h.tones.length], ac.currentTime)); hornTone.frequency.setValueAtTime(h.bright, ac.currentTime); }
      to(hornGain.gain, horn ? .1 : 0, .012);
      for (const o of voices) if (o.pan && o.until > ac.currentTime) { const h = hear(KINDS[o.kind], o.x, o.z); to(o.out.gain, h.gain); to(o.pan.pan, h.pan); } // the camera moves on while a sound lasts
    },
  };
}
