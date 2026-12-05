import { MathUtils } from 'three';
import type { Rig } from '../scene-parts.ts';
import { HZ } from '../simulation.ts';
import type { QuickStepTuning } from './arena.ts';
import { isBeingDragged, STUMBLE_TICKS, trafficDragTicks } from './simulation.ts';
import type { Runner } from './simulation.ts';

export const FILING_MOTION_TICKS = 14;
export const PRINTER_FEED_TICKS = 17;
const { clamp, lerp, smoothstep } = MathUtils;

export class OfficeRunnerMotion {
  private gait = 0;
  private speed = 0;
  private last = { x: 0, z: 0, tick: -Infinity };
  private reachedAt = -Infinity;
  private filedAt = -Infinity;
  folderY = 0.737;
  folderTilt = 0;

  reach(tick: number, filing: boolean): void {
    if (filing) this.filedAt = tick;
    else this.reachedAt = tick;
  }

  draw(rig: Rig, runner: Runner, tick: number, frame: number, tuning: QuickStepTuning,
    reduced: boolean, onFoot?: (gait: number) => void): void {
    const { x, z } = rig.root.position;
    if (tick === 0) {
      this.reachedAt = this.filedAt = -Infinity;
      this.gait = runner.seat * 0.19;
      this.speed = 0;
      this.last = { x, z, tick: frame };
    }
    const age = frame - this.last.tick;
    const distance = Math.hypot(x - this.last.x, z - this.last.z);
    const step = runner.quickStep;
    const stepping = step && tick < step.endAt;
    const planting = stepping && frame < step.burstAt;
    const brace = planting ? smoothstep(frame - step.startedAt, -0.5, tuning.windupTicks - 1) : 0;
    const burst = stepping && !planting ? clamp((frame - step.burstAt) / tuning.burstTicks, 0, 1) : 0;
    const lunge = stepping && !planting ? 1 - smoothstep(burst, 0.33, 1) : 0;
    const recovering = Boolean(runner.recoverAt);
    const traveling = tick > 0 && !recovering && !stepping && runner.stride > 0.08;
    if (age > 0) {
      const footBefore = Math.floor(this.gait * 2);
      if (traveling && Number.isFinite(age) && distance < 1.03) this.gait += distance / 0.98;
      const footNow = Math.floor(this.gait * 2);
      if (footNow !== footBefore) onFoot?.(footNow);
      this.speed = lerp(this.speed, traveling ? runner.stride : 0, 1 - Math.exp(-Math.min(age, 8) * 0.32));
      this.last = { x, z, tick: frame };
    }

    const hitAge = recovering ? frame - (runner.recoverAt - STUMBLE_TICKS) : 0;
    const dragging = isBeingDragged(runner, tick);
    const dragged = runner.dragDirection !== undefined;
    const dragTicks = trafficDragTicks(runner);
    const getUp = recovering ? smoothstep(frame, runner.recoverAt - 12, runner.recoverAt) : 0;
    const fall = dragged ? lerp(0.42, 1.25, smoothstep(hitAge, dragTicks - 1, dragTicks + 8))
      : 1.1 * smoothstep(hitAge, 0, 8);
    const yawDelta = runner.heading - runner.previousHeading;
    const heading = runner.previousHeading + Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta)) * clamp(frame - tick + 1, 0, 1);
    const turn = dragged ? runner.dragDirection! * Math.PI / 2 : heading;
    const tilt = reduced ? 0.64 : 1;
    rig.turn.rotation.set(dragging ? -lerp(0.22, 0.58, smoothstep(hitAge, 0, dragTicks)) * tilt
      : -fall * (1 - getUp) * tilt, turn, dragged && !dragging ? 0.24 * (1 - getUp) * tilt : 0, 'YXZ');

    const gait = (this.gait % 1) * Math.PI * 2;
    const weight = (recovering || stepping ? 0 : this.speed) * tilt;
    const swing = Math.sin(gait) * weight;
    const idle = reduced || recovering ? 0 : 0.012 * Math.sin(frame / HZ * 3.1 + runner.seat);
    const reach = 1 - smoothstep(frame - this.reachedAt, 0, 9);
    const release = 1 - smoothstep(frame - this.filedAt, 2, FILING_MOTION_TICKS - 1);
    const gesture = Math.max(reach, release) * tilt;
    const shove = runner.shove;
    const recoil = !recovering && shove ? (1 - smoothstep(frame - shove.at, 0, tuning.shoveTicks + 4)) *
      (shove.direction.x * Math.cos(turn) - shove.direction.z * Math.sin(turn)) : 0;
    const rise = reduced ? 0 : lunge * 0.034;
    rig.torso.position.y = 0.43 + idle + Math.abs(swing) * 0.061 + rise - brace * 0.128 * tilt - gesture * 0.046;
    rig.torso.rotation.x = weight * 0.13 + brace * 0.25 * tilt + lunge * 0.33 * tilt + gesture * 0.23;
    rig.torso.rotation.z = -swing * 0.10 - recoil * 0.27 * tilt + brace * 0.10 * tilt;
    rig.torso.scale.set(1 + brace * 0.04 * tilt, 1 - brace * 0.072 * tilt, 1);
    rig.boots.forEach((boot, side) => {
      const phase = (this.gait + side * 0.5) % 1;
      const stance = 0.56;
      const airborne = smoothstep(phase, stance, 1);
      const fore = phase < stance ? lerp(0.23, -0.23, phase / stance) : lerp(-0.23, 0.23, airborne);
      const lift = phase < stance ? 0 : Math.sin(Math.PI * (phase - stance) / (1 - stance));
      const leg = side ? -1 : 1;
      boot.position.z = dragged ? lerp(side ? -0.28 : -0.10, 0.055, getUp)
        : 0.055 + fore * weight + leg * (0.10 * brace + lunge * 0.29) * tilt;
      boot.position.y = 0.126 + lift * weight * 0.20 + side * lunge * 0.12 * tilt;
      boot.rotation.x = dragging ? -0.16 : -lift * weight * 0.44 - (side ? 0.29 : -0.16) * lunge * tilt;
    });
    rig.arms.forEach((arm, side) => {
      const sign = side ? 1 : -1;
      if (recovering) {
        arm.position.z = 0.10;
        arm.rotation.set((dragging ? -1.2 : -0.85) * (1 - getUp), 0, sign * 0.62 * (1 - getUp));
      } else if (runner.carrying || gesture > 0.01) {
        arm.position.z = 0.22 + gesture * 0.082 - lunge * 0.04;
        arm.rotation.set(-1.34 + swing * 0.06 + reach * 0.21 - release * 0.16, 0, sign * 0.16);
      } else {
        arm.position.z = 0.015;
        arm.rotation.set(swing * -sign * 0.67 + brace * 0.33 - lunge * sign * 0.78, 0,
          sign * (0.11 + Math.abs(recoil) * 0.25));
      }
    });
    this.folderY = 0.737 + idle + Math.abs(swing) * 0.036 - reach * 0.19 - brace * 0.07 + rise;
    this.folderTilt = swing * 0.075 + reach * 0.15 + lunge * 0.11 * tilt;
  }
}
