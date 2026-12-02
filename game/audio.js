// Sound only: every sound is an oscillator (or a short sweep of one) through WebAudio, so the
// game needs no audio files and makes no network request. Everything is guarded: in a browser
// without audio, or before the first gesture, every call is a silent no-op.
export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function blip(startFreq, endFreq, seconds, type, volume) {
    if (!ensure() || muted) return;
    try {
      const now = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), now + seconds);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + seconds + 0.02);
    } catch {
      // A sound that cannot play is skipped, never fatal.
    }
  }

  function startEngine() {
    if (!ensure() || engineOsc !== null) return;
    try {
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = context.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
    } catch {
      engineOsc = null;
    }
  }

  return {
    unlock,
    /** The engine hum follows the speed (0..1) and swells while nitro is on. */
    engine(speedNorm, nitro) {
      if (!ensure() || muted) {
        if (engineGain) engineGain.gain.value = 0;
        return;
      }
      startEngine();
      if (engineOsc === null || engineGain === null) return;
      try {
        const now = context.currentTime;
        engineOsc.frequency.setTargetAtTime(62 + speedNorm * 165 + (nitro ? 55 : 0), now, 0.08);
        engineGain.gain.setTargetAtTime(nitro ? 0.075 : 0.045 + speedNorm * 0.02, now, 0.1);
      } catch {
        // Keep driving even if the hum fails.
      }
    },
    engineOff() {
      if (engineGain) {
        try { engineGain.gain.setTargetAtTime(0, context.currentTime, 0.05); } catch { /* ignore */ }
      }
    },
    coin() { blip(880, 1318, 0.12, 'sine', 0.16); },
    nitroPickup() { blip(320, 980, 0.22, 'triangle', 0.18); },
    crash() { blip(210, 42, 0.35, 'square', 0.22); },
    lap() {
      blip(523, 523, 0.09, 'sine', 0.16);
      window.setTimeout(() => blip(659, 659, 0.09, 'sine', 0.16), 90);
      window.setTimeout(() => blip(784, 784, 0.16, 'sine', 0.18), 180);
    },
    finish() {
      [523, 659, 784, 1046].forEach((freq, index) => {
        window.setTimeout(() => blip(freq, freq, 0.18, 'sine', 0.18), index * 110);
      });
    },
    click() { blip(660, 660, 0.06, 'sine', 0.12); },
    setMuted(value) { muted = value; },
    isMuted() { return muted; },
  };
}
