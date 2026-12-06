export const PIE_MUSIC_RATE = 24_000;
export const PIE_MUSIC_GAIN = .22;
export const DEFAULT_MUSIC_VOLUME = .65;

const beatSeconds = 60 / 124;
const tau = 2 * Math.PI;
type Voice = 'bass' | 'keys' | 'mallet' | 'kick' | 'rim' | 'brush';
const duration: Record<Voice, number> = { bass: .49, keys: .56, mallet: .43, kick: .19, rim: .11, brush: .10 };
type Bar = { root: number; chord: number[]; hook: [number, number][] };

// An original swing groove with an opening hook, a quieter bridge, and a turnaround.
const score: Bar[] = [
  { root: 41, chord: [53, 57, 60, 62], hook: [[.56, 69], [1.05, 72], [1.56, 74], [2.57, 72], [3.10, 69]] },
  { root: 38, chord: [53, 57, 60, 65], hook: [[.56, 65], [1.32, 69], [2.08, 72], [2.56, 69], [3.56, 67]] },
  { root: 46, chord: [53, 58, 62, 65], hook: [[.08, 65], [.58, 67], [1.54, 70], [2.59, 74], [3.12, 72]] },
  { root: 36, chord: [52, 55, 58, 62], hook: [[.07, 70], [1.57, 67], [2.05, 64], [3.55, 67]] },
  { root: 41, chord: [53, 57, 60, 62], hook: [[.56, 69], [1.05, 72], [1.56, 74], [2.55, 77], [3.11, 76]] },
  { root: 45, chord: [55, 57, 61, 64], hook: [[.56, 73], [1.36, 69], [2.07, 64], [3.08, 67]] },
  { root: 43, chord: [53, 58, 62, 65], hook: [[.05, 70], [1.54, 74], [2.07, 77], [2.58, 74], [3.57, 70]] },
  { root: 36, chord: [52, 55, 58, 62], hook: [[.08, 72], [1.08, 67], [1.58, 64], [2.60, 67]] },
  { root: 38, chord: [53, 57, 60, 65], hook: [[.08, 65], [1.56, 69], [2.65, 72]] },
  { root: 43, chord: [53, 59, 62, 65], hook: [[.56, 71], [1.56, 74], [3.10, 69]] },
  { root: 43, chord: [53, 58, 62, 65], hook: [[.08, 70], [1.08, 67], [2.58, 65]] },
  { root: 36, chord: [52, 55, 58, 62], hook: [[.55, 67], [1.59, 72], [2.09, 70], [3.31, 67]] },
  { root: 41, chord: [53, 57, 60, 62], hook: [[.56, 69], [1.05, 72], [1.56, 74], [2.57, 72], [3.10, 69]] },
  { root: 46, chord: [53, 58, 62, 67], hook: [[.07, 70], [1.54, 74], [2.05, 77], [2.58, 79], [3.57, 77]] },
  { root: 43, chord: [53, 58, 62, 65], hook: [[.08, 74], [.57, 70], [1.61, 67], [2.62, 70], [3.11, 69]] },
  { root: 36, chord: [52, 55, 58, 62], hook: [[.08, 67], [1.57, 64], [2.10, 58], [3.08, 64], [3.58, 67]] },
];

