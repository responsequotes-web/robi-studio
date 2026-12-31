const TOKENS = { Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, Slate: 800, Concrete: 816, Brick: 848,
  Metal: 1088, Grass: 1280, Sand: 1296, Ice: 1536, Glass: 1568 };
const SHAPES = { Ball: 0, Block: 1, Cylinder: 2 };

const esc = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

const num = (n) => (Number.isFinite(n) ? +n.toFixed(5) : 0);
const vec = (name, [x, y, z]) => `<Vector3 name="${name}"><X>${num(x)}</X><Y>${num(y)}</Y><Z>${num(z)}</Z></Vector3>`;
const bool = (name, v) => `<bool name="${name}">${!!v}</bool>`;
const str = (name, v) => `<string name="${name}">${esc(v)}</string>`;
const content = (name, v) => `<Content name="${name}">${v ? `<url>${esc(v)}</url>` : '<null></null>'}</Content>`;

export function assetUrl(v) {
  const s = String(v).trim();
  return /^\d+$/.test(s) ? `rbxassetid://${s}` : s;
}

function cframe(position, q) {
  const { x, y, z, w } = q;
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
  const names = ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'];
  return `<CoordinateFrame name="CFrame"><X>${num(position.x)}</X><Y>${num(position.y)}</Y><Z>${num(position.z)}</Z>`
    + names.map((n, i) => `<${n}>${num(r[i])}</${n}>`).join('') + '</CoordinateFrame>';
}

/** parts: objects shaped like {position, quaternion, scale, userData, material} */
export function serialize(parts, sounds = []) {
  let ref = 0;
  const item = (cls, props, children = '') =>
    `<Item class="${cls}" referent="RBX${ref++}"><Properties>${props}</Properties>${children}</Item>`;

  const part = (m) => {
    const d = m.userData;
    let cls = d.cls;
    if (cls === 'Part' && d.shape === 'Wedge') cls = 'WedgePart';
    const hex = d.color || '#' + [].concat(m.material)[0].color.getHexString();
    let props = str('Name', d.name)
      + cframe(m.position, m.quaternion)
      + vec('size', [m.scale.x, m.scale.y, m.scale.z])
      + `<Color3uint8 name="Color3uint8">${(0xff000000 + parseInt(hex.slice(1), 16)) >>> 0}</Color3uint8>`
      + `<token name="Material">${TOKENS[d.material] || 256}</token>`
      + `<float name="Transparency">${num(d.transparency)}</float>`
      + bool('Anchored', d.anchored) + bool('CanCollide', d.canCollide)
      + bool('Locked', d.locked);
    if (cls === 'Part' || cls === 'SpawnLocation') props += `<token name="shape">${SHAPES[d.shape] ?? 1}</token>`;
    if (cls === 'MeshPart') {
      props += content('MeshId', assetUrl(d.meshId)) + content('TextureID', assetUrl(d.textureId))
        + vec('InitialSize', d.initialSize);
    }
    const kids = parts.filter((p) => p.userData.parentId === d.id).map(part).join('');
    return item(cls, props, kids);
  };

  const workspace = parts.filter((p) => !p.userData.parentId).map(part).join('');
  const audio = sounds.map((s) => item('Sound', str('Name', s.name) + content('SoundId', assetUrl(s.assetId)))).join('');
  return '<roblox version="4">'
    + item('Workspace', str('Name', 'Workspace'), workspace)
    + item('SoundService', str('Name', 'SoundService'), audio)
    + item('Lighting', str('Name', 'Lighting'))
    + item('StarterGui', str('Name', 'StarterGui'))
    + '</roblox>';
}

const HINTS = {
  400: 'Bad request. Check the IDs and the place file.',
  401: 'Unauthorized. Check the API key. For "Published", the key may also need universe:publish.',
  403: 'Forbidden. Add universe-places:write for this experience and check the key IP restrictions.',
  404: 'Not found. Check the Universe ID, Place ID and proxy URL.',
  409: 'Conflict. The place may not belong to that universe.',
  429: 'Rate limited. Wait a minute and try again.',
};

export async function publish({ xml, apiKey, universeId, placeId, proxyUrl, versionType }) {
  if (!apiKey) throw new Error('Enter your API key.');
  if (!/^\d+$/.test(universeId) || !/^\d+$/.test(placeId)) throw new Error('Universe ID and Place ID must be numbers.');
  const proxy = proxyUrl.trim().replace(/\/+$/, '');
  if (proxy && !proxy.startsWith('https://')) throw new Error('The proxy URL must start with https://');
  const url = `${proxy || 'https://apis.roblox.com'}/universes/v1/${universeId}/places/${placeId}/versions?versionType=${versionType}`;
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'x-api-key': apiKey, 'Content-Type': 'application/xml' }, body: xml });
  } catch {
    throw new Error(proxy ? 'Network error. Check the proxy URL and its allowed origin.' : 'Blocked by CORS. Enter your proxy URL.');
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${HINTS[res.status] || 'Request failed.'}\n${text.slice(0, 300)}`);
  return JSON.parse(text).versionNumber;
}
