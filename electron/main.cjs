const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const { pathToFileURL } = require('node:url');

// Prevent multiple instances from causing SQLite lock conflicts
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let serverUrl = '';

function findFreePort(startPort = 34210) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      resolve(findFreePort(0));
    });
    server.listen(startPort, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 34210;
      server.close(() => resolve(port));
    });
  });
}

async function startLocalBackend() {
  const userDataDir = path.join(app.getPath('appData'), 'AR Mobile Shop');
  fs.mkdirSync(userDataDir, { recursive: true });

  const port = await findFreePort(34210);
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(port);
  process.env.BIND_HOST = '127.0.0.1';
  process.env.AR_DATA_DIR = userDataDir;

  const bundledServer = path.join(__dirname, '..', 'dist-server', 'server.mjs');
  await import(pathToFileURL(bundledServer).href);

  // Wait until health endpoint responds
  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) {
        serverUrl = `http://127.0.0.1:${port}`;
        return { serverUrl, userDataDir };
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Local PIPO mobilePOS database server failed to start.');
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: 'PIPO mobilePOS',
    icon: path.join(__dirname, '..', 'public', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.loadURL(url);

  // Block external navigation away from local app
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// Desktop helper IPCs
ipcMain.handle('ar:open-data-folder', async () => {
  const userDataDir = path.join(app.getPath('appData'), 'AR Mobile Shop');
  await shell.openPath(userDataDir);
  return userDataDir;
});

ipcMain.handle('ar:print-to-pdf', async (_evt, defaultName) => {
  if (!mainWindow) return { ok: false };
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName || 'PIPO-mobilePOS-Document.pdf',
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const pdfBuffer = await mainWindow.webContents.printToPDF({ printBackground: true });
  fs.writeFileSync(result.filePath, pdfBuffer);
  return { ok: true, filePath: result.filePath };
});

app.whenReady().then(async () => {
  try {
    const { serverUrl: url } = await startLocalBackend();
    createWindow(url);
  } catch (err) {
    dialog.showErrorBox('PIPO mobilePOS — Startup Error', String(err));
    app.quit();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  // Emit SIGINT so Express closes SQLite WAL cleanly
  process.emit('SIGINT');
});
