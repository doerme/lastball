let context, output;
let lastImpact = -Infinity;
export let muted = false;

export function setMuted(value) {
  muted = value;
  if (output) output.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.003);
}

// Create or resume the shared context inside a user gesture, including the first settings tap.
export function unlock() {
  if (muted) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!context || context.state === 'closed') {
      context = new Audio();
      lastImpact = -Infinity;
      output = context.createGain();
      output.connect(context.destination);
    }
    if (context.state !== 'running') context.resume()?.catch(() => {});
  } catch {
    context = output = null;
  }
}

export function tone(frequency, volume, duration, slide = 1, wave = 'sine', delay = 0) {
  if (muted || !output) return;
  try {
    const start = context.currentTime + delay;
    const end = start + duration;
    const voice = context.createOscillator();
    const envelope = context.createGain();
    voice.type = wave;
    voice.frequency.setValueAtTime(frequency, start);
    voice.frequency.exponentialRampToValueAtTime(frequency * slide, end);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    voice.connect(envelope).connect(output);
    voice.start(start);
    voice.stop(end);
  } catch {
    context = output = null;
  }
}

export function playUI(action) {
  unlock();
  switch (action) {
    case 'open':
      tone(460, 0.075, 0.14, 1.9);
      break;
    case 'close':
      tone(660, 0.06, 0.12, 0.5);
      break;
    case 'select':
      tone(880, 0.05, 0.075, 0.76, 'triangle');
      break;
    case 'confirm':
      tone(740, 0.065, 0.12, 1.1);
      tone(1180, 0.055, 0.19, 1.04, 'sine', 0.055);
      break;
    case 'error':
      tone(270, 0.065, 0.15, 0.6, 'triangle');
      break;
  }
}

// Each material pairs a short contact sound with its own resonance or echo.
const impacts = {
  silver(pitch, level) {
    tone(1320 * pitch, level, 0.13, 0.95);
    tone(3470 * pitch, level * 0.36, 0.055);
  },
  gold(pitch, level) {
    tone(860 * pitch, level, 0.25, 0.99);
    tone(2010 * pitch, level * 0.42, 0.16);
  },
  jade(pitch, level) {
    tone(990 * pitch, level, 0.105, 0.9, 'triangle');
    tone(1480 * pitch, level * 0.45, 0.18);
  },
  flame(pitch, level) {
    tone(590 * pitch, level * 1.25, 0.16, 0.24, 'triangle');
    tone(1950 * pitch, level * 0.27, 0.045, 0.3, 'sawtooth');
  },
  frost(pitch, level) {
    tone(1940 * pitch, level * 0.75, 0.14);
    tone(3190 * pitch, level * 0.35, 0.2, 1.03, 'sine', 0.014);
  },
  violet(pitch, level) {
    tone(740 * pitch, level * 0.85, 0.115, 2.3, 'triangle');
    tone(1620 * pitch, level * 0.32, 0.09, 0.46);
  },
  void(pitch, level) {
    tone(340 * pitch, level * 1.4, 0.23, 0.32);
    tone(680 * pitch, level * 0.55, 0.08, 0.5, 'triangle');
  },
  galaxy(pitch, level) {
    tone(1100 * pitch, level * 0.8, 0.18, 1.12);
    tone(2200 * pitch, level * 0.42, 0.24, 1.18, 'sine', 0.045);
  },
};

export function playImpact(skin, big, speed) {
  if (muted || context?.state !== 'running') return;
  // Several physics steps can run in one audio render block.
  const now = context.currentTime;
  if (now - lastImpact < 0.034) return;
  lastImpact = now;
  const strength = Math.min(speed / 7, 1);
  const pitch = (big ? 0.7 : 1) * (0.94 + strength * 0.16);
  const level = (big ? 1.15 : 1) * (0.016 + strength * 0.062);
  const strike = impacts[skin] ?? impacts.silver;
  strike(pitch, level);
}
