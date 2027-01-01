const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { STATES, roomState, renderRoom } = require('./room.cjs');

test('needs input outranks running, and no signal is rest', () => {
    assert.equal(roomState({ running: 2, needsInput: 1 }), 'waiting');
    assert.equal(roomState({ running: 1, needsInput: 0, errors: 3 }), 'working');
    assert.equal(roomState({}), 'rest');
});

test('rooms are still images without Blobby, scripts, or external references', () => {
    for (const state of STATES) for (const dark of [true, false]) {
        const svg = renderRoom(state, { dark });
        assert.doesNotMatch(svg, /<script|<animate|href=|url\(/);
    }
    assert.notEqual(renderRoom('rest'), renderRoom('working'));
    assert.notEqual(renderRoom('working'), renderRoom('working', { plant: 'plant.lime-in-clay' }));
    assert.throws(() => renderRoom('party'), /Unknown room state/);
});

function loadRoom(t, settings, { answer = 'Show Room', counts = {}, save, supported = true, pick, review = false, windowState, themeKind } = {}) {
    const writes = [], commands = new Map(), executed = [], errors = [], menus = [], titles = [], warnings = [];
    const status = { show() { this.visible = true; }, hide() { this.visible = false; }, dispose() {} };
    const disposable = { dispose() {} };
    let viewProvider;
    const vscode = {
        ConfigurationTarget: { Global: 1 },
        StatusBarAlignment: { Right: 1 },
        commands: {
            registerCommand(name, handler) { commands.set(name, handler); return disposable; },
            async executeCommand(...args) { executed.push(args); },
        },
        workspace: { getConfiguration: section => ({
            get: key => settings[`${section}.${key}`],
            inspect: key => ({ globalValue: settings[`${section}.${key}`], defaultValue: supported ? '' : undefined }),
            update: async (key, value) => {
                writes.push(key);
                if (value === undefined) delete settings[`${section}.${key}`];
                else settings[`${section}.${key}`] = value;
            },
        }) },
        window: {
            state: windowState,
            activeColorTheme: { kind: themeKind },
            async showQuickPick(items, options) {
                menus.push(items);
                titles.push(options.title);
                return items.find(item => item.label === pick?.());
            },
            showWarningMessage: async message => { warnings.push(message); return answer; },
            showErrorMessage: message => errors.push(message),
            createOutputChannel: () => disposable,
            createStatusBarItem: () => status,
            registerWebviewViewProvider(_id, provider) { viewProvider = provider; return disposable; },
        },
    };
    const load = Module._load;
    Module._load = function (request, ...rest) {
        if (request === 'vscode') return vscode;
        if (request === './sources.cjs') return { readLocal: async () => counts.value, testSearches: load.call(this, request, ...rest).testSearches };
        return load.call(this, request, ...rest);
    };
    try {
        delete require.cache[require.resolve('./extension.cjs')];
        const { activate, createRoom } = require('./extension.cjs');
        const root = path.join(__dirname, `.blobby-room-test-${randomUUID()}`);
        const dir = path.join(root, 'User', 'globalStorage', 'blobby');
        const savePath = path.join(root, 'canvas', 'local-pet.json');
        if (save) {
            fs.mkdirSync(path.dirname(savePath), { recursive: true });
            fs.writeFileSync(savePath, JSON.stringify(save));
        }
        const state = new Map();
        const context = {
            subscriptions: [],
            globalStorageUri: { fsPath: dir },
            globalState: { get: key => state.get(key), update: async (key, value) => void state.set(key, value) },
        };
        const room = createRoom(context, { savePath, review });
        t.after(() => {
            room.dispose();
            context.subscriptions.forEach(subscription => subscription.dispose());
            fs.rmSync(root, { recursive: true, force: true });
        });
        return { room, writes, dir, savePath, state, status, commands, executed, errors, menus, titles, warnings,
            activate() {
                activate(context, { savePath });
                return viewProvider;
            },
        };
    } finally {
        Module._load = load;
    }
}

test('house replaces a custom background only after confirmation and restores it on stop', async t => {
    const settings = {
        'chat.agentSessions.preferredDarkBackgroundImage': 'C:\\me\\cat.gif',
        'chat.agentSessions.preferredDarkBackgroundImageLayout': 'center',
    };
    const declined = loadRoom(t, { ...settings }, { answer: null });
    await declined.room.start(false);
    assert.match(declined.warnings[0], /^Blobby Tamagotchi: .*chat background/);
    assert.deepEqual(declined.writes, []);

    const counts = { value: { running: 1 } };
    const { room, writes, dir } = loadRoom(t, settings, { counts });
    await room.start(false);
    const shown = settings['chat.agentSessions.preferredDarkBackgroundImage'];
    assert.equal(path.dirname(shown), dir);
    assert.match(path.basename(shown), /^blobby-room-[0-9a-f]{12}\.svg$/);
    assert.equal(settings['chat.agentSessions.preferredLightBackgroundImage'], shown);
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImageLayout'], 'bottom');
    assert.match(fs.readFileSync(shown, 'utf8'), /^<svg[^>]*width="2048" height="640"/);
    // The agent signal arrives after the first picture and gets a new file name, since VS Code doesn't watch files.
    for (let i = 0; i < 20 && (settings['chat.agentSessions.preferredDarkBackgroundImage'] === shown || fs.existsSync(shown)); i++)
        await new Promise(resolve => setTimeout(resolve, 10));
    const working = settings['chat.agentSessions.preferredDarkBackgroundImage'];
    assert.notEqual(working, shown);
    assert.ok(!fs.existsSync(shown));
    await room.stop();
    room.dispose();
    assert.ok(!fs.existsSync(working));
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImage'], 'C:\\me\\cat.gif');
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImageLayout'], 'center');
    assert.equal(settings['chat.agentSessions.preferredLightBackgroundImage'], undefined);
    assert.ok(writes.length);
});

test('the backdrop shows the room Blobby is in: the canvas\u2019s own picture of it, else the Bridge\u2019s', async t => {
    const pet = { ...require('./pet.cjs').newPet() };
    const save = place => ({ pet, overrides: [false, false, false, false], readNotes: [], place });
    const base64 = file => fs.readFileSync(file).toString('base64');
    // A picture the canvas shared, as far as the header goes: a PNG of the backdrop's size.
    const shared = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(shared);
    shared.write('IHDR', 12, 'latin1');
    shared.writeUInt32BE(2048, 16);
    shared.writeUInt32BE(640, 20);
    for (const place of ['nook', 'office']) {
        const settings = {};
        const { room, savePath } = loadRoom(t, settings, { save: save(place) });
        const cached = path.join(path.dirname(savePath), `backdrop-${place}.png`);
        fs.writeFileSync(cached, shared);
        if (place === 'office') fs.utimesSync(cached, 1, 1);
        await room.start(false);
        const svg = fs.readFileSync(settings['chat.agentSessions.preferredDarkBackgroundImage'], 'utf8');
        const [, href] = svg.match(/<image href="data:image\/png;base64,([^"]+)"/);
        if (place === 'nook') assert.equal(href, shared.toString('base64'), 'the canvas\u2019s picture wins');
        else assert.ok([base64(path.join(__dirname, 'backdrop', 'office.png')), base64(path.join(__dirname, 'backdrop', 'office-night.png'))]
            .includes(href), 'a stale canvas export is replaced by the current bundled art');
        await room.stop();
        room.dispose();
    }
    for (const place of ['office', 'nook', 'lounge', 'greenhouse'])
        for (const name of [place, `${place}-night`])
            assert.equal(fs.readFileSync(path.join(__dirname, 'backdrop', `${name}.png`)).readUInt32BE(16), 2048, `${name}.png ships with the Bridge`);
});

