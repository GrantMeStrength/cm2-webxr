import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { installExhibits, keyboardWalk } from './exhibits.js?v=1';
import { entries } from './exhibit-data.js?v=1';
import { prepareTerminal, lifeSteps } from './life.js?v=1';

// LED playback contract from the Vision Pro asset guide: 240 frames of 4,096 LSB-first bits,
// played at 12 updates per second using every second frame (a 10-second loop).
const LED_COUNT = 4096;
const FRAME_BYTES = 512;
const SOURCE_FRAMES = 240;
const LED_HZ = 12;
const LED_ON = [255, 28, 10];
const LED_OFF = [10, 3, 3];

// Blender's Cam_Lab_Entrance, converted from Z-up to glTF's Y-up.
const ENTRANCE = new THREE.Vector3(1.95, 0, 2.34);
const DESKTOP_EYE = new THREE.Vector3(1.95, 1.63, 2.34);
const BACKGROUND = new THREE.Color(0x0d0d0f);
const SNAP_TURN = THREE.MathUtils.degToRad(30);
const WALK_SPEED = 1.4;

const $ = (id) => document.getElementById(id);
const ui = {
  status: $('status'), progress: $('progress'), controls: $('controls'),
  vr: $('enter-vr'), ar: $('enter-ar'), machineOnly: $('machine-only'), note: $('xr-note'),
};

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// The room's baked maps already include a highlight roll-off, so don't tone map them again.
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = BACKGROUND;

// The cabinet keeps PBR materials, so it needs real-time light (in the room and in passthrough).
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
scene.add(new THREE.HemisphereLight(0xf4f1ea, 0x2a2622, 0.6));
const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.6);
keyLight.position.set(1, 3, 2);
scene.add(keyLight);

// rig carries the viewer (desktop camera and XR controllers); placer positions the lab for AR.
const rig = new THREE.Group();
const placer = new THREE.Group();
scene.add(rig, placer);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 100);
camera.position.copy(DESKTOP_EYE);
rig.add(camera);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.6;
controls.maxDistance = 12;

const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.12, 0.16, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xff4126, transparent: true, opacity: 0.85, depthTest: false }),
);
reticle.renderOrder = 10;
reticle.visible = false;
scene.add(reticle);

let lab, machine, environment, ledTexture, ledData, ledBytes;
const machineCenter = new THREE.Vector3();
const footprint = new THREE.Vector3();
const roomBox = new THREE.Box3();
let xrMode = null;
let needsArPlacement = false;
let exhibits;
let updateTerminal = () => {};

function resetDesktop() {
  camera.position.copy(DESKTOP_EYE);
  controls.target.copy(machineCenter);
  controls.update();
}

const walk = keyboardWalk({
  camera, controls, renderer, speed: WALK_SPEED, reset: resetDesktop,
  constrain(position) {
    position.x = THREE.MathUtils.clamp(position.x, roomBox.min.x, roomBox.max.x);
    position.z = THREE.MathUtils.clamp(position.z, roomBox.min.z, roomBox.max.z);
  },
});

function onProgress(event) {
  if (event.lengthComputable) ui.progress.textContent = `${Math.round((event.loaded / event.total) * 100)}%`;
}

// The room is authored with baked lighting stored as emission over a black base. Rendering it
// unlit matches the Vision Pro appearance and is the cheapest path on a mobile headset GPU.
function toUnlit(material, cache) {
  if (!cache.has(material)) {
    const unlit = new THREE.MeshBasicMaterial({ name: material.name, map: material.emissiveMap, side: material.side });
    unlit.color.copy(material.emissive).multiplyScalar(material.emissiveIntensity ?? 1);
    cache.set(material, unlit);
  }
  return cache.get(material);
}

function prepareLab(gltf) {
  lab = gltf.scene;
  machine = lab.getObjectByName('Machine');
  environment = lab.getObjectByName('Environment');
  const ledMesh = lab.getObjectByName('CM2_LEDs');
  if (!machine || !environment || !ledMesh) throw new Error('The model is missing Machine, Environment, or CM2_LEDs.');

  const cache = new Map();
  lab.traverse((object) => {
    if (!object.isMesh) return;
    const swap = (m) => (m.name.includes('__Baked_') ? toUnlit(m, cache) : m);
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material);
  });

  // Replace the static LED atlas with a live 64 x 64 state texture. Texel i is LED i; row 0 is the
  // top row, which is also v = 0 in glTF, so the data maps directly without flipping.
  ledData = new Uint8Array(LED_COUNT * 4);
  ledTexture = new THREE.DataTexture(ledData, 64, 64, THREE.RGBAFormat);
  ledTexture.colorSpace = THREE.SRGBColorSpace;
  ledTexture.magFilter = THREE.NearestFilter;
  ledTexture.minFilter = THREE.NearestFilter;
  ledTexture.generateMipmaps = false;
  const ledMaterial = ledMesh.material;
  ledTexture.channel = ledMaterial.emissiveMap ? ledMaterial.emissiveMap.channel : 1;
  ledMaterial.emissiveMap?.dispose();
  ledMaterial.emissiveMap = ledTexture;
  ledMaterial.emissive.setRGB(1, 1, 1);
  ledMaterial.emissiveIntensity = 1.6;
  ledMaterial.needsUpdate = true;

  const machineBox = new THREE.Box3().setFromObject(machine);
  machineBox.getCenter(machineCenter);
  footprint.set(machineCenter.x, 0, machineCenter.z);
  roomBox.setFromObject(environment).expandByScalar(-0.35);

  placer.add(lab);
  controls.target.copy(machineCenter);
  controls.update();
}

