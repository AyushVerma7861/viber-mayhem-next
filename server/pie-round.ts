import { PieMatch } from '../pie-game/src/pie/simulation.ts';
import type { PieSeatInput } from '../pie-game/src/pie/simulation.ts';
import { PIE_IDLE, PIE_STALE_TICKS } from '../pie-game/src/pie/network-state.ts';
import type { PieSnapshot, PieTimedEvent } from '../pie-game/src/pie/network-state.ts';

const SEATS = [0, 1, 2, 3];

/**
 * Authoritative Pie in the Face round.
 *
 * The simulation is already deterministic and tick-based, so the server owns the
 * only real match: clients send a stick direction and a toss flag, and receive
 * snapshots every few ticks.
 */
export class PieRound {
  readonly match = new PieMatch(0);
  private active = new Set<number>();
  private inputs: (PieSeatInput | undefined)[] = SEATS.map(() => undefined);
  private lastTick = SEATS.map(() => -Infinity);
  private events: PieTimedEvent[] = [];

  start(seed: number, humans: readonly number[]): void {
    this.match.start(seed);
    this.active = new Set(humans);
    this.events = [];
    this.inputs = SEATS.map(() => undefined);
    this.lastTick = SEATS.map(() => -Infinity);
  }

  queue(seat: number, input: PieSeatInput): void {
    if (!this.active.has(seat)) return;
    this.inputs[seat] = input;
    this.lastTick[seat] = this.match.tick;
  }

  clear(seat: number): void {
    this.active.delete(seat);
    this.inputs[seat] = undefined;
    this.lastTick[seat] = -Infinity;
  }

  /** A reconnecting player takes their Viber back from the bot. */
  activate(seat: number): void {
    this.active.add(seat);
    this.inputs[seat] = undefined;
    this.lastTick[seat] = -Infinity;
  }

  step(): void {
    const tick = this.match.tick + 1;
    const seats = SEATS.map(seat => {
      if (!this.active.has(seat)) return undefined;
      // A silent seat coasts to idle rather than becoming a bot mid-round.
      if (tick - this.lastTick[seat] > PIE_STALE_TICKS) {
        this.inputs[seat] = PIE_IDLE;
        return PIE_IDLE;
      }
      return this.inputs[seat] ?? PIE_IDLE;
    });
    this.match.stepSeats(seats);
    for (const event of this.match.events) this.events.push({ ...event, tick: this.match.tick });
  }

  snapshot(round: number, includeEvents: boolean, acknowledgments: number[] = []): PieSnapshot {
    const match = this.match;
    return {
      round,
      acknowledgments,
      seats: SEATS.filter(seat => this.active.has(seat)),
      directions: SEATS.map(seat => this.active.has(seat) ? (this.inputs[seat]?.move ?? null) : null),
      events: includeEvents ? this.events.splice(0) : [],
      view: {
        seed: match.seed,
        tick: match.tick,
        phase: match.phase,
        remaining: match.remaining,
        scores: [match.scores[0], match.scores[1]],
        winner: match.winner,
        conveyorOffset: match.conveyorOffset,
        players: match.players.map(player => ({
          id: player.id, team: player.team, pos: { ...player.pos }, prev: { ...player.prev },
          velocity: { ...player.velocity }, facing: { ...player.facing }, loaded: player.loaded,
          hits: player.hits, tossAt: player.tossAt, stunnedUntil: player.stunnedUntil,
          safeUntil: player.safeUntil, hitAt: player.hitAt, throwAt: player.throwAt,
        })),
        shots: match.shots.map(shot => ({
          id: shot.id, by: shot.by, team: shot.team, pos: { ...shot.pos },
          direction: { ...shot.direction }, age: shot.age, speed: shot.speed,
        })),
        crates: match.crates.map(crate => ({
          id: crate.id, lane: crate.lane, x: crate.x, z: crate.z,
          w: crate.w, d: crate.d, h: crate.h, foodType: crate.foodType,
        })),
        ovens: match.ovens.map(oven => ({ pos: { ...oven.pos }, team: oven.team, refillAt: oven.refillAt })),
      },
    };
  }
}