test('a session signal that arrives after stop does not redraw the room', async t => {
    let arrive;
    const settings = {};
    const { room } = loadRoom(t, settings, { counts: { value: new Promise(resolve => { arrive = resolve; }) } });
    await room.start(false);
    await room.stop();
    arrive({ running: 1 });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(settings, {});
});

test('room steps aside, keeping a background picked while it runs', async t => {
    const settings = {};
    const { room } = loadRoom(t, settings);
    await room.start(false);
    settings['chat.agentSessions.preferredLightBackgroundImage'] = '/me/beach.png';
    settings['chat.agentSessions.preferredDarkBackgroundImageLayout'] = 'center';
    await room.stop();
    room.dispose();
    assert.equal(settings['chat.agentSessions.preferredLightBackgroundImage'], '/me/beach.png');
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImage'], undefined);
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImageLayout'], 'center');
});

test('upgrading an older banner, stretched picture or tiled wallpaper shows the scene without losing the previous layout', async t => {
    const settings = {};
    const { room, dir, state } = loadRoom(t, settings);
    fs.mkdirSync(dir, { recursive: true });
    const banner = path.join(dir, 'blobby-room-000000000000.svg');
    fs.writeFileSync(banner, '<svg width="900" height="332"/>');
    state.set('blobby.room.previous', { preferredDarkBackgroundImageLayout: 'center' });
    for (const [scheme, layout] of [['Dark', 'bottom-right'], ['Light', 'repeat']]) {
        settings[`chat.agentSessions.preferred${scheme}BackgroundImage`] = banner;
        settings[`chat.agentSessions.preferred${scheme}BackgroundImageLayout`] = layout;
    }
    await room.start(true);
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImageLayout'], 'bottom');
    assert.equal(settings['chat.agentSessions.preferredLightBackgroundImageLayout'], 'bottom');
    assert.notEqual(settings['chat.agentSessions.preferredDarkBackgroundImage'], banner);
    assert.ok(!fs.existsSync(banner));
    await room.stop();
    assert.equal(settings['chat.agentSessions.preferredDarkBackgroundImageLayout'], 'center');
});

