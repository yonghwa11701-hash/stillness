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

let plan, state = 'idle', want = false, ready = false, swapping = false, job = 0, session = 0, worker = null, timer = 0, url = '', made = '', failed = false, busy = Promise.resolve(), position = 0, frames = 0, finished = false;
const calm = matchMedia('(prefers-reduced-motion: reduce)'), minutes = () => { const l = SESSIONS[prefs.key].lengths; return l.includes(prefs.minutes) ? prefs.minutes : l[0]; };
const clock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---- making the sound
const decoded = {};
function clip(name) {
  return decoded[name] ||= new Promise((ok, no) => {
    const s = atob(VOICE[name].mp3), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; new C(1, 1, Synth.CLIP_RATE).decodeAudioData(b.buffer, a => ok(a.getChannelData(0)), no);
  }).catch(e => { delete decoded[name]; throw e; }); // so that it can be tried again
}
const workerUrl = URL.createObjectURL(new Blob([$('synth').textContent], { type: 'text/javascript' }));
function make(work) {
  return new Promise((ok, no) => {
    const here = () => setTimeout(() => { try { ok(new Blob(Synth.render(work.plan, work.mix, work.clips), { type: 'audio/wav' })); } catch (e) { no(e); } }, 50);
    let w; try { w = worker = new Worker(workerUrl); } catch { here(); return; } // a viewer without workers pauses briefly instead
    const done = () => { w.terminate(); if (worker === w) worker = null; };
    w.onmessage = e => { done(); ok(e.data.blob); }; w.onerror = e => { e.preventDefault(); done(); here(); };
    w.postMessage(work);
  });
}
const settings = () => JSON.stringify([prefs.key, minutes(), prefs.words, prefs.ending, prefs.sound, prefs.tone, prefs.noise, prefs.voice, prefs.chord, prefs.drift]);
function cancel() { job++; clearTimeout(timer); timer = 0; if (worker) { worker.terminate(); worker = null; } }
async function prepare() { // make a track from the current settings; a newer request replaces one still being made
  cancel(); const mine = job, wanted = settings();
  if (state === 'idle') { ready = false; plan = build(prefs.key, minutes(), prefs.words, prefs.ending, LENGTHS); }
  failed = false; $('error').hidden = true; draw();
  try {
    const clips = await Promise.all(plan.cues.map(c => clip(c.name))); if (mine !== job) return;
    const blob = await make({ plan, clips, mix: { tone: prefs.tone / 100, noise: prefs.noise / 100, voice: prefs.voice / 100, sound: prefs.sound, chord: prefs.chord, drift: prefs.drift } });
    await busy; if (mine !== job) return; // never interrupt a track that is being put in place
    const loading = load(blob, wanted); busy = loading.catch(() => {}); await loading;
  } catch {
    if (mine !== job) return;
    failed = state === 'idle';
    $('error').textContent = state === 'idle' ? 'The sound could not be made. Close other apps, or try a shorter session.' : 'That change could not be made, so the sound stays as it was.'; $('error').hidden = false; draw();
  }
}
let giveUp = () => {}; // ends the wait for a track when the session it belongs to has ended
const open = src => new Promise((ok, no) => { giveUp = () => no(new Error('ended')); audio.onloadedmetadata = ok; audio.onerror = () => no(new Error('sound')); audio.src = src; });
async function load(blob, wanted) { // put the new track in place, at the same position
  const mine = session, old = url, next = URL.createObjectURL(blob); let fault = null;
  swapping = true;
  try { await open(next); url = next; made = wanted; if (old) URL.revokeObjectURL(old); }
  catch (e) {
    fault = e; URL.revokeObjectURL(next);
    if (mine === session && old) { try { await open(old); } catch { if (mine === session) { url = made = ''; } } } else if (mine === session) url = made = '';
  }
  if (mine !== session) return;
  if (!url) { swapping = false; state = 'idle'; want = false; position = 0; draw(); throw fault; }
  audio.onerror = lost;
  if (state !== 'idle') { if (position) audio.currentTime = position; if (want && position < plan.duration - 0.25) await start(mine); }
  if (mine !== session) return;
  settle(); if (fault) throw fault;
}
async function lost() { // the phone dropped the track: load the same one again and carry on
  if (state === 'idle') { made = ''; prepare(); return; }
  if (swapping) return;
  const now = position; try { const b = await (await fetch(url)).blob(); position = now; if (!swapping && state !== 'idle') { const l = load(b, made); busy = l.catch(() => {}); await l; } }
  catch { $('error').textContent = 'The sound stopped and could not be restarted. Tap Start to begin again.'; $('error').hidden = false; if (state !== 'idle') end(false); }
}
const start = async mine => { try { await Promise.race([audio.play(), new Promise(r => setTimeout(r, 3000))]); } catch { if (mine === session) want = false; } }; // play() may never answer
function settle() { // act on anything asked for in the meantime
  swapping = false;
  if (state === 'idle') { ready = !timer && made === settings(); draw(); return; }
  if (audio.ended || position >= plan.duration - 0.25) { end(true); return; }
  state = want ? 'playing' : 'paused'; if (!want) audio.pause(); else if (audio.paused) tryPlay();
  draw(); animate();
}
const change = () => {
  save();
  if (state === 'idle') { cancel(); ready = false; plan = build(prefs.key, minutes(), prefs.words, prefs.ending, LENGTHS); draw(); } else clearTimeout(timer);
  timer = setTimeout(prepare, 350);
};