let lastLedFrame = -1;
function updateLeds(seconds) {
  const frame = (Math.floor(seconds * LED_HZ) % (SOURCE_FRAMES / 2)) * 2;
  if (frame === lastLedFrame) return;
  lastLedFrame = frame;
  const base = frame * FRAME_BYTES;
  for (let i = 0; i < LED_COUNT; i++) {
    const color = (ledBytes[base + (i >> 3)] >> (i & 7)) & 1 ? LED_ON : LED_OFF;
    const p = i * 4;
    ledData[p] = color[0];
    ledData[p + 1] = color[1];
    ledData[p + 2] = color[2];
    ledData[p + 3] = 255;
  }
  ledTexture.needsUpdate = true;
}

function applyRoomVisibility() {
  environment.visible = xrMode !== 'ar' && !ui.machineOnly.checked;
  exhibits?.setRoomVisible(environment.visible);
}

// ---- XR ----------------------------------------------------------------------------------

const controllers = [0, 1].map((index) => {
  const controller = renderer.xr.getController(index);
  const ray = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -4)]),
    new THREE.LineBasicMaterial({ color: 0xff4126, transparent: true, opacity: 0.6 }),
  );
  controller.add(ray);
  controller.addEventListener('connected', (event) => { controller.userData.source = event.data; });
  controller.addEventListener('disconnected', () => { controller.userData.source = null; });
  controller.addEventListener('select', () => onSelect(controller));
  rig.add(controller);
  return controller;
});

const tmpOrigin = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const head = new THREE.Vector3();
const yAxis = new THREE.Vector3(0, 1, 0);

function floorHit(controller, target) {
  controller.updateMatrixWorld();
  tmpOrigin.setFromMatrixPosition(controller.matrixWorld);
  tmpDir.set(0, 0, -1).transformDirection(controller.matrixWorld);
  if (tmpDir.y > -0.05) return null;
  return target.copy(tmpOrigin).addScaledVector(tmpDir, -tmpOrigin.y / tmpDir.y);
}

function headPosition() {
  return renderer.xr.getCamera().getWorldPosition(head);
}

function faceViewer(point) {
  const eye = headPosition();
  // The cabinet front faces +Z in the model, so turn +Z toward the viewer.
  placer.rotation.set(0, Math.atan2(eye.x - point.x, eye.z - point.z), 0);
}

function placeMachine(point) {
  placer.position.copy(point);
  faceViewer(point);
}

function onSelect(controller) {
  if (exhibits?.select(controller)) return;
  const hit = floorHit(controller, new THREE.Vector3());
  if (!hit) return;
  if (xrMode === 'ar') {
    placeMachine(hit);
  } else if (xrMode === 'vr') {
    if (environment.visible && !roomBox.containsPoint(hit.setY((roomBox.min.y + roomBox.max.y) / 2))) return;
    const eye = headPosition();
    rig.position.x += hit.x - eye.x;
    rig.position.z += hit.z - eye.z;
  }
}

function rotateRigAroundHead(angle) {
  const eye = headPosition().setY(0);
  const q = new THREE.Quaternion().setFromAxisAngle(yAxis, angle);
  rig.position.sub(eye).applyQuaternion(q).add(eye);
  rig.quaternion.premultiply(q);
}

const pressed = new Map();
function edge(key, isDown) {
  const was = pressed.get(key) || false;
  pressed.set(key, isDown);
  return isDown && !was;
}

function handleGamepads(dt) {
  for (const controller of controllers) {
    const source = controller.userData.source;
    const pad = source?.gamepad;
    if (!pad) continue;
    const hand = source.handedness;
    const x = pad.axes[2] ?? 0;
    const y = pad.axes[3] ?? 0;
    if (hand === 'left' && xrMode === 'vr' && Math.hypot(x, y) > 0.15) {
      const forward = new THREE.Vector3();
      renderer.xr.getCamera().getWorldDirection(forward).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(forward, yAxis);
      rig.position.addScaledVector(forward, -y * WALK_SPEED * dt).addScaledVector(right, x * WALK_SPEED * dt);
    }
    if (hand === 'right') {
      if (xrMode === 'ar' && Math.abs(x) > 0.15) placer.rotation.y -= x * 1.5 * dt;
      if (xrMode === 'vr') {
        if (edge('turnRight', x > 0.7)) rotateRigAroundHead(-SNAP_TURN);
        if (edge('turnLeft', x < -0.7)) rotateRigAroundHead(SNAP_TURN);
      }
    }
    if (edge(`toggle-${hand}`, pad.buttons[4]?.pressed) && xrMode === 'vr') {
      ui.machineOnly.checked = !ui.machineOnly.checked;
      applyRoomVisibility();
    }
  }
}