test('OSS review replaces inherited Blobby wallpaper but leaves personal backgrounds alone', async t => {
    const image = 'chat.agentSessions.preferredDarkBackgroundImage';
    const layout = `${image}Layout`;
    const inherited = path.join(__dirname, 'old-profile', 'globalStorage', 'chryw.blobby-bridge', 'blobby-room-000000000000.svg');
    const settings = { [image]: inherited, [layout]: 'repeat' };
    const { room, dir } = loadRoom(t, settings, { review: true, answer: null });
    await room.refreshReview();
    assert.equal(path.dirname(settings[image]), dir);
    assert.equal(settings[layout], 'bottom');
    await room.stopFollowing();
    assert.equal(settings[image], inherited);
    assert.equal(settings[layout], 'repeat');

    const personal = { [image]: path.join(__dirname, 'my-background.svg'), [layout]: 'repeat' };
    const review = loadRoom(t, personal, { review: true });
    await review.room.refreshReview();
    assert.deepEqual(review.writes, []);
});

test('focusing an OSS window reclaims the canvas theme; background windows do not overwrite it', async t => {
    const windowState = { focused: true };
    const { room, savePath } = loadRoom(t, {}, { windowState, themeKind: 1 });
    const file = path.join(path.dirname(savePath), 'shell.json');
    await room.refreshTheme();
    const light = fs.readFileSync(file, 'utf8');
    assert.equal(JSON.parse(light).kind, 'light');
    assert.equal(JSON.parse(light).nativeProfile, path.dirname(path.dirname(savePath)));

    const otherWindow = JSON.stringify({ kind: 'dark', base: '#191a1b', fg: '#bfbfbf', accent: '#f2c084' });
    fs.writeFileSync(file, otherWindow);
    windowState.focused = false;
    await room.refreshTheme();
    assert.equal(fs.readFileSync(file, 'utf8'), otherWindow);

    await room.refreshTheme(1000);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ...JSON.parse(light), syncedAt: 1000 });
    fs.writeFileSync(file, otherWindow);
    windowState.focused = true;
    await room.refreshTheme();
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ...JSON.parse(light), syncedAt: 1000 });
});

