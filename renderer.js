const $ = s => document.querySelector(s);
const gameDialog = $('#gameDialog');
const profileDialog = $('#profileDialog');
let state, editing = null;

async function call(channel, arg) {
  try { return { ok: true, value: await window.launcher.call(channel, arg) }; }
  catch (e) {
    const toast = document.createElement('p');
    toast.textContent = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    toast.className = 'toast';
    (document.querySelector('dialog[open]') || document.body).append(toast);
    setTimeout(() => toast.remove(), 5000);
    return { ok: false };
  }
}
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function media(src) {
  if (!src) return '';
  if (/\.(mp4|webm)$/i.test(src)) return el('video', { src, autoplay: true, loop: true, muted: true, playsInline: true });
  return el('img', { src, alt: '' });
}
const time = s => s < 3600 ? `${Math.floor(s / 60)} min played` : `${(s / 3600).toFixed(1)} h played`;

const level = s => Math.floor(Math.sqrt(s / 1800)) + 1; // level 2 at 30 min, 3 at 2 h, 4 at 4.5 h
function card(g) {
  const button = (text, onclick, className = '') => el('button', { textContent: text, onclick, className });
  return el('article', {},
    el('div', { className: 'cover' }, media(g.cover || g.icon)),
    el('div', { className: 'title' }, media(g.icon), el('h3', { textContent: g.name, title: g.name })),
    el('small', { textContent: `Level ${level(g.seconds)}, ${time(g.seconds)}` }),
    el('progress', { className: 'xp', value: g.seconds - (level(g.seconds) - 1) ** 2 * 1800, max: (2 * level(g.seconds) - 1) * 1800, title: 'Progress to the next level' }),
    el('small', { textContent: g.backedUp ? `Saves backed up ${new Date(g.backedUp).toLocaleString()}` : '' }),
    el('div', { className: 'actions' },
      Object.assign(button(g.running ? 'Running' : 'Play', () => call('game:play', g.id), 'primary'), { disabled: g.running }),
      button('Folder', () => call('game:folder', g.id)),
      button('Edit', () => openGame(g)),
      button('Remove', () => call('game:remove', g.id)),
      ...(state.cloud && g.saves ? [
        button('Back up saves', () => call('saves:backup', g.id)),
        button('Restore saves', async () => { if ((await call('saves:restore', g.id)).value) announce(g.name, 'Saves restored'); })
      ] : [])));
}
function renderGames() {
  const query = $('#search').value.toLowerCase();
  const found = state.games.filter(g => g.name.toLowerCase().includes(query));
  $('#games').replaceChildren(...(found.length ? found.map(card) : [el('p', {
    className: 'empty', textContent: state.games.length ? 'No games match your search.' : 'Your shelf is empty. Select Add game to pick your first one.'
  })]));
}
function render(next) {
  const profileChanged = !state || JSON.stringify(state.profile) !== JSON.stringify(next.profile);
  for (const a of next.achievements) {
    if (state && a.unlocked && !state.achievements.find(old => old.id === a.id).unlocked) announce(a.title);
  }
  for (const g of next.games) {
    const old = state && state.games.find(o => o.id === g.id);
    if (old && level(g.seconds) > level(old.seconds)) announce(`${g.name}: level ${level(g.seconds)}`, 'Level up');
  }
  state = next;
  const done = state.achievements.filter(a => a.unlocked).length;
  $('#trophies').textContent = `Achievements ${done}/${state.achievements.length}`;
  $('#trophyList').replaceChildren(...state.achievements.map(a => el('li', { className: a.unlocked ? 'won' : '' },
    el('strong', { textContent: a.title }),
    el('span', { textContent: a.text }),
    el('small', { textContent: a.unlocked ? `Unlocked ${new Date(a.unlocked).toLocaleDateString()}` : 'Locked' }))));
  if (profileChanged) {
    $('#name').textContent = state.profile.name;
    $('#banner').replaceChildren(media(state.profile.banner));
    $('#avatar').replaceChildren(media(state.profile.avatar) || state.profile.name[0].toUpperCase());
  }
  $('#cloud').textContent = state.cloud ? 'Cloud saves: on' : 'Set up cloud saves';
  $('#cloud').title = state.cloud || '';
  applyTheme(state.theme);
  renderHome();
  renderGames();
  renderTop();
  renderSites();
}
function announce(title, heading = 'Achievement unlocked') {
  const note = el('p', {}, el('strong', { textContent: heading }), el('span', { textContent: title }));
  $('#unlocks').append(note);
  setTimeout(() => note.remove(), 8000);
}
$('#cloud').onclick = () => call('cloud:choose');
$('#trophies').onclick = () => $('#trophyDialog').showModal();
function renderTop() {
  const best = state.games.filter(g => g.seconds > 0).sort((a, b) => b.seconds - a.seconds).slice(0, 5);
  if (!best.length) return $('#top').replaceChildren(el('p', { textContent: 'Play a game to see it here. Time is counted when you close the game.' }));
  $('#top').replaceChildren(
    el('div', { className: 'cover' }, media(best[0].cover || best[0].icon)),
    ...best.map((g, i) => el('div', { className: 'row' }, media(g.icon),
      el('strong', { textContent: `${i + 1}. ${g.name}` }),
      el('progress', { max: best[0].seconds, value: g.seconds }),
      el('small', { textContent: time(g.seconds) }))));
}
function renderSites() {
  const sorted = [...state.sites].sort((a, b) => b.chosen - a.chosen);
  $('#free').replaceChildren(el('p', { textContent: 'Tick the sites you want to keep at the top.' }),
    ...sorted.map(s => el('div', { className: 'row' },
      el('input', { type: 'checkbox', checked: s.chosen, ariaLabel: `Keep ${s.name}`, onchange: e => call('site:toggle', { id: s.id, on: e.target.checked }) }),
      el('strong', { textContent: s.name }),
      el('span', { textContent: s.text }),
      el('button', { textContent: 'Open site', onclick: () => call('site:open', s.id) }))));
}
const THEMES = { // background, panel, border, text, accent
  Midnight: ['#1d1b2e', '#29263f', '#454064', '#f2eefc', '#ffc857'],
  Graphite: ['#121212', '#1e1e1e', '#3a3a3a', '#eeeeee', '#4cc9f0'],
  Ocean: ['#0b1d2a', '#12303f', '#25556b', '#e8f6fb', '#2ee6c5'],
  Forest: ['#111c15', '#1b2d21', '#35523d', '#edf7ee', '#8fdb6b'],
  Crimson: ['#1c1013', '#2c181d', '#56303a', '#fcecef', '#ff5470'],
  Light: ['#f5f4f8', '#ffffff', '#cfccda', '#1d1b2e', '#6b4eff']
};
function applyTheme(theme) {
  const name = THEMES[theme.name] ? theme.name : 'Midnight';
  const [bg, panel, line, text, preset] = THEMES[name];
  const accent = theme.accent || preset;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  const root = document.documentElement.style;
  for (const [key, value] of Object.entries({ bg, panel, line, text, accent, 'on-accent': r * 0.3 + g * 0.6 + b * 0.1 > 140 ? '#111111' : '#ffffff' })) root.setProperty('--' + key, value);
  root.colorScheme = name === 'Light' ? 'light' : 'dark';
  $('#accent').value = accent;
  $('#themes').replaceChildren(...Object.keys(THEMES).map(key => el('button', {
    textContent: key, className: key === name ? 'primary' : '', onclick: () => call('theme:save', { name: key, accent: null })
  })));
}
$('#accent').onchange = e => call('theme:save', { name: state.theme.name, accent: e.target.value });
function show(page) {
  document.querySelectorAll('[data-page]').forEach(p => p.hidden = p.dataset.page !== page);
  document.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === page && !t.classList.contains('me')));
  $('#content').scrollTop = 0;
}
document.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => show(t.dataset.tab));
function renderHome() {
  $('#miniName').textContent = state.profile.name;
  $('#mini').replaceChildren(media(state.profile.avatar) || state.profile.name[0].toUpperCase());
  const hours = state.games.reduce((sum, g) => sum + g.seconds, 0) / 3600;
  const stats = [[state.games.length, 'Games'], [hours.toFixed(1), 'Hours played'],
    [state.achievements.filter(a => a.unlocked).length, 'Achievements'], [state.games.reduce((sum, g) => sum + level(g.seconds), 0), 'Total levels']];
  $('#stats').replaceChildren(...stats.map(([value, label]) => el('div', {}, el('strong', { textContent: value }), el('small', { textContent: label }))));
  const recent = [...state.games].sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)).slice(0, 4);
  $('#recent').replaceChildren(...(recent.length ? recent.map(card) : [el('button', { textContent: 'Add your first game', className: 'primary', onclick: () => openGame() })]));
  $('#side').replaceChildren(...state.games.map(g => el('button', {
    title: g.name, onclick: () => { $('#search').value = g.name; renderGames(); show('library'); }
  }, media(g.icon), el('span', { textContent: g.name }))));
}
document.querySelector('[data-tab="library"]').addEventListener('click', () => { $('#search').value = ''; if (state) renderGames(); });
function openGame(g) {
  const form = gameDialog.querySelector('form');
  form.reset();
  editing = g ? g.id : null;
  if (g) for (const key of ['exe', 'name', 'folder', 'args', 'saves']) form.elements[key].value = g[key] || '';
  gameDialog.showModal();
}
$('#add').onclick = () => openGame();
$('#search').oninput = renderGames;
$('#editProfile').onclick = () => {
  const form = profileDialog.querySelector('form');
  form.reset();
  form.elements.name.value = state.profile.name;
  profileDialog.showModal();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => {
  const { value } = await call('file:pick', b.dataset.pick);
  if (!value) return;
  b.previousElementSibling.value = value;
  if (b.dataset.pick === 'exe') b.form.elements.folder.value = value.replace(/[\\/][^\\/]*$/, '');
});
for (const [dialog, channel] of [[gameDialog, 'game:save'], [profileDialog, 'profile:save']]) {
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    const form = event.target;
    const input = {};
    for (const field of form.elements) if (field.name) input[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    if (channel === 'game:save') {
      input.id = editing;
      if (!input.exe) return call(channel, { ...input, exe: '' });
    }
    form.querySelector('.primary').disabled = true;
    const { ok } = await call(channel, input);
    form.querySelector('.primary').disabled = false;
    if (ok) dialog.close();
  };
}
window.launcher.onState(render);
call('state:get').then(r => r.ok && render(r.value));
