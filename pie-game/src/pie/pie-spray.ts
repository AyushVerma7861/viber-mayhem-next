import * as THREE from 'three';
import { FLOOR_Y, STEP } from './simulation.ts';
import type { Vec } from './simulation.ts';

type Burst = 'face' | 'crate' | 'floor';
type Piece = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  radius: number; start: number; life: number; seed: number; crust: boolean;
};

const limit = 84;
const cream = new THREE.Color('#fff4df');
const crust = new THREE.Color('#e8a259');
const turn = Math.PI * 2;

export class PieSpray {
  private readonly pieces: Piece[] = [];
  private readonly stamp = new THREE.Object3D();
  private readonly mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .62 }),
    limit,
  );

  constructor(scene: THREE.Scene) {
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, cream);
    this.mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  get size(): number { return this.pieces.length; }

  clear(): void {
    this.pieces.length = 0;
    this.mesh.count = 0;
  }

  add(origin: Vec, y: number, tick: number, burst: Burst, deflection = 0): void {
    const count = burst === 'face' ? 16 : burst === 'crate' ? 8 : 4;
    const force = burst === 'face' ? 1 : burst === 'crate' ? .66 : .50;
    let seed = (tick ^ Math.round((origin.x + 8) * 887 + (origin.z + 7) * 509)) >>> 0;
    const sample = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let i = 0; i < count; i++) {
      const crust = burst !== 'floor' && i % 3 === 2;
      const spread = (i + .6 * sample()) / count;
      const azimuth = burst === 'crate' ? deflection + (spread - .5) * 3.6 : turn * spread;
      const radius = crust ? .059 + .048 * sample() : (.093 + .112 * sample()) * (burst === 'floor' ? .62 : 1);
      const speed = (1.15 + 2.55 * sample()) * force;
      this.pieces.push({
        x: origin.x + Math.cos(azimuth) * .15,
        y: y + .09 + .22 * sample(),
        z: origin.z + Math.sin(azimuth) * .15,
        vx: Math.cos(azimuth) * speed, vy: (.9 + 2.2 * sample()) * (.42 + .58 * force), vz: Math.sin(azimuth) * speed,
        radius, start: tick,
        life: (burst === 'floor' ? .28 : .49) + .16 * sample(),
        seed: sample() * turn, crust,
      });
    }
    if (this.pieces.length > limit) this.pieces.splice(0, this.pieces.length - limit);
  }

  render(tick: number, interpolation: number): void {
    let count = 0;
    for (const piece of this.pieces) {
      const age = (tick - piece.start + interpolation) * STEP;
      const height = piece.y + piece.vy * age - 5.3 * age * age;
      if (age > piece.life || height < FLOOR_Y) continue;
      this.pieces[count] = piece;
      const scale = piece.radius * Math.min(1, (piece.life - age) * 8 + .08);
      this.stamp.position.set(piece.x + piece.vx * age, height, piece.z + piece.vz * age);
      this.stamp.rotation.set(piece.seed + age * 8, piece.seed * 2, piece.seed - age * 5);
      this.stamp.scale.set(scale * 1.34, scale * .72, scale);
      this.stamp.updateMatrix();
      this.mesh.setMatrixAt(count, this.stamp.matrix);
      this.mesh.setColorAt(count, piece.crust ? crust : cream);
      count++;
    }
    this.pieces.length = this.mesh.count = count;
    if (count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}

