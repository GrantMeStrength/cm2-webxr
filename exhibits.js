import * as THREE from 'three';

const keyCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function keyboardWalk({ camera, controls, renderer, speed, constrain, reset }) {
  const keys = new Set();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  const before = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const clear = () => keys.clear();
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  renderer.xr.addEventListener('sessionstart', clear);
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('keydown', (event) => {
    if (renderer.xr.isPresenting || event.defaultPrevented || event.metaKey ||
        event.ctrlKey || event.altKey || event.target.closest?.('button, input, select, textarea, a, summary, dialog, [contenteditable]')) return;
    if (event.code === 'KeyR') {
      clear();
      reset();
      return;
    }
    if (keyCodes.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
  });
  const held = (...codes) => Number(codes.some(code => keys.has(code)));
  return (dt) => {
    if (!keys.size) return;
    const turn = held('KeyQ', 'ArrowLeft') - held('KeyE', 'ArrowRight');
    if (turn) {
      move.subVectors(controls.target, camera.position).applyAxisAngle(up, turn * dt * 1.65);
      if (move.length() > 3) move.setLength(3);
      controls.target.copy(camera.position).add(move);
      controls.update();
    }
    camera.getWorldDirection(forward).setY(0);
    if (forward.lengthSq() < 1e-6) return;
    forward.normalize();
    right.crossVectors(forward, up);
    move.copy(forward).multiplyScalar(held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'))
      .addScaledVector(right, held('KeyD') - held('KeyA'));
    if (!move.lengthSq()) return;
    before.copy(camera.position);
    camera.position.addScaledVector(move.normalize(), speed * dt);
    constrain(camera.position);
    controls.target.add(move.subVectors(camera.position, before));
  };
}

function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  return { ctx, texture, sprite };
}

function lines(ctx, text, width) {
  return text.split('\n').flatMap(paragraph => {
    const result = [''];
    for (const word of paragraph.split(' ')) {
      const i = result.length - 1;
      const candidate = result[i] ? result[i] + ' ' + word : word;
      if (result[i] && ctx.measureText(candidate).width > width) result.push(word);
      else result[i] = candidate;
    }
    return result;
  });
}

// The HTML panel serves desktop/touch and assistive technology. The XR sprite
// renders the same content inside immersive sessions, where HTML is not visible.
export function installExhibits({ entries, scene, lab, renderer, camera, visit, mode,
  accent = '#ff784c', chime, ambient }) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const container = document.getElementById('exhibit-controls');
  const dialog = document.getElementById('exhibit-panel');
  const title = dialog.querySelector('h2');
  const description = dialog.querySelector('.description');
  const detail = dialog.querySelector('.detail');
  const play = dialog.querySelector('.narration');
  const demo = dialog.querySelector('.demo');
  const message = dialog.querySelector('.audio-status');
  const jump = container.querySelector('.visit-exhibit');
  const markers = [];
  const group = new THREE.Group();
  lab.add(group);
  let current, step = 0, opener, down;
  const voice = new Audio();
  voice.preload = 'none';
  const effect = chime ? new Audio(chime) : null;
  const background = ambient ? new Audio(ambient) : null;
  let ambientEnabled = false;
  let audioError = false;
  if (background) {
    background.loop = true;
    background.volume = 0.28;
  }

  const panel = surface(1024, 720);
  panel.sprite.scale.set(1.32, 0.928, 1);
  panel.sprite.visible = false;
  panel.sprite.renderOrder = 30;
  panel.sprite.material.depthTest = false;
  scene.add(panel.sprite);

  function drawPanel() {
    if (!current) return;
    const text = current.steps?.[step] ?? current;
    title.textContent = current.title;
    description.textContent = text.body;
    detail.textContent = text.detail ?? text.fact ?? '';
    detail.hidden = !detail.textContent;
    play.hidden = !text.audio;
    play.textContent = voice.paused ? 'Play narration' : 'Stop narration';
    demo.hidden = !current.steps;
    demo.textContent = step + 1 === current.steps?.length ? 'Restart demo' : 'Next step';
    message.textContent = audioError ? 'Audio could not play. Try again.' : '';
    if (!panel.sprite.visible) return;
    const { ctx, texture } = panel;
    ctx.fillStyle = '#12151a';
    ctx.fillRect(0, 0, 1024, 720);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 1024, 11);
    ctx.font = 'bold 46px system-ui';
    ctx.fillText(current.title, 42, 79, 920);
    ctx.fillStyle = '#f6f4ef';
    ctx.font = '32px system-ui';
    const bodyLines = lines(ctx, text.body, 935);
    bodyLines.forEach((line, index) => ctx.fillText(line, 42, 139 + index * 38));
    if (detail.textContent) {
      ctx.fillStyle = accent;
      ctx.font = text.detail ? 'bold 29px monospace' : '29px system-ui';
      const top = Math.max(318, 149 + bodyLines.length * 38);
      lines(ctx, detail.textContent, 935).forEach((line, index) => ctx.fillText(line, 42, top + index * 32));
    }
    if (audioError) ctx.fillText('Audio could not play. Try again.', 42, 614);
    ctx.font = 'bold 29px system-ui';
    [[0, text.audio ? play.textContent : ''], [1, current.steps ? demo.textContent : ''],
      [2, background ? (ambientEnabled ? 'Sound off' : 'Sound on') : ''], [3, 'Close']]
      .forEach(([index, label]) => {
        if (!label) return;
        const x = 20 + index * 256;
        ctx.fillStyle = '#2d333c';
        ctx.fillRect(x, 638, 225, 57);
        ctx.fillStyle = '#fff';
        ctx.fillText(label, x + 12, 676, 201);
      });
    texture.needsUpdate = true;
  }

  function playVoice() {
    const audio = (current?.steps?.[step] ?? current)?.audio;
    if (!audio) return;
    if (!voice.paused) { voice.pause(); return; }
    audioError = false;
    voice.src = audio;
    voice.play().catch(error => {
      if (error.name === 'AbortError') return;
      audioError = true;
      drawPanel();
    });
  }
  for (const type of ['play', 'pause', 'ended']) {
    voice.addEventListener(type, () => {
      if (background) background.volume = voice.paused ? 0.28 : 0.09;
      drawPanel();
    });
  }
  function stopVoice() {
    voice.pause();
    if (voice.hasAttribute('src')) {
      voice.removeAttribute('src');
      voice.load();
    }
  }
  function close() {
    if (dialog.open) dialog.close();
    panel.sprite.visible = false;
    current = null;
    stopVoice();
  }
  function nextStep() {
    if (!current?.steps) return;
    stopVoice();
    audioError = false;
    step = (step + 1) % current.steps.length;
    if (current.stepSound) new Audio(current.stepSound).play().catch(() => {});
    drawPanel();
  }
  function open(entry, source) {
    stopVoice();
    current = entry;
    step = 0;
    audioError = false;
    if (effect) { effect.currentTime = 0; effect.play().catch(() => {}); }
    if (renderer.xr.isPresenting) {
      const eye = renderer.xr.getCamera();
      const direction = eye.getWorldDirection(new THREE.Vector3());
      panel.sprite.position.copy(eye.getWorldPosition(new THREE.Vector3())).addScaledVector(direction, 1.45);
      panel.sprite.visible = true;
    } else {
      opener = source;
      if (!dialog.open) dialog.showModal();
    }
    drawPanel();
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    close();
    opener?.focus();
  });
  dialog.querySelector('.close-panel').addEventListener('click', close);
  play.addEventListener('click', playVoice);
  demo.addEventListener('click', nextStep);

  const select = container.querySelector('select');
  entries.forEach((entry, index) => {
    select.add(new Option(entry.title, entry.id));
    if (!entry.position) return;
    const { ctx, texture, sprite } = surface(128, 128);
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, 2 * Math.PI);
    ctx.fillStyle = '#151922';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 54px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), 64, 64);
    texture.needsUpdate = true;
    sprite.position.fromArray(entry.position);
    sprite.scale.set(0.29, 0.29, 1);
    sprite.userData.exhibit = entry;
    group.add(sprite);
    markers.push(sprite);
  });
  container.querySelector('.open-exhibit').addEventListener('click', event => {
    const entry = byId.get(select.value);
    if (entry) open(entry, event.currentTarget);
  });
  const refreshJump = () => { jump.disabled = !byId.get(select.value)?.view; };
  select.addEventListener('change', refreshJump);
  refreshJump();
  jump.addEventListener('click', () => {
    const entry = byId.get(select.value);
    if (entry?.view) visit(entry);
  });
  const ambientButton = container.querySelector('.ambient');
  ambientButton.hidden = !background;
  async function toggleAmbient() {
    if (!background) return;
    ambientEnabled = !ambientEnabled;
    if (ambientEnabled) {
      try { await background.play(); } catch { ambientEnabled = false; }
    } else background.pause();
    ambientButton.setAttribute('aria-pressed', String(ambientEnabled));
    ambientButton.textContent = ambientEnabled ? 'Turn room sound off' : 'Turn room sound on';
    drawPanel();
  }
  ambientButton.addEventListener('click', toggleAmbient);

  const ray = new THREE.Raycaster();
  function pick(xr) {
    const targets = panel.sprite.visible ? [panel.sprite] : markers.filter(marker => marker.visible);
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return false;
    if (hit.object === panel.sprite) {
      if (hit.uv?.y < 0.12) {
        const column = Math.min(3, Math.floor(hit.uv.x * 4));
        if (column === 0) playVoice();
        if (column === 1) nextStep();
        if (column === 2) toggleAmbient();
        if (column === 3) close();
      }
      return true;
    }
    if (mode() === 'ar' && !xr) return false;
    select.value = hit.object.userData.exhibit.id;
    refreshJump();
    open(hit.object.userData.exhibit, renderer.domElement);
    return true;
  }
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D scene. Use WASD to walk or the exhibit menu to explore.');
  canvas.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) down = [event.clientX, event.clientY];
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointerup', event => {
    if (!event.isPrimary) return;
    const start = down;
    down = null;
    if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 7) return;
    const rect = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height), camera);
    pick(false);
  });
  renderer.xr.addEventListener('sessionstart', close);
  renderer.xr.addEventListener('sessionend', close);
  container.hidden = false;

  return {
    select(controller) {
      controller.updateWorldMatrix(true, false);
      ray.camera = renderer.xr.getCamera();
      ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
      ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
      return pick(true);
    },
    toggleAmbient,
    setRoomVisible(visible) {
      markers.forEach(marker => {
        marker.visible = visible || !marker.userData.exhibit.roomOnly;
      });
      for (const option of select.options) option.disabled = !visible && !!byId.get(option.value)?.roomOnly;
      if (select.selectedOptions[0]?.disabled) select.selectedIndex = 0;
      refreshJump();
      if (!visible && current?.roomOnly) close();
    },
  };
}
