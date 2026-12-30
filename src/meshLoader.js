import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

const texturesOf = (materials) => materials.flatMap((m) => Object.values(m).filter((v) => v && v.isTexture));

function disposeTexture(t) {
  t.dispose();
  t.image?.close?.();
}

/** Free a deleted part's GPU memory, keeping anything another part still uses. */
export function disposeObject(mesh, remaining) {
  if (!remaining.some((p) => p.geometry === mesh.geometry)) {
    mesh.geometry.disposeBoundsTree();
    mesh.geometry.dispose();
  }
  const mats = [].concat(mesh.material);
  const used = new Set(texturesOf(remaining.flatMap((p) => [].concat(p.material))));
  new Set(texturesOf(mats)).forEach((t) => { if (!used.has(t)) disposeTexture(t); });
  mats.forEach((m) => m.dispose());
}

/** Copy one material range into a compact, plain-float geometry. */
function extract(src, start, count, flip) {
  const index = src.index;
  const remap = new Map();
  const verts = [], out = [];
  for (let i = start; i < start + count; i++) {
    const v = index ? index.getX(i) : i;
    let n = remap.get(v);
    if (n === undefined) { n = verts.length; remap.set(v, n); verts.push(v); }
    out.push(n);
  }
  if (flip) for (let i = 0; i + 2 < out.length; i += 3) [out[i + 1], out[i + 2]] = [out[i + 2], out[i + 1]];

  let g = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    const a = src.attributes[name];
    if (!a) continue;
    const data = new Float32Array(verts.length * size);
    verts.forEach((v, i) => {
      for (let c = 0; c < size; c++) data[i * size + c] = a.getComponent(v, c);
    });
    g.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  g.setIndex(out);
  if (!index) g = mergeVertices(g);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function fill(g, name, size, value) {
  if (g.attributes[name]) return;
  const data = new Float32Array(g.attributes.position.count * size).fill(value);
  g.setAttribute(name, new THREE.BufferAttribute(data, size));
}

/** Turn a loaded scene into one indexed mesh with one draw group per material. */
function flatten(root) {
  root.updateMatrixWorld(true);
  const byMaterial = new Map();
  const originals = new Set(), sources = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    sources.add(o.geometry);
    const mats = [].concat(o.material);
    mats.forEach((m) => originals.add(m));
    const total = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
    const groups = Array.isArray(o.material) && o.geometry.groups.length
      ? o.geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const mirrored = o.matrixWorld.determinant() < 0;
    for (const grp of groups) {
      const g = extract(o.geometry, grp.start, Math.min(grp.count, total - grp.start), mirrored);
      g.applyMatrix4(o.matrixWorld);
      const m = mats[grp.materialIndex] || mats[0];
      if (!byMaterial.has(m)) byMaterial.set(m, []);
      byMaterial.get(m).push(g);
    }
  });
  if (!byMaterial.size) throw new Error('No triangle meshes found in this file.');

  const all = [...byMaterial.values()].flat();
  const hasColor = all.some((g) => g.attributes.color);
  all.forEach((g) => {
    fill(g, 'uv', 2, 0);
    if (hasColor) fill(g, 'color', 3, 1);
  });

  const materials = [], merged = [];
  for (const [old, list] of byMaterial) {
    materials.push(new THREE.MeshLambertMaterial({
      color: old.color ? old.color.clone() : 0xa3a2a5,
      map: old.map || null,
      vertexColors: hasColor,
      side: old.side,
      alphaTest: old.alphaTest,
    }));
    merged.push(mergeGeometries(list, false));
  }
  const geometry = mergeGeometries(merged, true);
  [...all, ...merged, ...sources].forEach((g) => g.dispose());

  // Free textures we do not render (normal, roughness, etc.)
  const kept = new Set(materials.map((m) => m.map));
  new Set(texturesOf([...originals])).forEach((t) => { if (!kept.has(t)) disposeTexture(t); });
  originals.forEach((m) => m.dispose());
  return { geometry, materials };
}

/** files: the model plus any .bin / texture files it references. */
export async function importModel(files) {
  const main = files.find((f) => /\.(glb|gltf|obj)$/i.test(f.name));
  if (!main) throw new Error('Pick a .glb, .gltf or .obj file.');

  const urls = new Map(files.map((f) => [f.name, URL.createObjectURL(f)]));
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => urls.get(url.split('/').pop().replace(/%20/g, ' ')) || url);

  let root, draco;
  try {
    if (/\.obj$/i.test(main.name)) {
      root = await new OBJLoader(manager).loadAsync(urls.get(main.name));
    } else {
      draco = new DRACOLoader(manager).setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
      const loader = new GLTFLoader(manager).setDRACOLoader(draco);
      root = (await loader.loadAsync(urls.get(main.name))).scene;
    }
  } finally {
    urls.forEach((u) => URL.revokeObjectURL(u));
    draco?.dispose();
  }

  const { geometry, materials } = flatten(root);

  // Normalise to a 1x1x1 box so that scale == Roblox Size
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.05, 0.05, 0.05));
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.computeBoundsTree();

  const mesh = new THREE.Mesh(geometry, materials);
  mesh.userData.initialSize = size.toArray();

  const largest = Math.max(size.x, size.y, size.z);
  const fit = largest < 1 || largest > 200 ? 8 / largest : 1;
  return {
    mesh,
    size: size.clone().multiplyScalar(fit),
    name: main.name.replace(/\.\w+$/, ''),
    tris: triCount(geometry),
    resized: fit !== 1,
  };
}
