const { app, BrowserWindow, Menu, ipcMain, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const axios = require('axios');
const HostsLoader = require('./structures/HostsLoader');
const { HttpClient, providerUrl } = require('./http/HttpClient');
const { ByparrClient, normalizeEndpoint } = require('./http/ByparrClient');

const hosts = new HostsLoader();
let window = null;
let active = null;
let results = [];
let endpoint = '';
const domainState = new Map();

function settingsPath() { return path.join(app.getPath('userData'), 'byparr.json'); }
function readSettings() {
    try {
        const saved = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
        endpoint = saved.endpoint ? normalizeEndpoint(saved.endpoint) : '';
    } catch { endpoint = ''; }
}
function authorize(event) {
    if (!window || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame) throw new Error('Untrusted IPC sender.');
}
function cancelActive() {
    active?.controller.abort();
    active = null;
}

ipcMain.handle('nx:providers', event => { authorize(event); return hosts.list(); });
ipcMain.handle('nx:settings', event => { authorize(event); return { endpoint }; });
ipcMain.handle('nx:save-settings', (event, value) => {
    authorize(event);
    if (typeof value !== 'string' || value.length > 2048) throw new Error('Invalid endpoint.');
    const saved = value.trim() ? normalizeEndpoint(value) : '';
    const file = settingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ endpoint: saved }, null, 2), { mode: 0o600 });
    endpoint = saved;
    return { endpoint };
});
ipcMain.handle('nx:ready', async event => {
    authorize(event);
    if (!endpoint) throw new Error('Byparr fallback is disabled.');
    const data = await new ByparrClient({ endpoint, axios }).ready();
    return { status: data.status, browser: data.browser };
});
ipcMain.on('nx:cancel', (event, id) => {
    try { authorize(event); } catch { return; }
    if (active?.id === id) cancelActive();
});
ipcMain.handle('nx:copy', (event, value) => {
    authorize(event);
    if (typeof value !== 'string' || value.length > 8192) throw new Error('Invalid clipboard text.');
    clipboard.writeText(value);
});
ipcMain.handle('nx:operation', async (event, request) => {
    authorize(event);
    if (!request || !Number.isSafeInteger(request.id) || request.id < 1 ||
        !['search', 'blocks'].includes(request.type)) throw new Error('Invalid operation.');
    const entry = hosts.hosts.get(request.provider);
    if (!entry) throw new Error('Unknown provider.');
    let target;
    if (request.type === 'search') {
        if (typeof request.query !== 'string' || !request.query.trim() || request.query.length > 500) throw new Error('Invalid search.');
        results = [];
    } else {
        const result = results[request.index];
        if (!Number.isInteger(request.index) || !result || result.provider !== request.provider ||
            result.searchId !== request.searchId) throw new Error('Search result has expired.');
        target = result.link;
    }
    cancelActive();
    const task = { id: request.id, controller: new AbortController() };
    active = task;
    const signal = task.controller.signal;
    for (const [domain, state] of domainState) if (state.expiresAt <= Date.now()) domainState.delete(domain);
    const http = new HttpClient({
        axios, baseUrl: entry.baseUrl, endpoint, signal, domainState,
        onProgress: progress => {
            if (active === task && !signal.aborted && !event.sender.isDestroyed()) event.sender.send('nx:progress', { id: task.id, ...progress });
        }
    });
    try {
        const host = hosts.create(request.provider, http);
        if (request.type === 'blocks') {
            const blocks = await host.getDownloadBlocks(target);
            signal.throwIfAborted();
            return blocks;
        }
        const found = await host.searchGame(request.query.trim());
        signal.throwIfAborted();
        results = found.flatMap(game => {
            try {
                if (!game.title || typeof game.link !== 'string') return [];
                const link = providerUrl(game.link, entry.baseUrl);
                let img = '';
                try {
                    const image = new URL(game.img, entry.baseUrl);
                    if (game.img && ['http:', 'https:'].includes(image.protocol)) img = image.href;
                } catch {}
                return [{ title: String(game.title), link, img, provider: request.provider, searchId: task.id }];
            } catch { return []; }
        }).slice(0, 8);
        return results.map(({ title, img }) => ({ title, img }));
    } finally {
        if (active === task) active = null;
    }
});

function createWindow() {
    const splash = new BrowserWindow({
        width: 400, height: 300, resizable: false, frame: false, center: true,
        skipTaskbar: true, icon: path.join(__dirname, 'logo.png'), transparent: true, alwaysOnTop: true,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
    });
    splash.loadFile(path.join(__dirname, 'splash.html'));
    const win = new BrowserWindow({
        width: 900, height: 700, show: false, icon: path.join(__dirname, 'logo.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false, contextIsolation: true, sandbox: true
        }
    });
    window = win;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('render-process-gone', () => { cancelActive(); results = []; });
    win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
        if (isMainFrame && !isInPlace) { cancelActive(); results = []; }
    });
    win.on('closed', () => { cancelActive(); results = []; window = null; });
    win.loadFile(path.join(__dirname, 'index.html'));
    win.once('ready-to-show', () => {
        if (!splash.isDestroyed()) splash.close();
        win.removeMenu();
        win.maximize();
        win.show();
    });
    // Do not install upstream updates over the fork. Re-enable only with a fork release feed.
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => { readSettings(); createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
