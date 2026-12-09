import type { Vec } from './simulation.ts';

export type TeamCamera = { id: string; pitch: number; yaw: number; dist?: number };

const teamCameras = [
  { id: 'south', pitch: 32, yaw: 90, dist: 36 },
  { id: 'north', pitch: 32, yaw: 270, dist: 36 },
  { id: 'west', pitch: 34, yaw: 0, dist: 36 },
  { id: 'east', pitch: 34, yaw: 180, dist: 36 },
  { id: 'isometric', pitch: 35.264, yaw: 45 },
  { id: 'team-side', pitch: 30, yaw: 16 },
] as const;
const radians = Math.PI / 180;

export const CAMERA_IDS = ['south', 'north', 'west', 'east'] as const;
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
  return {
    x: (forward * Math.cos(yaw) + right * Math.sin(yaw)) * magnitude,
    z: (-forward * Math.sin(yaw) + right * Math.cos(yaw)) * magnitude,
  };
}
