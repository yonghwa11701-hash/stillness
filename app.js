'use strict';
// The whole session is made as one sound file before Play is tapped. Play then starts at once, and one ordinary
// track has the best chance of continuing when a phone locks. Live sound and built-in speech often stop.
const $ = id => document.getElementById(id), audio = $('audio'), { SESSIONS, build } = Plan;
const one = (x, list, other) => list.includes(x) ? x : other, level = (x, other) => typeof x === 'number' && x >= 0 && x <= 100 ? x : other;
let saved = {}; try { saved = JSON.parse(localStorage.getItem('stillness')) || {}; } catch {}
const prefs = {
  key: one(saved.key, Object.keys(SESSIONS), 'reset'), minutes: one(saved.minutes, [15, 25, 40], 15), ending: one(saved.ending, ['wake', 'sleep'], 'wake'),
  words: one(saved.words, ['heart', 'gentle'], 'heart'), sound: one(saved.sound, Synth.SOUNDS, 'sea'),
  tone: level(saved.tone, 35), noise: level(saved.noise, 50), voice: level(saved.voice, 80), master: level(saved.master, 100), chord: saved.chord !== false, drift: saved.drift !== false
};
const save = () => { try { localStorage.setItem('stillness', JSON.stringify(prefs)); } catch {} }; // some file viewers have no storage
if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch {} // play with the ringer switch off

let plan, state = 'idle', want = false, ready = false, swapping = false, job = 0, worker = null, timer = 0, url = '', position = 0, frames = 0, finished = false;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), minutes = () => { const l = SESSIONS[prefs.key].lengths; return l.includes(prefs.minutes) ? prefs.minutes : l[0]; };
const clock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---- making the sound
const decoded = {};
function clip(name) {
  return decoded[name] ||= new Promise((ok, no) => {
    const s = atob(VOICE[name].mp3), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; new C(1, 1, Synth.CLIP_RATE).decodeAudioData(b.buffer, a => ok(a.getChannelData(0)), no);
  });
}
const workerUrl = URL.createObjectURL(new Blob([$('synth').textContent], { type: 'text/javascript' }));
function make(work) {
  return new Promise((ok, no) => {
    const here = () => setTimeout(() => { try { ok(new Blob(Synth.render(work.plan, work.mix, work.clips), { type: 'audio/wav' })); } catch (e) { no(e); } }, 50);
    try { worker = new Worker(workerUrl); } catch { here(); return; } // a viewer without workers pauses briefly instead
    const w = worker; w.onmessage = e => { w.terminate(); ok(e.data.blob); }; w.onerror = e => { e.preventDefault(); w.terminate(); here(); };
    w.postMessage(work);
  });
}
async function prepare() {
  const mine = ++job; clearTimeout(timer); if (worker) { worker.terminate(); worker = null; }
  if (state === 'idle') { ready = false; plan = build(prefs.key, minutes(), prefs.words, prefs.ending, LENGTHS); }
  $('error').hidden = true; draw();
  try {
    const clips = await Promise.all(plan.cues.map(c => clip(c.name))); if (mine !== job) return;
    const blob = await make({ plan, clips, mix: { tone: prefs.tone / 100, noise: prefs.noise / 100, voice: prefs.voice / 100, sound: prefs.sound, chord: prefs.chord, drift: prefs.drift } });
    if (mine === job) await load(blob, mine);
  } catch { if (mine === job) { $('error').textContent = state === 'idle' ? 'The sound could not be made. Close other apps, or try a shorter session.' : 'That change could not be made, so the sound stays as it was.'; $('error').hidden = false; } }
}
async function load(blob, mine) { // put the new track in place, at the same position
  const old = url; swapping = true; url = URL.createObjectURL(blob);
  const loaded = new Promise((ok, no) => { audio.onloadedmetadata = ok; audio.onerror = () => no(new Error('sound')); });
  audio.src = url; if (old) URL.revokeObjectURL(old);
  try { await loaded; } catch (e) { if (mine === job) { swapping = false; end(false); } throw e; }
  if (mine !== job) return;
  if (state !== 'idle' && position) audio.currentTime = position;
  if (want) { try { await Promise.race([audio.play(), new Promise(r => setTimeout(r, 3000))]); } catch { if (mine === job) want = false; } if (mine !== job) return; }
  swapping = false; ready = true;
  if (state !== 'idle') { state = want ? 'playing' : 'paused'; if (!want) audio.pause(); }
  draw(); animate();
}
const change = () => { save(); clearTimeout(timer); if (state === 'idle') { ready = false; draw(); } timer = setTimeout(prepare, 350); };

