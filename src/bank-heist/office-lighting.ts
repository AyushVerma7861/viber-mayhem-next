import * as THREE from 'three';
import type { Office } from './arena.ts';

function windowBounce(office: Office, sun: THREE.Vector3) {
  const wall = office.serviceWall;
  if (!wall) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const context = canvas.getContext('2d')!;
  const width = office.width + 1.16;
  const depth = office.depth + 0.58;
  const x = (worldX: number) => (worldX / width + 0.5) * canvas.width;
  const z = (worldZ: number) => (worldZ / depth + 0.5) * canvas.height;
  const windowZ = wall.z + wall.depth / 2 + 0.10;
  const span = (office.width + 0.64) / 6;
  const skewX = -sun.x / sun.y;
  const skewZ = -sun.z / sun.y;
  // Bake the warm bounce from the six recessed bays into one floor layer. The rugs and ring markers sit above it.
  context.filter = 'blur(5px)';
  for (let bay = 0; bay < 6; bay++) {
    const left = (bay - 3) * span + 0.11;
    const right = left + span - 0.22;
    const low = 0.94;
    const high = 2.96;
    const nearZ = z(windowZ + high * skewZ);
    const farZ = z(windowZ + low * skewZ);
    const wash = context.createLinearGradient(0, farZ, 0, nearZ);
    const glow = THREE.MathUtils.lerp(0.27, 0.12, bay / 5);
    wash.addColorStop(0, '#ffffff00');
    wash.addColorStop(0.28, `rgba(255,255,255,${glow})`);
    wash.addColorStop(0.71, `rgba(255,255,255,${glow * 0.72})`);
    wash.addColorStop(1, '#ffffff00');
    context.fillStyle = wash;
    context.beginPath();
    context.moveTo(x(left + low * skewX), farZ);
    context.lineTo(x(right + low * skewX), farZ);
    context.lineTo(x(right + high * skewX), nearZ);
    context.lineTo(x(left + high * skewX), nearZ);
    context.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.PlaneGeometry(width, depth);
  const material = new THREE.MeshBasicMaterial({
    map, color: 0xffbb7b, transparent: true, depthWrite: false, toneMapped: false,
  });
  const bounce = new THREE.Mesh(geometry, material);
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = 0.017;
  bounce.renderOrder = -1;
  return bounce;
}

export function addStudyOfficeLighting(scene: THREE.Scene, office: Office, fullLighting: boolean): () => void {
  const ambient = new THREE.HemisphereLight(0xe5edf9, 0x767786, 1.16);
  const sun = new THREE.DirectionalLight(0xffcb99, fullLighting ? 3.25 : 2.85);
  sun.position.set(-8, 10.5, -9.2);
  sun.castShadow = fullLighting;
  if (fullLighting) {
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -11.5, right: 11.5, top: 9, bottom: -9, near: 0.5, far: 37 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.00027;
    sun.shadow.radius = 6;
    sun.shadow.intensity = 0.82;
  }
  const frontFill = new THREE.DirectionalLight(0xd3e8ff, 1.53);
  frontFill.position.set(5.2, 4.4, 8.3);
  scene.add(ambient, sun, frontFill);

  const bounce = windowBounce(office, sun.position);
  if (bounce) scene.add(bounce);
  if (fullLighting) {
    for (const { x, z } of office.desks) {
      // Banker's lamp bulbs sit just under the green shade on the left side of each desk.
      const practical = new THREE.PointLight(0xffcc86, 0.76, 1.25, 2);
      practical.position.set(x - 0.76, 1.045, z + 0.19);
      scene.add(practical);
    }
  }
  return () => {
    bounce?.geometry.dispose();
    bounce?.material.map?.dispose();
    bounce?.material.dispose();
    sun.shadow.dispose();
  };
}