test('the canvas switch resumes over the restored wallpaper but preserves a new choice', async t => {
    const image = 'chat.agentSessions.preferredDarkBackgroundImage';
    const original = '/me/original.png';
    const settings = { [image]: original };
    const save = { pet: require('./pet.cjs').newPet() };
    const { room, savePath, state } = loadRoom(t, settings, { save });
    const set = enabled => fs.writeFileSync(savePath, JSON.stringify({ ...save, workspaceBackdrop: enabled }));
    const waitFor = async predicate => {
        for (let i = 0; i < 50 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 10));
        assert.ok(predicate());
    };
    await room.follow();
    assert.notEqual(settings[image], original);
    set(false);
    await waitFor(() => settings[image] === original && !room.background);
    set(true);
    await waitFor(() => settings[image] !== original && room.background);
    set(false);
    await waitFor(() => settings[image] === original && !state.get('blobby.room.on'));
    settings[image] = '/me/forest.png';
    set(true);
    await waitFor(() => !state.get('blobby.room.followCanvas') && !room.background);
    assert.equal(settings[image], '/me/forest.png');
});

test('the opt-in Ambient panel and shell status work without chat backgrounds', async t => {
    const save = { pet: require('./pet.cjs').newPet(), place: 'office' };
    let choice = 'Show Blobby chat background';
    const { activate, commands, errors, executed, savePath, state, status, writes, menus, titles } = loadRoom(
        t, {}, { supported: false, save, counts: { value: { needsInput: 1 } }, pick: () => choice },
    );
    const provider = activate();
    assert.equal(status.visible, undefined);
    await commands.get('blobby.workspace')();
    assert.equal(titles[0], 'Blobby Tamagotchi: Workspace Appearance');
    assert.match(errors[0], /^Blobby Tamagotchi: .*does not provide chat backgrounds/);
    assert.ok(menus[0].every(item => item.detail));
    assert.ok(!menus[0].some(item => item.label === 'Hide ambient panel'));

    choice = 'Open ambient panel';
    await commands.get('blobby.workspace')();
    assert.deepEqual(executed, [['setContext', 'blobby.ambient.on', true], ['blobby.ambientView.focus']]);
    const view = { visible: true, webview: {}, onDidChangeVisibility: () => ({ dispose() {} }),
        onDidDispose: () => ({ dispose() {} }) };
    provider.resolveWebviewView(view);
    assert.match(view.webview.html, /<title>Blobby Tamagotchi<\/title>[\s\S]*Blobby · Office[\s\S]*<svg/);
    assert.doesNotMatch(view.webview.html, /<script|class="visit"/);
    assert.equal(status.visible, true);
    assert.match(status.text, /Blobby: /);
    fs.writeFileSync(savePath, JSON.stringify({ ...save, place: 'greenhouse' }));
    const visit = /Patio<\/strong> · Lights on · Session needs input/;
    for (let i = 0; i < 40 && !visit.test(view.webview.html); i++)
        await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(visit.test(view.webview.html), 'the panel reflects the new room and agent signal');
    assert.doesNotMatch(view.webview.html, /class="visit"|<image/);
    assert.match(status.text, /Blobby: Patio/);
    assert.deepEqual(writes, []);

    choice = 'Hide ambient panel';
    await commands.get('blobby.workspace')();
    assert.equal(status.visible, false);
    assert.equal(state.get('blobby.ambient.on'), undefined);
    assert.deepEqual(executed.at(-1), ['setContext', 'blobby.ambient.on', false]);
});

test('Agents shell tint is separately opted into and restores the previous setting', async t => {
    const tint = 'chat.agentSessions.backgroundImageTint';
    const settings = { [tint]: false };
    const { room } = loadRoom(t, settings);
    await room.start(false);
    assert.equal(settings[tint], false);
    await room.start(false, true);
    assert.equal(settings[tint], true);
    await room.stop();
    assert.deepEqual(settings, { [tint]: false });

    delete settings[tint];
    await room.start(false, true);
    settings[tint] = false; // manually switched off after opting in
    await room.stop();
    assert.deepEqual(settings, { [tint]: false });
});

