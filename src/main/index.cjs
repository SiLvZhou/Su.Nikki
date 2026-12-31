const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const catalog = require('../../assets/wardrobe/catalog.json');

if (process.platform === 'win32') app.disableHardwareAcceleration();
app.setName('暖暖');
app.setAppUserModelId('Nikki.DesktopPet');
if (process.env.NIKKI_DATA_DIR) app.setPath('userData', path.resolve(process.env.NIKKI_DATA_DIR));

const settingsPath = path.join(app.getPath('userData'), 'settings.json');
const sizes = [220, 320, 480];
// 所有套装共用最宽的窗口。换装时只更新画面，避免系统重新定位窗口。
const aspect = Math.max(...catalog.map(item => item.windowWidth / item.height));
const settings = { size: 480, alwaysOnTop: true, x: null, y: null, outfitId: catalog[0].id, aspect };
const portraits = new Map();
let outfit;
let outgoing;
let pet;
let tray;
let drag;
let ignoringMouse;

function readSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (portraits.has(saved.outfitId)) settings.outfitId = saved.outfitId;
    if (sizes.includes(saved.size)) settings.size = saved.size;
    if (typeof saved.alwaysOnTop === 'boolean') settings.alwaysOnTop = saved.alwaysOnTop;
    if (Number.isSafeInteger(saved.x) && Number.isSafeInteger(saved.y)) {
      // 旧版按当前套装保存左上角，升级时按原来的中心换算一次。
      const previous = portraits.get(settings.outfitId) || catalog[0];
      const oldAspect = saved.aspect > 0 && saved.aspect <= 1 ? saved.aspect : previous.windowWidth / previous.height;
      const oldWidth = Math.round(settings.size * oldAspect);
      settings.x = saved.x + centerOffset(oldWidth, windowSize().width);
      settings.y = saved.y;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('读取暖暖设置失败', error.message);
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
    fs.writeFileSync(settingsPath + '.tmp', JSON.stringify(settings, null, 2));
    fs.renameSync(settingsPath + '.tmp', settingsPath);
  } catch (error) {
    console.warn('保存暖暖设置失败', error.message);
  }
}

function windowSize() {
  return { width: Math.round(settings.size * aspect), height: settings.size };
}

function place(x, y, display) {
  const { width, height } = windowSize();
  const area = display.workArea;
  const left = Math.max(area.x, Math.min(x, area.x + area.width - width));
  const top = Math.max(area.y, Math.min(y, area.y + area.height - height));
  // 每次移动都传入设定尺寸，避免在非整数 DPI 下累积原生窗口的取整误差。
  settings.x = Math.round(left);
  settings.y = Math.round(top);
  pet.setBounds({ x: settings.x, y: settings.y, width, height });
}

function restorePosition(reset = false) {
  const size = windowSize();
  if (reset || settings.x === null) {
    const primary = screen.getPrimaryDisplay();
    const area = primary.workArea;
    place(area.x + area.width - size.width - 12, area.y + area.height - size.height - 12, primary);
  } else {
    const bounds = { x: settings.x, y: settings.y, ...size };
    place(bounds.x, bounds.y, screen.getDisplayMatching(bounds));
  }
  updateMouse();
}

function centerOffset(previousWidth, nextWidth) {
  return Math.floor(previousWidth / 2) - Math.floor(nextWidth / 2);
}

function fitAroundFeet(previous) {
  const display = screen.getDisplayMatching(pet.getBounds());
  const next = windowSize();
  place(settings.x + centerOffset(previous.width, next.width), settings.y + previous.height - next.height, display);
  updateMouse();
  saveSettings();
}

function resize(size) {
  const previous = windowSize();
  settings.size = size;
  fitAroundFeet(previous);
}

function wear(id) {
  const selected = portraits.get(id);
  if (!selected || selected === outfit) return;
  outgoing = outfit;
  outfit = selected;
  settings.outfitId = id;
  pet.webContents.send('nikki:wear', id);
  tray.setToolTip('暖暖 · ' + outfit.name);
  updateMouse();
  saveSettings();
}

function coversPoint(image, x, y, width, height) {
  // 与页面的 object-fit: cover 对齐，读取 Windows BGRA 像素的透明度。
  const scale = Math.max(width / image.width, height / image.height);
  const px = Math.floor((x - width / 2) / scale + image.width / 2);
  const py = Math.floor((y - height / 2) / scale + image.height / 2);
  return image.pixels[(py * image.width + px) * 4 + 3] >= 24;
}

function hitTest(x, y) {
  const [width, height] = pet.getContentSize();
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  return coversPoint(outfit, x, y, width, height) || Boolean(outgoing && coversPoint(outgoing, x, y, width, height));
}

function setMouseIgnored(ignore) {
  if (ignoringMouse === ignore) return;
  ignoringMouse = ignore;
  pet.setIgnoreMouseEvents(ignore, { forward: true });
}

function updateMouse() {
  if (drag) return;
  const cursor = screen.getCursorScreenPoint();
  const [left, top] = pet.getPosition();
  setMouseIgnored(!hitTest(cursor.x - left, cursor.y - top));
}

