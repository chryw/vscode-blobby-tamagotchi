const vscode = require('vscode');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const { watch } = require('node:fs');
const { readLocal, readGitHubNotes, readNews, readBugBash, testSearches, readWeather, matchingPlaces, placeLabel, resolvePlace } = require('./sources.cjs');
const { roomState } = require('./room.cjs');
const { sceneFromSave, sceneKey, renderHouse, renderBackdrop, ambientLabels } = require('./house.cjs');
const P = require('./pet.cjs');
const { readShell } = require('./shell.cjs');

const blobbyLabel = text => `Blobby Tamagotchi: ${text}`;
const BACKGROUND = 'chat.agentSessions';
const ROOM_SETTINGS = {
    dark: ['preferredDarkBackgroundImage', 'preferredDarkBackgroundImageLayout'],
    light: ['preferredLightBackgroundImage', 'preferredLightBackgroundImageLayout'],
};
const ROOM_ON = 'blobby.room.on';
const ROOM_FOLLOW = 'blobby.room.followCanvas';
const ROOM_PREVIOUS = 'blobby.room.previous';
const SHELL_TINT = 'backgroundImageTint';
// The backdrop is one wide scene at its own size, standing on the bottom of the chat; wider panels see more of the room.
const ROOM_LAYOUT = 'bottom';
const OLD_LAYOUTS = ['bottom-right', 'stretch', 'repeat'];
const SHELL_PREVIOUS = 'blobby.room.previousTint';
const AMBIENT_ON = 'blobby.ambient.on';
const AMBIENT_VIEW = 'blobby.ambientView';
// Polling only refreshes the agent signal; the background changes only when the picture does.
const ROOM_POLL_MS = 15000;
// The Tamagotchi canvas save; the house only reads it.
const CANVAS_SAVE = path.join(process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'),
    'extension-data', 'chryw-blobby-tamagotchi', 'local-pet.json');

function userDataDir(context) {
    const profile = path.parse(context.globalStorageUri.fsPath);
    let cursor = profile.dir;
    while (cursor !== profile.root && path.basename(cursor) !== 'User') cursor = path.dirname(cursor);
    if (path.basename(cursor) !== 'User') throw new Error('Cannot locate VS Code user data.');
    return path.dirname(cursor);
}

// Scope sets other extensions commonly sign in with; a silent lookup only finds a session whose scopes match one of them.
const GITHUB_SCOPES = [['read:user'], ['repo'], ['user:email'], ['read:user', 'user:email'], ['repo', 'user:email'],
    ['repo', 'workflow'], ['read:user', 'repo', 'user:email'], ['read:user', 'user:email', 'repo', 'workflow']];
const GITHUB_OFF = 'blobby.github.off';
const GITHUB_POLL_MS = 300000;

