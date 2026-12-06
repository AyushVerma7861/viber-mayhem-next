import { HeistMatch } from '../src/bank-heist/simulation.ts';
import type { SeatControl } from '../src/bank-heist/simulation.ts';
import type { HeistArena } from '../src/bank-heist/arena.ts';
import type { HeistSnapshot } from '../src/bank-heist/network-state.ts';
import type { Vec } from '../src/simulation.ts';

const STILL: Vec = { x: 0, z: 0 };
const SEATS = [0, 1, 2, 3];
const STALE_TICKS = 27;

export class HeistRound {
  match: HeistMatch;
  private readonly arena: HeistArena;
  private active = new Set<number>();
  private directions: Vec[] = SEATS.map(() => STILL);
  private lastTick: number[] = SEATS.map(() => -Infinity);

  constructor(arena: HeistArena) {
    this.arena = arena;
    this.match = new HeistMatch(arena, 0);
  }

  start(seed: number, humans: readonly number[]): void {
    this.match = new HeistMatch(this.arena, seed);
    this.active = new Set(humans);
    this.directions = SEATS.map(() => STILL);
    this.lastTick = SEATS.map(() => -Infinity);
  }

  queue(seat: number, direction: Vec): void {
    this.directions[seat] = direction;
    this.lastTick[seat] = this.match.tick;
  }

  clear(seat: number): void {
    this.directions[seat] = STILL;
    this.lastTick[seat] = -Infinity;
  }

  step(): void {
    const nextTick = this.match.tick + 1;
    const inputs = SEATS.map((seat): SeatControl | undefined => {
      if (!this.active.has(seat)) return undefined;
      if (nextTick - this.lastTick[seat] >= STALE_TICKS) this.directions[seat] = STILL;
      return { direction: this.directions[seat] };
    });
    this.match.stepSeats(inputs);
  }

  snapshot(round: number, acknowledgments: number[], includeEvents: boolean): HeistSnapshot {
    const match = this.match;
    const events = includeEvents ? match.events.splice(0) : [];
    return {
      round,
      acknowledgments,
      view: {
        arena: match.arena.id,
        seed: match.seed,
        tick: match.tick,
        phase: match.phase,
        endTick: match.endTick,
        players: match.players,
        cars: match.cars,
        supplies: match.supplies,
        events,
      },
    };
  }
}
