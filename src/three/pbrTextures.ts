import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedCarbon: PbrTextureSet | null = null;
let cachedAsphalt: PbrTextureSet | null = null;
let cachedTireRubber: PbrTextureSet | null = null;
let cachedKerb: THREE.CanvasTexture | null = null;
let cachedBrushedMetal: { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let cachedGrass: THREE.CanvasTexture | null = null;

/**
 * Mottled natural parkland grass texture (Monza Royal Park aesthetic).
 */
export function getGrassTexture(): THREE.CanvasTexture {
  if (cachedGrass) return cachedGrass;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#233824';
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const g = 46 + Math.floor(rand() * 34);
    const red = Math.floor(g * (0.58 + rand() * 0.16));
    const b = Math.floor(g * 0.52);
    ctx.fillStyle = `rgb(${red},${g},${b})`;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle mowed stripe variation
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < size; y += 32) {
    ctx.fillRect(0, y, size, 16);
  }

  cachedGrass = configureRepeat(new THREE.CanvasTexture(canvas), 42, 42, true);
  return cachedGrass;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureRepeat(tex: THREE.CanvasTexture, rx: number, ry: number, srgb = false): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2x2 twill carbon fiber weave PBR texture set (diffuse, normal, roughness).
 */
export function getCarbonFiberTextures(): PbrTextureSet {
  if (cachedCarbon) return cachedCarbon;

  const size = 128;
  const [dCanvas, dCtx] = makeCanvas(size, size);
  const [nCanvas, nCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = (x / cell) | 0;
      const iy = (y / cell) | 0;
      const diag = (ix + iy) % 4;
      const isWarp = diag < 2;

      // Diffuse
      const grad = isWarp
        ? dCtx.createLinearGradient(x, y, x + cell, y)
        : dCtx.createLinearGradient(x, y, x, y + cell);
      grad.addColorStop(0, isWarp ? '#101318' : '#181c24');
      grad.addColorStop(0.5, isWarp ? '#262b36' : '#2e3440');
      grad.addColorStop(1, isWarp ? '#101318' : '#181c24');
      dCtx.fillStyle = grad;
      dCtx.fillRect(x, y, cell, cell);

      // Subtle bevel border
      dCtx.strokeStyle = 'rgba(0,0,0,0.35)';
      dCtx.lineWidth = 1;
      dCtx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

      // Normal map (tangent space)
      nCtx.fillStyle = isWarp ? 'rgb(142, 128, 250)' : 'rgb(128, 142, 250)';
      nCtx.fillRect(x, y, cell, cell);

      // Roughness map (glossy resin vs weave fibers)
      rCtx.fillStyle = isWarp ? 'rgb(65, 65, 65)' : 'rgb(92, 92, 92)';
      rCtx.fillRect(x, y, cell, cell);
    }
  }

  cachedCarbon = {
    map: configureRepeat(new THREE.CanvasTexture(dCanvas), 8, 8, true),
    normalMap: configureRepeat(new THREE.CanvasTexture(nCanvas), 8, 8, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rCanvas), 8, 8, false),
  };
  return cachedCarbon;
}

/**
 * High-detail race track asphalt with aggregate grain & rubbered racing line.
 */