// Canvas data files are replaced in one step and readable by the user alone.
async function writePrivate(file, data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(data)}\n`, { mode: 0o600 });
    await fs.rename(temporary, file);
}

// Fills the canvas sticky notes from the GitHub account signed in to VS Code. Without a session, or after Disconnect,
// the notes file is removed and the canvas keeps the corkboard as plain art.
function createGitHubNotes(context, { file, auth = vscode.authentication, read = readGitHubNotes } = {}) {
    let timer, queue = Promise.resolve(), linked = false, token, requested = false;
    const off = () => context.globalState.get(GITHUB_OFF) === true;
    async function session(create) {
        if (!auth?.getSession) return;
        for (const scopes of GITHUB_SCOPES) {
            const found = await auth.getSession('github', scopes, { silent: true }).catch(() => undefined);
            if (found) return found;
        }
        if (create) return auth.getSession('github', GITHUB_SCOPES[0], { createIfNone: true });
    }
    // A new extension's silent lookup misses an existing account until it is granted access. Asking once without
    // a prompt adds "Sign in to use Blobby Bridge" to the Accounts menu; accepting it fires a session change.
    function requestAccess() {
        if (requested || !auth?.getSession) return;
        requested = true;
        Promise.resolve().then(() => auth.getSession('github', GITHUB_SCOPES[0], {}))
            .then(found => { if (found && !off()) refresh().catch(() => undefined); }, () => undefined);
    }
    const refresh = (create = false) => (queue = queue.catch(() => undefined).then(async () => {
        const found = off() && !create ? undefined : await session(create);
        token = found?.accessToken;
        if (!found) {
            if (!off() && !create) requestAccess();
            await fs.rm(file, { force: true });
            return linked = false;
        }
        try {
            await writePrivate(file, await read(found.accessToken));
        } catch (error) {
            linked = false;
            await writePrivate(file, { connected: false, error: 'Could not load assigned issues and pull requests from GitHub.' });
            throw error;
        }
        return linked = true;
    }));
    return {
        refresh,
        start() {
            timer ??= setInterval(() => refresh().catch(() => undefined), GITHUB_POLL_MS);
            const changed = auth?.onDidChangeSessions?.(event => {
                if (event.provider?.id === 'github') refresh().catch(() => undefined);
            });
            if (changed) context.subscriptions.push(changed);
            return refresh().catch(() => false);
        },
        async connect() {
            await context.globalState.update(GITHUB_OFF, undefined);
            return refresh(true);
        },
        async disconnect() {
            await context.globalState.update(GITHUB_OFF, true);
            return refresh();
        },
        get linked() { return linked; },
        // The access token of the session the last refresh found, for other public GitHub reads.
        get token() { return token; },
        dispose() { clearInterval(timer); timer = undefined; },
    };
}

// The Tamagotchi canvas can't run VS Code commands. It leaves a one-shot requests.json in its data directory; the
// first Bridge to rename it claims it, so one window answers even when several are open. Stale requests are dropped.
const REQUEST_MAX_AGE = 120000;
function createRequests({ dir, handlers, now = Date.now, pollMs = 3000 }) {
    const file = path.join(dir, 'requests.json');
    let watcher, timer, queue = Promise.resolve();
    const take = () => (queue = queue.catch(() => undefined).then(async () => {
        const claimed = `${file}.${process.pid}.${crypto.randomUUID()}`;
        try { await fs.rename(file, claimed); } catch { return; }
        let request;
        try { request = JSON.parse(await fs.readFile(claimed, 'utf8')); } catch { /* unreadable: drop it */ } finally {
            await fs.rm(claimed, { force: true });
        }
        const age = now() - request?.at;
        if (typeof request?.ask !== 'string' || !Object.hasOwn(handlers, request.ask) || !(age >= -5000 && age < REQUEST_MAX_AGE)) return;
        await handlers[request.ask](request);
    }));
    return {
        take,
        start() {
            timer ??= setInterval(() => take().catch(() => undefined), pollMs);
            try {
                watcher ??= watch(dir, (_event, name) => { if (!name || name === 'requests.json') take().catch(() => undefined); });
            } catch { /* no data directory yet: polling picks the first request up */ }
            return take().catch(() => undefined);
        },
        dispose() { clearInterval(timer); watcher?.close(); timer = watcher = undefined; },
    };
}

const NEWS_FEEDS = ['https://code.visualstudio.com/feed.xml'];
const LEARN_FEEDS = ['https://www.youtube.com/feeds/videos.xml?channel_id=UCs5Y5_7XK8HLDX0SLNwkd3w'];
// Suggestions in the Connections pickers. Any other https feed can be added by URL.
const FEED_PRESETS = {
    news: [
        { label: 'VS Code blog and release notes', url: NEWS_FEEDS[0] },
        { label: 'GitHub Changelog', url: 'https://github.blog/changelog/feed/' },
        { label: 'The GitHub Blog', url: 'https://github.blog/feed/' },
        { label: 'TypeScript blog', url: 'https://devblogs.microsoft.com/typescript/feed/' },
    ],
    learn: [
        { label: 'VS Code on YouTube', url: LEARN_FEEDS[0] },
        { label: 'GitHub on YouTube', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC7c3Kb6jYCRj4JOHHZTxKsQ' },
        { label: 'GitHub Blog: developer skills', url: 'https://github.blog/developer-skills/feed/' },
        { label: 'DEV Community: #vscode', url: 'https://dev.to/feed/tag/vscode' },
    ],
};
const PATIO_REPO = 'microsoft/vscode';
const PATIO_QUERIES = [
    { name: 'Failing checks', query: 'is:pr is:open status:failure' },
    { name: 'Pending checks', query: 'is:pr is:open status:pending' },
    { name: 'Open bugs', query: 'is:issue is:open label:bug' },
];
const NEWS_POLL_MS = 6 * 3600000;
const PATIO_POLL_MS = 1800000;

// Library news and learning, Office tests and Patio weather for the canvas. Each source writes one file in the canvas data
// directory; a failed read keeps the last file, and a source that is switched off removes its file.
function createConnectors(context, { dir, token = () => undefined, workspace = vscode.workspace, fetcher = fetch,
    now = Date.now, readers = { readNews, readBugBash, readWeather, resolvePlace } } = {}) {
    const timers = [];
    let queue = Promise.resolve(), started = false, disposed = false;
    const setting = (key, fallback) => workspace?.getConfiguration?.('blobby')?.get?.(key) ?? fallback;
    const serial = fn => () => (queue = queue.catch(() => undefined).then(fn));
    const file = name => path.join(dir, name);
    const remove = name => fs.rm(file(name), { force: true });
    const feeds = (key, fallback) => {
        const urls = setting(key, fallback);
        return Array.isArray(urls) ? urls.filter(url => typeof url === 'string' && /^https:\/\//i.test(url)) : [];
    };
    const repoSetting = () => {
        const repo = setting('patio.repo', PATIO_REPO);
        return typeof repo === 'string' && /^[A-Za-z0-9-]{1,39}\/[\w.-]{1,100}$/.test(repo.trim()) ? repo.trim() : '';
    };
    const searches = () => testSearches(setting('patio.queries', PATIO_QUERIES));
    const locationSetting = () => {
        const location = setting('patio.weatherLocation', '');
        return typeof location === 'string' ? location.trim() : '';
    };
    const publishSettings = serial(() => writePrivate(file('connections.json'), {
        repo: repoSetting(), tests: searches().length, weather: locationSetting(),
        news: feeds('library.feeds', NEWS_FEEDS).length, learn: feeds('library.learnFeeds', LEARN_FEEDS).length,
    }));
    const shelf = (key, fallback, name) => serial(async () => {
        const urls = feeds(key, fallback);
        if (!urls.length) return remove(name);
        await writePrivate(file(name), await readers.readNews(urls, fetcher, now()));
    });
    const news = shelf('library.feeds', NEWS_FEEDS, 'news.json'), learn = shelf('library.learnFeeds', LEARN_FEEDS, 'learn.json');
    const bugbash = serial(async () => {
        const queries = searches();
        if (!queries.length) return remove('bugbash.json');
        await writePrivate(file('bugbash.json'), await readers.readBugBash(repoSetting(), queries, token(), fetcher, now()));
    });
    // A place is looked up once per setting value; only its rounded coordinates go to the forecast.
    const places = new Map();
    const weather = serial(async () => {
        const location = locationSetting();
        if (!location) return remove('weather.json');
        if (!places.has(location)) places.set(location, await readers.resolvePlace(location, fetcher));
        const { lat, lon, label } = places.get(location);
        const report = await readers.readWeather(lat, lon, fetcher, now(), setting('patio.temperatureUnit', 'celsius'));
        await writePrivate(file('weather.json'), label ? { ...report, place: label } : report);
    });
    const quiet = fn => () => fn().catch(() => undefined);
    const changed = workspace?.onDidChangeConfiguration?.(event => {
        if (!started) return;
        if (['library.feeds', 'library.learnFeeds', 'patio.repo', 'patio.queries', 'patio.weatherLocation']
            .some(key => event.affectsConfiguration(`blobby.${key}`))) publishSettings().catch(reportSettingsError);
        if (event.affectsConfiguration('blobby.library.feeds')) news().catch(() => undefined);
        if (event.affectsConfiguration('blobby.library.learnFeeds')) learn().catch(() => undefined);
        if (event.affectsConfiguration('blobby.patio.repo') || event.affectsConfiguration('blobby.patio.queries'))
            bugbash().catch(() => undefined);
        if (event.affectsConfiguration('blobby.patio.weatherLocation') || event.affectsConfiguration('blobby.patio.temperatureUnit'))
            weather().catch(() => undefined);
    });
    const reportSettingsError = error => vscode.window.showErrorMessage(blobbyLabel(`Could not update Connections: ${error.message}`));
    return {
        news, learn, bugbash, weather,
        start() {
            if (started || disposed) return Promise.resolve();
            started = true;
            timers.push(setInterval(quiet(news), NEWS_POLL_MS), setInterval(quiet(learn), NEWS_POLL_MS),
                setInterval(quiet(bugbash), PATIO_POLL_MS), setInterval(quiet(weather), PATIO_POLL_MS));
            return Promise.allSettled([publishSettings().catch(reportSettingsError), news(), learn(), bugbash(), weather()]);
        },
        dispose() {
            started = false;
            disposed = true;
            timers.splice(0).forEach(clearInterval);
            changed?.dispose();
        },
    };
}

// The room behind the chat is the one the canvas shows: the canvas shares it, without Blobby, as backdrop-<place>.png
// next to its save. Until it has, the Bridge uses its own pictures of the rooms, by day or by night.
const PLATES = path.join(__dirname, 'backdrop');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngSize(data) {
    if (data.length < 24 || !data.subarray(0, 8).equals(PNG) || data.toString('latin1', 12, 16) !== 'IHDR') return;
    const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
    return width > 0 && width <= 4096 && height > 0 && height <= 2048 ? { width, height } : undefined;
}
async function roomPicture(scene, dir, palette) {
    const night = scene.sky === 'night' || scene.lightsOff;
    const name = `${scene.place}${palette.kind === 'light' ? '-light' : ''}`;
    const shared = path.join(dir, `backdrop-${name}.png`);
    const bundled = path.join(PLATES, `${name}${night ? '-night' : ''}.png`);
    const ifPresent = error => { if (error.code !== 'ENOENT') throw error; };
    const [canvas, art] = await Promise.all([fs.stat(shared).catch(ifPresent), fs.stat(bundled).catch(ifPresent)]);
    // Review regenerates the room art before launch; an older canvas export must not win over it.
    const useCanvas = canvas && (!art || canvas.mtimeMs >= art.mtimeMs);
    for (const file of useCanvas ? [shared, bundled] : [bundled]) {
        const data = await fs.readFile(file).catch(ifPresent);
        const size = data && pngSize(data);
        if (size) return { href: `data:image/png;base64,${data.toString('base64')}`, ...size,
            id: crypto.createHash('sha256').update(data).digest('hex').slice(0, 12) };
    }
    throw new Error('Blobby Tamagotchi Bridge is missing its room pictures. Reinstall it.');
}

function createRoom(context, { savePath = CANVAS_SAVE, ambientView, review = false } = {}) {
    const dir = context.globalStorageUri.fsPath;
    const config = () => vscode.workspace.getConfiguration(BACKGROUND);
    const generated = value => typeof value === 'string' && /^blobby-room-[\da-f]{12}\.svg$/.test(path.basename(value));
    const ours = value => generated(value) && path.dirname(value) === dir;
    const inherited = value => review && generated(value) &&
        path.basename(path.dirname(value)) === 'chryw.blobby-bridge' &&
        path.basename(path.dirname(path.dirname(value))) === 'globalStorage';
    const ownsBackground = () => Object.values(ROOM_SETTINGS).every(([image]) => ours(config().get(image)));
    let timer, watcher, background = false, ambient = false, current, file, counts = {}, reading = false;
    let following = context.globalState.get(ROOM_FOLLOW) === true || context.globalState.get(ROOM_ON) === true;
    let queue = Promise.resolve(), palette;
    // The canvas reads the same palette, so the game UI follows the theme and product color too.
    const shellFile = path.join(path.dirname(savePath), 'shell.json');
    let syncedAt;
    async function refreshShell(syncRequest) {
        palette = await readShell(vscode);
        // All local canvases share this handoff. A background VS Code window must not override the active window.
        const canPublish = () => syncRequest !== undefined || vscode.window.state?.focused !== false;
        if (!canPublish()) return;
        if (syncRequest !== undefined) syncedAt = syncRequest;
        const text = `${JSON.stringify({ ...palette, syncedAt, nativeProfile: userDataDir(context),
            nativeQuality: vscode.env?.uriScheme === 'vscode' ? 'stable' : 'insiders' })}\n`;
        const previous = await fs.readFile(shellFile, 'utf8').catch(error => {
            if (error.code !== 'ENOENT') throw error;
        });
        if (text === previous || !canPublish()) return;
        await fs.mkdir(path.dirname(shellFile), { recursive: true });
        const pending = `${shellFile}.${crypto.randomUUID()}.tmp`;
        try {
            await fs.writeFile(pending, text);
            if (canPublish()) await fs.rename(pending, shellFile);
        } finally {
            await fs.rm(pending, { force: true });
        }
    }
    // Start, stop, and state changes run one at a time, so a late signal can't redraw a stopped room.
    const serial = fn => (...args) => (queue = queue.catch(() => undefined).then(() => fn(...args)));

    // No canvas save yet: draw the default house.
    async function readCanvas() {
        return fs.readFile(savePath, 'utf8').then(JSON.parse).catch(error => {
            if (error.code !== 'ENOENT') throw error;
        });
    }

    async function picture(save) {
        const scene = sceneFromSave(save, P, { agents: roomState(counts) });
        const still = vscode.workspace.getConfiguration('workbench').get('reduceMotion') === 'on';
        let svg;
        if (!palette) await refreshShell();
        return { scene, still, key: `${sceneKey(scene)}${still}${JSON.stringify(palette)}`,
            render: () => svg ??= renderHouse(scene, { motion: !still }) };
    }

    // VS Code doesn't watch the image file, so every change gets a new file name.
    async function draw(save) {
        const result = await picture(save);
        if (ambient) ambientView.paint(result);
        const { scene, still } = result;
        if (!background) return;
        const art = await roomPicture(scene, path.dirname(savePath), palette);
        const key = `${result.key}${scene.place}${art.id}`;
        if (key === current) return;
        const svg = renderBackdrop(scene, { motion: !still, palette, art });
        const next = path.join(dir, `blobby-room-${crypto.createHash('sha256').update(svg).digest('hex').slice(0, 12)}.svg`);
        if (next !== file) {
            await fs.writeFile(next, svg);
            await show(next);
        }
        current = key;
    }

    const redraw = serial(async () => {
        if (!timer) return;
        // Someone picked another background: step aside and keep their choice.
        if (background && !ownsBackground()) await stopFollowing();
        const save = await readCanvas();
        if (following && save?.workspaceBackdrop === false && background) await stop(true);
        else if (following && save?.workspaceBackdrop !== false && !background) await start(false, true, true);
        if (background || ambient) await draw(save);
    });

    async function show(next) {
        const previous = file;
        file = next;
        for (const [image] of Object.values(ROOM_SETTINGS))
            await config().update(image, next, vscode.ConfigurationTarget.Global);
        if (previous && previous !== next) await fs.rm(previous, { force: true });
    }

    async function tick() {
        if (reading) return;
        reading = true;
        try {
            counts = await readLocal(userDataDir(context)).catch(() => ({})) ?? {};
            await redraw();
        } finally {
            reading = false;
        }
    }

    function observe() {
        if (timer) return;
        timer = setInterval(() => tick().catch(() => undefined), ROOM_POLL_MS);
        try {
            // A game action shows up within a moment instead of at the next poll.
            watcher = watch(path.dirname(savePath), (_event, name) => {
                if (!name || name === path.basename(savePath) || /^backdrop-[\w-]+\.png$/.test(name)) redraw().catch(() => undefined);
            });
        } catch { /* no canvas save yet: polling still picks it up */ }
        tick().catch(() => undefined);
    }

    function unobserve() {
        clearInterval(timer);
        watcher?.close();
        timer = watcher = undefined;
    }

    async function enableTint() {
        if (config().get(SHELL_TINT) === true) return;
        await context.globalState.update(SHELL_PREVIOUS, { value: config().inspect(SHELL_TINT)?.globalValue });
        await config().update(SHELL_TINT, true, vscode.ConfigurationTarget.Global);
    }

    async function start(resume, tint = false, fromCanvas = false) {
        const supported = key => config().inspect(key)?.defaultValue !== undefined;
        if (!Object.values(ROOM_SETTINGS).flat().every(supported)) {
            if (resume) return;
            throw new Error('This VS Code build does not provide chat backgrounds. You can still open the ambient panel.');
        }
        tint &&= supported(SHELL_TINT);
        if (background && !ownsBackground()) await stopFollowing();
        if (background) {
            if (tint) await enableTint();
            return;
        }
        if (resume && !ownsBackground()) return stopFollowing();
        if (!resume) {
            const previous = {};
            for (const keys of Object.values(ROOM_SETTINGS))
                for (const key of keys) previous[key] = config().inspect(key)?.globalValue;
            const custom = Object.values(ROOM_SETTINGS).some(([image]) => previous[image] && !ours(previous[image]) && !inherited(previous[image]));
            if (fromCanvas) {
                const restored = context.globalState.get(ROOM_PREVIOUS);
                if (Object.values(ROOM_SETTINGS).some(([image]) => previous[image] !== restored?.[image]))
                    return stopFollowing();
            } else if (custom && await vscode.window.showWarningMessage(blobbyLabel('Replace your chat background with the current room?'), {
                modal: true, detail: 'Your background comes back when you restore it from Blobby Tamagotchi: Workspace Appearance.',
            }, 'Show Room') !== 'Show Room') return;
            await context.globalState.update(ROOM_PREVIOUS, previous);
        }
        await fs.mkdir(dir, { recursive: true });
        current = undefined;
        file = resume ? config().get(ROOM_SETTINGS.dark[0]) : undefined;
        await context.globalState.update(ROOM_ON, true);
        background = true;
        try {
            await draw(await readCanvas());
            for (const [, layout] of Object.values(ROOM_SETTINGS)) {
                if (!resume || OLD_LAYOUTS.includes(config().get(layout)))
                    await config().update(layout, ROOM_LAYOUT, vscode.ConfigurationTarget.Global);
            }
            if (tint) await enableTint();
        } catch (error) {
            await stop();
            throw error;
        }
        observe();
    }

    async function stop(paused = false) {
        background = false;
        if (!ambient && !following) unobserve();
        current = undefined;
        const previous = context.globalState.get(ROOM_PREVIOUS) ?? {};
        // Restore only themes still showing the house, so a background picked meanwhile stays.
        for (const keys of Object.values(ROOM_SETTINGS)) {
            if (!ours(config().get(keys[0]))) continue;
            const [image, layout] = keys;
            await config().update(image, previous[image], vscode.ConfigurationTarget.Global);
            if (config().get(layout) === ROOM_LAYOUT)
                await config().update(layout, previous[layout], vscode.ConfigurationTarget.Global);
        }
        const tint = context.globalState.get(SHELL_PREVIOUS);
        if (tint && config().get(SHELL_TINT) === true)
            await config().update(SHELL_TINT, tint.value, vscode.ConfigurationTarget.Global);
        await context.globalState.update(SHELL_PREVIOUS, undefined);
        if (file) await fs.rm(file, { force: true });
        file = undefined;
        if (!paused) await context.globalState.update(ROOM_PREVIOUS, undefined);
        await context.globalState.update(ROOM_ON, undefined);
    }

    async function follow(resume = false) {
        await start(resume, true);
        if (!background) return;
        following = true;
        await context.globalState.update(ROOM_FOLLOW, true);
    }

    async function refreshReview() {
        if ((await readCanvas())?.workspaceBackdrop === false) return;
        if (Object.values(ROOM_SETTINGS).some(([image]) => {
            const value = config().get(image);
            return value && !ours(value) && !inherited(value);
        })) return;
        await follow(ownsBackground() && context.globalState.get(ROOM_ON) === true);
    }

    async function stopFollowing() {
        following = false;
        await context.globalState.update(ROOM_FOLLOW, undefined);
        await stop();
    }

    async function setAmbient(enabled) {
        await context.globalState.update(AMBIENT_ON, enabled || undefined);
        ambient = enabled;
        await ambientView.setEnabled(enabled);
        if (enabled) {
            await draw(await readCanvas());
            observe();
        } else if (!background && !following) unobserve();
    }

    const refreshTheme = serial(async (syncRequest) => {
        await refreshShell(syncRequest);
        if (background || ambient) await draw(await readCanvas());
    });

    return {
        get background() { return background; },
        get ambient() { return ambient; },
        get following() { return following; },
        start: serial(start), stop: serial(stop), follow: serial(follow), stopFollowing: serial(stopFollowing),
        refreshReview: serial(refreshReview),
        setAmbient: serial(setAmbient), refreshTheme, observe, dispose: unobserve,
    };
}

function createAmbientView(context) {
    const status = vscode.window.createStatusBarItem('blobby.ambient', vscode.StatusBarAlignment.Right);
    status.name = 'Blobby Tamagotchi';
    status.command = 'blobby.showAmbient';
    let view, picture, current;
    function render() {
        if (!view?.visible || !picture) return;
        const key = `${picture.key}/${picture.scene.minutes}`;
        if (current === key) return;
        current = key;
        const { place, activity, light } = ambientLabels(picture.scene);
        view.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Blobby Tamagotchi</title><style>
body{margin:0;padding:12px;color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family)}
svg{width:100%;height:auto;max-height:calc(100vh - 64px);display:block} p{margin:6px 0}
</style></head><body><p><strong>Blobby · ${place}</strong> · ${light} · ${activity}</p>
<div aria-hidden="true">${picture.render()}</div></body></html>`;
    }
    context.subscriptions.push(status, vscode.window.registerWebviewViewProvider(AMBIENT_VIEW, {
        resolveWebviewView(next) {
            view = next;
            current = undefined;
            const visibility = next.onDidChangeVisibility(render);
            const lifetime = next.onDidDispose(() => {
                visibility.dispose();
                lifetime.dispose();
                if (view === next) view = undefined;
            });
            render();
        },
    }));
    return {
        async setEnabled(enabled) {
            if (!enabled) {
                picture = current = undefined;
                status.hide();
            }
            await vscode.commands.executeCommand('setContext', AMBIENT_ON, enabled);
        },
        paint(result) {
            picture = result;
            const { place, activity, icon } = ambientLabels(result.scene);
            status.text = `$(${icon}) Blobby: ${place}`;
            status.tooltip = `${activity} · Open the ambient panel`;
            status.show();
            render();
        },
    };
}

