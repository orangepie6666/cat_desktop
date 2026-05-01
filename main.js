const { app, BrowserWindow, ipcMain, screen, dialog } = require('electron')
const path = require('path')
const fs   = require('fs')
const { pathToFileURL } = require('url')

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json')
const ASSETS_DIR  = path.join(app.getPath('userData'), 'assets')
const DEFAULT_ASSET_PATH = path.join(__dirname, 'assets', 'default.webp')

// ── 默认配置 ────────────────────────────────────────────────
const DEFAULT_CONFIG = {
  currentVideo: null, // null = 用内置默认
  buttons: [
    { id: 1, label: '摸摸',  emoji: '🤚', responses: ['呼噜呼噜~', '好舒服！', '再摸一下！', '咕噜咕噜♪'], actionMode: 'text', actionAsset: null, actionDurationMs: 5000 },
    { id: 2, label: '拍拍',  emoji: '👋', responses: ['哎哟！', '你干嘛啦！', '坏人！哼～', '轻一点嘛！'], actionMode: 'text', actionAsset: null, actionDurationMs: 5000 },
    { id: 3, label: '打它',  emoji: '👊', responses: ['喵！！', '救命啊！', '我要生气了！', '你要干嘛啦！'], actionMode: 'text', actionAsset: null, actionDurationMs: 5000 },
    { id: 4, label: '逗它',  emoji: '🎾', responses: ['跟我玩！跟我玩！', '抓到了！', '喵呜～好玩！', '再来！再来！'], actionMode: 'text', actionAsset: null, actionDurationMs: 5000 },
  ],
  idleMessages: [
    '喵～', '记得喝水哦', '休息一下眼睛吧', '我在陪你呢～',
    '要吃饭了吗喵？', '摸摸我嘛！', '今天辛苦啦', '跟我玩嘛～',
    '拍拍我呀', '你在看什么呀', '我好无聊哦', '有没有好吃的'
  ],
  petSize: 260,
}

function inferAssetType(assetPath) {
  return /\.(mp4|mov|webm)$/i.test(assetPath) ? 'video' : 'image'
}

function toFileUrl(assetPath) {
  return pathToFileURL(assetPath).href
}

function toAssetMeta(assetPath, extra = {}) {
  return {
    name: path.basename(assetPath),
    path: assetPath,
    url: toFileUrl(assetPath),
    type: inferAssetType(assetPath),
    isVideo: inferAssetType(assetPath) === 'video',
    ...extra,
  }
}

function normalizeButton(button = {}, fallback = {}) {
  return {
    id: button.id || fallback.id || Date.now(),
    label: button.label || fallback.label || '按钮',
    emoji: button.emoji || fallback.emoji || '✨',
    responses: Array.isArray(button.responses) && button.responses.length
      ? button.responses
      : (fallback.responses || ['喵～']),
    actionMode: button.actionMode === 'video' ? 'video' : 'text',
    actionAsset: button.actionAsset || null,
    actionDurationMs: Math.max(1000, Number(button.actionDurationMs || fallback.actionDurationMs || 5000)),
  }
}

function normalizeConfig(raw = {}) {
  const merged = { ...DEFAULT_CONFIG, ...raw }
  const buttons = Array.isArray(raw.buttons) && raw.buttons.length
    ? raw.buttons.map((btn, index) => normalizeButton(btn, DEFAULT_CONFIG.buttons[index] || {}))
    : DEFAULT_CONFIG.buttons.map(btn => normalizeButton(btn))

  return {
    ...merged,
    currentVideo: null,
    buttons,
    idleMessages: Array.isArray(merged.idleMessages) && merged.idleMessages.length
      ? merged.idleMessages
      : [...DEFAULT_CONFIG.idleMessages],
    petSize: Number(merged.petSize) || DEFAULT_CONFIG.petSize,
  }
}

function getCurrentAsset() {
  if (config.currentVideo && fs.existsSync(config.currentVideo)) {
    return toAssetMeta(config.currentVideo)
  }
  return toAssetMeta(DEFAULT_ASSET_PATH, { isDefault: true, name: 'default.webp (内置)' })
}

// ── 初始化 ──────────────────────────────────────────────────
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return normalizeConfig(JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')))
    }
  } catch(e) {}
  return normalizeConfig()
}

function saveConfig(config) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2))
  } catch(e) { console.error('save config error', e) }
}

function ensureAssetsDir() {
  if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true })
}

let petWin = null
let panelWin = null
let config = loadConfig()
ensureAssetsDir()

function getPetWindowSize() {
  return {
    width: config.petSize + 140,
    height: config.petSize + 180,
  }
}

function reinforcePetWindowVisibility() {
  if (!petWin || petWin.isDestroyed()) return

  petWin.setAlwaysOnTop(true, 'screen-saver')
  petWin.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: false,
  })
}

