import { MATERIALS } from './studio.js';
import { importModel, triCount } from './meshLoader.js';
import { initToolbox } from './toolbox.js';
import { serialize, publish, assetUrl } from './publish.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const short = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));

export function initUI(studio) {
  const say = (t) => {
    $('#msg').textContent = t;
    const time = new Date().toTimeString().slice(0, 8);
    $('#outputLog').append(el('div', { textContent: `${time}  ${t}` }));
    $('#output').scrollTop = $('#output').scrollHeight;
  };
  const closed = new Set(); // collapsed Explorer rows
  const sel = () => studio.selected;
  const closeMenu = () => { $$('.menu').forEach((m) => { m.hidden = true; }); };

  // --- tree ---
  function renderTree() {
    const query = $('#search').value.toLowerCase();
    const rows = [];
    const row = (label, depth, mesh, badge, { kind = label, key, open } = {}) => {
      if (query && !label.toLowerCase().includes(query)) return;
      const arrow = el('span', { className: 'arrow', textContent: key === undefined ? '' : open ? '▾' : '▸' });
      const b = el('button', { className: 'node' + (mesh && mesh === sel() ? ' sel' : '') },
        arrow, el('i', { className: 'ico ' + kind }), label);
      b.style.paddingLeft = 4 + depth * 14 + 'px';
      if (badge) b.append(el('span', { className: 'badge', textContent: badge }));
      if (key !== undefined) arrow.onclick = (e) => {
        e.stopPropagation();
        closed[closed.has(key) ? 'delete' : 'add'](key);
        renderTree();
      };
      if (mesh) b.onclick = () => studio.select(mesh);
      rows.push(b);
    };
    const isOpen = (key) => !!query || !closed.has(key);
    const walk = (parentId, depth) => studio.parts
      .filter((p) => p.userData.parentId === parentId)
      .forEach((p) => {
        const d = p.userData;
        const parent = studio.parts.some((c) => c.userData.parentId === d.id);
        row(d.name, depth, p, d.cls === 'MeshPart' ? `${short(triCount(p.geometry))} tris` : '',
          { kind: d.cls, key: parent ? d.id : undefined, open: isOpen(d.id) });
        if (isOpen(d.id)) walk(d.id, depth + 1);
      });
    row('Workspace', 0, null, '', { key: 'Workspace', open: isOpen('Workspace') });
    if (isOpen('Workspace')) {
      row('Camera', 1);
      walk(null, 1);
    }
    for (const service of ['Players', 'Lighting', 'MaterialService', 'ReplicatedFirst', 'ReplicatedStorage',
      'ServerScriptService', 'ServerStorage', 'StarterGui', 'StarterPack', 'StarterPlayer', 'Teams',
      'SoundService', 'TextChatService']) {
      const hasKids = service === 'SoundService' && studio.sounds.length;
      row(service, 0, null, '', hasKids ? { key: service, open: isOpen(service) } : {});
      if (hasKids && isOpen(service)) studio.sounds.forEach((s) => row(s.name, 1, null, '', { kind: 'Sound' }));
    }
    $('#tree').replaceChildren(...rows);
  }

  // --- properties ---
  const fmt = (n) => +n.toFixed(2);
  const vectors = {
    Position: (m) => m.position.toArray(),
    Size: (m) => m.scale.toArray(),
  };

  function renderProps() {
    const m = sel();
    const body = $('#propBody');
    if (!m) return body.replaceChildren(el('p', { textContent: 'Nothing selected.' }));
    const d = m.userData;
    const rows = [];
    const section = (t) => rows.push(el('div', { className: 'sec', textContent: t }));
    const prop = (label, control) => rows.push(el('div', { className: 'prop' }, el('span', { textContent: label }), control));
    const input = (type, value, onchange) => {
      const i = el('input', { type });
      if (type === 'checkbox') i.checked = value; else i.value = value;
      i.onchange = () => { onchange(type === 'checkbox' ? i.checked : i.value); syncRibbon(); };
      return i;
    };
    const select = (options, value, onchange) => {
      const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
      s.value = value;
      s.onchange = () => { onchange(s.value); syncRibbon(); };
      return s;
    };
    const look = (key) => (v) => { d[key] = v; studio.applyLook(m); };

    section('Appearance');
    prop('Color', input('color', d.color || '#' + [].concat(m.material)[0].color.getHexString(), look('color')));
    prop('Material', select(MATERIALS.map((x) => [x, x]), d.material, look('material')));
    prop('Transparency', input('number', d.transparency, (v) => look('transparency')(Math.min(1, Math.max(0, +v || 0)))));

    section('Data');
    prop('ClassName', el('span', { textContent: d.cls === 'Part' && d.shape === 'Wedge' ? 'WedgePart' : d.cls }));
    prop('Name', input('text', d.name, (v) => { d.name = v.trim() || d.name; renderTree(); }));
    const isInside = (p) => p === m || (p.userData.parentId && isInside(studio.parts.find((q) => q.userData.id === p.userData.parentId)));
    const parents = [['', 'Workspace'], ...studio.parts.filter((p) => !isInside(p)).map((p) => [p.userData.id, p.userData.name])];
    prop('Parent', select(parents, d.parentId ?? '', (v) => { d.parentId = v ? +v : null; renderTree(); }));
    if (d.cls === 'MeshPart') {
      for (const [label, key] of [['MeshId', 'meshId'], ['TextureId', 'textureId']]) {
        const i = input('text', d[key], (v) => { d[key] = assetUrl(v); renderProps(); });
        i.placeholder = 'rbxassetid://...';
        prop(label, i);
      }
    }

    section('Transform');
    for (const [label, get] of Object.entries(vectors)) {
      const boxes = get(m).map((value, axis) => {
        const i = input('number', fmt(value), (v) => {
          const n = parseFloat(v);
          if (!Number.isFinite(n) || studio.playing) return renderProps();
          const target = label === 'Position' ? m.position : m.scale;
          target.setComponent(axis, label === 'Size' ? Math.max(0.05, n) : n);
        });
        i.dataset.vec = label;
        return i;
      });
      prop(label, el('div', { className: 'vec' }, ...boxes));
    }
    prop('Anchored', input('checkbox', d.anchored, (v) => { d.anchored = v; }));
    prop('CanCollide', input('checkbox', d.canCollide, (v) => { d.canCollide = v; }));
    body.replaceChildren(...rows);
  }

  function syncTransform() {
    const m = sel();
    if (!m) return;
    for (const [label, get] of Object.entries(vectors)) {
      $$(`input[data-vec="${label}"]`).forEach((i, axis) => { i.value = fmt(get(m)[axis]); });
    }
  }

  function syncRibbon() {
    const d = sel()?.userData;
    $('#anchor').classList.toggle('on', !!d?.anchored);
    $('#collide').classList.toggle('on', !!d?.canCollide);
    if (d) {
      $('#material').value = d.material;
      if (d.color) $('#color').value = d.color;
    }
  }

  studio.on((type) => {
    if (type === 'transform') return syncTransform();
    renderTree();
    if (type === 'select') { renderProps(); syncRibbon(); }
  });

  // --- ribbon ---
  $('#material').append(...MATERIALS.map((m) => el('option', { textContent: m })));
  const edit = (fn) => {
    const m = sel();
    if (!m) return say('Select a part first.');
    fn(m, m.userData);
    studio.applyLook(m);
    renderProps();
    syncRibbon();
  };
  $('#material').onchange = (e) => edit((m, d) => { d.material = e.target.value; });
  $('#color').oninput = (e) => edit((m, d) => { d.color = e.target.value; });
  $('#anchor').onclick = () => edit((m, d) => { d.anchored = !d.anchored; });
  $('#collide').onclick = () => edit((m, d) => { d.canCollide = !d.canCollide; });
  $('#wire').onclick = (e) => e.target.classList.toggle('on', studio.toggleWire());
  $('#snap').onchange = (e) => studio.setSnap(+e.target.value);
  $('#partType').onchange = (e) => {
    if (e.target.value) studio.select(studio.addPart(e.target.value));
    e.target.value = '';
  };
  $$('.tool').forEach((b) => b.onclick = () => {
    $$('.tool').forEach((x) => x.classList.toggle('on', x === b));
    studio.setTool(b.dataset.tool);
  });
  $$('.play').forEach((b) => b.onclick = () => {
    const on = studio.togglePlay();
    $$('.play').forEach((x) => { x.querySelector('span').textContent = on ? 'Stop' : 'Play'; x.classList.toggle('on', on); });
  });
  $$('.tab').forEach((t) => t.onclick = () => {
    $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
    $$('.page').forEach((p) => { p.hidden = p.dataset.page !== t.dataset.tab; });
  });

  // --- drawers: one at a time on narrow screens ---
  $$('[data-drawer]').forEach((b) => b.onclick = () => {
    const d = $('#' + b.dataset.drawer);
    // Explorer and Properties share the right side
    const other = { explorer: '#props', props: '#explorer' }[b.dataset.drawer];
    if (other) $(other).classList.remove('open');
    const open = !d.classList.contains('open');
    if (innerWidth < 900) $$('.drawer').forEach((x) => x.classList.remove('open'));
    d.classList.toggle('open', open);
  });
  $$('.close').forEach((b) => b.onclick = () => b.closest('.drawer').classList.remove('open'));
  $('#search').oninput = renderTree;

  // --- import / export ---
  $('#fileInput').onchange = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    say('Importing...');
    try {
      const r = await importModel(files);
      studio.select(studio.addMesh(r.mesh, r.size, r.name));
      studio.focus();
      say(`Imported ${r.name} (${short(r.tris)} tris)${r.resized ? ', resized to fit' : ''}`);
    } catch (err) {
      console.error(err);
      say('Import failed: ' + (err.message || err));
    }
  };

  // Play mode moves parts, so never export mid-simulation
  const sceneXml = () => {
    if (studio.playing) $('.play').click();
    return serialize(studio.parts, studio.sounds);
  };
  const missingIds = () => studio.parts.filter((p) => p.userData.cls === 'MeshPart' && !p.userData.meshId).length;

  const actions = {
    publish() { $('#publishDlg').showModal(); },
    home() { if (confirm('Close this place? Unsaved work is lost.')) $('#home').hidden = false; },
    fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
    },
    import() { $('#fileInput').click(); },
    download() {
      if (window.Android) return window.Android.save('RobiStudio.rbxlx', sceneXml()); // APK
      const url = URL.createObjectURL(new Blob([sceneXml()], { type: 'application/xml' }));
      el('a', { href: url, download: 'RobiStudio.rbxlx' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say(missingIds() ? `Downloaded. ${missingIds()} MeshPart(s) have no MeshId.` : 'Downloaded RobiStudio.rbxlx');
    },
    duplicate() { studio.duplicate(); },
    delete() { studio.remove(); },
    focus() { studio.focus(); },
    dummy() { studio.addDummy(); },
    spawn() { studio.addSpawn(); },
    insert() { studio.select(studio.addPart('Block')); },
    rename() {
      const m = sel();
      if (!m) return say('Select a part first.');
      const name = prompt('New name', m.userData.name)?.trim();
      if (name) { m.userData.name = name; renderTree(); renderProps(); }
    },
  };
  $$('[data-act]').forEach((b) => b.onclick = () => { closeMenu(); actions[b.dataset.act](); });
  $$('[data-menu]').forEach((b) => b.onclick = () => {
    const menu = $('#' + b.dataset.menu);
    const open = menu.hidden;
    closeMenu();
    menu.hidden = !open;
  });
  $$('[data-new]').forEach((b) => b.onclick = () => {
    studio.newPlace(b.dataset.new);
    $('#placeName').textContent = `${b.dataset.new === 'obby' ? 'Obby' : 'Baseplate'} - Robi Studio`;
    $('#home').hidden = true;
  });
  $('#outputBtn').onclick = () => { $('#output').hidden = !$('#output').hidden; };
  $('#resolution').onchange = (e) => studio.setResolution(+e.target.value);
  for (const [id, dir] of [['#up', 1], ['#down', -1]]) {
    $(id).onpointerdown = (e) => { e.target.setPointerCapture(e.pointerId); studio.setLift(dir); };
    $(id).onpointerup = $(id).onpointercancel = () => studio.setLift(0);
  }
  if (innerWidth >= 900) $$('#toolbox,#explorer').forEach((d) => d.classList.add('open'));
  initToolbox(studio, say);
  $('#viewport').addEventListener('pointerdown', closeMenu);

  addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || $('#publishDlg').open) return;
    if (e.key === 'Delete' || e.key === 'Backspace') studio.remove();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); studio.duplicate(); }
  });
  addEventListener('beforeunload', (e) => e.preventDefault()); // nothing is saved locally

  // --- publish modal ---
  const log = (t) => { $('#log').textContent += t + '\n'; };
  $('#showKey').onclick = () => {
    const i = $('#apiKey');
    i.type = i.type === 'password' ? 'text' : 'password';
    $('#showKey').textContent = i.type === 'password' ? 'Show' : 'Hide';
  };
  $('#clearKey').onclick = () => { $('#apiKey').value = ''; };
  $('#closeDlg').onclick = () => $('#publishDlg').close();
  $('#doPublish').onclick = async () => {
    const versionType = $('#versionType').value;
    const placeId = $('#placeId').value.trim();
    if (!confirm(`Replace ALL of place ${placeId} with this scene (${versionType})?`)) return;
    $('#doPublish').disabled = true;
    $('#log').textContent = '';
    try {
      log('Serializing .rbxlx...');
      const xml = sceneXml();
      if (missingIds()) log(`Warning: ${missingIds()} MeshPart(s) have no MeshId and will be invisible.`);
      log('Uploading...');
      const version = await publish({
        xml, placeId, versionType,
        apiKey: $('#apiKey').value.trim(),
        universeId: $('#universeId').value.trim(),
        proxyUrl: $('#proxyUrl').value,
      });
      log(`${versionType} Version #${version}`);
    } catch (err) {
      log(err.message);
    } finally {
      $('#doPublish').disabled = false;
    }
  };

  renderTree();
  renderProps();
  return {
    stats(tris, calls) { $('#stats').textContent = `Tris: ${short(tris)} | Draws: ${calls}`; },
  };
}
