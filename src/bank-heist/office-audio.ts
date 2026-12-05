import { HZ } from '../simulation.ts';
import type { Vec } from '../simulation.ts';
import type { Office } from './arena.ts';
import { FILING_MOTION_TICKS, PRINTER_FEED_TICKS } from './office-motion.ts';
import type { HeistEvent, HeistMatch } from './simulation.ts';
import footstep from '../assets/closing-bell-sfx/footstep.wav?inline';
import plant from '../assets/closing-bell-sfx/plant.wav?inline';
import dash from '../assets/closing-bell-sfx/dash.wav?inline';
import pickup from '../assets/closing-bell-sfx/pickup.wav?inline';
import paperLand from '../assets/closing-bell-sfx/paper-land.wav?inline';
import file from '../assets/closing-bell-sfx/file.wav?inline';
import bump from '../assets/closing-bell-sfx/bump.wav?inline';
import impact from '../assets/closing-bell-sfx/impact.wav?inline';
import skid from '../assets/closing-bell-sfx/skid.wav?inline';
import warning from '../assets/closing-bell-sfx/warning.wav?inline';
import printer from '../assets/closing-bell-sfx/printer.wav?inline';
import swapNotice from '../assets/closing-bell-sfx/swap-notice.wav?inline';
import swap from '../assets/closing-bell-sfx/swap.wav?inline';
import gold from '../assets/closing-bell-sfx/gold.wav?inline';
import finish from '../assets/closing-bell-sfx/finish.wav?inline';
import rolling from '../assets/closing-bell-sfx/rolling.wav?inline';

const samples = { footstep, plant, dash, pickup, paperLand, file, bump, impact, skid, warning, printer,
  swapNotice, swap, gold, finish, rolling };
type Cue = keyof typeof samples;
type Voice = { source: AudioBufferSourceNode; gain: GainNode; pan?: StereoPannerNode };

export class OfficeAudio {
  private context?: AudioContext;
  private bus?: GainNode;
  private enabled = false;
  private readonly buffers = new Map<Cue, AudioBuffer>();
  private readonly voices = new Set<Voice>();
  private readonly carts = new Map<number, Voice>();

  constructor(private readonly arena: Office) {}

