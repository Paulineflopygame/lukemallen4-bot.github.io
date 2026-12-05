/* Original steam, bell and whistle sounds. The buffers are synthesized once
   and reused, so opening the game from disk needs no audio downloads. */
const TicketSounds = (() => {
  const rate = 24000;
  const tau = 2 * Math.PI;

  function engine(samples) {
    let seed = 41, slow = 0, fast = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate, beat = Math.floor(t / 0.24);
      const pulse = Math.max(0, t - beat * 0.24 - (beat % 2 ? 0.025 : 0.008));
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      slow += 0.075 * (noise - slow);
      fast += 0.40 * (noise - fast);
      const steam = (1 - Math.exp(-pulse * 175)) * Math.exp(-pulse * 21);
      const piston = Math.sin(tau * (91 * pulse + 1.2 * (1 - Math.exp(-28 * pulse))));
      const joint = Math.max(0, pulse - 0.104);
      const clack = (1 - Math.exp(-joint * 900)) * Math.exp(-joint * 160) * Math.sin(tau * 806 * joint);
      const edge = Math.min(1, i / 160, (samples.length - 1 - i) / 280);
      samples[i] = edge * (steam * (0.50 * (fast - slow) + 0.11 * piston) + 0.044 * clack);
    }
  }

  function clink(samples) {
    // Two small bell strikes with an inharmonic overtone give the stamp a metallic ring.
    for (const [at, frequency, volume] of [[0, 1397, 0.19], [0.048, 1865, 0.14]]) {
      const start = Math.round(at * rate);
      for (let i = start; i < samples.length; i++) {
        const t = (i - start) / rate;
        const attack = Math.min(1, t / 0.0025);
        const ring = Math.sin(tau * frequency * t) * Math.exp(-t * 15);
        const overtone = Math.sin(tau * frequency * 2.63 * t) * Math.exp(-t * 37);
        samples[i] += volume * attack * (ring + 0.28 * overtone);
      }
    }
  }

  function fanfare(samples) {
    // A rising whistle phrase resolves over a soft two-note chord.
    const notes = [
      [0.00, 392.00, 0.20, 0.18], [0.19, 493.88, 0.19, 0.18],
      [0.38, 587.33, 0.25, 0.19], [0.69, 783.99, 0.71, 0.17],
      [0.70, 392.00, 0.75, 0.075], [0.71, 493.88, 0.69, 0.055]
    ];
    for (const [at, hz, duration, volume] of notes) {
      const start = Math.round(at * rate), end = Math.min(samples.length, Math.round((at + duration) * rate));
      for (let i = start; i < end; i++) {
        const t = (i - start) / rate;
        const envelope = Math.min(1, t / 0.025) * Math.min(1, (duration - t) / 0.13) * Math.exp(-0.9 * t);
        const phase = tau * hz * t + 0.14 * Math.sin(tau * 5.2 * t);
        samples[i] += volume * envelope * (Math.sin(phase) + 0.19 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase));
      }
    }
  }

  const clips = {
    train: { seconds: 0.96, fill: engine },
    stamp: { seconds: 0.45, fill: clink },
    finish: { seconds: 1.46, fill: fanfare }
  };

  function create(initiallyEnabled) {
    let enabled = initiallyEnabled, context = null, train = null;
    const buffers = new Map(), active = new Map();

    function unlock() {
      if (!enabled) return;
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        context ||= new Context();
        if (context.state !== 'running') context.resume().catch(() => {});
      } catch { /* The visual signals also cover browsers without audio output. */ }
    }

    function play(name, loop = false, seconds) {
      if (!enabled || !context || document.hidden) return null;
      if (!buffers.has(name)) {
        const clip = clips[name], buffer = context.createBuffer(1, Math.round(rate * clip.seconds), rate);
        clip.fill(buffer.getChannelData(0));
        buffers.set(name, buffer);
      }
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffers.get(name);
      source.loop = loop;
      source.connect(gain); gain.connect(context.destination);
      active.set(source, gain);
      source.onended = () => {
        source.disconnect(); gain.disconnect(); active.delete(source);
      };
      if (seconds === undefined) source.start();
      else {
        const now = context.currentTime;
        gain.gain.setValueAtTime(1, now + seconds - 0.015);
        gain.gain.linearRampToValueAtTime(0, now + seconds);
        source.start(now, 0, seconds);
      }
      return source;
    }

    function stop(source) {
      const gain = active.get(source);
      if (!gain) return;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.016);
      source.stop(now + 0.018);
      active.delete(source);
    }

    function stopTrain() { stop(train); train = null; }
    function stopAll() { for (const source of active.keys()) stop(source); train = null; }
    return {
      get enabled() { return enabled; },
      setEnabled(value) { enabled = value; if (enabled) unlock(); else stopAll(); },
      unlock, stopTrain, stopAll,
      startTrain() { stopTrain(); train = play('train', true); },
      shortRide() { play('train', false, 0.12); },
      stamp() { play('stamp'); },
      finish() { play('finish'); }
    };
  }
  return { create };
})();
