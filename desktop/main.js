const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  screen,
  nativeImage,
  session,
} = require("electron");
const fs = require("fs");
const path = require("path");

const ORB_SIZE = 92;
const PANEL_WIDTH = 416;
const PANEL_HEIGHT = 636;

const DEFAULT_CONFIG = {
  backendUrl: process.env.MEETFLOW_BACKEND_URL || "http://localhost:3000",
  companionToken: process.env.MEETFLOW_COMPANION_TOKEN || "",
  persona: "jarvis_hinglish",
  muted: false,
  launchOnStartup: false, // Disabled by default per privacy requirement
  orbX: null,
  orbY: null,
  shortcuts: {
    toggleAssistant: "Alt+Shift+M",
    toggleListening: "Alt+Shift+L",
    toggleVisibility: "Alt+Shift+O",
  },
};

let mainWindow = null;
let tray = null;
let isExpanded = false;
let isQuitting = false;
let config = { ...DEFAULT_CONFIG };

function getConfigPath() {
  return path.join(app.getPath("userData"), "companion-config.json");
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf-8");
    const parsed = JSON.parse(raw);
    config = {
      ...DEFAULT_CONFIG,
      ...parsed,
      shortcuts: {
        ...DEFAULT_CONFIG.shortcuts,
        ...(parsed.shortcuts || {}),
      },
    };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
}

function saveConfig(patch = {}) {
  config = {
    ...config,
    ...patch,
    shortcuts: {
      ...config.shortcuts,
      ...(patch.shortcuts || {}),
    },
  };
  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), "utf-8");
  } catch (err) {
    console.error("[MeetFlow Companion] Failed to persist config:", err);
  }
}

/**
 * Generates a crisp violet glowing orb tray icon without external file dependencies.
 */
function createTrayIcon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <defs>
      <radialGradient id="g" cx="35%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#c4b5fd"/>
        <stop offset="55%" stop-color="#7c3aed"/>
        <stop offset="100%" stop-color="#312e81"/>
      </radialGradient>
    </defs>
    <circle cx="16" cy="16" r="14" fill="url(#g)" stroke="#a78bfa" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="3" fill="#ffffff" fill-opacity="0.55"/>
  </svg>`;
  return nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`
  );
}

function clampToWorkArea(x, y, width, height) {
  const displays = screen.getAllDisplays();
  const target =
    displays.find((d) => {
      const b = d.workArea;
      return x >= b.x - 40 && x <= b.x + b.width + 40 && y >= b.y - 40 && y <= b.y + b.height + 40;
    }) || screen.getPrimaryDisplay();

  const wa = target.workArea;
  const clampedX = Math.max(wa.x, Math.min(x, wa.x + wa.width - width));
  const clampedY = Math.max(wa.y, Math.min(y, wa.y + wa.height - height));
  return { x: Math.round(clampedX), y: Math.round(clampedY) };
}

function getDefaultOrbPosition() {
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: wa.x + wa.width - ORB_SIZE - 28,
    y: wa.y + wa.height - ORB_SIZE - 28,
  };
}