function updateReticle() {
  reticle.visible = false;
  if (!xrMode) return;
  for (const controller of [controllers[1], controllers[0]]) {
    if (controller.userData.source && floorHit(controller, reticle.position)) {
      reticle.visible = true;
      return;
    }
  }
}

renderer.xr.addEventListener('sessionstart', () => {
  controls.enabled = false;
  if (xrMode === 'ar') {
    scene.background = null;
    lab.position.set(-footprint.x, 0, -footprint.z);
    needsArPlacement = true;
  } else {
    rig.position.copy(ENTRANCE);
    rig.rotation.set(0, Math.atan2(ENTRANCE.x - machineCenter.x, ENTRANCE.z - machineCenter.z), 0);
  }
  applyRoomVisibility();
});

renderer.xr.addEventListener('sessionend', () => {
  xrMode = null;
  scene.background = BACKGROUND;
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  placer.position.set(0, 0, 0);
  placer.rotation.set(0, 0, 0);
  lab.position.set(0, 0, 0);
  camera.position.copy(DESKTOP_EYE);
  controls.target.copy(machineCenter);
  controls.enabled = true;
  reticle.visible = false;
  applyRoomVisibility();
});

async function startSession(mode) {
  try {
    const session = await navigator.xr.requestSession(mode, {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    xrMode = mode === 'immersive-ar' ? 'ar' : 'vr';
    await renderer.xr.setSession(session);
  } catch (error) {
    xrMode = null;
    ui.note.textContent = `Couldn't start ${mode === 'immersive-ar' ? 'AR' : 'VR'}: ${error.message}`;
  }
}

async function setupXrButtons() {
  if (!navigator.xr || !window.isSecureContext) {
    ui.note.textContent = 'To view the CM-2 in VR or AR, open this page in the Meta Quest Browser.';
    return;
  }
  const supported = (mode) => navigator.xr.isSessionSupported(mode).catch(() => false);
  const [vr, ar] = await Promise.all([supported('immersive-vr'), supported('immersive-ar')]);
  ui.vr.hidden = !vr;
  ui.ar.hidden = !ar;
  ui.vr.addEventListener('click', () => startSession('immersive-vr'));
  ui.ar.addEventListener('click', () => startSession('immersive-ar'));
  if (!vr && !ar) ui.note.textContent = 'This browser can\'t start VR or AR. Open the page in the Meta Quest Browser.';
  else if (!ar) ui.note.textContent = 'AR passthrough isn\'t available on this device, but VR is.';
}

// ---- Main loop ---------------------------------------------------------------------------

const timer = new THREE.Timer();
function frame(timestamp) {
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1);
  updateLeds(timer.getElapsed());
  if (environment.visible) updateTerminal(timer.getElapsed());
  if (xrMode) {
    if (needsArPlacement) {
      const eye = headPosition();
      if (eye.lengthSq() > 0) {
        const forward = new THREE.Vector3();
        renderer.xr.getCamera().getWorldDirection(forward).setY(0).normalize();
        placeMachine(eye.clone().setY(0).addScaledVector(forward, 2.2));
        needsArPlacement = false;
      }
    }
    handleGamepads(dt);
    updateReticle();
  } else {
    controls.update();
    walk(dt);
  }
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

ui.machineOnly.addEventListener('change', applyRoomVisibility);

try {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, leds] = await Promise.all([
    loader.loadAsync('assets/cm2_lab.glb', onProgress),
    fetch('assets/cm2_leds.bin').then((response) => {
      if (!response.ok) throw new Error(`LED animation: HTTP ${response.status}`);
      return response.arrayBuffer();
    }),
  ]);
  ledBytes = new Uint8Array(leds);
  if (ledBytes.length !== SOURCE_FRAMES * FRAME_BYTES) throw new Error('The LED animation file has an unexpected size.');
  prepareLab(gltf);
  updateTerminal = prepareTerminal(lab);
  const terminal = entries.find(entry => entry.id === 'terminal');
  terminal.steps = lifeSteps.map((step, index) => index === 0 ? { ...step, body: terminal.body } : step);
  exhibits = installExhibits({
    entries, scene, lab, renderer, camera, mode: () => xrMode,
    visit(entry) {
      camera.position.fromArray(entry.view);
      controls.target.fromArray(entry.position);
      controls.update();
      renderer.domElement.focus();
    },
  });
  applyRoomVisibility();
  ui.status.hidden = true;
  ui.controls.hidden = false;
  await setupXrButtons();
  renderer.setAnimationLoop(frame);
  window.cm2 = { camera, controls };
  window.cm2Ready = true;
} catch (error) {
  ui.status.textContent = `Couldn't load the CM-2: ${error.message}`;
  console.error(error);
  window.cm2Error = error.message;
}
