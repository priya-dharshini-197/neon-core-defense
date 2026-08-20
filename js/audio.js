// js/audio.js
// Fully synthesized sound engine — no external audio files needed.

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const masterGain = audioCtx.createGain();
masterGain.gain.value = 0.5;
masterGain.connect(audioCtx.destination);

const delayNode = audioCtx.createDelay();
delayNode.delayTime.value = 0.14;
const feedback = audioCtx.createGain();
feedback.gain.value = 0.22;
const delayWet = audioCtx.createGain();
delayWet.gain.value = 0.16;
delayNode.connect(feedback);
feedback.connect(delayNode);
delayNode.connect(delayWet);
delayWet.connect(masterGain);

function playTone({ freq = 440, end = freq, duration = 0.15, type = 'sine', gain = 0.25, sendDelay = true } = {}) {
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  if (end !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(end, 1), audioCtx.currentTime + duration);
  g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(gain, audioCtx.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
  osc.connect(g);
  g.connect(masterGain);
  if (sendDelay) g.connect(delayNode);
  osc.start();
  osc.stop(audioCtx.currentTime + duration + 0.02);
}

function playNoise({ duration = 0.15, gain = 0.2, filterFreq = 1200, filterType = 'bandpass' } = {}) {
  const size = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
  const buffer = audioCtx.createBuffer(1, size, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterFreq;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(gain, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start();
  src.stop(audioCtx.currentTime + duration + 0.02);
}

export const sfx = {
  fire: () => playTone({ freq: 900, end: 1500, duration: 0.07, type: 'square', gain: 0.12 }),
  block: () => { playTone({ freq: 260, end: 150, duration: 0.12, type: 'triangle', gain: 0.2 }); playNoise({ duration: 0.08, gain: 0.1, filterFreq: 2200 }); },
  kill: () => { playTone({ freq: 560, end: 180, duration: 0.14, type: 'sawtooth', gain: 0.16 }); playNoise({ duration: 0.06, gain: 0.08, filterFreq: 3200 }); },
  coreHit: () => { playTone({ freq: 110, end: 55, duration: 0.32, type: 'sawtooth', gain: 0.32 }); playNoise({ duration: 0.25, gain: 0.22, filterFreq: 380, filterType: 'lowpass' }); },
  overcharge: () => { [0, 1, 2].forEach((i) => setTimeout(() => playTone({ freq: 440 + i * 220, duration: 0.18, type: 'sine', gain: 0.2 }), i * 70)); },
  waveStart: () => playTone({ freq: 520, end: 780, duration: 0.28, type: 'sine', gain: 0.18 }),
  gameOver: () => playTone({ freq: 300, end: 55, duration: 0.9, type: 'sawtooth', gain: 0.28 }),
  boot: () => playTone({ freq: 180, end: 900, duration: 0.5, type: 'sine', gain: 0.16 }),
  bossHit: () => { playTone({ freq: 700, end: 260, duration: 0.16, type: 'square', gain: 0.2 }); playNoise({ duration: 0.1, gain: 0.12, filterFreq: 2600 }); },
  bossMiss: () => playTone({ freq: 180, end: 120, duration: 0.08, type: 'sine', gain: 0.08 }),
  sectorClear: () => { [0, 1, 2, 3].forEach((i) => setTimeout(() => playTone({ freq: 440 + i * 160, duration: 0.22, type: 'sine', gain: 0.2 }), i * 90)); },
  highscore: () => { [0, 1, 2, 3, 4].forEach((i) => setTimeout(() => playTone({ freq: 500 + i * 140, duration: 0.3, type: 'triangle', gain: 0.22 }), i * 80)); },
};

let droneOsc1, droneOsc2, droneGain;

export function resumeAudio() {
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

export function startDrone() {
  droneGain = audioCtx.createGain();
  droneGain.gain.value = 0.0001;
  droneGain.gain.exponentialRampToValueAtTime(0.05, audioCtx.currentTime + 1.2);
  droneGain.connect(masterGain);
  droneOsc1 = audioCtx.createOscillator(); droneOsc1.type = 'sine'; droneOsc1.frequency.value = 55;
  droneOsc2 = audioCtx.createOscillator(); droneOsc2.type = 'sine'; droneOsc2.frequency.value = 55 * 1.5;
  droneOsc1.connect(droneGain); droneOsc2.connect(droneGain);
  droneOsc1.start(); droneOsc2.start();
}

export function stopDrone() {
  if (!droneGain) return;
  droneGain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
  const o1 = droneOsc1, o2 = droneOsc2;
  setTimeout(() => { o1 && o1.stop(); o2 && o2.stop(); }, 700);
  droneOsc1 = droneOsc2 = droneGain = null;
}