function createWindow() {
  const initialPos =
    typeof config.orbX === "number" && typeof config.orbY === "number"
      ? clampToWorkArea(config.orbX, config.orbY, ORB_SIZE, ORB_SIZE)
      : getDefaultOrbPosition();

  mainWindow = new BrowserWindow({
    width: ORB_SIZE,
    height: ORB_SIZE,
    x: initialPos.x,
    y: initialPos.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Stay above Chrome, VS Code, Excel, PowerPoint, and other desktop windows
  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));

  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function setExpandedState(expand, triggerVoice = false) {
  if (!mainWindow) return;
  isExpanded = Boolean(expand);

  const [currX, currY] = mainWindow.getPosition();

  if (isExpanded) {
    // Remember orb anchor before expanding
    saveConfig({ orbX: currX, orbY: currY });
    const targetPos = clampToWorkArea(
      currX - (PANEL_WIDTH - ORB_SIZE),
      currY - (PANEL_HEIGHT - ORB_SIZE),
      PANEL_WIDTH,
      PANEL_HEIGHT
    );
    mainWindow.setBounds({
      x: targetPos.x,
      y: targetPos.y,
      width: PANEL_WIDTH,
      height: PANEL_HEIGHT,
    });
    mainWindow.show();
    mainWindow.focus();
  } else {
    const restoreX =
      typeof config.orbX === "number" ? config.orbX : getDefaultOrbPosition().x;
    const restoreY =
      typeof config.orbY === "number" ? config.orbY : getDefaultOrbPosition().y;
    const clamped = clampToWorkArea(restoreX, restoreY, ORB_SIZE, ORB_SIZE);
    mainWindow.setBounds({
      x: clamped.x,
      y: clamped.y,
      width: ORB_SIZE,
      height: ORB_SIZE,
    });
  }

  mainWindow.webContents.send("companion:state", {
    expanded: isExpanded,
    triggerVoice,
  });
}

function toggleVisibility() {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) {
    if (isExpanded) setExpandedState(false);
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true, "screen-saver");
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const s = config.shortcuts;
  try {
    if (s.toggleAssistant) {
      globalShortcut.register(s.toggleAssistant, () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        setExpandedState(!isExpanded);
      });
    }
    if (s.toggleListening) {
      globalShortcut.register(s.toggleListening, () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        if (!isExpanded) {
          setExpandedState(true, true);
        } else {
          mainWindow.webContents.send("companion:toggle-voice");
        }
      });
    }
    if (s.toggleVisibility) {
      globalShortcut.register(s.toggleVisibility, () => {
        toggleVisibility();
      });
    }
  } catch (err) {
    console.warn("[MeetFlow Companion] Shortcut registration warning:", err);
  }
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: "Open / Close MeetFlow AI (Alt+Shift+M)",
      click: () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        setExpandedState(!isExpanded);
      },
    },
    {
      label: "Start / Stop Listening (Alt+Shift+L)",
      click: () => {
        if (!mainWindow) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        if (!isExpanded) setExpandedState(true, true);
        else mainWindow.webContents.send("companion:toggle-voice");
      },
    },
    {
      label: "Show / Hide Floating Orb (Alt+Shift+O)",
      click: () => toggleVisibility(),
    },
    { type: "separator" },
    {
      label: "Launch on Windows Startup",
      type: "checkbox",
      checked: Boolean(config.launchOnStartup),
      click: (menuItem) => {
        const enabled = menuItem.checked;
        saveConfig({ launchOnStartup: enabled });
        if (app.isPackaged) {
          app.setLoginItemSettings({ openAtLogin: enabled });
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit MeetFlow AI Companion",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function setupTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip("MeetFlow AI Desktop Companion (Hindi JARVIS)");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => {
    if (!mainWindow) return;
    if (!mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, "screen-saver");
    } else {
      setExpandedState(!isExpanded);
    }
  });
}

// Single-instance lock so duplicate orbs never spawn
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    loadConfig();

    // Allow microphone ONLY for voice recognition; deny screen/camera/geolocation
    session.defaultSession.setPermissionRequestHandler(
      (_wc, permission, callback) => {
        callback(permission === "media");
      }
    );

    createWindow();
    setupTray();
    registerShortcuts();

    // IPC handlers
    ipcMain.handle("companion:get-config", () => config);
    ipcMain.handle("companion:save-config", (_e, patch) => {
      saveConfig(patch);
      if (patch && patch.shortcuts) registerShortcuts();
      if (tray) tray.setContextMenu(buildTrayMenu());
      return config;
    });
    ipcMain.on("companion:set-expanded", (_e, expanded) => {
      setExpandedState(Boolean(expanded));
    });
    ipcMain.on("companion:hide", () => {
      if (isExpanded) setExpandedState(false);
      mainWindow?.hide();
    });
    ipcMain.on("companion:quit", () => {
      isQuitting = true;
      app.quit();
    });
    ipcMain.on("companion:move-orb", (_e, { dx, dy, persist }) => {
      if (!mainWindow || isExpanded) return;
      const [x, y] = mainWindow.getPosition();
      const next = clampToWorkArea(x + dx, y + dy, ORB_SIZE, ORB_SIZE);
      mainWindow.setPosition(next.x, next.y);
      if (persist) {
        saveConfig({ orbX: next.x, orbY: next.y });
      }
    });
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      // Keep running in tray unless explicitly quitting
      if (isQuitting) app.quit();
    }
  });
}
