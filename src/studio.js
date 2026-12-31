import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { disposeObject, triCount } from './meshLoader.js';

export const MATERIALS = ['Plastic', 'SmoothPlastic', 'Neon', 'Wood', 'Slate', 'Concrete', 'Metal', 'Grass', 'Brick', 'Glass', 'Ice', 'Sand'];

function primitive(shape) {
  if (shape === 'Ball') return new THREE.SphereGeometry(0.5, 24, 16);
  // Roblox cylinders lie along the X axis
  if (shape === 'Cylinder') return new THREE.CylinderGeometry(0.5, 0.5, 1, 24).rotateZ(Math.PI / 2);
  const g = new THREE.BoxGeometry(1, 1, 1);
  if (shape === 'Wedge') {
    // Slope faces front (-Z): pull the top-front corners down
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) < 0) p.setY(i, -0.5);
    g.computeVertexNormals();
  }
  return g;
}

function studTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#ddd'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#bbb'; x.beginPath(); x.arc(32, 34, 18, 0, 7); x.fill();
  x.fillStyle = '#eee'; x.beginPath(); x.arc(32, 31, 18, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(512, 512);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createStudio({ renderer, scene, camera }) {
  const dom = renderer.domElement;
  const parts = [];
  const listeners = [];
  const emit = (type) => listeners.forEach((fn) => fn(type));
  let lift = 0;
  let nextId = 1, selected = null, tool = 'select', playing = null, wire = false;

  const orbit = new OrbitControls(camera, dom);
  orbit.target.set(0, 2, 0);
  orbit.maxDistance = 800;
  orbit.update();

  const gizmo = new TransformControls(camera, dom);
  gizmo.size = matchMedia('(pointer:coarse)').matches ? 1.2 : 0.9;
  scene.add(gizmo.getHelper());
  gizmo.addEventListener('dragging-changed', (e) => { orbit.enabled = !e.value; });
  gizmo.addEventListener('objectChange', () => emit('transform'));
  gizmo.setTranslationSnap(1);
  gizmo.setScaleSnap(1);
  gizmo.setRotationSnap(THREE.MathUtils.degToRad(15));

  const outline = new THREE.BoxHelper(new THREE.Object3D(), 0x00a2ff);
  outline.visible = false;
  scene.add(outline);

  const eachMaterial = (mesh, fn) => [].concat(mesh.material).forEach(fn);

  function applyLook(mesh) {
    const d = mesh.userData;
    eachMaterial(mesh, (m) => {
      if (d.color) m.color.set(d.color);
      const opacity = 1 - d.transparency;
      const transparent = opacity < 1;
      if (m.transparent !== transparent) m.needsUpdate = true;
      m.transparent = transparent;
      m.opacity = opacity;
      m.emissive.set(d.material === 'Neon' ? m.color : 0x000000);
      m.wireframe = wire;
    });
  }

  function register(mesh, data) {
    mesh.userData = {
      material: 'Plastic', color: null, transparency: 0, anchored: true, canCollide: true,
      meshId: '', textureId: '', parentId: null, locked: false, ...mesh.userData, ...data, id: nextId++,
    };
    mesh.castShadow = mesh.receiveShadow = false;
    parts.push(mesh);
    scene.add(mesh);
    applyLook(mesh);
    emit('tree');
    return mesh;
  }

  // Spawn in front of the camera, resting on the baseplate
  function spawnPoint(height) {
    const s = api.snap || 1;
    return new THREE.Vector3(
      Math.round(orbit.target.x / s) * s, height / 2, Math.round(orbit.target.z / s) * s);
  }

  function addPart(shape = 'Block', opts = {}) {
    const mesh = new THREE.Mesh(primitive(shape), new THREE.MeshLambertMaterial());
    const size = opts.size || (shape === 'Block' || shape === 'Wedge' ? [4, 2, 2] : [4, 4, 4]);
    mesh.scale.fromArray(size);
    mesh.position.copy(opts.position ? new THREE.Vector3(...opts.position) : spawnPoint(size[1]));
    return register(mesh, {
      cls: 'Part', shape, name: opts.name || 'Part', color: opts.color || '#a3a2a5',
      parentId: opts.parentId ?? null,
    });
  }

  function addMesh(mesh, size, name) {
    mesh.scale.copy(size);
    mesh.position.copy(spawnPoint(size.y));
    return register(mesh, { cls: 'MeshPart', shape: 'Block', name });
  }

  function attachGizmo() {
    const usable = selected && !selected.userData.locked && !playing;
    if (usable && tool !== 'select') {
      gizmo.setMode(tool);
      gizmo.attach(selected);
    } else gizmo.detach();
  }

  function select(mesh) {
    selected = mesh || null;
    attachGizmo();
    emit('select');
  }

  const descendants = (mesh) => parts
    .filter((p) => p.userData.parentId === mesh.userData.id)
    .flatMap((p) => [p, ...descendants(p)]);

  function remove(mesh = selected) {
    if (!mesh || mesh.userData.locked || playing) return;
    for (const m of [mesh, ...descendants(mesh)]) {
      parts.splice(parts.indexOf(m), 1);
      scene.remove(m);
      disposeObject(m, parts);
    }
    select(null);
    emit('tree');
  }

  function duplicate(mesh = selected) {
    if (!mesh || mesh.userData.locked || playing) return;
    const d = mesh.userData;
    const geometry = d.cls === 'MeshPart' ? mesh.geometry : primitive(d.shape);
    const material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    const copy = new THREE.Mesh(geometry, material);
    copy.position.copy(mesh.position).x += api.snap || 1;
    copy.quaternion.copy(mesh.quaternion);
    copy.scale.copy(mesh.scale);
    copy.userData = { ...d };
    register(copy, {});
    select(copy);
  }

  function addDummy() {
    const at = spawnPoint(0);
    const piece = (name, size, offset, color, parentId) => addPart('Block', {
      name, size, color, parentId, position: [at.x + offset[0], offset[1], at.z + offset[2]],
    });
    const torso = piece('Dummy Torso', [2, 2, 1], [0, 3, 0], '#0d69ac');
    const id = torso.userData.id;
    piece('Head', [1.2, 1.2, 1.2], [0, 4.6, 0], '#f5cd30', id);
    piece('Left Arm', [1, 2, 1], [-1.5, 3, 0], '#f5cd30', id);
    piece('Right Arm', [1, 2, 1], [1.5, 3, 0], '#f5cd30', id);
    piece('Left Leg', [1, 2, 1], [-0.5, 1, 0], '#4b974b', id);
    piece('Right Leg', [1, 2, 1], [0.5, 1, 0], '#4b974b', id);
    select(torso);
  }

  function addSpawn() {
    const m = addPart('Block', { name: 'SpawnLocation', size: [6, 1, 6] });
    m.userData.cls = 'SpawnLocation';
    select(m);
  }

  // --- tap to select ---
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const pointers = new Set();
  let tap = null;
  dom.addEventListener('pointerdown', (e) => {
    pointers.add(e.pointerId);
    tap = pointers.size === 1 && !gizmo.axis ? { x: e.clientX, y: e.clientY } : null;
  });
  const release = (e) => {
    pointers.delete(e.pointerId);
    if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && !gizmo.dragging) {
      const r = dom.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(parts, false)[0];
      select(hit && !hit.object.userData.locked ? hit.object : null);
    }
    tap = null;
  };
  dom.addEventListener('pointerup', release);
  dom.addEventListener('pointercancel', release);

  // --- thumbsticks + WASD ---
  function stick(el) {
    const value = { x: 0, y: 0 };
    const knob = el.firstElementChild;
    let id = null;
    const move = (e) => {
      if (e.pointerId !== id) return;
      const r = el.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / 40, y = (e.clientY - r.top - r.height / 2) / 40;
      const len = Math.max(1, Math.hypot(x, y));
      value.x = x / len; value.y = y / len;
      knob.style.transform = `translate(${value.x * 28}px,${value.y * 28}px)`;
    };
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); move(e); });
    el.addEventListener('pointermove', move);
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; value.x = value.y = 0; knob.style.transform = '';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return value;
  }
  const moveStick = stick(document.getElementById('stickMove'));
  const lookStick = stick(document.getElementById('stickLook'));
  const keys = new Set();
  const typing = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  addEventListener('keydown', (e) => { if (!typing(e)) keys.add(e.code); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const forward = new THREE.Vector3(), right = new THREE.Vector3(), step = new THREE.Vector3();
  const offset = new THREE.Vector3(), spherical = new THREE.Spherical();
  function moveCamera(dt) {
    const x = moveStick.x + (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const z = -moveStick.y + (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    if (x || z) {
      camera.getWorldDirection(forward).setY(0).normalize();
      right.crossVectors(forward, camera.up);
      step.set(0, 0, 0).addScaledVector(forward, z).addScaledVector(right, x).multiplyScalar(30 * dt);
      camera.position.add(step);
      orbit.target.add(step);
    }
    if (lookStick.x || lookStick.y) {
      spherical.setFromVector3(offset.copy(camera.position).sub(orbit.target));
      spherical.theta -= lookStick.x * 2 * dt;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - lookStick.y * 1.5 * dt, 0.05, Math.PI - 0.05);
      camera.position.copy(orbit.target).add(offset.setFromSpherical(spherical));
    }
    const rise = lift + (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    if (rise) { camera.position.y += rise * 20 * dt; orbit.target.y += rise * 20 * dt; }
    orbit.update();
  }

  // --- Play / Stop: simple bounding-box gravity, not full physics ---
  const boxOf = (m, box) => {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    m.updateMatrixWorld();
    return box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
  };
  const a = new THREE.Box3(), b = new THREE.Box3();
  function simulate(dt) {
    for (const body of playing) {
      const m = body.mesh;
      if (m.userData.anchored || body.resting) continue;
      body.vy -= 196.2 * dt;
      boxOf(m, a);
      let dy = body.vy * dt;
      if (m.userData.canCollide) for (const o of parts) {
        if (o === m || !o.userData.canCollide) continue;
        boxOf(o, b);
        const overlaps = a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z;
        if (overlaps && b.max.y <= a.min.y + 0.01 && a.min.y + dy < b.max.y) {
          dy = b.max.y - a.min.y;
          body.vy = 0;
          body.resting = o.userData.anchored;
        }
      }
      m.position.y += dy;
      if (m.position.y < -500) body.resting = true;
    }
  }

  const api = {
    parts, sounds: [], snap: 1,
    setLift(v) { lift = v; },
    setResolution(f) { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * f); },
    addSound(name, assetId) { api.sounds.push({ name, assetId }); emit('tree'); },
    newPlace(template) {
      if (playing) api.togglePlay();
      select(null);
      for (const m of parts.splice(1)) { scene.remove(m); disposeObject(m, parts); }
      api.sounds.length = 0;
      if (template === 'baseplate') addPart('Block', { name: 'Part', size: [4, 2, 2], position: [0, 1, 0] });
      if (template === 'obby') {
        addPart('Block', { name: 'SpawnLocation', size: [6, 1, 6], position: [0, 0.5, 0] }).userData.cls = 'SpawnLocation';
        ['#c4281c', '#f5cd30', '#4b974b', '#0d69ac'].forEach((color, i) =>
          addPart('Block', { name: 'Jump' + (i + 1), size: [4, 1, 4], position: [0, 2 + i * 2, -10 - i * 8], color }));
      }
      emit('tree');
    },
    get selected() { return selected; },
    get playing() { return !!playing; },
    on: (fn) => listeners.push(fn),
    addPart, addMesh, addDummy, addSpawn, select, remove, duplicate, applyLook,
    setTool(t) { tool = t; attachGizmo(); },
    setSnap(s) {
      api.snap = s;
      gizmo.setTranslationSnap(s || null);
      gizmo.setScaleSnap(s || null);
      gizmo.setRotationSnap(s ? THREE.MathUtils.degToRad(15) : null);
    },
    toggleWire() { wire = !wire; parts.forEach(applyLook); return wire; },
    focus() {
      if (!selected) return;
      const d = camera.position.clone().sub(orbit.target).setLength(Math.max(8, selected.scale.length() * 1.5));
      orbit.target.copy(selected.position);
      camera.position.copy(selected.position).add(d);
    },
    togglePlay() {
      if (playing) {
        playing.forEach((p) => p.mesh.position.copy(p.start));
        playing = null;
      } else playing = parts.map((mesh) => ({ mesh, start: mesh.position.clone(), vy: 0, resting: false }));
      attachGizmo();
      emit('select');
      return !!playing;
    },
    triangles: () => parts.reduce((n, m) => n + triCount(m.geometry), 0),
    update(dt) {
      moveCamera(dt);
      if (playing) simulate(dt);
      outline.visible = !!selected;
      if (selected) outline.setFromObject(selected);
    },
  };

  const base = addPart('Block', { name: 'Baseplate', size: [512, 16, 512], position: [0, -8, 0], color: '#5b5d69' });
  base.userData.locked = true;
  base.material.map = studTexture();
  addPart('Block', { name: 'Part', size: [4, 2, 2], position: [0, 1, 0] });
  return api;
}