test('GitHub sticky notes follow the signed-in account silently, and Disconnect clears them', async t => {
    const load = Module._load;
    Module._load = function (request, ...rest) { return request === 'vscode' ? {} : load.call(this, request, ...rest); };
    let createGitHubNotes;
    try {
        delete require.cache[require.resolve('./extension.cjs')];
        ({ createGitHubNotes } = require('./extension.cjs'));
    } finally {
        Module._load = load;
    }
    const root = path.join(__dirname, `.blobby-notes-test-${randomUUID()}`), file = path.join(root, 'github.json');
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const state = new Map(), asked = [];
    let session;
    const context = { subscriptions: [], globalState: { get: key => state.get(key), update: async (key, value) => void state.set(key, value) } };
    const auth = { getSession: async (_id, scopes, options) => {
        asked.push(options);
        if (options.createIfNone) session = { accessToken: 'signed-in' };
        return session;
    } };
    const notes = createGitHubNotes(context, { file, auth, read: async token => ({ connected: true, login: 'octo', token: token === 'signed-in' }) });
    assert.equal(await notes.refresh(), false);
    assert.ok(asked.every(options => !options.createIfNone), 'never prompts on its own');
    await new Promise(resolve => setImmediate(resolve));
    const requests = () => asked.filter(options => !options.silent);
    assert.deepEqual(requests(), [{}], 'asks once for account access through the Accounts menu');
    assert.equal(notes.token, undefined);
    assert.ok(!fs.existsSync(file), 'signed out leaves the corkboard as art');
    await notes.refresh();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests().length, 1, 'once per activation');
    session = { accessToken: 'signed-in' };
    assert.equal(await notes.refresh(), true);
    assert.equal(notes.token, 'signed-in');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { connected: true, login: 'octo', token: true });
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0, 'only the user can read the notes');
    await notes.disconnect();
    assert.ok(!fs.existsSync(file));
    assert.equal(await notes.refresh(), false, 'stays disconnected while signed in');
    session = undefined;
    assert.equal(await notes.connect(), true, 'Connect asks to sign in');
    assert.ok(asked.at(-1).createIfNone);
    assert.ok(fs.existsSync(file));
});

function loadExtension() {
    const load = Module._load;
    Module._load = function (request, ...rest) { return request === 'vscode' ? {} : load.call(this, request, ...rest); };
    try {
        delete require.cache[require.resolve('./extension.cjs')];
        return require('./extension.cjs');
    } finally {
        Module._load = load;
    }
}

test('the Accounts menu request never throws, and accepting it fills the notes', async t => {
    const { createGitHubNotes } = loadExtension();
    const root = path.join(__dirname, `.blobby-notes-test-${randomUUID()}`), file = path.join(root, 'github.json');
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const context = { subscriptions: [], globalState: { get: () => undefined, update: async () => undefined } };
    let granted = false;
    const failing = createGitHubNotes(context, { file, auth: { getSession: async (_id, _scopes, options) => {
        if (!options.silent) throw new Error('no provider');
    } }, read: async () => ({}) });
    assert.equal(await failing.refresh(), false);
    const auth = { getSession: async (_id, _scopes, options) => {
        if (!options.silent) granted = true;
        return granted ? { accessToken: 'granted' } : undefined;
    } };
    const notes = createGitHubNotes(context, { file, auth, read: async token => ({ token }) });
    assert.equal(await notes.refresh(), false);
    for (let i = 0; i < 20 && !fs.existsSync(file); i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { token: 'granted' });
    assert.equal(notes.token, 'granted');
});