// ---- playing
function tryPlay() { audio.play().catch(() => { if (!swapping && audio.paused && state !== 'idle') { want = false; state = 'paused'; $('error').textContent = 'Tap Resume to start the sound.'; $('error').hidden = false; draw(); } }); }
function play() {
  if (state === 'idle') { if (!ready) return; position = 0; if (audio.currentTime) audio.currentTime = 0; scrollTo(0, 0); }
  else if (!swapping && position >= plan.duration - 0.5) { end(true); return; }
  want = true; finished = false; state = 'playing'; $('error').hidden = true;
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: SESSIONS[prefs.key].name, artist: 'Stillness' });
  if (!swapping) tryPlay();
  draw(); animate();
}
function pause() { want = false; state = 'paused'; audio.pause(); draw(); }
function end(done) {
  session++; giveUp(); swapping = false; state = 'idle'; want = false; finished = done; position = 0; audio.pause();
  if (made === settings() && audio.src === url && audio.readyState) { cancel(); audio.currentTime = 0; ready = true; } else prepare();
  draw(); $(ready ? 'play' : 'dim').focus({ preventScroll: true });
}
$('play').onclick = () => failed ? prepare() : state === 'playing' ? pause() : play();
$('stop').onclick = () => end(false);
audio.onended = () => { if (state === 'playing' && !swapping) end(true); };
// These also fire for the lock screen, headphones and phone calls.
audio.onpause = () => { if (state === 'playing' && !swapping && !audio.ended && audio.paused) { want = false; state = 'paused'; draw(); } };
audio.onplay = () => { if (swapping || state === 'playing') return; if (state === 'idle' && !ready) audio.pause(); else play(); };
audio.ontimeupdate = () => { if (state !== 'idle' && !swapping) { position = audio.currentTime; tick(); } };
// After switching apps, an iPhone can leave a track "playing" with its clock stopped and send no event
// (https://bugs.webkit.org/show_bug.cgi?id=323022). Pausing and playing again frees it.
document.addEventListener('visibilitychange', async () => {
  const before = audio.currentTime, mine = session; if (document.hidden) return;
  await new Promise(r => setTimeout(r, 1500));
  if (mine !== session || state !== 'playing' || swapping || audio.paused || audio.currentTime !== before) return;
  swapping = true; audio.pause(); const again = start(mine); busy = again; await again;
  if (mine === session) settle();
});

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
  $('choices').hidden = !idle; $('stop').hidden = idle; $('play').disabled = idle && !ready && !failed;
  $('play').textContent = idle ? (ready ? 'Start' : failed ? 'Try again' : 'Getting ready…') : state === 'playing' ? 'Pause' : 'Resume';
  document.querySelectorAll('[data-key]').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === prefs.key));
  const said = idle ? (finished ? 'Finished.' : '') + (ready ? ' Ready to start.' : '') : ''; if ($('said').textContent !== said) $('said').textContent = said;
  const list = SESSIONS[prefs.key].lengths; // rebuilt only when the choices differ, so that focus stays put
  if ($('lengths').dataset.list !== String(list)) {
    $('lengths').dataset.list = String(list);
    $('lengths').replaceChildren(...list.map(n => { const b = document.createElement('button'); b.textContent = n + ' min'; b.value = n; b.onclick = () => { if (list.length > 1) prefs.minutes = n; finished = false; change(); }; return b; }));
  }
  for (const b of $('lengths').children) b.setAttribute('aria-pressed', +b.value === minutes());
  ['ending', 'words', 'sound'].forEach(press); tick();
}
for (const [k, s] of Object.entries(SESSIONS)) {
  const b = document.createElement('button'), n = document.createElement('strong'); b.dataset.key = k; n.textContent = s.name; b.append(n, s.blurb);
  b.onclick = () => { prefs.key = k; prefs.sound = s.sound; finished = false; change(); }; $('cards').append(b);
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
