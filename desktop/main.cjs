'use strict';

const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const { createObsControlServer } = require('../scripts/obs-control-server.js');
const { getAllowedExternalUrl, isLocalPanelUrl } = require('./security.cjs');

const HOST = '127.0.0.1';
const PORT = 8765;
const PANEL_URL = `http://${HOST}:${PORT}/obs-panel.html?desktop=1`;

let mainWindow = null;
let localServer = null;
let ownsLocalServer = false;
let quitting = false;

app.setName('MiniChat OBS Overlays');
if (process.platform === 'win32') app.setAppUserModelId('ru.cherdakmd.minichat-overlays');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (url === 'about:blank' || isLocalPanelUrl(url, PORT)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 820,
            height: 820,
            minWidth: 460,
            minHeight: 520,
            show: true,
            autoHideMenuBar: true,
            backgroundColor: '#090b11',
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              nativeWindowOpen: true,
              spellcheck: false,
            },
          },
        };
      }
      const externalUrl = getAllowedExternalUrl(url);
      if (externalUrl) shell.openExternal(externalUrl).catch(() => {});
      return { action: 'deny' };
    });

    contents.on('will-navigate', (event, target) => {
      if (isLocalPanelUrl(target, PORT)) return;
      event.preventDefault();
      const externalUrl = getAllowedExternalUrl(target);
      if (!externalUrl) return;
      shell.openExternal(externalUrl).catch(() => {});
      const childWindow = BrowserWindow.fromWebContents(contents);
      if (childWindow && childWindow !== mainWindow) setTimeout(() => childWindow.close(), 250);
    });

    contents.on('will-attach-webview', (event) => event.preventDefault());
  });

  app.whenReady().then(async () => {
    try {
      await ensureLocalServer();
      installApplicationMenu();
      await createMainWindow();
    } catch (error) {
      dialog.showErrorBox(
        'MiniChat OBS Overlays не запустился',
        error && error.message ? error.message : 'Не удалось запустить локальную панель.',
      );
      app.quit();
    }
  });

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length !== 0) return;
    try {
      await ensureLocalServer();
      await createMainWindow();
    } catch (error) {
      dialog.showErrorBox(
        'MiniChat OBS Overlays не запустился',
        error && error.message ? error.message : 'Не удалось запустить локальную панель.',
      );
    }
  });

  app.on('before-quit', () => {
    quitting = true;
    if (!ownsLocalServer || !localServer || !localServer.server.listening) return;
    ownsLocalServer = false;
    localServer.server.close();
    if (typeof localServer.server.closeAllConnections === 'function') {
      localServer.server.closeAllConnections();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

async function localPanelIsHealthy() {
  try {
    const response = await fetch(`http://${HOST}:${PORT}/api/health`, { signal: AbortSignal.timeout(1200) });
    if (!response.ok) return false;
    const status = await response.json();
    return status && status.ok === true && Number(status.panelVersion) === 1;
  } catch (_) {
    return false;
  }
}

async function ensureLocalServer() {
  if (await localPanelIsHealthy()) {
    ownsLocalServer = false;
    return;
  }

  localServer = createObsControlServer();
  await new Promise((resolve, reject) => {
    const server = localServer.server;
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(PORT, HOST);
  }).then(() => {
    ownsLocalServer = true;
  }).catch(async (error) => {
    if (error && error.code === 'EADDRINUSE' && await localPanelIsHealthy()) {
      ownsLocalServer = false;
      return;
    }
    throw new Error(error && error.code === 'EADDRINUSE'
      ? `Порт ${PORT} уже занят другим приложением. Закрой локальную панель MiniChat и запусти приложение снова.`
      : `Не удалось открыть локальную панель на ${HOST}:${PORT}: ${error && error.message ? error.message : 'ошибка сервера'}`);
  });
}

function installApplicationMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        { role: 'reload', label: 'Обновить панель' },
        { type: 'separator' },
        { role: 'quit', label: 'Выход' },
      ],
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'Открыть локальную панель в браузере',
          click: () => shell.openExternal(PANEL_URL).catch(() => {}),
        },
        {
          label: 'Репозиторий проекта',
          click: () => {
            const url = getAllowedExternalUrl('https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS');
            if (url) shell.openExternal(url).catch(() => {});
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  if (mainWindow) return mainWindow;
  const window = new BrowserWindow({
    width: 1180,
    height: 940,
    minWidth: 920,
    minHeight: 680,
    show: false,
    backgroundColor: '#090b11',
    autoHideMenuBar: false,
    title: 'MiniChat OBS Overlays',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      nativeWindowOpen: true,
      spellcheck: false,
    },
  });
  mainWindow = window;
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    mainWindow = null;
    if (!quitting && process.platform === 'darwin') return;
  });
  await window.loadURL(PANEL_URL);
  return window;
}
