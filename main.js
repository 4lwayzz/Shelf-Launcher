const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { randomUUID } = require('crypto');
const { pathToFileURL } = require('url');

const IMAGES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico'];
const MOTION = ['png', 'apng', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm'];
const RUNNABLE = ['exe', 'bat', 'cmd', 'lnk'];
const ext = f => path.extname(f).slice(1).toLowerCase();
const running = new Map(); // game id -> start time
let win, dataFile, mediaDir;
let data = { profile: { name: 'Player', avatar: null, banner: null }, games: [], achievements: {}, sites: [], theme: { name: 'Midnight', accent: null } };

const SITES = [
  ['steam', 'Steam', 'Free to play games', 'https://store.steampowered.com/genre/Free%20to%20Play/'],
  ['epic', 'Epic Games', 'Free games of the week', 'https://store.epicgames.com/free-games'],
  ['gog', 'GOG', 'Free DRM-free games', 'https://www.gog.com/en/games?priceRange=0,0'],
  ['itch', 'itch.io', 'Free indie games', 'https://itch.io/games/free'],
  ['gamejolt', 'Game Jolt', 'Indie games', 'https://gamejolt.com/games'],
  ['indiedb', 'IndieDB', 'Indie games and demos', 'https://www.indiedb.com/games'],
  ['freetogame', 'FreeToGame', 'Catalogue of free to play games', 'https://www.freetogame.com/games']
];

const total = () => data.games.reduce((sum, g) => sum + g.seconds, 0);
const played = () => data.games.filter(g => g.plays || g.seconds > 0).length;
const ACHIEVEMENTS = [
  ['first_game', 'First on the shelf', 'Add your first game', () => data.games.length >= 1],
  ['collector', 'Collector', 'Have 5 games in your library', () => data.games.length >= 5],
  ['librarian', 'Librarian', 'Have 20 games in your library', () => data.games.length >= 20],
  ['first_play', 'Press start', 'Play a game', () => played() >= 1],
  ['variety', 'A bit of everything', 'Play 3 different games', () => played() >= 3],
  ['hour', 'Warming up', 'Play for 1 hour in total', () => total() >= 3600],
  ['ten_hours', 'Dedicated', 'Play for 10 hours in total', () => total() >= 36000],
  ['hundred_hours', 'Legend', 'Play for 100 hours in total', () => total() >= 360000],
  ['favourite', 'True favourite', 'Play one game for 5 hours', () => data.games.some(g => g.seconds >= 18000)],
  ['identity', 'New identity', 'Change your profile name', () => data.profile.name !== 'Player'],
  ['portrait', 'Say cheese', 'Add a profile picture', () => !!data.profile.avatar],
  ['decorator', 'Decorator', 'Add a banner', () => !!data.profile.banner]
];
function unlock() {
  const fresh = ACHIEVEMENTS.filter(([id, , , done]) => !data.achievements[id] && done());
  for (const [id] of fresh) data.achievements[id] = Date.now();
  if (fresh.length) save();
}

function load() {
  dataFile = path.join(app.getPath('userData'), 'library.json');
  mediaDir = path.join(app.getPath('userData'), 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  if (!fs.existsSync(dataFile)) return;
  try {
    const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    data = { profile: { ...data.profile, ...saved.profile }, games: saved.games || [], achievements: saved.achievements || {}, sites: saved.sites || [], cloud: saved.cloud || null, theme: saved.theme || data.theme };
  } catch {
    fs.copyFileSync(dataFile, `${dataFile}.broken-${Date.now()}`); // never lose a library
  }
}
function save() {
  fs.writeFileSync(dataFile + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(dataFile + '.tmp', dataFile);
}
const url = name => name ? pathToFileURL(path.join(mediaDir, name)).href : null;
function state() {
  const p = data.profile;
  return {
    cloud: data.cloud || null,
    theme: data.theme,
    sites: SITES.map(([id, name, text]) => ({ id, name, text, chosen: data.sites.includes(id) })),
    achievements: ACHIEVEMENTS.map(([id, title, text]) => ({ id, title, text, unlocked: data.achievements[id] || null })),
    profile: { name: p.name, avatar: url(p.avatar), banner: url(p.banner) },
    games: data.games.map(g => ({ ...g, icon: url(g.icon), cover: url(g.cover), running: running.has(g.id) }))
  };
}
const push = () => { unlock(); if (win && !win.isDestroyed()) win.webContents.send('state', state()); };

const remove = name => {
  if (name) try { fs.rmSync(path.join(mediaDir, name), { force: true }); } catch {}
};
function store(source, allowed) {
  if (!allowed.includes(ext(source))) throw new Error('Unsupported file type: ' + path.basename(source));
  const name = `${randomUUID()}.${ext(source)}`;
  fs.copyFileSync(source, path.join(mediaDir, name));
  return name;
}
function setMedia(obj, key, source, clear, allowed) {
  if (!source && !clear) return;
  const old = obj[key];
  obj[key] = source ? store(source, allowed) : null;
  remove(old);
}

function stop(id) {
  const started = running.get(id);
  if (!started) return;
  running.delete(id);
  const game = data.games.find(g => g.id === id);
  if (game) game.seconds += Math.round((Date.now() - started) / 1000);
  save();
  push();
  if (data.cloud && game?.saves) backup(id).catch(e => {
    if (win && !win.isDestroyed()) dialog.showMessageBox(win, { type: 'warning', message: 'Saves were not backed up', detail: e.message });
  });
}

const inside = (parent, child) => {
  const r = path.relative(parent, child);
  return r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r);
};
function checkSaves(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('Save folder not found: ' + dir);
  if (['home', 'documents', 'appData', 'desktop'].some(k => inside(dir, app.getPath(k)))) throw new Error("Choose the game's own save folder, not a whole user folder.");
  if (data.cloud && (inside(dir, data.cloud) || inside(data.cloud, dir))) throw new Error('The save folder and the cloud folder must be separate.');
}
const safeName = n => n.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || 'game';
function cloudDir(game) {
  if (!data.cloud || !fs.existsSync(data.cloud)) throw new Error('Cloud folder not found. Is Google Drive running?');
  if (!game.saves) throw new Error('Set a save folder for this game first.');
  checkSaves(game.saves);
  const name = safeName(game.name).toLowerCase();
  if (data.games.some(g => g !== game && g.saves && safeName(g.name).toLowerCase() === name)) throw new Error('Two games have the same name. Rename one first.');
  return path.join(data.cloud, 'ShelfSaves', safeName(game.name));
}
const versions = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => /^\d+$/.test(n)).sort((a, b) => b - a) : [];
const busy = new Set();
async function withGame(id, task) {
  const game = data.games.find(g => g.id === id);
  if (!game || busy.has(id)) return;
  busy.add(id);
  try { return await task(game); } finally { busy.delete(id); }
}
const backup = id => withGame(id, async game => {
  const dir = cloudDir(game), stamp = String(Date.now()), tmp = path.join(dir, stamp + '.tmp');
  if (!fs.readdirSync(game.saves).length) throw new Error('The save folder is empty, so nothing was backed up.');
  await fs.promises.cp(game.saves, tmp, { recursive: true });
  fs.renameSync(tmp, path.join(dir, stamp));
  for (const old of versions(dir).slice(5)) fs.rmSync(path.join(dir, old), { recursive: true, force: true });
  game.backedUp = Date.now();
  save(); push();
});
const restore = id => withGame(id, async game => {
  if (running.has(id)) throw new Error('Close the game first.');
  const dir = cloudDir(game), latest = versions(dir)[0];
  if (!latest) throw new Error('There is no backup for this game yet.');
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Cancel', 'Restore'], defaultId: 0, cancelId: 0,
    message: `Restore saves for ${game.name}?`,
    detail: `Backup from ${new Date(+latest).toLocaleString()}. Files with the same name are replaced. A copy of your current saves is kept.`
  });
  if (response !== 1) return;
  await fs.promises.cp(game.saves, path.join(app.getPath('userData'), 'restore-backups', `${id}-${Date.now()}`), { recursive: true });
  await fs.promises.cp(path.join(dir, latest), game.saves, { recursive: true });
  return true;
});

