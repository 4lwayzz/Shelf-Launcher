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

function card(g) {
  const button = (text, onclick, className = '') => el('button', { textContent: text, onclick, className });
  return el('article', {},
    el('div', { className: 'cover' }, media(g.cover || g.icon)),
    el('div', { className: 'title' }, media(g.icon), el('h3', { textContent: g.name, title: g.name })),
    el('small', { textContent: time(g.seconds) }),
    el('div', { className: 'actions' },
      Object.assign(button(g.running ? 'Running' : 'Play', () => call('game:play', g.id), 'primary'), { disabled: g.running }),
      button('Folder', () => call('game:folder', g.id)),
      button('Edit', () => openGame(g)),
      button('Remove', () => call('game:remove', g.id))));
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
  state = next;
  if (profileChanged) {
    $('#name').textContent = state.profile.name;
    $('#banner').replaceChildren(media(state.profile.banner));
    $('#avatar').replaceChildren(media(state.profile.avatar) || state.profile.name[0].toUpperCase());
  }
  renderGames();
}
function openGame(g) {
  const form = gameDialog.querySelector('form');
  form.reset();
  editing = g ? g.id : null;
  if (g) for (const key of ['exe', 'name', 'folder', 'args']) form.elements[key].value = g[key];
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
