import * as THREE from 'three';

function texture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function seededNoise(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function plankMap(): THREE.CanvasTexture {
  const width = 1024;
  const height = 896;
  return texture(width, height, ctx => {
    const noise = seededNoise(830);
    const stains = ['#886950', '#927157', '#8d6f56', '#997960', '#94735a', '#85674e', '#947059'];
    ctx.fillStyle = '#47392f';
    ctx.fillRect(0, 0, width, height);
    for (let x = 0; x < width;) {
      const boardWidth = 48 + Math.floor(noise() * 21);
      for (let y = -Math.floor(noise() * 340); y < height;) {
        const length = 220 + Math.floor(noise() * 139);
        const tone = stains[Math.floor(noise() * stains.length)];
        const edgeShade = ctx.createLinearGradient(x, y, x + boardWidth, y);
        edgeShade.addColorStop(0, '#66503f');
        edgeShade.addColorStop(0.09, tone);
        edgeShade.addColorStop(0.92, tone);
        edgeShade.addColorStop(1, '#a48366');
        ctx.fillStyle = edgeShade;
        ctx.fillRect(x + 1, y + 1, boardWidth - 1, length - 1);
        ctx.strokeStyle = '#d9b0874c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 3, y + length - 1.4);
        ctx.lineTo(x + boardWidth - 2, y + length - 1.4);
        ctx.stroke();

        // Bow the long fibers around occasional knots while keeping the main lane colors quiet.
        const knotX = x + boardWidth * (0.34 + noise() * 0.32);
        const knotY = y + length * (0.23 + noise() * 0.54);
        for (let fiber = 0; fiber < 19; fiber++) {
          const offset = (fiber + 0.75 + noise() * 0.6) * boardWidth / 20;
          const px = x + offset;
          const pull = Math.max(0, 1 - Math.abs(px - knotX) / 22) * Math.sign(px - knotX) * 6.6;
          const curl = (noise() - 0.5) * 5.0;
          ctx.strokeStyle = fiber % 4 ? '#422a201c' : '#e9be9527';
          ctx.lineWidth = fiber % 6 ? 0.8 : 1.35;
          ctx.beginPath();
          ctx.moveTo(px, y + 3);
          ctx.bezierCurveTo(px - curl, knotY - 54, px + pull, knotY - 27, px + pull, knotY);
          ctx.bezierCurveTo(px + pull, knotY + 21, px + curl, y + length - 35, px, y + length - 3);
          ctx.stroke();
        }
        if (noise() > 0.41) {
          ctx.strokeStyle = '#5236294d';
          for (const r of [1.8, 3.4, 5.2]) {
            ctx.beginPath();
            ctx.ellipse(knotX, knotY, r, r * 4.2, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        y += length;
      }
      x += boardWidth;
    }
  });
}

function wovenMap(tone: string, border?: string): THREE.CanvasTexture {
  const width = border ? 1024 : 640;
  const height = border ? 128 : 144;
  return texture(width, height, ctx => {
    const noise = seededNoise(2716);
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, width, height);
    // Group the fine weave into soft bands so it still reads after the mip levels blur individual threads.
    const pile = ctx.createLinearGradient(0, 0, 0, height);
    pile.addColorStop(0, '#19191452');
    pile.addColorStop(0.21, '#ffffff09');
    pile.addColorStop(0.66, '#ffffff05');
    pile.addColorStop(1, '#16181751');
    ctx.fillStyle = pile;
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 3) {
      for (let x = 0; x < width; x += 4) {
        const tuft = noise();
        ctx.fillStyle = border ? (tuft > 0.46 ? '#c8c5b21a' : '#171c2121')
          : (tuft > 0.46 ? '#c0bba90b' : '#101d2016');
        ctx.fillRect(x + (y % 2) * 2, y, 2.2 + tuft, 1.5);
      }
    }
    if (border) {
      ctx.fillStyle = '#211d1a99';
      ctx.fillRect(0, 3, width, 8);
      ctx.fillRect(0, height - 11, width, 8);
      ctx.strokeStyle = border;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(3, 8, width - 6, height - 16);
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.35;
      ctx.strokeRect(4, 13, width - 8, height - 26);
    }
  });
}

function veneerMap(): THREE.CanvasTexture {
  const width = 256;
  const height = 128;
  return texture(width, height, ctx => {
    const noise = seededNoise(93);
    const warmth = ctx.createLinearGradient(0, 0, width, height);
    warmth.addColorStop(0, '#fff4e4');
    warmth.addColorStop(0.46, '#e5cdc1');
    warmth.addColorStop(0.79, '#fff8e9');
    warmth.addColorStop(1, '#e4ccc1');
    ctx.fillStyle = warmth;
    ctx.fillRect(0, 0, width, height);
    for (let y = 1; y < height; y += 1.5) {
      const wave = 1 + noise() * 4;
      ctx.strokeStyle = noise() > 0.49 ? '#644c3641' : '#fffaecd0';
      ctx.lineWidth = noise() > 0.86 ? 1.8 : 0.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(76, y + wave, 113, y - wave * 3.4, 154, y - wave * 0.8);
      ctx.quadraticCurveTo(216, y + wave, width, y - wave);
      ctx.stroke();
    }
  });
}

function satinMap(): THREE.CanvasTexture {
  return texture(128, 96, ctx => {
    const noise = seededNoise(4967);
    const finish = ctx.createLinearGradient(0, 0, 128, 96);
    finish.addColorStop(0, '#d9d8d4');
    finish.addColorStop(0.35, '#faf9f2');
    finish.addColorStop(0.72, '#eeece5');
    finish.addColorStop(1, '#e6e6e4');
    ctx.fillStyle = finish;
    ctx.fillRect(0, 0, 128, 96);
    for (let i = 0; i < 1050; i++) {
      ctx.fillStyle = noise() > 0.50 ? '#fffefa60' : '#8f8c8663';
      ctx.fillRect(noise() * 128, noise() * 96, 1 + noise() * 3.4, 1);
    }
  });
}

type Finish = 'wood' | 'paint' | 'metal' | 'cloth';
type Finishes = readonly (readonly [THREE.MeshStandardMaterial, Finish])[];

export function createOfficeSurfaces(fullLighting: boolean, textures: THREE.Texture[]) {
  const floor = plankMap();
  const rust = wovenMap('#783e35', '#d6a275ae');
  const teal = wovenMap('#344f50', '#a5b3a4a8');
  const felt = wovenMap('#343c37');
  const veneer = veneerMap();
  const satin = satinMap();
  const cloth = wovenMap('#ddd3c5');
  textures.push(floor, rust, teal, felt, veneer, satin, cloth);

  const treatments = {
    wood: { map: veneer, roughness: 0.50, bump: 0.026 },
    paint: { map: satin, roughness: 0.47, bump: 0.012 },
    metal: { map: satin, roughness: 0.37, bump: 0.008 },
    cloth: { map: cloth, roughness: 0.93, bump: 0.018 },
  };
  const materials = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

  function apply(model: THREE.Group, finishes: Finishes) {
    const replacements = new Map<THREE.Material, THREE.Material>();
    for (const [base, finish] of finishes) {
      let styled = materials.get(base);
      if (!styled) {
        const treatment = treatments[finish];
        styled = base.clone();
        styled.map = treatment.map;
        styled.roughness = treatment.roughness;
        if (fullLighting) {
          styled.bumpMap = treatment.map;
          styled.bumpScale = treatment.bump;
        }
        materials.set(base, styled);
      }
      replacements.set(base, styled);
    }
    model.traverse(item => {
      if (!(item instanceof THREE.Mesh) || Array.isArray(item.material)) return;
      const styled = replacements.get(item.material);
      if (styled) item.material = styled;
    });
  }

  return { floor, lanes: [rust, teal], felt, cloth, apply };
}

export type OfficeSurfaces = ReturnType<typeof createOfficeSurfaces>;
