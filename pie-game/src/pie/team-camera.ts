import type { Vec } from './simulation.ts';

export type TeamCamera = { id: string; pitch: number; yaw: number; dist?: number; side: -1 | 1 };

const teamCameras = [
  { id: 'west', pitch: 21, yaw: 0, dist: 46, side: -1 },
  { id: 'east', pitch: 21, yaw: 0, dist: 46, side: 1 },
] as const;
const radians = Math.PI / 180;

export const CAMERA_IDS = ['west', 'east'] as const;
export type CameraId = typeof CAMERA_IDS[number];

export function selectCamera(id: string | null): TeamCamera {
  return teamCameras.find(camera => camera.id === id) ?? teamCameras[0];
}

export function courtDirection(input: Vec, camera: TeamCamera): Vec {
  const strength = Math.min(1, Math.hypot(input.x, input.z));
  if (strength === 0) return input;

  // Undo the camera's foreshortening so diagonal steering follows the stick on screen.
  const right = input.x;
  const forward = -input.z / Math.sin(camera.pitch * radians);
  const yaw = camera.yaw * radians;
  const magnitude = strength / Math.hypot(right, forward);
  // The east camera looks back across the court, so screen axes invert in world space.
  const facing = -camera.side;
  return {
    x: (forward * Math.cos(yaw) + right * Math.sin(yaw)) * magnitude * facing,
    z: (-forward * Math.sin(yaw) + right * Math.cos(yaw)) * magnitude * facing,
  };
}