// ---- playing
function play() {
  if (!ready && state === 'idle') return;
  want = true; finished = false; if (state === 'idle') { position = 0; audio.currentTime = 0; scrollTo(0, 0); } state = 'playing'; $('error').hidden = true;
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: SESSIONS[prefs.key].name, artist: 'Stillness' });
  if (!swapping) audio.play().catch(() => { if (!swapping && audio.paused && state !== 'idle') { want = false; state = 'paused'; draw(); } });
  draw(); animate();
}
function pause() { want = false; state = 'paused'; audio.pause(); draw(); }
function end(done) {
  state = 'idle'; want = false; finished = done; position = 0; audio.pause();
  if (worker || swapping || timer) { swapping = false; prepare(); } else if (ready) audio.currentTime = 0;
  draw(); $('play').focus({ preventScroll: true });
}
$('play').onclick = () => state === 'playing' ? pause() : play();
$('stop').onclick = () => end(false);
audio.onended = () => { if (state === 'playing' && !swapping) end(true); };
audio.onpause = () => { if (state === 'playing' && !swapping && !audio.ended && audio.paused) { want = false; state = 'paused'; draw(); } }; // lock screen, headphones, calls
audio.onplay = () => { if (state === 'paused' && !swapping) { want = true; state = 'playing'; draw(); animate(); } };
audio.ontimeupdate = () => { if (state !== 'idle' && !swapping) { position = audio.currentTime; tick(); } };

// ---- drawing
function tick() {
  const t = state === 'idle' ? 0 : position, b = plan.breath, p = (t - b.from) % (b.in + b.hold + b.out), breathing = state !== 'idle' && t >= b.from && t < b.to;
  $('clock').textContent = clock(plan.duration - t);
  $('done').setAttribute('stroke-dasharray', (100 * t / plan.duration).toFixed(2) + ' 100');
  $('stage').textContent = state === 'idle' ? '' : state === 'paused' ? 'Paused' : plan.stages.filter(s => s[0] <= t).pop()[1];
  const cue = plan.cues.filter(c => c.t <= t && t < c.t + c.seconds + 3).pop();
  $('caption').textContent = state === 'idle' ? (finished ? 'Finished. Take your time.' : '') : breathing ? (p < b.in ? 'Breathe in' : p < b.in + b.hold ? 'Hold gently' : 'Breathe out') : cue ? cue.text : '';
  const base = plan.carrier + Synth.drift(t, prefs.drift), gap = Synth.at(plan.beats, t), hz = x => x.toFixed(1) + ' Hz', on = prefs.tone > 0;
  $('left').textContent = on ? hz(base - gap / 2) : 'Off'; $('right').textContent = on ? hz(base + gap / 2) : 'Off'; $('gap').textContent = on ? hz(gap) : 'Off';
  $('fast').textContent = on && plan.layer ? hz(Synth.layerBeat(t)) : 'None';
}
function animate() {
  cancelAnimationFrame(frames);
  const go = state === 'playing' && !calm.matches; $('disc').style.transform = go ? `scale(${1.25 + 0.85 * Synth.breathLevel(plan.breath, audio.currentTime)})` : 'scale(1.25)';
  if (go) frames = requestAnimationFrame(animate);
}
const press = (k) => document.querySelectorAll(`[data-${k}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[k] === String(prefs[k])));
function draw() {
  const idle = state === 'idle'; document.body.classList.toggle('idle', idle);
  $('choices').hidden = !idle; $('stop').hidden = idle; $('play').disabled = idle && !ready;
  $('play').textContent = idle ? (ready ? 'Start' : 'Getting ready…') : state === 'playing' ? 'Pause' : 'Resume';
  document.querySelectorAll('[data-key]').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === prefs.key));
  $('lengths').replaceChildren(...SESSIONS[prefs.key].lengths.map(n => { const b = document.createElement('button'); b.textContent = n + ' min'; b.setAttribute('aria-pressed', n === minutes()); b.onclick = () => { prefs.minutes = n; finished = false; change(); $('lengths').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); }; return b; }));
  ['ending', 'words', 'sound'].forEach(press); tick();
}
for (const [k, s] of Object.entries(SESSIONS)) {
  const b = document.createElement('button'), n = document.createElement('strong'); b.dataset.key = k; n.textContent = s.name; b.append(n, s.blurb);
  b.onclick = () => { prefs.key = k; prefs.sound = s.sound; finished = false; plan = build(k, minutes(), prefs.words, prefs.ending, LENGTHS); change(); }; $('cards').append(b);
}
for (const k of ['ending', 'words', 'sound']) document.querySelectorAll(`[data-${k}]`).forEach(b => { b.onclick = () => { prefs[k] = b.dataset[k]; press(k); change(); }; });
for (const k of ['tone', 'noise', 'voice']) { $(k).value = prefs[k]; $(k).onchange = e => { prefs[k] = +e.target.value; change(); }; }
for (const k of ['chord', 'drift']) { $(k).checked = prefs[k]; $(k).onchange = e => { prefs[k] = e.target.checked; change(); }; }
// iPhones only allow the volume buttons to change overall volume, so the slider is hidden there.
audio.volume = 0.5; $('masterRow').hidden = audio.volume !== 0.5; audio.volume = prefs.master / 100; $('master').value = prefs.master;
$('master').oninput = e => { prefs.master = +e.target.value; audio.volume = prefs.master / 100; save(); };
$('dim').onclick = () => { const on = document.body.classList.toggle('dim'); $('dim').setAttribute('aria-pressed', on); };
prepare();
// On the web, keep an offline copy. A saved file opened from disk is already offline.
if ('serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
