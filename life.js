import * as THREE from 'three';
import sourcePages from './life-source.js';

const cells = new Set([2 * 32 + 3, 2 * 32 + 4, 3 * 32 + 2, 3 * 32 + 3, 4 * 32 + 3]);
const generations = [];
for (let generation = 0; generation <= 8; generation++) {
  generations.push(Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) =>
    cells.has(y * 32 + x) ? 'O' : '.').join(' ')).join('\n'));
  const next = [];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && cells.has(((y + dy + 32) % 32) * 32 + ((x + dx + 32) % 32))) count++;
        }
      }
      const cell = y * 32 + x;
      if (count === 3 || (count === 2 && cells.has(cell))) next.push(cell);
    }
  }
  cells.clear();
  next.forEach(cell => cells.add(cell));
}

export const lifeSteps = generations.map((detail, index) => ({
  body: `Conway’s Game of Life · generation ${index}. Each cell updates from the previous generation.`,
  detail,
  ...(index === 0 ? { audio: 'assets/audio/CM2Narration-terminal.m4a' } : {}),
}));

export function prepareTerminal(lab) {
  const screen = lab.getObjectByName('CRT_Screen');
  if (!screen?.isMesh) return () => {};
  const uv = screen.geometry.getAttribute('uv');
  if (!uv) return () => {};
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    minU = Math.min(minU, uv.getX(i));
    minV = Math.min(minV, uv.getY(i));
    maxU = Math.max(maxU, uv.getX(i));
    maxV = Math.max(maxV, uv.getY(i));
  }
  if (!(maxU > minU && maxV > minV)) return () => {};
  screen.geometry = screen.geometry.clone();
  const mapped = screen.geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    mapped.setXY(i, (uv.getX(i) - minU) / (maxU - minU), (uv.getY(i) - minV) / (maxV - minV));
  }
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  screen.material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
  const shell = lab.getObjectByName('CRT_Shell_Text');
  if (shell) shell.visible = false;

  let last = '';
  return (elapsed) => {
    const t = elapsed % 51;
    const source = t < 30;
    const index = source ? Math.floor(t / 10) : Math.min(8, Math.floor((t - 30) / 2));
    const title = source ? `*LISP  /  SOURCE ${index + 1} OF 3` : `LIFE  /  GENERATION ${index}`;
    if (title === last) return;
    last = title;
    ctx.fillStyle = '#120b04';
    ctx.fillRect(0, 0, 768, 512);
    ctx.fillStyle = '#ffb850';
    ctx.font = '27px monospace';
    [title, '', ...(source ? sourcePages[index] : generations[index]).split('\n')]
      .forEach((line, i) => ctx.fillText(line, 52, 71 + 34 * i, 670));
    texture.needsUpdate = true;
  };
}
