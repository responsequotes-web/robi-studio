import * as THREE from 'three';
import { createStudio } from './studio.js';
import { initUI } from './ui.js';

const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
viewport.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5e0);
scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(40, 80, 30);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
camera.position.set(24, 20, 28);

const studio = createStudio({ renderer, scene, camera });
const ui = initUI(studio);

new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = viewport;
  renderer.setSize(w, h);
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}).observe(viewport);

const FRAME = 1000 / 60;
let last = performance.now();
let statsAt = 0;
renderer.setAnimationLoop((now) => {
  const elapsed = now - last;
  if (elapsed < FRAME - 1) return; // cap at 60 FPS on 90/120 Hz screens
  last = now;
  studio.update(Math.min(elapsed / 1000, 0.05));
  renderer.render(scene, camera);
  if (now - statsAt > 250) {
    statsAt = now;
    ui.stats(studio.triangles(), renderer.info.render.calls);
  }
});