test('connectors write news, learning, bug bash and weather files, follow settings, and keep the last file when a read fails', async t => {
    const { createConnectors } = loadExtension();
    const dir = path.join(__dirname, `.blobby-connectors-test-${randomUUID()}`);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const settings = { 'patio.weatherLocation': '98052', 'patio.temperatureUnit': 'fahrenheit' };
    let listener, failing = false;
    const workspace = {
        getConfiguration: section => ({ get: key => section === 'blobby' ? settings[key] : undefined }),
        onDidChangeConfiguration: fn => { listener = fn; return { dispose() { listener = undefined; } }; },
    };
    const calls = [];
    const fail = () => { if (failing) throw new Error('offline'); };
    const readers = {
        readNews: async (urls, _fetcher, now) => { calls.push(['news', urls]); fail(); return { fetched: now, items: [] }; },
        readBugBash: async (repo, queries, token, _fetcher, now) => { calls.push(['bugbash', repo, queries.length, token]); fail();
            return { fetched: now, repo, groups: [] }; },
        readWeather: async (lat, lon, _fetcher, now, unit) => { calls.push(['weather', lat, lon, unit]); fail();
            return { fetched: now, tempC: 1, code: 0, day: true, unit }; },
        resolvePlace: async location => { calls.push(['place', location]); return { lat: 47.67, lon: -122.12, label: 'Redmond, Washington, US' }; },
    };
    const connectors = createConnectors({}, { dir, workspace, readers, token: () => 'tkn', now: () => 9 });
    t.after(() => connectors.dispose());
    await connectors.start();
    const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    assert.deepEqual(calls, [['news', ['https://code.visualstudio.com/feed.xml']],
        ['news', ['https://www.youtube.com/feeds/videos.xml?channel_id=UCs5Y5_7XK8HLDX0SLNwkd3w']], ['bugbash', 'microsoft/vscode', 3, 'tkn'],
        ['place', '98052'], ['weather', 47.67, -122.12, 'fahrenheit']]);
    assert.deepEqual(read('news.json'), { fetched: 9, items: [] });
    assert.deepEqual(read('learn.json'), { fetched: 9, items: [] });
    assert.deepEqual(read('bugbash.json'), { fetched: 9, repo: 'microsoft/vscode', groups: [] });
    assert.deepEqual(read('weather.json'), { fetched: 9, tempC: 1, code: 0, day: true, unit: 'fahrenheit', place: 'Redmond, Washington, US' });
    assert.deepEqual(read('connections.json'), { repo: 'microsoft/vscode', tests: 3, weather: '98052', news: 1, learn: 1 });
    await connectors.weather();
    assert.equal(calls.filter(([kind]) => kind === 'place').length, 1, 'a place is looked up once, not on every refresh');
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'news.json')).mode & 0o077, 0);

    failing = true;
    await assert.rejects(connectors.news(), /offline/);
    assert.deepEqual(read('news.json'), { fetched: 9, items: [] }, 'a failed read keeps the last news');

    failing = false;
    settings['patio.weatherLocation'] = '';
    settings['library.feeds'] = [];
    settings['library.learnFeeds'] = [];
    const changes = ['blobby.patio.weatherLocation', 'blobby.library.feeds', 'blobby.library.learnFeeds'];
    listener({ affectsConfiguration: section => changes.some(name => name.startsWith(section)) });
    await connectors.weather();
    assert.ok(!fs.existsSync(path.join(dir, 'weather.json')), 'weather off removes the file');
    await connectors.learn();
    assert.ok(!fs.existsSync(path.join(dir, 'news.json')), 'no feeds clears the shelf');
    assert.ok(!fs.existsSync(path.join(dir, 'learn.json')), 'each shelf follows its own setting');
    assert.deepEqual(read('connections.json'), { repo: 'microsoft/vscode', tests: 3, weather: '', news: 0, learn: 0 });
    assert.ok(fs.existsSync(path.join(dir, 'bugbash.json')));
    connectors.dispose();
    assert.equal(listener, undefined);
});