// The Connections screen's feed and weather choices are asked in VS Code and saved as user settings.
function createPickers({ window = vscode.window, workspace = vscode.workspace, fetcher = fetch } = {}) {
    const config = () => workspace.getConfiguration('blobby');
    const save = (key, value) => config().update(key, value, vscode.ConfigurationTarget?.Global ?? true);
    const https = value => { try { return new URL(value).protocol === 'https:' ? undefined : 'Use an https:// feed URL.'; } catch { return 'Use an https:// feed URL.'; } };
    async function feeds(kind) {
        const key = kind === 'news' ? 'library.feeds' : 'library.learnFeeds';
        const current = config().get(key) ?? (kind === 'news' ? NEWS_FEEDS : LEARN_FEEDS);
        const presets = FEED_PRESETS[kind], add = { label: '$(add) Add a feed URL…', add: true };
        const items = [...presets, ...current.filter(url => !presets.some(preset => preset.url === url)).map(url => ({ label: url, url }))]
            .map(entry => ({ label: entry.label, description: entry.label === entry.url ? undefined : entry.url, url: entry.url,
                picked: current.includes(entry.url) }));
        const chosen = await window.showQuickPick([...items, add], {
            title: blobbyLabel(kind === 'news' ? 'News feeds' : 'Learning feeds'),
            canPickMany: true, placeHolder: 'Choose feeds to follow',
        });
        if (!chosen) return;
        const urls = chosen.filter(entry => entry.url).map(entry => entry.url);
        if (chosen.includes(add)) {
            const url = await window.showInputBox({
                title: blobbyLabel('Add a feed'), prompt: 'RSS or Atom feed URL', placeHolder: 'https://', validateInput: https,
            });
            if (url) urls.push(url.trim());
        }
        await save(key, [...new Set(urls)]);
    }
    async function weather() {
        const current = config().get('patio.weatherLocation') ?? '';
        const title = blobbyLabel('Weather');
        const value = (await window.showInputBox({
            title, prompt: 'Enter a city or postal code. Clear it to turn weather off.',
            value: current, placeHolder: 'Seattle or 98052',
        }))?.trim();
        if (value === undefined || value === current) return;
        if (!value) return save('patio.weatherLocation', '');
        const found = await matchingPlaces(value, fetcher);
        if (!found.length) return window.showWarningMessage(blobbyLabel(`No match for “${value}”. Try a city or postal code.`));
        const choices = found.map(place => ({
            label: place.name, description: [place.region, place.country].filter(Boolean).join(', '),
            detail: place.postcodes.length ? place.postcodes.join(', ') : undefined, place,
        }));
        const place = found.length === 1 ? found[0] : (await window.showQuickPick(choices, {
            title, placeHolder: 'Choose a matching place', matchOnDescription: true,
        }))?.place;
        if (!place) return;
        await save('patio.weatherLocation', placeLabel(place));
    }
    return { news: () => feeds('news'), learn: () => feeds('learn'), weather };
}

