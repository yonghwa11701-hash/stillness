// node test.js [part]   Timing, pitch, limits. Needs ffmpeg.
const assert = require('assert'), { execFileSync } = require('child_process'), P = require('./plan.js'), X = require('./synth.js'), V = require('./voice/index.json');
const secs = Object.fromEntries(Object.entries(V).map(([k, v]) => [k, v.seconds])), only = process.argv[2]; let n = 0;
for (const [key, s] of Object.entries(P.SESSIONS)) for (const min of s.lengths) for (const w of ['heart', 'gentle']) for (const e of ['wake', 'sleep']) {
  const p = P.build(key, min, w, e, secs), tag = [key, min, w, e].join(' '); n++;
  p.cues.forEach((c, i) => { assert(c.text && c.seconds, tag); assert(c.t + c.seconds + 2 < (p.cues[i + 1]?.t ?? p.duration), tag + ' overlap ' + c.name); assert(c.t + c.seconds < p.breath.from || c.t > p.breath.to, tag + ' over breathing'); });
  for (const k of ['stages', 'beats']) p[k].forEach((q, i) => assert(!i || q[0] > p[k][i - 1][0], tag + ' ' + k));
  assert(Math.abs((p.breath.to - p.breath.from) / 14 - (min === 5 ? 4 : 8)) < 1e-6); assert.equal(p.cues.some(c => c.name.endsWith('return')), e === 'wake'); assert.equal(p.beats.at(-1)[1], e === 'wake' ? 12 : s.hold);
}
console.log('ok', n, 'timelines');
const load = c => { const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `voice/${c.name}.mp3`, '-ac', '1', '-ar', X.CLIP_RATE, '-f', 'f32le', '-']); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const peak = (x, rate, lo, hi) => { let best = [0, 0]; for (let f = lo; f <= hi; f += 0.05) { let a = 0, b = 0; const w = 2 * Math.PI * f / rate; for (let i = 0; i < x.length; i += 2) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length); a += h * x[i] * Math.cos(w * i); b += h * x[i] * Math.sin(w * i); } const m = a * a + b * b; if (m > best[1]) best = [f, m]; } return best[0]; };
for (const [key, min] of [['reset', 5], ['still', 15], ['deep', 25], ['open', 40]]) if (!only || only === key) {
  const p = P.build(key, min, 'heart', 'wake', secs), all = { tone: 1, noise: 1, voice: 1, sound: P.SESSIONS[key].sound, chord: true, drift: true }, { rate } = X.format(p.duration, true);
  const parts = X.render(p, all, p.cues.map(load)); let max = 0; for (const b of parts.slice(1)) for (const v of new Int16Array(b)) max = Math.max(max, Math.abs(v));
  assert(max <= 0.7 * 32767, 'over the cap'); const bytes = parts.reduce((a, b) => a + b.byteLength, 0); assert(bytes < 120e6);
  assert(Math.abs(new Int16Array(parts[1])[0]) < 50 && Math.abs(new Int16Array(parts.at(-1)).at(-1)) < 50, 'starts or ends abruptly');
  const pure = X.render(p, { ...all, noise: 0, voice: 0, drift: false }, []), k = Math.floor(p.duration * 0.6 / 10), t = k * 10 + 5, x = new Int16Array(pure[k + 1]), side = c => { const y = new Float64Array(x.length / 2); for (let i = 0; i < y.length; i++) y[i] = x[2 * i + c]; return y; }, L = side(0), R = side(1), c = p.carrier, got = [];
  for (const h of [1, 2, 4]) { const g = peak(R, rate, c * h - 9, c * h + 9) - peak(L, rate, c * h - 9, c * h + 9); assert(Math.abs(g - X.at(p.beats, t)) < 0.12, `beat x${h} ${g}`); got.push(g.toFixed(2)); }
  if (p.layer) { const g = peak(R, rate, c * 1.5 + 3, c * 1.5 + 12) - peak(L, rate, c * 1.5 - 12, c * 1.5 - 3); assert(g > 13.8 && g < 16.2, 'layer ' + g); got.push('layer ' + g.toFixed(1)); }
  // with drift on, count whole cycles over the 10 s block: the pitch moves, the gap does not
  const m = new Int16Array(X.render({ ...p, layer: false }, { ...all, noise: 0, voice: 0, chord: false, drift: true }, [])[k + 1]), cycles = c => { let z = 0; for (let i = 2 + c; i < m.length; i += 2) if (m[i - 2] < 0 && m[i] >= 0) z++; return z; }, a = cycles(0) / 10, b = cycles(1) / 10;
  assert(Math.abs(b - a - X.at(p.beats, t)) < 0.21, `drift gap ${b - a}`); assert(Math.abs((a + b) / 2 - c - X.drift(t, true)) < 1.2, 'drift pitch');
  console.log(`ok ${key} ${min} min: gap ${got.join(', ')}; with drift ${(b - a).toFixed(1)} at ${((a + b) / 2).toFixed(1)} Hz; peak ${(max / 32767).toFixed(2)}; ${(bytes / 1e6).toFixed(0)} MB`);
}
// the voice must stay clearly above the background and the tones, even with the tones at full
if (!only || only === 'reset') {
  const c = load({ name: 'heart-anchor' }), hush = new Float32Array(c.length), rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  const base = { duration: 60, fadeIn: 1.5, fadeOut: 5, cues: [{ t: 20 }], breath: null, beats: [[0, 4], [60, 4]], carrier: 150 };
  const go = (m, x) => rms(Array.from(new Int16Array(X.render(base, { sound: 'sea', chord: true, drift: true, tone: 0, noise: 0, voice: 0.8, ...m }, [x])[3])));
  const v = go({}, c), db = m => 20 * Math.log10(v / go(m, hush)), got = [db({ noise: 0.5 }), db({ tone: 0.35 }), db({ tone: 1 })];
  assert(got[0] > 8 && got[1] > 10 && got[2] > 5, 'voice too quiet: ' + got.map(x => x.toFixed(1))); console.log('ok voice above background, tones, full tones:', got.map(x => x.toFixed(1)).join(', '), 'dB');
}
// known answers, worked out by hand with every recording taken as 10 s long
if (!only || only === 'reset') {
  const ten = Object.fromEntries(Object.keys(secs).map(k => [k, 10])), when = p => p.cues.map(c => [c.name, c.t]);
  let p = P.build('reset', 5, 'heart', 'wake', ten);
  assert.deepEqual(when(p), [['heart-open', 5], ['heart-breathe', 19], ['heart-settle', 91], ['heart-anchor', 107], ['heart-return', 275]]);
  assert.deepEqual([p.breath.from, p.breath.to, p.fadeOut], [32, 88, 8]); assert.deepEqual(p.beats, [[0, 10], [32, 10], [74.5, 6], [118, 6], [250, 6], [285, 12]]);
  assert.deepEqual(p.stages, [[0, 'Arriving'], [19, 'Breathing'], [91, 'Settling'], [107, 'Resting'], [250, 'Returning']]);
  p = P.build('open', 15, 'heart', 'sleep', ten);
  assert.deepEqual(when(p), [['heart-open', 5], ['heart-breathe', 25], ['heart-settle', 153], ['heart-anchor', 188], ['heart-widen', 467]]); // 198 + 40% of the way to 870
  assert.deepEqual(p.beats, [[0, 10], [38, 10], [118, 6], [199, 4.5], [870, 4.5], [900, 4.5]]); assert.equal(p.layer, true); assert.deepEqual(p.stages.slice(3), [[188, 'Resting'], [467, 'Opening'], [870, 'Fading out']]);
  p = P.build('deep', 25, 'gentle', 'wake', ten); assert.equal(p.layer, false); assert.deepEqual(p.beats.slice(-3), [[199, 3.5], [1320, 3.5], [1485, 12]]);
  assert.equal(P.build('still', 25, 'heart', 'wake', ten).cues.some(c => c.name === 'heart-widen'), false); console.log('ok known timings');
}
// offline copy: a page that arrives but cannot be stored must still be shown
if (!only || only === 'reset') (async () => {
  const on = {}, page = { ok: true, clone: () => page }, self = { registration: { scope: 'https://x/' }, addEventListener: (k, f) => { on[k] = f; } }, store = put => ({ open: async () => ({ put, match: async () => 'kept' }) });
  const ask = async (put, fetch) => { require('vm').runInNewContext(require('fs').readFileSync('sw.js', 'utf8'), { self, caches: store(put), fetch, setTimeout, Request: class {}, Promise, Error }); let got; on.fetch({ request: { method: 'GET', url: 'https://x/' }, respondWith: p => { got = p; }, waitUntil: () => {} }); return got; };
  assert.equal(await ask(async () => { throw new Error('full'); }, async () => page), page, 'full storage hides the new page'); assert.equal(await ask(async () => {}, async () => page), page); assert.equal(await ask(async () => {}, async () => { throw new Error('offline'); }), 'kept'); assert.equal(await ask(async () => {}, async () => ({ ok: false })), 'kept'); 
  // pages are kept under one address, and a sign-in page from public Wi-Fi never replaces the app
  const put = [], nav = async (body, path = '?a=1') => { put.length = 0; const r = { ok: true, text: async () => body, clone: () => r }; require('vm').runInNewContext(require('fs').readFileSync('sw.js', 'utf8'), { self, caches: store(async k => { put.push(k); }), fetch: async () => r, setTimeout, Request: class {}, Promise, Error }); let got; on.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x/' + path }, respondWith: p => { got = p; }, waitUntil: () => {} }); got = await got; return [got === undefined ? 'left alone' : got === 'kept' ? 'kept' : 'new', ...put]; };
  assert.deepEqual(await nav('<title>Stillness</title>'), ['new', './']); assert.deepEqual(await nav('<title>Wi-Fi login</title>'), ['kept']); assert.deepEqual(await nav('<title>Stillness</title>', 'index.html'), ['new', './']); assert.deepEqual(await nav('<title>Stillness</title>', 'page.html'), ['left alone'], 'another page replaces the app');
  require('vm').runInNewContext(require('fs').readFileSync('sw.js', 'utf8'), { self, caches: { open: async () => { throw new Error('blocked'); } }, fetch: async () => page, setTimeout, Request: class {}, Promise, Error }); let got; on.fetch({ request: { method: 'GET', url: 'https://x/' }, respondWith: p => { got = p; }, waitUntil: () => {} }); assert.equal(await got, page, 'no storage breaks the page'); console.log('ok offline copy'); process.exit(0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