test('Connections pickers save selected feeds and only prompt for weather disambiguation when needed', async () => {
    const { createPickers } = loadExtension();
    const settings = { 'library.feeds': ['https://code.visualstudio.com/feed.xml', 'https://mine.example/feed'] }, saved = {};
    const workspace = { getConfiguration: () => ({ get: key => saved[key] ?? settings[key], update: async (key, value) => { saved[key] = value; } }) };
    const answers = [];
    const window = {
        showQuickPick: async (items, options) => { answers.push(['pick', options.title, items.map(item => [item.label, item.picked ?? false])]);
            return window.pick(items); },
        showInputBox: async options => { answers.push(['input', options.title]); return window.input(options); },
        showWarningMessage: async message => { answers.push(['warning', message]); },
    };
    const springfields = [{ name: 'Springfield', admin1: 'Illinois', country: 'United States', country_code: 'US', latitude: 39.8, longitude: -89.64, postcodes: ['62701'] },
        { name: 'Springfield', admin1: 'Missouri', country: 'United States', country_code: 'US', latitude: 37.22, longitude: -93.3 }];
    const fetcher = async url => Response.json({ results: new URL(url).searchParams.get('name') === 'Nowhere' ? [] : springfields });
    const pickers = createPickers({ window, workspace, fetcher });

    // Feeds: suggestions plus your own, each ticked when it is in use; ticking another and adding a URL saves them all.
    window.pick = items => [items[0], items[1], items.at(-1)];
    window.input = options => options.validateInput('http://nope') && 'https://new.example/feed';
    await pickers.news();
    assert.equal(answers[0][1], 'Blobby Tamagotchi: News feeds');
    assert.deepEqual(answers[0][2].slice(0, 2), [['VS Code blog and release notes', true], ['GitHub Changelog', false]]);
    assert.ok(answers[0][2].some(([label, picked]) => label === 'https://mine.example/feed' && picked), 'your own feeds stay listed');
    assert.deepEqual(answers[1], ['input', 'Blobby Tamagotchi: Add a feed']);
    assert.deepEqual(saved['library.feeds'], ['https://code.visualstudio.com/feed.xml', 'https://github.blog/changelog/feed/', 'https://new.example/feed']);
    window.pick = () => undefined;
    await pickers.learn();
    assert.equal(answers.at(-1)[1], 'Blobby Tamagotchi: Learning feeds');

    let asked = answers.length;
    window.input = () => 'Springfield, Illinois';
    await pickers.weather();
    assert.deepEqual(answers.slice(asked), [['input', 'Blobby Tamagotchi: Weather']]);
    assert.equal(saved['patio.weatherLocation'], 'Springfield, Illinois, US');
    asked = answers.length;
    window.input = () => 'Springfield';
    window.pick = items => items.find(item => item.description === 'Missouri, United States');
    await pickers.weather();
    assert.deepEqual(answers.slice(asked).map(([kind, title]) => [kind, title]),
        [['input', 'Blobby Tamagotchi: Weather'], ['pick', 'Blobby Tamagotchi: Weather']]);
    assert.equal(saved['patio.weatherLocation'], 'Springfield, Missouri, US');
    assert.equal(saved['patio.temperatureUnit'], undefined);
    window.input = () => 'Nowhere';
    await pickers.weather();
    assert.match(answers.at(-1)[1], /^Blobby Tamagotchi: No match for .*Nowhere/);
    assert.equal(saved['patio.weatherLocation'], 'Springfield, Missouri, US', 'an unknown place keeps the current one');
    asked = answers.length;
    window.input = () => '';
    await pickers.weather();
    assert.equal(saved['patio.weatherLocation'], '');
    assert.equal(answers.length, asked + 1);
});

test('a canvas request runs once in one Bridge, and stale or unknown requests are dropped', async t => {
    const { createRequests } = loadExtension();
    const dir = path.join(__dirname, `.blobby-requests-test-${randomUUID()}`), file = path.join(dir, 'requests.json');
    fs.mkdirSync(dir);
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const ran = [], handlers = { connectGitHub: async () => ran.push('github') }, now = () => 1000000;
    const [first, second] = [createRequests({ dir, handlers, now }), createRequests({ dir, handlers, now })];
    fs.writeFileSync(file, JSON.stringify({ ask: 'connectGitHub', at: 999000 }));
    await Promise.all([first.take(), second.take()]);
    assert.deepEqual(ran, ['github'], 'two windows racing for one request run it once');
    for (const request of [{ ask: 'connectGitHub', at: 1000000 - 180000 }, { ask: 'runAnything', at: 999000 }, 'not json']) {
        fs.writeFileSync(file, typeof request === 'string' ? request : JSON.stringify(request));
        await first.take();
        assert.equal(fs.existsSync(file), false, 'the request file is consumed');
    }
    assert.deepEqual(ran, ['github']);
    assert.deepEqual(fs.readdirSync(dir), [], 'claimed copies are cleaned up');
});