function renderVoice(voice: Voice, midi: number): Float32Array {
  const length = duration[voice];
  const pcm = new Float32Array(Math.round(length * PIE_MUSIC_RATE));
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  let seed = 5281;
  let filtered = 0;
  for (let i = 0; i < pcm.length; i++) {
    const age = i / PIE_MUSIC_RATE;
    const phase = tau * frequency * age;
    const attack = Math.min(1, age / (voice === 'keys' ? .013 : .004));
    const release = Math.min(1, (length - age) / .031);
    let signal: number;
    switch (voice) {
      case 'bass':
        signal = .76 * Math.sin(phase) * Math.exp(-age * 5) +
          .22 * Math.sin(2 * phase) * Math.exp(-age * 13) + .09 * Math.sin(3 * phase) * Math.exp(-age * 22);
        break;
      case 'keys':
        signal = Math.sin(phase + .51 * Math.sin(phase * 2.01) * Math.exp(-age * 12)) * Math.exp(-age * 5.2);
        break;
      case 'mallet':
        signal = .82 * Math.sin(phase) * Math.exp(-age * 10.2) +
          .14 * Math.sin(phase * 3.99) * Math.exp(-age * 42) + .065 * Math.sin(phase * 8.97) * Math.exp(-age * 75);
        break;
      case 'kick':
        signal = Math.sin(tau * (49 * age + 1.24 * (1 - Math.exp(-age * 39)))) * Math.exp(-age * 23);
        break;
      case 'rim':
      case 'brush': {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 0x80000000 - 1;
        filtered += .22 * (noise - filtered);
        signal = voice === 'rim'
          ? (.49 * Math.sin(tau * 572 * age) + .32 * Math.sin(tau * 856 * age) + .45 * filtered) * Math.exp(-age * 59)
          : (noise - filtered) * Math.exp(-age * 39);
        break;
      }
    }
    pcm[i] = signal * attack * release;
  }
  return pcm;
}

export function renderPieMusic(): [Float32Array, Float32Array] {
  const frames = Math.round(score.length * 4 * beatSeconds * PIE_MUSIC_RATE);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const voices = new Map<string, Float32Array>();

  function mix(voice: Voice, midi: number, beat: number, level: number, pan = 0): void {
    const key = voice + ':' + midi;
    let pcm = voices.get(key);
    if (!pcm) {
      pcm = renderVoice(voice, midi);
      voices.set(key, pcm);
    }
    let frame = Math.round(beat * beatSeconds * PIE_MUSIC_RATE) % frames;
    const leftGain = level * (1 - pan);
    const rightGain = level * (1 + pan);
    for (const sample of pcm) {
      left[frame] += sample * leftGain;
      right[frame] += sample * rightGain;
      if (++frame === frames) frame = 0;
    }
  }

  score.forEach(({ root, chord, hook }, bar) => {
    const beat = bar * 4;
    const bridge = bar >= 8 && bar < 12;
    const next = score[(bar + 1) % score.length];
    mix('bass', root, beat, .18);
    mix('bass', root + 12, beat + 1.52, .105);
    mix('bass', root + 7, beat + 2.03, .138);
    mix('bass', next.root - 2, beat + 3.56, .09);
    chord.forEach((midi, index) => {
      const pan = (index - 1.5) * .20;
      mix('keys', midi, beat + .07 + index * .018, .037, pan);
      mix('keys', midi, beat + 1.56 + index * .012, .028, pan);
      mix('keys', midi, beat + (bridge ? 2.93 : 3.13) + index * .012, .033, pan);
    });
    hook.forEach(([at, midi], index) => {
      const level = (index % 3 === 0 ? .133 : .096) * (bridge ? .79 : 1);
      mix('mallet', midi, beat + at, level, .16);
      mix('mallet', midi, beat + at + .24, level * .17, -.32);
    });
    mix('kick', 0, beat, bridge ? .095 : .152);
    mix('kick', 0, beat + (bar % 2 ? 2.56 : 2.02), .111);
    mix('rim', 0, beat + 1.03, .087, -.12);
    mix('rim', 0, beat + 3.02, .096, -.12);
    for (const at of [.56, 1.56, 2.56, 3.56]) mix('brush', 0, beat + at, .045, .21);
    if (bar % 4 === 3 && !bridge) mix('rim', 0, beat + 3.73, .055, .14);
  });

  let peak = 0;
  for (const channel of [left, right]) {
    for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  }
  const gain = .76 / peak;
  for (const channel of [left, right]) {
    for (let i = 0; i < frames; i++) channel[i] *= gain;
  }
  return [left, right];
}

