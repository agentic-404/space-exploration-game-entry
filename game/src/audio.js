// Sound, all of it synthesised with the Web Audio API (no files, no network): a low ambient drone,
// an engine rumble that follows the burn, and short tones for a ping, a find, a hit, a dock. The
// audio context only starts after the first key press or click, as browsers require.

export function createAudio() {
  let context = null;
  let master = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;

  function noiseBuffer(seconds) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let index = 0; index < data.length; index += 1) {
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.2;
      data[index] = last;
    }
    return buffer;
  }

  function start() {
    if (context !== null) return;
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    context = new Context();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(context.destination);
    // The engine: looping brown noise through a low-pass filter whose cutoff and level follow the burn.
    const rumble = context.createBufferSource();
    rumble.buffer = noiseBuffer(2);
    rumble.loop = true;
    engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 160;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    rumble.connect(engineFilter).connect(engineGain).connect(master);
    rumble.start();
    // The ambient drone: two detuned low sines and a slow tremolo.
    const drone = context.createGain();
    drone.gain.value = 0.05;
    drone.connect(master);
    for (const [frequency, detune] of [[55, 0], [82.4, 7], [110.5, -5]]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      oscillator.connect(drone);
      oscillator.start();
    }
    const lfo = context.createOscillator();
    const depth = context.createGain();
    lfo.frequency.value = 0.12;
    depth.gain.value = 0.025;
    lfo.connect(depth).connect(drone.gain);
    lfo.start();
  }

  /** A tone with a quick attack and an exponential fade; optionally sliding to another pitch. */
  function tone(frequency, seconds, type, volume, slideTo, delay = 0) {
    if (context === null || muted) return;
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.05);
  }

  /** A short burst of filtered noise: a hit, a crackle, a whoosh. */
  function burst(seconds, frequency, volume, type = 'lowpass', delay = 0) {
    if (context === null || muted) return;
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(seconds + 0.1);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(at);
    source.stop(at + seconds + 0.1);
  }

  const events = {
    ping: () => {
      tone(620, 0.9, 'sine', 0.22, 1500);
      tone(1240, 0.9, 'sine', 0.08, 3000, 0.04);
    },
    blip: () => tone(1900, 0.09, 'triangle', 0.1),
    discovery: () => [523.3, 659.3, 784, 1046.5].forEach((note, index) => tone(note, 0.55, 'triangle', 0.16, undefined, index * 0.11)),
    loot: () => {
      tone(880, 0.12, 'square', 0.06);
      tone(1320, 0.2, 'square', 0.06, undefined, 0.09);
    },
    hit: () => {
      burst(0.35, 420, 0.5);
      tone(90, 0.3, 'sawtooth', 0.2, 40);
    },
    land: () => {
      burst(0.8, 300, 0.35);
      tone(120, 0.7, 'sine', 0.25, 50);
    },
    dock: () => {
      tone(200, 0.25, 'square', 0.1, 140);
      tone(300, 0.3, 'triangle', 0.14, undefined, 0.2);
      tone(450, 0.45, 'triangle', 0.12, undefined, 0.4);
    },
    launch: () => burst(1.1, 700, 0.3, 'bandpass'),
    fragment: () => [261.6, 329.6, 392, 523.3, 659.3].forEach((note, index) => tone(note, 2.2, 'sawtooth', 0.05, undefined, index * 0.12)),
    warn: () => {
      tone(660, 0.14, 'square', 0.08);
      tone(660, 0.14, 'square', 0.08, undefined, 0.22);
    },
    arrive: () => tone(990, 0.4, 'sine', 0.14),
    region: () => burst(1.2, 900, 0.18, 'bandpass'),
    mine: () => burst(0.09, 2400, 0.22, 'highpass'),
    click: () => tone(1100, 0.05, 'square', 0.04),
  };

  return {
    /** Start (or resume) the audio on a user gesture. */
    unlock() {
      start();
      if (context !== null && context.state === 'suspended') context.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master !== null) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    isMuted: () => muted,
    /** Called every frame with the engines' state: the rumble follows the burn. */
    engine(burn) {
      if (context === null || engineGain === null) return;
      const level = burn.thrusting ? (burn.boosting ? 0.5 : 0.28) * (0.5 + burn.power) : burn.retro ? 0.12 : 0;
      engineGain.gain.setTargetAtTime(muted ? 0 : level, context.currentTime, 0.08);
      engineFilter.frequency.setTargetAtTime(burn.boosting ? 420 : 170 + burn.power * 120, context.currentTime, 0.1);
    },
    play(name) {
      events[name]?.();
    },
  };
}
