// Kabur dari Dapur — suara: semua disintesis WebAudio, tanpa file eksternal.
// AudioContext dibuat pada gestur pertama pemain (kebijakan browser).
let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      startAmbient();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq) {
  if (muted) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = filterFreq || 800;
  const g = c.createGain();
  g.gain.value = vol || 0.15;
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
}

// Pad malam yang pelan: dua osilator detune + LFO, jalan terus di latar.
function startAmbient() {
  const c = ctx;
  const g = c.createGain();
  g.gain.value = 0.035;
  g.connect(master);
  const o1 = c.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = 110;
  const o2 = c.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = 164.8;
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoG = c.createGain();
  lfoG.gain.value = 0.015;
  lfo.connect(lfoG);
  lfoG.connect(g.gain);
  o1.connect(g);
  o2.connect(g);
  o1.start();
  o2.start();
  lfo.start();
}

export const sfx = {
  unlock() { ensure(); },
  toggleMute() { muted = !muted; return muted; },
  step() { noiseBurst(0.06, 0.05, 500); },
  pickup() { tone(880, 0.12, 'sine', 0.18, 1320); },
  feather() {
    tone(660, 0.12, 'triangle', 0.22);
    setTimeout(() => tone(990, 0.18, 'triangle', 0.22), 90);
    setTimeout(() => tone(1320, 0.25, 'triangle', 0.2), 180);
  },
  door() { tone(220, 0.4, 'sawtooth', 0.12, 440); },
  alert() {
    tone(392, 0.14, 'square', 0.14);
    setTimeout(() => tone(523, 0.2, 'square', 0.14), 130);
  },
  suspicious() { tone(330, 0.18, 'triangle', 0.14, 262); },
  caught() {
    tone(220, 0.3, 'sawtooth', 0.2, 110);
    setTimeout(() => tone(147, 0.45, 'sawtooth', 0.2, 73), 200);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) =>
      setTimeout(() => tone(f, 0.3, 'triangle', 0.2), i * 120));
  },
  lose() {
    [392, 330, 262, 196].forEach((f, i) =>
      setTimeout(() => tone(f, 0.35, 'sawtooth', 0.14), i * 160));
  },
};