export function getAsphaltTextures(): PbrTextureSet {
  if (cachedAsphalt) return cachedAsphalt;

  const size = 512;
  const [dCanvas, dCtx] = makeCanvas(size, size);
  const [nCanvas, nCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  dCtx.fillStyle = '#1b1e24';
  dCtx.fillRect(0, 0, size, size);

  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(198, 198, 198)';
  rCtx.fillRect(0, 0, size, size);

  // Subtle rubbered-in racing line near center
  const lineGrad = dCtx.createLinearGradient(0, 0, size, 0);
  lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
  lineGrad.addColorStop(0.28, 'rgba(8,10,12,0.28)');
  lineGrad.addColorStop(0.5, 'rgba(6,8,10,0.42)');
  lineGrad.addColorStop(0.72, 'rgba(8,10,12,0.28)');
  lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  dCtx.fillStyle = lineGrad;
  dCtx.fillRect(0, 0, size, size);

  // Aggregate stone speckle (deterministic pseudo-random)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.8;
    const v = 22 + Math.floor(rand() * 34);
    dCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    dCtx.fillRect(x, y, r, r);

    const nx = 112 + Math.floor(rand() * 32);
    const ny = 112 + Math.floor(rand() * 32);
    nCtx.fillStyle = `rgb(${nx},${ny},245)`;
    nCtx.fillRect(x, y, r, r);

    const rv = 155 + Math.floor(rand() * 75);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, r, r);
  }

  // Subtle longitudinal tyre marks
  dCtx.strokeStyle = 'rgba(8, 9, 12, 0.35)';
  dCtx.lineWidth = 3;
  for (const offset of [0.36, 0.42, 0.58, 0.64]) {
    dCtx.beginPath();
    dCtx.moveTo(size * offset, 0);
    dCtx.lineTo(size * offset, size);
    dCtx.stroke();
  }

  // Subtle dark glossy puddle patches encoded into roughness map for wet sheen variation
  for (let p = 0; p < 18; p++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 18 + rand() * 34;
    const pGrad = rCtx.createRadialGradient(px, py, 2, px, py, pr);
    pGrad.addColorStop(0, 'rgba(32, 32, 32, 0.55)');
    pGrad.addColorStop(1, 'rgba(32, 32, 32, 0)');
    rCtx.fillStyle = pGrad;
    rCtx.beginPath();
    rCtx.arc(px, py, pr, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Crisp white track-limit edge lines
  dCtx.fillStyle = 'rgba(229, 231, 235, 0.72)';
  dCtx.fillRect(10, 0, 5, size);
  dCtx.fillRect(size - 15, 0, 5, size);

  cachedAsphalt = {
    map: configureRepeat(new THREE.CanvasTexture(dCanvas), 1, 90, true),
    normalMap: configureRepeat(new THREE.CanvasTexture(nCanvas), 1, 90, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rCanvas), 1, 90, false),
  };
  return cachedAsphalt;
}

/**
 * Red-and-white FIA kerb stripe texture.
 */
export function getKerbTexture(): THREE.CanvasTexture {
  if (cachedKerb) return cachedKerb;

  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 128, 128, 128);

  // Subtle weathered grime
  ctx.fillStyle = 'rgba(15, 18, 22, 0.14)';
  ctx.fillRect(0, 0, 22, 256);
  ctx.fillRect(106, 0, 22, 256);

  cachedKerb = configureRepeat(new THREE.CanvasTexture(canvas), 1, 140, true);
  return cachedKerb;
}

/**
 * Racing tyre rubber texture set (supports slick & treaded wet appearance).
 */
export function getTireRubberTextures(): PbrTextureSet {
  if (cachedTireRubber) return cachedTireRubber;

  const size = 256;
  const [dCanvas, dCtx] = makeCanvas(size, size);
  const [nCanvas, nCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  dCtx.fillStyle = '#14161a';
  dCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(175,175,175)';
  rCtx.fillRect(0, 0, size, size);

  // Subtle circumferential grain / heat-cycled sheen
  for (let y = 0; y < size; y += 2) {
    const shade = 16 + ((y * 7) % 10);
    dCtx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    dCtx.fillRect(0, y, size, 1);

    const rShade = 155 + ((y * 13) % 45);
    rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.fillRect(0, y, size, 1);
  }

  cachedTireRubber = {
    map: configureRepeat(new THREE.CanvasTexture(dCanvas), 2, 2, true),
    normalMap: configureRepeat(new THREE.CanvasTexture(nCanvas), 2, 2, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rCanvas), 2, 2, false),
  };
  return cachedTireRubber;
}

/**
 * Brushed / machined metal normal & roughness for brake discs and hubs.
 */
export function getBrushedMetalTextures(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedBrushedMetal) return cachedBrushedMetal;

  const size = 256;
  const [nCanvas, nCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  nCtx.fillStyle = 'rgb(128,128,255)';
  nCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(95,95,95)';
  rCtx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  for (let r = 12; r < size / 2; r += 3) {
    nCtx.strokeStyle = r % 6 === 0 ? 'rgba(145,128,255,0.4)' : 'rgba(110,128,255,0.4)';
    nCtx.lineWidth = 1.2;
    nCtx.beginPath();
    nCtx.arc(cx, cy, r, 0, Math.PI * 2);
    nCtx.stroke();

    const rv = 70 + (r % 50);
    rCtx.strokeStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.lineWidth = 1.5;
    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.stroke();
  }

  cachedBrushedMetal = {
    normalMap: configureRepeat(new THREE.CanvasTexture(nCanvas), 1, 1, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(rCanvas), 1, 1, false),
  };
  return cachedBrushedMetal;
}