async function play(id) {
  const game = data.games.find(g => g.id === id);
  if (!game || running.has(id)) return;
  if (!fs.existsSync(game.exe)) throw new Error('File not found: ' + game.exe);
  const openWithSystem = async () => {
    const error = await shell.openPath(game.exe);
    if (error) throw new Error(error);
    game.plays = (game.plays || 0) + 1; game.lastPlayed = Date.now();
    save(); push();
  };
  if (ext(game.exe) !== 'exe') return openWithSystem();
  const args = (game.args.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map(a => a.replace(/"/g, ''));
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(game.exe, args, { cwd: path.dirname(game.exe), detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('exit', () => stop(id));
      child.once('spawn', () => { running.set(id, Date.now()); game.plays = (game.plays || 0) + 1; game.lastPlayed = Date.now(); save(); child.unref(); push(); resolve(); });
    });
  } catch {
    await openWithSystem(); // e.g. games that require administrator rights
  }
}

const handlers = {
  'state:get': () => state(),
  'file:pick': async (kind) => {
    const filters = { exe: RUNNABLE, image: IMAGES, motion: MOTION };
    const result = await dialog.showOpenDialog(win, kind === 'folder'
      ? { properties: ['openDirectory'] }
      : { properties: ['openFile'], filters: [{ name: kind, extensions: filters[kind] }] });
    return result.canceled ? null : result.filePaths[0];
  },
  'profile:save': (input) => {
    const p = data.profile;
    p.name = input.name.trim() || 'Player';
    setMedia(p, 'avatar', input.avatarSrc, input.clearAvatar, MOTION);
    setMedia(p, 'banner', input.bannerSrc, input.clearBanner, MOTION);
    save(); push();
  },
  'game:save': async (input) => {
    if (!RUNNABLE.includes(ext(input.exe)) || !fs.existsSync(input.exe)) throw new Error('Choose a game file that exists.');
    const saves = (input.saves || '').trim();
    if (saves) checkSaves(saves);
    const old = data.games.find(g => g.id === input.id);
    const game = old ? { ...old } : { id: randomUUID(), icon: null, cover: null, seconds: 0 };
    Object.assign(game, {
      name: input.name.trim() || path.parse(input.exe).name,
      exe: input.exe,
      folder: input.folder || path.dirname(input.exe),
      args: input.args.trim(),
      saves
    });
    setMedia(game, 'icon', input.iconSrc, false, IMAGES);
    setMedia(game, 'cover', input.coverSrc, false, MOTION);
    if (!game.icon) try {
      const image = await app.getFileIcon(game.exe, { size: 'large' });
      game.icon = `${randomUUID()}.png`;
      fs.writeFileSync(path.join(mediaDir, game.icon), image.toPNG());
    } catch { game.icon = null; }
    if (old) Object.assign(old, game); else data.games.push(game);
    save(); push();
  },
  'game:remove': async (id) => {
    const game = data.games.find(g => g.id === id);
    if (!game) return false;
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['Cancel', 'Remove'], defaultId: 0, cancelId: 0,
      message: `Remove ${game.name}?`, detail: 'Your game files stay on disk.'
    });
    if (response !== 1) return false;
    running.delete(id);
    data.games = data.games.filter(g => g !== game);
    remove(game.icon); remove(game.cover);
    save(); push();
    return true;
  },
  'game:play': play,
  'theme:save': ({ name, accent }) => {
    data.theme = { name: String(name), accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : null };
    save(); push();
  },
  'saves:backup': backup,
  'saves:restore': restore,
  'cloud:choose': async () => {
    const result = await dialog.showOpenDialog(win, { title: 'Choose a folder inside your Google Drive', properties: ['openDirectory'] });
    if (result.canceled) return;
    data.cloud = result.filePaths[0];
    save(); push();
  },
  'site:toggle': ({ id, on }) => {
    data.sites = data.sites.filter(s => s !== id);
    if (on && SITES.some(s => s[0] === id)) data.sites.push(id);
    save(); push();
  },
  'site:open': id => {
    const site = SITES.find(s => s[0] === id); // only addresses from the list above
    if (site) return shell.openExternal(site[3]);
  },
  'game:folder': async (id) => {
    const game = data.games.find(g => g.id === id);
    const error = game && await shell.openPath(game.folder);
    if (error) throw new Error(error);
  }
};

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 740, minWidth: 720, minHeight: 500,
    backgroundColor: '#1d1b2e', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  win.loadFile('index.html');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    load();
    unlock();
    for (const [channel, fn] of Object.entries(handlers)) ipcMain.handle(channel, (_e, arg) => fn(arg));
    createWindow();
  });
  app.on('before-quit', () => [...running.keys()].forEach(stop));
  app.on('window-all-closed', () => app.quit());
}