function getPanelBoundsNearPet() {
  const panelSize = { width: 680, height: 700 }
  const fallbackDisplay = screen.getPrimaryDisplay()

  if (!petWin || petWin.isDestroyed()) {
    const area = fallbackDisplay.workArea
    return {
      width: panelSize.width,
      height: panelSize.height,
      x: area.x + Math.round((area.width - panelSize.width) / 2),
      y: area.y + Math.round((area.height - panelSize.height) / 2),
    }
  }

  const petBounds = petWin.getBounds()
  const display = screen.getDisplayMatching(petBounds) || fallbackDisplay
  const area = display.workArea

  let x = petBounds.x + petBounds.width + 16
  let y = petBounds.y

  if (x + panelSize.width > area.x + area.width) {
    x = petBounds.x - panelSize.width - 16
  }

  if (x < area.x) {
    x = area.x + Math.round((area.width - panelSize.width) / 2)
  }

  if (y + panelSize.height > area.y + area.height) {
    y = area.y + area.height - panelSize.height - 24
  }

  if (y < area.y) {
    y = area.y + 24
  }

  return {
    width: panelSize.width,
    height: panelSize.height,
    x: Math.round(x),
    y: Math.round(y),
  }
}

// ── 猫猫悬浮窗 ──────────────────────────────────────────────
function createPetWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  const petWindowSize = getPetWindowSize()

  petWin = new BrowserWindow({
    width: petWindowSize.width,
    height: petWindowSize.height,
    x: width - petWindowSize.width - 20,
    y: height - petWindowSize.height - 20,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    visibleOnAllWorkspaces: true,
    fullscreenable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    }
  })

  reinforcePetWindowVisibility()
  petWin.loadFile('pet.html')
  petWin.on('show', reinforcePetWindowVisibility)
  petWin.on('move', reinforcePetWindowVisibility)
}

function updatePetWindowBounds() {
  if (!petWin || petWin.isDestroyed()) return

  const currentBounds = petWin.getBounds()
  const display = screen.getDisplayMatching(currentBounds) || screen.getPrimaryDisplay()
  const workArea = display.workArea
  const nextSize = getPetWindowSize()

  let x = currentBounds.x
  let y = currentBounds.y

  if (x + nextSize.width > workArea.x + workArea.width) {
    x = workArea.x + workArea.width - nextSize.width - 20
  }
  if (y + nextSize.height > workArea.y + workArea.height) {
    y = workArea.y + workArea.height - nextSize.height - 20
  }
  if (x < workArea.x) x = workArea.x
  if (y < workArea.y) y = workArea.y

  petWin.setBounds({
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(nextSize.width),
    height: Math.round(nextSize.height),
  })
}

// ── 控制面板窗口 ─────────────────────────────────────────────
function createPanelWindow() {
  const panelBounds = getPanelBoundsNearPet()

  if (panelWin && !panelWin.isDestroyed()) {
    panelWin.setBounds(panelBounds)
    panelWin.focus()
    return
  }

  panelWin = new BrowserWindow({
    ...panelBounds,
    title: '猫猫控制面板',
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    }
  })
  panelWin.loadFile('panel.html')
  panelWin.on('closed', () => { panelWin = null })
}

app.whenReady().then(() => {
  createPetWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ── IPC ─────────────────────────────────────────────────────
ipcMain.on('move-window', (_, { x, y }) => {
  if (petWin) {
    petWin.setPosition(Math.round(x), Math.round(y))
    reinforcePetWindowVisibility()
  }
})

ipcMain.on('set-ignore-mouse', (_, ignore) => {
  if (petWin) petWin.setIgnoreMouseEvents(ignore, { forward: true })
})

ipcMain.on('open-panel', () => createPanelWindow())

ipcMain.on('quit', () => app.quit())

// 获取配置
ipcMain.handle('get-config', () => config)

// 获取当前素材
ipcMain.handle('get-current-asset', () => getCurrentAsset())

// 列出所有素材
ipcMain.handle('list-assets', () => {
  const files = fs.readdirSync(ASSETS_DIR)
    .filter(f => /\.(webp|webm|mp4|mov|gif)$/i.test(f))
    .map(f => toAssetMeta(path.join(ASSETS_DIR, f)))
  // 加上内置默认
  files.unshift(toAssetMeta(DEFAULT_ASSET_PATH, {
    name: 'default.webp (内置)',
    isDefault: true
  }))
  return files
})

// 上传素材
ipcMain.handle('upload-asset', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择视频或图片素材',
    filters: [
      { name: '素材文件', extensions: ['webp', 'webm', 'mp4', 'mov', 'gif'] }
    ],
    properties: ['openFile']
  })
  if (result.canceled || !result.filePaths.length) return null

  const src = result.filePaths[0]
  const name = path.basename(src)
  const dst = path.join(ASSETS_DIR, name)
  fs.copyFileSync(src, dst)
  return toAssetMeta(dst)
})

// 删除素材
ipcMain.handle('delete-asset', (_, assetPath) => {
  try {
    if (fs.existsSync(assetPath)) fs.unlinkSync(assetPath)
    if (config.currentVideo === assetPath) {
      config.currentVideo = null
    }
    config.buttons = (config.buttons || []).map(btn => (
      btn.actionAsset === assetPath
        ? { ...btn, actionMode: 'text', actionAsset: null }
        : btn
    ))
    saveConfig(config)
    return true
  } catch(e) { return false }
})

// 保存配置（按钮、消息等）
ipcMain.handle('save-config', (_, newConfig) => {
  config = normalizeConfig({ ...config, ...newConfig })
  saveConfig(config)
  updatePetWindowBounds()
  // 通知猫猫窗口更新
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('config-updated', config)
  }
  return true
})

// 切换当前素材
ipcMain.handle('set-video', (_, videoPath) => {
  config.currentVideo = videoPath
  saveConfig(config)
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('asset-changed', getCurrentAsset())
  }
  return true
})
