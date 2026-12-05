import { STEP } from './simulation.ts';

// Background and focus changes pause through DOM events. Cap catch-up work
// on slow foreground frames without turning a render stall into a pause.
export const MAX_FRAME_CATCH_UP = 0.9;

export function planFrame(remainder: number, elapsed: number): {
  steps: number; remainder: number; interrupted: boolean;
} {
  if (!Number.isFinite(elapsed)) {
    return { steps: 0, remainder: 0, interrupted: true };
  }
  const total = remainder + Math.max(0, Math.min(elapsed, MAX_FRAME_CATCH_UP));
  const steps = Math.floor((total + 1e-9) / STEP);
  return { steps, remainder: Math.max(0, total - steps * STEP), interrupted: false };
}