function activate(context, options) {
    const review = process.env.BLOBBY_OSS_REVIEW === '1';
    const room = createRoom(context, { ...options, ambientView: createAmbientView(context), review });
    const notes = createGitHubNotes(context, { file: path.join(path.dirname(options?.savePath ?? CANVAS_SAVE), 'github.json') });
    const connectors = createConnectors(context, { dir: path.dirname(options?.savePath ?? CANVAS_SAVE), token: () => notes.token });
    const failed = error => vscode.window.showErrorMessage(blobbyLabel(error.message));
    const showAmbient = async () => {
        await room.setAmbient(true);
        await vscode.commands.executeCommand(`${AMBIENT_VIEW}.focus`);
    };
    const connectNotes = async () => {
        if (await notes.connect()) vscode.window.showInformationMessage?.(blobbyLabel('GitHub connected. Open Tasks to see your issues and pull requests.'));
    };
    const pickers = createPickers();
    const requests = createRequests({ dir: path.dirname(options?.savePath ?? CANVAS_SAVE), handlers: {
        connectGitHub: () => connectNotes().catch(failed),
        chooseRepo: () => vscode.commands.executeCommand('workbench.action.openSettings', '@id:blobby.patio.queries'),
        chooseNews: () => pickers.news().catch(failed),
        chooseLearn: () => pickers.learn().catch(failed),
        chooseWeather: () => pickers.weather().catch(failed),
        // Native sync: the chat backdrop follows the canvas room, in the Agents window tint.
        syncNative: () => room.follow().catch(failed),
        syncTheme: ({ at }) => room.refreshTheme(at).catch(failed),
        settings: () => vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${context.extension?.id ?? 'chryw.blobby-bridge'}`),
    } });
    context.subscriptions.push(room, notes, connectors, requests,
        vscode.commands.registerCommand('blobby.workspace', async () => {
            try {
                const tint = vscode.workspace.getConfiguration(BACKGROUND).inspect(SHELL_TINT)?.defaultValue !== undefined;
                const actions = [
                    room.background || room.following
                        ? { label: 'Restore previous chat background', detail: 'Disconnect the canvas control and restore the previous layout and tint.', run: room.stopFollowing }
                        : { label: 'Show Blobby chat background', detail: tint
                            ? 'Blobby’s current room behind the chat, quietly in your theme colors, lit while agents work, and match the Agents window tint.'
                            : 'Blobby’s current room behind the chat, quietly in your theme colors, lit while agents work.', run: room.follow },
                    { label: 'Open ambient panel', detail: 'See the current room and local agent status in a separate read-only panel.', run: showAmbient },
                ];
                if (room.ambient) actions.push({ label: 'Hide ambient panel', detail: 'Remove the ambient panel and its status bar shortcut.',
                    run: () => room.setAmbient(false) });
                actions.push(notes.linked
                    ? { label: 'Disconnect GitHub tasks', detail: 'Clear your tasks. The corkboard goes back to decoration.', run: () => notes.disconnect() }
                    : { label: 'Connect GitHub tasks', detail: 'Pin your open issues and pull requests from public repositories to the Office corkboard.', run: connectNotes });
                const choice = await vscode.window.showQuickPick(actions, {
                    title: blobbyLabel('Workspace Appearance'), placeHolder: 'Choose a workspace action',
                });
                await choice?.run();
            } catch (error) { failed(error); }
        }),
        vscode.commands.registerCommand('blobby.showAmbient', () => showAmbient().catch(failed)),
    );
    const themeChanged = () => room.refreshTheme().catch(failed);
    const themeEvents = [vscode.window.onDidChangeActiveColorTheme?.(themeChanged),
        vscode.window.onDidChangeWindowState?.(state => { if (state.focused) themeChanged(); }),
        vscode.workspace.onDidChangeConfiguration?.(event => {
            if (['workbench.colorTheme', 'workbench.colorCustomizations', 'workbench.preferredLightColorTheme',
                'workbench.preferredDarkColorTheme', 'workbench.preferredHighContrastLightColorTheme',
                'workbench.preferredHighContrastColorTheme', 'window.autoDetectColorScheme', 'window.autoDetectHighContrast']
                .some(key => event.affectsConfiguration(key))) themeChanged();
        })].filter(Boolean);
    context.subscriptions.push(...themeEvents);
    themeChanged();
    if (review) room.refreshReview().catch(failed);
    else if (context.globalState.get(ROOM_ON)) room.start(true).then(() => {
        if (room.background && room.following) return context.globalState.update(ROOM_FOLLOW, true);
    }).catch(failed);
    else if (room.following) room.observe();
    if (context.globalState.get(AMBIENT_ON)) room.setAmbient(true).catch(failed);
    // The bug bash clipboard reuses the token the notes find, so it waits for their first lookup.
    notes.start().finally(() => connectors.start()).catch(() => undefined);
    requests.start();
}

module.exports = { activate, createRoom, createGitHubNotes, createConnectors, createRequests, createPickers };
