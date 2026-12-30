// Sessions and timing. Shared by the page, the sound worker and the tests.
(function (root) {
  // Two sets of words. "say" is what the voice says when it differs from the screen:
  // it cannot make the Arabic q, and "Qalb" (heart) came out like "kalb" (dog).
  const WORDS = {
    heart: [
      ['open', 'Place all racing thoughts, worries, and noise of the outer marketplace into the box, and close the lid. Step inside.'],
      ['breathe', 'Inhale calmly. Pause briefly and listen for the pulse of your heartbeat. Exhale slowly and let your chest and shoulders release, like a ship resting on the ocean.'],
      ['settle', 'Let the body grow heavy and still. Drop your attention out of your head and rest softly in your Qalb, the spiritual heart.', 'Let the body grow heavy and still. Drop your attention out of your head and rest softly in your spiritual heart.'],
      ['anchor', 'On each inhale, release everything that is not real. On each exhale, rest silently in Truth and Source. Whenever the mind wanders, return gently to the heart.'],
      ['widen', 'Let the boundary between your heart and the space around you dissolve. Rest in stillness, patience, and gratitude.'],
      ['return', 'Return gently to waking awareness, carrying this stillness, clarity, and confidence into your day. Wiggle your fingers and toes.']
    ],
    gentle: [
      ['open', 'Set down all passing worries, desires, and restless thoughts inside the box. Close the lid. They are not who you are.'],
      ['breathe', 'Feel the cool air entering your nostrils. Inhale patience and peace. Exhale with a gentle hum, releasing tension.'],
      ['settle', 'Surround yourself in a balloon of warmth and mercy. Cultivate patience, compassion, and contentment. Love all lives as your own.'],
      ['anchor', "Count slowly from one to ten. Body asleep, mind awake. Whenever the mind wanders, return gently to the heart's stillness. The returning is the practice."],
      ['return', 'Count back from ten to one. Wiggle your fingers and toes. Return with clarity, calm confidence, and steady memory.']
    ]
  };
  const SESSIONS = {
    reset: { name: 'Quick reset', blurb: 'For days when sitting still feels hard', lengths: [5], carrier: 160, sound: 'sea', from: 10, hold: 6 },
    still: { name: 'Still body', blurb: 'Body resting, mind awake. 10 to 4 Hz', lengths: [15, 25, 40], carrier: 150, sound: 'sea', from: 10, hold: 4 },
    deep: { name: 'Deeper rest', blurb: 'Lower and darker. 10 to 3.5 Hz', lengths: [15, 25, 40], carrier: 130, sound: 'brown', from: 10, hold: 3.5 },
    open: { name: 'Open awareness', blurb: '4.5 Hz with a faint 14 to 16 Hz layer', lengths: [15, 25, 40], carrier: 150, sound: 'sea', from: 10, hold: 4.5, layer: true }
  };
  const BREATH = { in: 4, hold: 4, out: 6 };
  // seconds: how long each recording lasts, by name such as "heart-open".
  function build(key, minutes, words, ending, seconds) {
    const s = SESSIONS[key], d = minutes * 60, brief = minutes === 5, wake = ending === 'wake', cues = [], stages = [];
    const len = k => seconds[words + '-' + k], text = k => (WORDS[words].find(w => w[0] === k) || [])[1];
    const say = (k, t) => { cues.push({ t, name: words + '-' + k, text: text(k), seconds: len(k) }); return t + len(k); };
    stages.push([0, 'Arriving']);
    let t = say('open', 5) + (brief ? 4 : 10);
    stages.push([t, 'Breathing']);
    t = say('breathe', t) + 3;
    const breath = { ...BREATH, from: t, to: t + 14 * (brief ? 4 : 8) };
    t = breath.to + 3;
    stages.push([t, 'Settling']);
    t = say('settle', t) + (brief ? 6 : 25);
    stages.push([t, 'Resting']);
    const deep = say('anchor', t), back = d - (wake ? (brief ? 50 : 180) : 30);
    if (s.layer && text('widen')) { const w = Math.round(deep + (back - deep) * 0.4); say('widen', w); stages.push([w, 'Opening']); }
    stages.push([back, wake ? 'Returning' : 'Fading out']);
    if (wake) say('return', d - len('return') - 15);
    const half = breath.from + (deep - breath.from) / 2;
    const beats = [[0, s.from], [breath.from, s.from], [half, Math.max(6, s.hold)], [deep + 1, s.hold], [back, s.hold]];
    beats.push(wake ? [d - 15, 12] : [d, s.hold]);
    return { duration: d, fadeIn: 1.5, fadeOut: wake ? 8 : 30, cues, stages, breath, beats, layer: !!s.layer, carrier: s.carrier };
  }
  root.Plan = { WORDS, SESSIONS, BREATH, build };
  if (typeof module !== 'undefined') module.exports = root.Plan;
})(typeof self !== 'undefined' ? self : globalThis);
