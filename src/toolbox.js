// Roblox Creator Store search (official Open Cloud toolbox-service), via your proxy.
const $ = (s) => document.querySelector(s);

export function initToolbox(studio, say) {
  let token = '';

  async function api(path, init) {
    const proxy = $('#proxyUrl').value.trim().replace(/\/+$/, '');
    if (!proxy.startsWith('https://')) throw new Error('Set your proxy URL under Key / Proxy.');
    const res = await fetch(proxy + path, init);
    if (!res.ok) {
      throw new Error(res.status === 401 || res.status === 403
        ? `${res.status}: check the key has creator-store-product:read and the proxy allows this site.`
        : `Search failed (${res.status}).`);
    }
    return res.json();
  }

  function card(item, type, image) {
    const { id, name } = item.asset;
    const box = document.createElement('div');
    box.className = 'asset';
    const add = (tag, props) => box.append(Object.assign(document.createElement(tag), props));
    add('img', { src: image || '', alt: '' });
    add('p', { textContent: name, title: name });
    add('small', { textContent: item.creator?.name || '' });
    if (type === 'Audio') add('button', { textContent: 'Insert', onclick: () => { studio.addSound(name, String(id)); say(`Added Sound: ${name}`); } });
    add('button', { textContent: 'Copy ID', onclick: () => navigator.clipboard.writeText(String(id)).then(() => say(`Copied ${id}`), () => say(`ID: ${id}`)) });
    add('button', { textContent: 'View', onclick: () => window.open(`https://create.roblox.com/store/asset/${Number(id)}`, '_blank', 'noopener') });
    return box;
  }

  async function search(more) {
    const apiKey = $('#apiKey').value.trim();
    const type = $('#tbType').value;
    const note = $('#tbNote');
    if (!apiKey) { note.textContent = 'Set your API key under Key / Proxy.'; return; }
    note.textContent = 'Searching...';
    if (!more) { token = ''; $('#tbResults').replaceChildren(); }
    try {
      const data = await api('/toolbox-service/v2/assets:search', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ searchCategoryType: type, query: $('#tbQuery').value.trim(), maxPageSize: 20, ...(token && { pageToken: token }) }),
      });
      const items = data.creatorStoreAssets || [];
      const images = {};
      if (items.length) {
        // Thumbnails are optional: results still show if this fails
        const thumbs = await api('/thumbnails?assetIds=' + items.map((i) => i.asset.id).join(',')).catch(() => ({}));
        (thumbs.data || []).forEach((t) => { images[t.targetId] = t.imageUrl; });
      }
      $('#tbResults').append(...items.map((i) => card(i, type, images[i.asset.id])));
      token = data.nextPageToken || '';
      $('#tbMore').hidden = !token;
      note.textContent = items.length || more ? '' : 'No results.';
    } catch (err) {
      note.textContent = err.message;
    }
  }

  $('#tbGo').onclick = () => search(false);
  $('#tbMore').onclick = () => search(true);
  $('#tbQuery').onkeydown = (e) => { if (e.key === 'Enter') search(false); };
}
