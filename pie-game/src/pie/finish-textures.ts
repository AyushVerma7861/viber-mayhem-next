import * as THREE from 'three';

function canvasTexture(size: number, paint: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function ceramicGlaze(): THREE.CanvasTexture {
  const size = 192;
  const texture = canvasTexture(size, ctx => {
    const glaze = ctx.createLinearGradient(0, 0, size, size);
    glaze.addColorStop(0, '#fcfaf6');
    glaze.addColorStop(.54, '#f2efec');
    glaze.addColorStop(1, '#e9e1de');
    ctx.fillStyle = glaze;
    ctx.fillRect(0, 0, size, size);

    let seed = 27361;
    const sample = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let i = 0; i < 1900; i++) {
      const x = sample() * size;
      const y = sample() * size;
      const radius = .32 + sample() * .95;
      ctx.fillStyle = i % 3 ? '#806b6112' : '#ffffff35';
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * .67, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const offset of [24, 92, 161]) {
      ctx.strokeStyle = '#9b70641a';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(offset - 43, 0);
      ctx.bezierCurveTo(offset + 32, 83, offset - 14, 108, offset + 50, size);
      ctx.stroke();
    }
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = '#fffdf3c2';
    ctx.beginPath();
    ctx.moveTo(2, size - 2);
    ctx.lineTo(2, 2);
    ctx.lineTo(size - 2, 2);
    ctx.stroke();
    ctx.strokeStyle = '#9e83744e';
    ctx.beginPath();
    ctx.moveTo(2, size - 2);
    ctx.lineTo(size - 2, size - 2);
    ctx.lineTo(size - 2, 2);
    ctx.stroke();
  });
  texture.anisotropy = 4;
  return texture;
}

export function whippedCreamStamp(): THREE.CanvasTexture {
  return canvasTexture(192, ctx => {
    const radii = [45, 26, 30, 43, 27, 54, 35, 47, 26, 36, 23, 53, 36, 49, 29, 44];
    const points = radii.map((r, i) => {
      const a = Math.PI * 2 * i / radii.length;
      return { x: 95 + Math.cos(a) * r * 1.16, y: 94 + Math.sin(a) * r };
    });
    const cream = ctx.createRadialGradient(76, 69, 5, 99, 99, 73);
    cream.addColorStop(0, '#fffefa');
    cream.addColorStop(.53, '#fff7e7');
    cream.addColorStop(1, '#e7c8a4');
    ctx.beginPath();
    for (const [i, point] of points.entries()) {
      const next = points[(i + 1) % points.length];
      const x = (point.x + next.x) / 2;
      const y = (point.y + next.y) / 2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.quadraticCurveTo(point.x, point.y, x, y);
    }
    const first = points[0];
    ctx.quadraticCurveTo(first.x, first.y, (first.x + points[1].x) / 2, (first.y + points[1].y) / 2);
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#92685154';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = cream;
    ctx.fill();

    for (const [x, y, rx, ry, angle] of [
      [29, 52, 11, 6, .74], [147, 42, 10, 5, -.88], [158, 119, 12, 7, .39],
      [55, 148, 8, 5, -.94], [122, 149, 5, 10, -.45], [173, 67, 6, 4, -.5],
    ]) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      ctx.fillStyle = '#ffeed4';
      ctx.fill();
    }
    ctx.strokeStyle = '#ffffffbc';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 93);
    ctx.bezierCurveTo(69, 74, 93, 65, 112, 74);
    ctx.stroke();
  });
}

export function softContact(): THREE.CanvasTexture {
  return canvasTexture(96, ctx => {
    const falloff = ctx.createRadialGradient(48, 48, 5, 48, 48, 47);
    falloff.addColorStop(0, '#2b182ac8');
    falloff.addColorStop(.39, '#2b182a96');
    falloff.addColorStop(.78, '#2b182a2b');
    falloff.addColorStop(1, '#2b182a00');
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, 96, 96);
  });
}

