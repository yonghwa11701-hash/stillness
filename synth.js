// Turns a session plan into one stereo WAV: background, breathing tone, recorded voice, tones.
// Everything is in a single plain audio track because iPhones suspend live web audio and built-in speech on lock.
// Runs as a Web Worker in the app and as a module in tests.
(function (root) {
  const CLIP_RATE = 16000; // voice clips arrive at this rate
  // Best quality that keeps every track under 120 MB. Tones need two channels; long sessions without them use one.
  function format(seconds, tones) {
    if (seconds <= 1800) return { rate: 16000, channels: 2 };
    if (!tones) return { rate: 16000, channels: 1 };
    return { rate: seconds <= 2700 ? 11025 : 8000, channels: 2 };
  }
  function resample(x, rate) { // windowed sinc, so lower rates don't add hiss to the voice
    if (rate === CLIP_RATE) return x;
    const step = CLIP_RATE / rate, out = new Float32Array(Math.floor(x.length / step)), W = 16, f = 0.92 / step;
    for (let i = 0; i < out.length; i++) {
      const c = i * step; let sum = 0;
      for (let k = Math.max(0, Math.ceil(c - W)); k <= Math.min(x.length - 1, c + W); k++) {
        const u = k - c, s = u ? Math.sin(Math.PI * f * u) / (Math.PI * u) : f;
        sum += x[k] * s * (0.5 + 0.5 * Math.cos(Math.PI * u / W));
      }
      out[i] = sum;
    }
    return out;
  }
  function at(points, t) {
    for (let i = 1; i < points.length; i++) {
      const [t0, a] = points[i - 1], [t1, b] = points[i];
      if (t <= t1) return a + (b - a) * (t - t0) / (t1 - t0);
    }
    return points[points.length - 1][1];
  }
  const DUCK = 0.2; // how far the background drops while the voice speaks
  // 0 at the start of a breath, 1 at the top of the in-breath, back to 0.
  function breathLevel(b, t) {
    if (!b || t < b.from || t >= b.to) return 0;
    const p = (t - b.from) % (b.in + b.hold + b.out);
    if (p < b.in) return (1 - Math.cos(Math.PI * p / b.in)) / 2;
    return p < b.in + b.hold ? 1 : (1 + Math.cos(Math.PI * (p - b.in - b.hold) / b.out)) / 2;
  }
  // The base pitch glides up and down by 12 Hz every 3.5 minutes. The gap between the ears is not affected.
  const drift = (t, on) => on ? 12 * Math.sin(2 * Math.PI * t / 210) : 0;
  const layerBeat = t => 15 + Math.sin(2 * Math.PI * t / 120); // 14 to 16 Hz
  function header(bytes, rate, channels) {
    const v = new DataView(new ArrayBuffer(44));
    const s = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * channels * 2, true); v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true);
    s(36, 'data'); v.setUint32(40, bytes, true);
    return v.buffer;
  }
  const soft = x => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((a - 0.7) / 0.29)); };
  // Background sounds. Each returns a function giving [left, right] into o, sample by sample.
  const beds = {
    sea(rate, rnd, lp) { // every wave has its own length, size and side; a brighter wash follows each crest
      const kLow = lp(70), kMid = lp(900), kHi = lp(2600), chance = () => (rnd() + 1) / 2;
      let ll = 0, lr = 0, ml = 0, mr = 0, hl = 0, hr = 0, p = 0.55, len = 11, size = 0.8, pan = 0, next = [11, 0.8, 0], e = 0, w = 0, n = 0;
      return o => {
        if (n++ % 64 === 0) {
          p += 64 / rate / len;
          if (p >= 1) { p -= 1; [len, size, pan] = next; next = [8 + 8 * chance(), 0.45 + 0.55 * chance(), 0.5 * rnd()]; }
          const rise = p < 0.42 ? (1 - Math.cos(Math.PI * p / 0.42)) / 2 : (1 + Math.cos(Math.PI * (p - 0.42) / 0.58)) / 2;
          e += 0.05 * (rise * size - e); w += (e > w ? 0.03 : 0.006) * (e * e - w);
        }
        const a = rnd(), b = rnd();
        ll += kLow * (a - ll); lr += kLow * (b - lr);
        ml += kMid * (a - ml); mr += kMid * (b - mr); hl += kHi * (a - hl); hr += kHi * (b - hr);
        const low = 1.5 + 1.6 * e, wash = 0.34 * w;
        o[0] = ll * low + (hl - ml) * wash * (1 - pan); o[1] = lr * low + (hr - mr) * wash * (1 + pan);
      };
    },
    rain(rate, rnd, lp) { // steady rain that slowly eases and thickens, with single drops close by
      const k = lp(1500), kb = lp(180), p = 14 / rate, chance = () => (rnd() + 1) / 2;
      let l = 0, r = 0, bl = 0, br = 0, n = 0, g = 1, goal = 1;
      const drops = [{ a: 0, d: 0, f: 0, x: 0 }, { a: 0, d: 0, f: 0, x: 0 }];
      return o => {
        if (n++ % rate === 0) { if (chance() < 0.12) goal = 0.7 + 0.5 * chance(); }
        g += (goal - g) / (rate * 4);
        const a = rnd(), b = rnd();
        l += k * (a - l); r += k * (b - r); bl += kb * (l - bl); br += kb * (r - br);
        o[0] = (l - 0.7 * bl) * 0.3 * g; o[1] = (r - 0.7 * br) * 0.3 * g;
        for (let c = 0; c < 2; c++) {
          const q = drops[c];
          if (q.a < 0.002 && chance() < p * g) { const z = chance(); q.a = 0.02 + 0.12 * z * z * z; q.d = Math.exp(-1 / (rate * (0.004 + 0.008 * chance()))); q.f = 6.2832 * (900 + 1900 * chance()) / rate; q.x = 0; }
          if (q.a >= 0.002) { o[c] += q.a * Math.sin(q.x); q.x += q.f; q.a *= q.d; }
        }
      };
    },
    brown(rate, rnd, lp) { // even and deep
      const k = lp(35), k2 = lp(500); let l = 0, r = 0, x = 0, y = 0;
      return o => { const a = rnd(), b = rnd(); l += k * (a - l); r += k * (b - r); x += k2 * (l - x); y += k2 * (r - y); o[0] = x * 2.9; o[1] = y * 2.9; };
    }
  };
  const LEVEL = { sea: 0.85, rain: 1.35, brown: 0.9 };
  const CAP = 0.7; // nothing is ever louder than this share of full volume
  // mix: { tone, noise, voice: 0..1, sound: 'sea' | 'rain' | 'brown', chord, drift: bool }. clips: Float32Array per cue at CLIP_RATE.
  function render(plan, mix, clips) {
    const tone = plan.beats ? mix.tone * 0.22 : 0, { rate, channels } = format(plan.duration, tone > 0);
    const total = Math.round(plan.duration * rate), parts = [header(total * channels * 2, rate, channels)];
    const TAU = Math.PI * 2, block = rate * 10, b = plan.breath;
    let seed = 20261230; // fixed, so a changed mix keeps the same background pattern (unless the sample rate changes too)
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };
    const lp = hz => 1 - Math.exp(-TAU * hz / rate), kDuck = lp(1);
    const name = beds[mix.sound] ? mix.sound : 'sea', bed = beds[name](rate, rnd, lp), o = [0, 0];
    const wide = Math.sqrt(rate / 8000) * LEVEL[name] * mix.noise; // same loudness at every rate
    const speech = (clips || []).map((c, i) => { const a = Math.round(plan.cues[i].t * rate), x = resample(c, rate); return { a, z: a + x.length, c: x }; });
    // [multiple of the base pitch, loudness, left phase, right phase]. The last one carries the faster layer.
    const voices = (mix.chord ? [[1, 0.6], [2, 0.27], [4, 0.13]] : [[1, 1]]).map(v => [...v, 0, 0]);
    if (plan.layer) voices.push([1.5, 0.22, 0, 0]);
    let beat = 0, fast = 0, base = plan.carrier, duck = 1, s = 0;
    for (let start = 0; start < total; start += block) {
      const n = Math.min(block, total - start), out = new Int16Array(n * channels);
      for (let i = 0; i < n; i++) {
        const k = start + i, t = k / rate;
        while (s < speech.length && k >= speech[s].z) s++;
        const talking = mix.voice > 0 && s < speech.length && k >= speech[s].a;
        duck += kDuck * ((talking ? DUCK : 1) - duck);
        const g = Math.min(1, t / plan.fadeIn, (plan.duration - t) / plan.fadeOut), env = g * g;
        bed(o);
        const level = wide * env * duck;
        let l = o[0] * level, r = o[1] * level, mid = 0;
        if (tone) {
          const loud = tone * env * (0.3 + 0.7 * (duck - DUCK) / (1 - DUCK)); // tones also drop while the voice speaks
          if (i % 80 === 0) { beat = at(plan.beats, t); fast = layerBeat(t); base = plan.carrier + drift(t, mix.drift); }
          for (let j = 0; j < voices.length; j++) {
            const q = voices[j], gap = (plan.layer && j === voices.length - 1 ? fast : beat) / 2, hz = base * q[0];
            q[2] += TAU * (hz - gap) / rate; if (q[2] > TAU) q[2] -= TAU;
            q[3] += TAU * (hz + gap) / rate; if (q[3] > TAU) q[3] -= TAU;
            l += Math.sin(q[2]) * loud * q[1]; r += Math.sin(q[3]) * loud * q[1];
          }
        }
        if (b && t >= b.from && t < b.to) {
          const v = breathLevel(b, t);
          mid += v * v * 0.1 * (Math.sin(TAU * 294 * t) + 0.6 * Math.sin(TAU * 440 * t));
        }
        if (talking) mid += speech[s].c[k - speech[s].a] * mix.voice * 1.4;
        if (channels === 1) out[i] = soft(l + mid) * CAP * 32767;
        else { out[2 * i] = soft(l + mid) * CAP * 32767; out[2 * i + 1] = soft(r + mid) * CAP * 32767; }
      }
      parts.push(out.buffer);
    }
    return parts;
  }
  root.Synth = { render, at, breathLevel, drift, layerBeat, CAP, format, resample, DUCK, LEVEL, CLIP_RATE, SOUNDS: Object.keys(beds) };
  if (typeof module !== 'undefined') module.exports = root.Synth;
  else if (typeof WorkerGlobalScope !== 'undefined') root.onmessage = e => {
    const { plan, mix, clips } = e.data;
    root.postMessage({ blob: new Blob(render(plan, mix, clips), { type: 'audio/wav' }) });
  };
})(typeof self !== 'undefined' ? self : globalThis);
