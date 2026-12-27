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
let data = { profile: { name: 'Player', avatar: null, banner: null }, games: [] };

function load() {
  dataFile = path.join(app.getPath('userData'), 'library.json');
  mediaDir = path.join(app.getPath('userData'), 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  if (!fs.existsSync(dataFile)) return;
  try {
    const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    data = { profile: { ...data.profile, ...saved.profile }, games: saved.games || [] };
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
    profile: { name: p.name, avatar: url(p.avatar), banner: url(p.banner) },
    games: data.games.map(g => ({ ...g, icon: url(g.icon), cover: url(g.cover), running: running.has(g.id) }))
  };
}
const push = () => { if (win && !win.isDestroyed()) win.webContents.send('state', state()); };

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
}

async function play(id) {
  const game = data.games.find(g => g.id === id);
  if (!game || running.has(id)) return;
  if (!fs.existsSync(game.exe)) throw new Error('File not found: ' + game.exe);
  const openWithSystem = async () => {
    const error = await shell.openPath(game.exe);
    if (error) throw new Error(error);
  };
  if (ext(game.exe) !== 'exe') return openWithSystem();
  const args = (game.args.match(/(?:[^\s"]+|"[^"]*")+/g) || []).map(a => a.replace(/"/g, ''));
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(game.exe, args, { cwd: path.dirname(game.exe), detached: true, stdio: 'ignore' });
      child.once('error', reject);
      child.once('exit', () => stop(id));
      child.once('spawn', () => { running.set(id, Date.now()); child.unref(); push(); resolve(); });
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
    const old = data.games.find(g => g.id === input.id);
    const game = old ? { ...old } : { id: randomUUID(), icon: null, cover: null, seconds: 0 };
    Object.assign(game, {
      name: input.name.trim() || path.parse(input.exe).name,
      exe: input.exe,
      folder: input.folder || path.dirname(input.exe),
      args: input.args.trim()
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
    for (const [channel, fn] of Object.entries(handlers)) ipcMain.handle(channel, (_e, arg) => fn(arg));
    createWindow();
  });
  app.on('before-quit', () => [...running.keys()].forEach(stop));
  app.on('window-all-closed', () => app.quit());
}
