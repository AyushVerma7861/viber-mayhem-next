import faceSplat from './audio/splat.wav?inline';
import pieRush from './audio/pie-rush.wav?inline';
import { DEFAULT_MUSIC_VOLUME, PIE_MUSIC_GAIN } from './music.ts';

const masterLevel = .8;
const originalLevel = .72 / masterLevel;
const musicFadeSeconds = .06;
type MusicVoice = { source: AudioBufferSourceNode; envelope: GainNode; startedAt: number };

async function decodeClip(context: AudioContext, url: string): Promise<AudioBuffer> {
  const samples = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(samples.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = samples.charCodeAt(i);
  return context.decodeAudioData(bytes.buffer);
}

export class PieSounds {
  private context?: AudioContext;
  private master?: GainNode;
  private musicGain?: GainNode;
  private musicBuffer?: AudioBuffer;
  private musicVoice?: MusicVoice;
  private musicOffset = 0;
  private musicVolume = DEFAULT_MUSIC_VOLUME;
  private effectsVolume = 1;
  private inRound = false;
  private noise?: AudioBuffer;
  private splatBuffer?: AudioBuffer;
  private enabled = false;
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private lastSplatAt = -Infinity;

  unlock(): void {
    if (!window.AudioContext) return;
    if (!this.context) {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = this.enabled ? masterLevel * this.effectsVolume : 0;
      const music = context.createGain();
      music.gain.value = this.enabled ? PIE_MUSIC_GAIN * this.musicVolume : 0;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 12;
      limiter.ratio.value = 5;
      limiter.attack.value = .003;
      limiter.release.value = .12;
      master.connect(limiter).connect(context.destination);
      music.connect(limiter);
      this.context = context;
      this.master = master;
      this.musicGain = music;

      this.noise = context.createBuffer(1, Math.floor(context.sampleRate * .15), context.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;

      void decodeClip(context, faceSplat).then(buffer => { this.splatBuffer = buffer; }).catch(() => {});
      void decodeClip(context, pieRush).then(buffer => {
        this.musicBuffer = buffer;
        this.syncMusic();
      }).catch(() => {});
    }
    if (this.context.state === 'suspended') void this.context.resume().then(() => this.syncMusic()).catch(() => {});
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
    this.applyVolumes();
  }

  setVolumes(music: number, effects: number): void {
    this.musicVolume = music;
    this.effectsVolume = effects;
    this.applyVolumes();
  }

  startRoundMusic(): void {
    this.stopMusic();
    this.musicOffset = 0;
    this.inRound = true;
    this.syncMusic();
  }

  finishRoundMusic(): void {
    this.inRound = false;
    this.stopMusic();
  }

  private applyVolumes(): void {
    const { context, master, musicGain } = this;
    if (!context || !master || !musicGain) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(this.enabled ? masterLevel * this.effectsVolume : 0, now, .012);
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(this.enabled ? PIE_MUSIC_GAIN * this.musicVolume : 0, now, .018);
    this.syncMusic();
  }

  private syncMusic(): void {
    if (!this.enabled || !this.inRound || this.musicVolume === 0) {
      this.stopMusic();
      return;
    }
    const { context, musicGain, musicBuffer } = this;
    if (this.musicVoice || context?.state !== 'running' || !musicGain || !musicBuffer) return;
    const source = context.createBufferSource();
    const envelope = context.createGain();
    const startedAt = context.currentTime;
    source.buffer = musicBuffer;
    source.loop = true;
    envelope.gain.value = 0;
    envelope.gain.setTargetAtTime(1, startedAt, .018);
    source.connect(envelope).connect(musicGain);
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
    };
    source.start(startedAt, this.musicOffset);
    this.musicVoice = { source, envelope, startedAt };
  }

  private stopMusic(): void {
    const { context, musicVoice, musicBuffer } = this;
    if (!context || !musicVoice || !musicBuffer) return;
    const now = context.currentTime;
    this.musicOffset = (this.musicOffset + now - musicVoice.startedAt) % musicBuffer.duration;
    this.musicVoice = undefined;
    musicVoice.envelope.gain.setTargetAtTime(0, now, .012);
    musicVoice.source.stop(now + musicFadeSeconds);
  }

  clear(): void {
    for (const voice of this.voices) {
      try { voice.stop(); } catch { /* The voice can end before its cleanup callback. */ }
    }
    this.lastSplatAt = -Infinity;
  }

  tone(from: number, to: number, duration: number, peak: number, delay = 0): void {
    const { context, master } = this;
    if (!this.enabled || this.effectsVolume === 0 || context?.state !== 'running' || !master) return;
    const voice = context.createOscillator();
    const envelope = context.createGain();
    const start = context.currentTime + delay;
    voice.type = 'triangle';
    voice.frequency.setValueAtTime(from, start);
    voice.frequency.exponentialRampToValueAtTime(to, start + duration);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.linearRampToValueAtTime(peak * originalLevel, start + .008);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    voice.connect(envelope).connect(master);
    this.startVoice(voice, start, envelope);
    voice.stop(start + duration);
  }

  noiseBurst(peak: number): void {
    const { context, master, noise } = this;
    if (!this.enabled || this.effectsVolume === 0 || context?.state !== 'running' || !master || !noise) return;
    const voice = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    const now = context.currentTime;
    voice.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2250, now);
    filter.frequency.exponentialRampToValueAtTime(330, now + .135);
    envelope.gain.setValueAtTime(peak * originalLevel, now);
    envelope.gain.exponentialRampToValueAtTime(.0001, now + .145);
    voice.connect(filter).connect(envelope).connect(master);
    this.startVoice(voice, now, filter, envelope);
  }

  playSplat(gain: number, pan: number): void {
    const { context, master, splatBuffer } = this;
    if (!this.enabled || this.effectsVolume === 0 || context?.state !== 'running' || !master || !splatBuffer) return;
    const now = context.currentTime;
    if (now - this.lastSplatAt < .04) return;
    this.lastSplatAt = now;
    const voice = context.createBufferSource();
    const level = context.createGain();
    const panner = context.createStereoPanner();
    voice.buffer = splatBuffer;
    voice.playbackRate.value = 1 + (2 * Math.random() - 1) * .06;
    level.gain.value = gain;
    panner.pan.value = Math.max(-.65, Math.min(.65, pan));
    voice.connect(level).connect(panner).connect(master);
    this.startVoice(voice, now, level, panner);
    if (this.musicVoice && this.musicGain) {
      const trackLevel = PIE_MUSIC_GAIN * this.musicVolume;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(trackLevel * .66, now, .014);
      this.musicGain.gain.setTargetAtTime(trackLevel, now + .12, .10);
    }
  }

  private startVoice(voice: AudioScheduledSourceNode, at: number, ...effects: AudioNode[]): void {
    this.voices.add(voice);
    voice.onended = () => {
      this.voices.delete(voice);
      voice.disconnect();
      effects.forEach(effect => effect.disconnect());
    };
    voice.start(at);
  }
}