  unlock(): void {
    if (!window.AudioContext) return;
    if (!this.context) {
      try {
        const context = new AudioContext();
        const bus = context.createGain();
        const compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -11;
        compressor.ratio.value = 4;
        bus.gain.value = 0.92;
        bus.connect(compressor).connect(context.destination);
        this.context = context;
        this.bus = bus;
        for (const [name, url] of Object.entries(samples)) {
          const raw = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), value => value.charCodeAt(0));
          void context.decodeAudioData(raw.buffer).then(buffer => {
            if (this.context === context) this.buffers.set(name as Cue, buffer);
          }).catch(error => console.warn('Could not decode Closing Bell cue ' + name, error));
        }
      } catch (error) {
        console.warn('Could not start Closing Bell audio', error);
      }
    }
    this.enabled = true;
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {});
  }

  quiet(): void {
    this.enabled = false;
    for (const voice of this.voices) voice.source.stop();
    this.voices.clear();
    this.carts.clear();
  }

  dispose(): void {
    this.quiet();
    void this.context?.close().catch(() => {});
    this.context = undefined;
    this.buffers.clear();
  }

  private voice(cue: Cue, volume: number, pan: number, rate: number, delay = 0, loop = false): Voice | undefined {
    const context = this.context;
    const buffer = this.buffers.get(cue);
    if (!this.enabled || context?.state !== 'running' || !this.bus || !buffer || this.voices.size >= 28) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const panner = context.createStereoPanner?.();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain);
    if (panner) {
      panner.pan.value = pan;
      gain.connect(panner).connect(this.bus);
    } else gain.connect(this.bus);
    const voice = { source, gain, pan: panner };
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    source.start(context.currentTime + delay);
    return voice;
  }

  private near(cue: Cue, at: Vec, you: Vec, gain: number, rate = 1, delay = 0): void {
    const separation = Math.hypot(at.x - you.x, at.z - you.z);
    const volume = gain / (1 + separation * 0.26);
    this.voice(cue, volume, this.pan(at.x - you.x), rate, delay);
  }

  private pan(offset: number): number {
    return Math.max(-0.82, Math.min(0.82, offset / 7.5));
  }

  foot(match: HeistMatch, seat: number, gait: number): void {
    const at = match.players[seat].position;
    const you = match.players[0].position;
    if (seat && Math.hypot(at.x - you.x, at.z - you.z) > 3) return;
    const damped = this.arena.lanes.some(lane => Math.abs(lane.z - at.z) < 0.87);
    this.near('footstep', at, you, (seat ? 0.34 : 0.58) * (damped ? 0.64 : 1), gait % 2 ? 1.06 : 0.95);
  }

  cue(event: HeistEvent, match: HeistMatch): void {
    const you = match.players[0].position;
    switch (event.type) {
      case 'quick-step':
        this.near('plant', match.players[event.seat].position, you, 0.74);
        break;
      case 'shoulder-bump':
        this.near('bump', match.players[event.target].position, you, 0.77);
        break;
      case 'pickup':
        this.near('pickup', match.players[event.seat].position, you, event.seat ? 0.53 : 0.98, event.fromFloor ? 0.92 : 1);
        if (event.points === 2) this.voice('gold', 0.52, 0, 1, 0.055);
        break;
      case 'deposit': {
        const desk = this.arena.desks[match.deskOf(event.seat)];
        const contact = (FILING_MOTION_TICKS - 1) / HZ;
        this.near('file', desk, you, event.seat ? 0.54 : 1.04, 1, contact);
        if (event.points === 2) this.voice('gold', 0.87, 0, 1.02, contact + 0.035);
        break;
      }
      case 'hit': {
        const at = match.players[event.seat].position;
        if (event.cargoOnly) this.near('pickup', at, you, 1.04, 1.27);
        else if (event.hazard === 'chair') {
          this.near('bump', at, you, event.seat ? 0.59 : 0.97, 1.15);
          this.near('skid', at, you, 0.61, 1.26, 0.02);
        }
        else {
          this.near('impact', at, you, event.seat ? 0.73 : 1.12);
          this.near('skid', at, you, 0.74, 0.94, 0.044);
        }
        break;
      }
      case 'car':
        if (event.hazard === 'chair') {
          const route = this.arena.lanes[event.lane];
          this.near('skid', { x: -route.direction * this.arena.width / 2, z: route.z }, you, 0.46, 1.36);
        }
        break;
      case 'swap-notice': this.voice('swapNotice', 0.80, 0, 1); break;
      case 'desk-swap': this.voice('swap', 0.94, 0, 1); break;
      case 'alpha-printing': this.voice('gold', 0.65, 0, 0.91); break;
      case 'alpha-ready': this.voice('gold', 0.88, 0, 1.08); break;
      case 'finish': this.voice('finish', 1.12, 0, 1); break;
    }
  }

  tick(match: HeistMatch): void {
    if (!this.enabled || match.phase !== 'play') return;
    const you = match.players[0].position;
    for (const [lane, route] of this.arena.lanes.entries()) {
      if (match.nextCar[lane] - match.tick === match.trafficWarningTicks(lane) &&
          (!this.arena.mixedTraffic || match.nextCar[lane] <= match.endTick)) {
        const entry = { x: -route.direction * this.arena.width / 2, z: route.z };
        const rate = match.nextHazard[lane] === 'chair' ? 1.43 : lane ? 0.88 : 1.08;
        this.voice('warning', 0.63, this.pan(entry.x - you.x), rate);
      }
    }
    for (const [index, timer] of match.supplies.entries()) {
      const alpha = match.chaos?.alpha;
      const printingGold = alpha?.printer === index && alpha.phase === 'printing';
      const readyAt = printingGold ? alpha.readyAt : timer;
      if (readyAt - match.tick === PRINTER_FEED_TICKS) {
        this.near('printer', this.arena.supplies[index], you, printingGold ? 1.02 : 0.72);
      }
    }
    for (const player of match.players) {
      const step = player.quickStep;
      if (step?.burstAt === match.tick && step.endAt > match.tick && !player.recoverAt) {
        this.near('dash', player.position, you, player.seat ? 0.57 : 0.97);
      }
    }
    for (const drop of match.chaos?.loose ?? []) {
      if (drop.flight && drop.pickupAt === match.tick) this.near('paperLand', drop.position, you, 0.86);
    }
  }

  traffic(match: HeistMatch): void {
    const context = this.context;
    if (!this.enabled || context?.state !== 'running') return;
    const visible = match.phase === 'play' ? match.cars : [];
    const you = match.players[0].position;
    for (const [id, voice] of this.carts) {
      if (visible.some(cart => cart.id === id)) continue;
      voice.gain.gain.setTargetAtTime(0, context.currentTime, 0.04);
      voice.source.stop(context.currentTime + 0.15);
      this.carts.delete(id);
    }
    for (const cart of visible) {
      const chair = cart.kind === 'chair';
      const volume = (chair ? 0.47 : 0.57) / (1 + Math.hypot(cart.x - you.x, cart.z - you.z) * 0.43);
      const pan = this.pan(cart.x - you.x);
      let voice = this.carts.get(cart.id);
      if (!voice) {
        voice = this.voice('rolling', 0, pan, chair ? 1.53 : cart.lane ? 0.94 : 1.13, 0, true);
        if (voice) this.carts.set(cart.id, voice);
      }
      voice?.gain.gain.setTargetAtTime(volume, context.currentTime, 0.05);
      voice?.pan?.pan.setTargetAtTime(pan, context.currentTime, 0.05);
    }
  }
}
