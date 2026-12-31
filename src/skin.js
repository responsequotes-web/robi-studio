// Studio-style ribbon icons (original drawings). No imports, so the chrome works before 3D loads.
const P = {
  select: '<path d="M6 3l12 9-6 1-3 6z" fill="#fff"/>',
  translate: '<path d="M12 2l3 4h-2v5h5V9l4 3-4 3v-2h-5v5h2l-3 4-3-4h2v-5H6v2l-4-3 4-3v2h5V6H9z" fill="#dfe1e5"/>',
  scale: '<path d="M4 9h11v11H4z" fill="none" stroke="#dfe1e5" stroke-width="2"/><path d="M13 3h8v8l-3-3-4 4-2-2 4-4z" fill="#4da3ff"/>',
  rotate: '<path d="M19 12a7 7 0 1 1-3-5.7" fill="none" stroke="#dfe1e5" stroke-width="2.4"/><path d="M13 2l8 3-6 6z" fill="#4da3ff"/>',
  part: '<path d="M12 3l8 4-8 4-8-4z" fill="#d9dbe0"/><path d="M4 7l8 4v10l-8-4z" fill="#8d929c"/><path d="M20 7l-8 4v10l8-4z" fill="#b4b8c0"/>',
  import: '<path d="M12 3v11m-5-5l5 5 5-5" fill="none" stroke="#5fd07a" stroke-width="2.4"/><path d="M4 17v4h16v-4" fill="none" stroke="#dfe1e5" stroke-width="2"/>',
  anchor: '<circle cx="12" cy="5" r="2" fill="none" stroke="#ffc14d" stroke-width="2"/><path d="M12 7v14M7 10h10M4 14c1 9 15 9 16 0" fill="none" stroke="#ffc14d" stroke-width="2"/>',
  collide: '<path d="M3 7h10v10H3z" fill="#4da3ff"/><path d="M11 9h10v10H11z" fill="none" stroke="#dfe1e5" stroke-width="2"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="#3fc56b"/>',
  wire: '<path d="M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10" fill="none" stroke="#dfe1e5" stroke-width="1.6"/>',
  duplicate: '<path d="M8 8h12v12H8zM4 16V4h12" fill="none" stroke="#dfe1e5" stroke-width="2"/>',
  delete: '<path d="M6 6l12 12M18 6L6 18" stroke="#ff6b6b" stroke-width="2.6"/>',
  focus: '<circle cx="12" cy="12" r="6" fill="none" stroke="#dfe1e5" stroke-width="2"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="#dfe1e5" stroke-width="2"/>',
  dummy: '<path d="M9 2h6v6H9zM7 9h10v7H7zM8 16h3v6H8zM13 16h3v6h-3z" fill="#f5cd30"/>',
  spawn: '<path d="M3 16l9-4 9 4-9 4z" fill="#4da3ff"/><path d="M12 3v11M8 7l4-4 4 4" fill="none" stroke="#dfe1e5" stroke-width="2"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`;
const decorate = (selector, name) => document.querySelectorAll(selector).forEach((b) => {
  b.classList.add('big');
  b.innerHTML = icon(name) + `<span>${b.textContent.replace('▶', '').trim()}</span>`;
});
for (const t of ['select', 'translate', 'scale', 'rotate']) decorate(`[data-tool="${t}"]`, t);
decorate('#ribbon [data-act="import"]', 'import');
decorate('#anchor', 'anchor');
decorate('#collide', 'collide');
decorate('.play', 'play');
decorate('#wire', 'wire');
for (const a of ['duplicate', 'delete', 'focus', 'dummy', 'spawn']) decorate(`#ribbon [data-act="${a}"]`, a);
