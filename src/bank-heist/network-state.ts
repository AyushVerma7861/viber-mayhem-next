import type { Car, HeistEvent, Runner } from './simulation.ts';

export type HeistView = {
  arena: string;
  seed: number;
  tick: number;
  phase: 'ready' | 'play' | 'result';
  endTick: number;
  players: Runner[];
  cars: Car[];
  supplies: readonly number[];
  events: HeistEvent[];
};

export type HeistSnapshot = {
  round: number;
  acknowledgments: number[];
  view: HeistView;
};