function startDrag() {
  if (drag) return;
  const point = screen.getCursorScreenPoint();
  const { x, y } = settings;
  setMouseIgnored(false);
  drag = setInterval(() => {
    const current = screen.getCursorScreenPoint();
    const dx = current.x - point.x;
    const dy = current.y - point.y;
    if (Math.abs(dx) + Math.abs(dy) < 4 && settings.x === x && settings.y === y) return;
    if (x + dx === settings.x && y + dy === settings.y) return;
    place(x + dx, y + dy, screen.getDisplayNearestPoint(current));
  }, 16);
}

function stopDrag() {
  if (!drag) return;
  clearInterval(drag);
  drag = null;
  updateMouse();
  saveSettings();
}

function recover() {
  stopDrag();
  restorePosition(true);
  pet.showInactive();
  saveSettings();
}

function menu() {
  return Menu.buildFromTemplate([
    { label: '暖暖 · ' + outfit.name, enabled: false },
    { type: 'separator' },
    {
      label: '换装',
      submenu: Array.from(portraits.values(), item => ({
        label: item.name,
        type: 'radio',
        checked: item.id === outfit.id,
        click: () => wear(item.id)
      }))
    },
    {
      label: '大小',
      submenu: sizes.map(size => ({
        label: size + ' 像素',
        type: 'radio',
        checked: settings.size === size,
        click: () => resize(size)
      }))
    },
    {
      label: '保持置顶',
      type: 'checkbox',
      checked: settings.alwaysOnTop,
      click: item => {
        settings.alwaysOnTop = item.checked;
        pet.setAlwaysOnTop(settings.alwaysOnTop);
        saveSettings();
      }
    },
    { label: '找回暖暖', click: recover },
    { type: 'separator' },
    { label: '退出暖暖', click: () => app.quit() }
  ]);
}

function loadPortraits() {
  let icon;
  for (const entry of catalog) {
    const file = path.join(__dirname, '../../assets/wardrobe', entry.image);
    const image = nativeImage.createFromPath(file);
    const { width, height } = image.getSize();
    if (width !== entry.width || height !== entry.height) {
      console.warn('无法读取立绘', entry.name);
      continue;
    }
    if (!icon) {
      icon = image.crop({ x: 545, y: 72, width: 350, height: 350 }).resize({ width: 32, height: 32 });
    }
    portraits.set(entry.id, { ...entry, url: pathToFileURL(file).href, pixels: image.toBitmap() });
  }
  if (!portraits.size) throw new Error('没有可用的暖暖立绘');
  return icon;
}

async function start() {
  const icon = loadPortraits();
  readSettings();
  const requested = process.argv.find(arg => arg.startsWith('--outfit='))?.slice('--outfit='.length);
  outfit = portraits.get(requested) || portraits.get(settings.outfitId) || portraits.values().next().value;
  settings.outfitId = outfit.id;
  pet = new BrowserWindow({
    ...windowSize(),
    title: '暖暖 · ' + outfit.name,
    icon,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  const contents = pet.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.session.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  contents.on('before-mouse-event', (_event, input) => {
    if (drag) return;
    if (input.type === 'mouseLeave') setMouseIgnored(true);
    if (input.type === 'mouseMove' || input.type === 'mouseEnter') {
      setMouseIgnored(!hitTest(input.x, input.y));
    }
  });
  contents.on('context-menu', (_event, point) => {
    if (!drag && hitTest(point.x, point.y)) menu().popup({ window: pet, callback: updateMouse });
  });
  ipcMain.handle('nikki:portraits', event => {
    if (event.sender !== contents) return;
    return {
      current: outfit.id,
      items: Array.from(portraits.values(), ({ id, name, url }) => ({ id, name, url }))
    };
  });
  ipcMain.on('nikki:ready', event => {
    if (event.sender !== contents) return;
    outgoing = null;
    pet.showInactive();
    updateMouse();
    saveSettings();
  });
  ipcMain.on('nikki:wear-finished', (event, id) => {
    if (event.sender !== contents || id !== outfit.id) return;
    outgoing = null;
    updateMouse();
  });
  ipcMain.on('nikki:drag-start', event => {
    if (event.sender === contents) startDrag();
  });
  ipcMain.on('nikki:drag-end', event => {
    if (event.sender === contents) stopDrag();
  });
  pet.on('blur', stopDrag);
  pet.on('close', stopDrag);
  restorePosition();
  tray = new Tray(icon);
  tray.setToolTip('暖暖 · ' + outfit.name);
  tray.on('double-click', recover);
  tray.on('right-click', () => tray.popUpContextMenu(menu()));
  for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(event, () => restorePosition());
  }
  await pet.loadFile(path.join(__dirname, '../renderer/pet/index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (pet && !pet.isDestroyed()) {
      restorePosition();
      pet.showInactive();
    }
  });
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('暖暖启动失败', error.message);
    app.quit();
  });
  app.on('before-quit', () => {
    stopDrag();
    if (pet) saveSettings();
    tray?.destroy();
  });
}
