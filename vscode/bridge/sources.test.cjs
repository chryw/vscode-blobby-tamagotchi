const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { WebSocketServer } = require('ws');
const { readGitHub, readGitHubNotes, readLocal, tallyLocal, parseFeed, readNews, readBugBash, readWeather, findPlaces, placeLabel, resolvePlace } = require('./sources.cjs');

test('the tally counts waiting, running, failed and unread finished sessions, and the longest wait', () => {
    const now = Date.parse('2026-01-01T12:00:00Z'), ago = m => new Date(now - m * 60000).toISOString();
    const sessions = [[8], [24, ago(12)], [24, ago(3)], [2 | 32], [8 | 64], [1], [1 | 32], [undefined]]
        .map(([status, modifiedAt]) => ({ status, modifiedAt, title: 'never read' }));
    assert.deepEqual(tallyLocal(sessions, now), { running: 1, needsInput: 2, errors: 1, ready: 1, waitMinutes: 12 });
});

test('preview distinguishes unavailable GitHub tasks from zero and excludes pull requests from issues', async () => {
    const sha = 'a'.repeat(40);
    const fixtures = new Map([
        ['/repos/example/public', { visibility: 'public' }],
        ['/user', { login: 'reader', id: 1 }],
        ['/repos/example/public/issues', [{}, { pull_request: {} }]],
        ['/repos/example/public/pulls', [{ user: { id: 2 } }, { user: { id: 1 }, head: { sha } }]],
        [`/repos/example/public/commits/${sha}/check-runs`, { check_runs: [
            { status: 'completed', conclusion: 'failure' },
            { status: 'in_progress' },
        ] }],
    ]);
    const fetcher = async url => {
        const body = fixtures.get(new URL(url).pathname);
        return body ? Response.json(body) : new Response(null, { status: 403 });
    };
    assert.deepEqual(await readGitHub('example/public', 'test-token', fetcher),
        { issues: 1, pullRequests: 1, ci: { red: 1, pending: 0, noChecks: 0 }, cloudTasks: null });
});

test('private repositories are rejected before requesting work data', async () => {
    const seen = [];
    const fetcher = async url => {
        seen.push(new URL(url).pathname);
        return Response.json({ visibility: 'private' });
    };
    await assert.rejects(readGitHub('example/private', 'test-token', fetcher), /Only public/);
    assert.deepEqual(seen, ['/repos/example/private']);
});

test('local discovery negotiates over the socket and returns counts, not work details', async t => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'blobby-'));
    const endpoint = process.platform === 'win32' ?
        `\\\\.\\pipe\\blobby-test-${crypto.randomUUID()}` : path.join(root, 'ahp.sock');
    const token = 'fixture-token-only';
    const key = resource => crypto.createHash('sha256').update(resource).digest('hex').slice(0, 16);
    const listener = http.createServer();
    const server = new WebSocketServer({ server: listener });
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        if (listener.listening) await new Promise(resolve => listener.close(resolve));
        await fs.rm(root, { force: true, recursive: true });
    });
    await new Promise((resolve, reject) => {
        listener.once('error', reject);
        listener.listen(endpoint, resolve);
    });
    const dir = path.join(root, 'agent-host', 'local-endpoint', 'entries');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${'1'.repeat(64)}.json`), JSON.stringify({
        schemaVersion: 2, pid: process.pid, connectionToken: token,
        endpoint: { type: 'socket', path: endpoint },
    }), { mode: 0o600 });
    server.on('connection', (ws, request) => {
        assert.equal(new URL(request.url, 'http://localhost').searchParams.get('tkn'), token);
        ws.on('message', data => {
            const { id, method, params } = JSON.parse(data);
            assert.equal(params.channel, 'ahp-root://');
            assert.equal(method, id === 1 ? 'initialize' : 'listSessions');
            const result = id === 1 ? { protocolVersion: '1.1.0' } : {
                items: [{ resource: 'ahp-session:/mock', status: 24, title: 'Not part of the output' },
                    { resource: 'ahp-session:/done', status: 1 | 32 | 64, modifiedAt: '2026-01-01T00:00:00.000Z' }],
            };
            ws.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
        });
    });
    assert.deepEqual(await readLocal(root), { connectedHosts: 1, unavailableHosts: 0,
        running: 0, needsInput: 1, errors: 0, ready: 0, waitMinutes: 0, sessions: [
            { key: key('ahp-session:/done'), status: 97, modifiedAt: Date.parse('2026-01-01T00:00:00.000Z') },
            { key: key('ahp-session:/mock'), status: 24, modifiedAt: 0 },
        ] });
});

test('sticky notes read the account\'s open public issues and PRs and keep only a title, number and link', async () => {
    const queries = [];
    const fetcher = async url => {
        const { pathname, searchParams } = new URL(url);
        if (pathname === '/user') return { ok: true, json: async () => ({ login: 'octo', id: 1 }) };
        queries.push(searchParams.get('q'));
        const pr = searchParams.get('q').includes('is:pr');
        return { ok: true, json: async () => ({ items: [
            { title: pr ? 'Tidy the docs' : 'Crash on start', number: 7, html_url: `https://github.com/o/r/${pr ? 'pull' : 'issues'}/7`,
                body: 'never kept', user: { login: 'octo' }, draft: pr },
            { title: 'no link', number: 8 },
        ] }) };
    };
    const notes = await readGitHubNotes('token', fetcher, 123);
    assert.deepEqual(notes, { connected: true, login: 'octo', fetched: 123,
        issues: [{ title: 'Crash on start', number: 7, url: 'https://github.com/o/r/issues/7' }],
        pulls: [{ title: 'Tidy the docs', number: 7, url: 'https://github.com/o/r/pull/7', draft: true }],
        reviews: [{ title: 'Tidy the docs', number: 7, url: 'https://github.com/o/r/pull/7', draft: true }],
        done: { merged: [], closed: [], reviewed: [] } });
    assert.ok(queries.every(q => q.includes('is:public') && q.includes('archived:false')), 'public repositories only');
    assert.ok(queries.filter(q => !/merged:|closed:|updated:/.test(q)).every(q => q.includes('is:open')), 'open work');
    assert.ok(queries.some(q => q.includes('assignee:octo')) && queries.some(q => q.includes('author:octo')));
    await assert.rejects(readGitHubNotes('token', async () => ({ ok: false, status: 401 })), /HTTP 401/);
});

test('sticky notes add review requests and the last week\'s finished work, and a failed search leaves an empty list', async () => {
    const now = Date.parse('2026-03-10T12:00:00Z'), seen = [];
    const item = (n, extra) => ({ title: `Item ${n}`, number: n, html_url: `https://github.com/o/r/pull/${n}`, body: 'never kept', ...extra });
    const fetcher = async url => {
        const { pathname, searchParams } = new URL(url);
        if (pathname === '/user') return Response.json({ login: 'octo' });
        const q = searchParams.get('q');
        seen.push([q, searchParams.get('per_page')]);
        if (q.includes('review-requested:octo')) return Response.json({ items: [item(1)] });
        if (q.includes('is:merged')) return Response.json({ items: [
            item(2, { pull_request: { merged_at: '2026-03-09T10:00:00Z' }, closed_at: '2026-03-09T11:00:00Z' }),
            item(3, { pull_request: {}, closed_at: '2026-03-08T10:00:00Z' }),
            item(4, { pull_request: {} }),
        ] });
        if (q.includes('reason:completed')) return new Response(null, { status: 422 });
        if (q.includes('reviewed-by:octo')) return Response.json({ items: [item(5, { updated_at: '2026-03-07T00:00:00Z' })] });
        return Response.json({ items: [] });
    };
    const notes = await readGitHubNotes('token', fetcher, now);
    assert.deepEqual(notes.reviews, [{ title: 'Item 1', number: 1, url: 'https://github.com/o/r/pull/1' }]);
    assert.deepEqual(notes.done, {
        merged: [{ url: 'https://github.com/o/r/pull/2', title: 'Item 2', at: Date.parse('2026-03-09T10:00:00Z') },
            { url: 'https://github.com/o/r/pull/3', title: 'Item 3', at: Date.parse('2026-03-08T10:00:00Z') }],
        closed: [],
        reviewed: [{ url: 'https://github.com/o/r/pull/5', title: 'Item 5', at: Date.parse('2026-03-07T00:00:00Z') }],
    });
    const query = part => seen.find(([q]) => q.includes(part));
    assert.match(query('review-requested:octo')[0], /is:pr review-requested:octo is:open/);
    assert.equal(query('review-requested:octo')[1], '8');
    assert.match(query('is:merged')[0], /author:octo is:merged merged:>=2026-03-03/);
    assert.match(query('reason:completed')[0], /is:issue assignee:octo is:closed reason:completed closed:>=2026-03-03/);
    assert.match(query('reviewed-by:octo')[0], /-author:octo updated:>=2026-03-03/);
    assert.equal(query('is:merged')[1], '20');
});

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title><![CDATA[Example Blog | News]]></title>
<link>https://example.com/</link>
<item><title>Tom &amp; Jerry &#8217;s <b>update</b></title><link>https://example.com/a</link><pubDate>Tue, 03 Mar 2026 10:00:00 GMT</pubDate></item>
<item><title><![CDATA[Raw <em>CDATA</em> & more]]></title><link>/relative</link></item>
<item><title>Plain http</title><link>http://example.com/insecure</link><pubDate>Wed, 04 Mar 2026 10:00:00 GMT</pubDate></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Visual Studio Code - Code Editing. Redefined.</title>
<link href="https://code.visualstudio.com/feed.xml" rel="self"/>
<entry><title>Visual Studio Code 1.150</title><link href="https://code.visualstudio.com/updates/v1_150"/>
<link rel="related" href="https://code.visualstudio.com/x.webp"/><updated>2026-03-05T17:00:00.000Z</updated>
<content type="html">&lt;title&gt;ignored&lt;/title&gt;</content></entry>
<entry><title type="html">A &lt;i&gt;blog&lt;/i&gt; post</title><link rel="alternate" href="https://code.visualstudio.com/blogs/post"/>
<published>2026-03-01T00:00:00Z</published><updated>2026-03-06T00:00:00Z</updated></entry></feed>`;

test('the feed reader takes title, https link, date and kind from RSS and Atom', () => {
    assert.deepEqual(parseFeed(RSS, 'https://example.com/feed'), { title: 'Example Blog | News', items: [
        { title: 'Tom & Jerry ’s update', url: 'https://example.com/a', published: Date.parse('2026-03-03T10:00:00Z'), kind: 'article' },
        { title: 'Raw CDATA & more', url: 'https://example.com/relative', published: 0, kind: 'article' },
    ] });
    assert.deepEqual(parseFeed(ATOM, 'https://code.visualstudio.com/feed.xml').items, [
        { title: 'Visual Studio Code 1.150', url: 'https://code.visualstudio.com/updates/v1_150', published: Date.parse('2026-03-05T17:00:00Z'), kind: 'release' },
        { title: 'A blog post', url: 'https://code.visualstudio.com/blogs/post', published: Date.parse('2026-03-01T00:00:00Z'), kind: 'article' },
    ]);
    const video = '<feed><title>VS Code</title><entry><title>Tips</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc"/><yt:videoId>abc</yt:videoId></entry></feed>';
    assert.equal(parseFeed(video, 'https://www.youtube.com/feeds/videos.xml').items[0].kind, 'video');
});

test('news merges feeds newest first with a short source name, skips a failed feed and fails when all do', async () => {
    const bodies = { 'https://example.com/rss': RSS, 'https://code.visualstudio.com/feed.xml': ATOM };
    const fetcher = async url => bodies[url] ? new Response(bodies[url]) : new Response(null, { status: 500 });
    const news = await readNews(['https://example.com/rss', 'https://code.visualstudio.com/feed.xml', 'https://down.example/feed',
        'http://example.com/insecure-feed'], fetcher, 42);
    assert.equal(news.fetched, 42);
    assert.deepEqual(news.items.map(item => [item.title, item.source]), [
        ['Visual Studio Code 1.150', 'Visual Studio Code'], ['Tom & Jerry ’s update', 'Example Blog'],
        ['A blog post', 'Visual Studio Code'], ['Raw CDATA & more', 'Example Blog']]);
    await assert.rejects(readNews(['https://down.example/feed'], fetcher), /No news feed/);
    const big = async () => new Response('x'.repeat(1024 * 1024 + 1));
    await assert.rejects(readNews(['https://example.com/big'], big), /No news feed/);
    const many = `<rss><channel><title>Many</title>${Array.from({ length: 20 }, (_, i) =>
        `<item><title>N${i}</title><link>https://m.example/${i}</link><pubDate>${new Date(Date.UTC(2026, 0, i + 1)).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
    const top = await readNews(['https://m.example/rss'], async () => new Response(many));
    assert.equal(top.items.length, 20);
    assert.equal(top.items[0].title, 'N19');
    assert.deepEqual(news.sources, ['Example Blog', 'Visual Studio Code'], 'the feeds that answered, by name');
    // A feed of past releases can't crowd out the articles.
    const releases = `<feed><title>Releases</title>${Array.from({ length: 10 }, (_, i) =>
        `<entry><title>R${i}</title><link href="https://r.example/updates/v1_${i}"/><updated>${new Date(Date.UTC(2026, 1, i + 1)).toISOString()}</updated></entry>`).join('')}</feed>`;
    const mixed = await readNews(['https://r.example/feed', 'https://m.example/rss'], async url => new Response(url.startsWith('https://r.') ? releases : many));
    assert.equal(mixed.items.filter(item => item.kind === 'release').length, 6);
    assert.equal(mixed.items.length, 20);
});

test('Test searches use a fallback repository, allow explicit scopes, and work without labels', async () => {
    const seen = [];
    const fetcher = async (url, options) => {
        const { searchParams } = new URL(url);
        seen.push({ q: searchParams.get('q'), perPage: searchParams.get('per_page'), auth: options.headers.Authorization });
        return Response.json({ total_count: 31, items: [
            { title: 'Test the thing', number: 9, html_url: 'https://github.com/microsoft/vscode/issues/9', body: 'never kept', user: {} },
            { title: 'broken' },
        ] });
    };
    const queries = [{ name: 'Test plan items', query: 'is:issue is:open label:testplan-item' }, { name: '', query: 'skipped' }];
    assert.deepEqual(await readBugBash('microsoft/vscode', queries, 'tkn', fetcher, 7), { fetched: 7, repo: 'microsoft/vscode', groups: [
        { name: 'Test plan items', query: 'is:issue is:open label:testplan-item', search: 'repo:microsoft/vscode is:issue is:open label:testplan-item', count: 31,
            items: [{ title: 'Test the thing', number: 9, url: 'https://github.com/microsoft/vscode/issues/9' }] }] });
    assert.deepEqual(seen, [{ q: 'repo:microsoft/vscode is:issue is:open label:testplan-item', perPage: '5', auth: 'Bearer tkn' }]);
    await readBugBash('microsoft/vscode', queries, undefined, fetcher);
    assert.equal(seen.at(-1).auth, undefined, 'unauthenticated without a GitHub session');
    const org = 'org:example is:pr status:failure', multi = 'repo:example/app repo:example/sdk is:issue regression in:title';
    const quoted = '"repo:example/sdk" in:title', global = 'is:issue assignee:alice regression in:title';
    await readBugBash('microsoft/vscode', [{ name: 'Checks', query: org }, { name: 'Regressions', query: multi },
        { name: 'Quoted text', query: quoted }], undefined, fetcher);
    await readBugBash('', [{ name: 'Assigned regressions', query: global }], undefined, fetcher);
    assert.deepEqual(seen.slice(-4).map(({ q }) => q), [org, multi, `repo:microsoft/vscode ${quoted}`, global]);
    await assert.rejects(readBugBash('not a repo', queries, undefined, fetcher), /owner\/name/);
    await assert.rejects(readBugBash('o/r', queries, undefined, async () => new Response(null, { status: 403 })), /HTTP 403/);
});

test('patio weather reads the current Open-Meteo conditions for rounded coordinates', async () => {
    let requested;
    const fetcher = async url => {
        requested = new URL(url);
        return Response.json({ current: { temperature_2m: 12.5, weather_code: 61, is_day: 0 } });
    };
    assert.deepEqual(await readWeather(47.64321, -122.13987, fetcher, 5, 'fahrenheit'),
        { fetched: 5, tempC: 12.5, code: 61, day: false, unit: 'fahrenheit' });
    assert.equal(requested.origin + requested.pathname, 'https://api.open-meteo.com/v1/forecast');
    assert.equal(requested.searchParams.get('latitude'), '47.64');
    assert.equal(requested.searchParams.get('longitude'), '-122.14');
    assert.equal(requested.searchParams.get('current'), 'temperature_2m,weather_code,is_day');
    assert.equal((await readWeather(0, 0, fetcher)).unit, 'celsius');
    await assert.rejects(readWeather(91, 0, fetcher), /ZIP code or city/);
    await assert.rejects(readWeather(1, 1, async () => Response.json({})), /Unexpected/);
});

test('a weather location is a ZIP or postal code or a city, found with Open-Meteo geocoding', async () => {
    const asked = [];
    const results = [
        { name: 'Springfield', admin1: 'Illinois', country: 'United States', country_code: 'US', latitude: 39.8, longitude: -89.64, postcodes: ['62701'] },
        { name: 'Springfield', admin1: 'Missouri', country: 'United States', country_code: 'US', latitude: 37.22, longitude: -93.3 },
        { name: 'Broken', latitude: 'x', longitude: 1 }];
    const fetcher = async url => { asked.push(new URL(url)); return Response.json({ results }); };
    const found = await findPlaces(' Springfield ', fetcher);
    assert.equal(asked[0].origin + asked[0].pathname, 'https://geocoding-api.open-meteo.com/v1/search');
    assert.equal(asked[0].searchParams.get('name'), 'Springfield');
    assert.deepEqual(found.map(placeLabel), ['Springfield, Illinois, US', 'Springfield, Missouri, US'], 'unusable results are dropped');
    assert.deepEqual(await findPlaces('x', fetcher), [], 'one letter is not a search');
    // The saved label finds the same place again; a postal code narrows it too; old coordinates still work.
    assert.deepEqual(await resolvePlace('Springfield, Missouri, US', fetcher), { lat: 37.22, lon: -93.3, label: 'Springfield, Missouri, US' });
    assert.equal((await resolvePlace('Springfield, 62701', fetcher)).label, 'Springfield, Illinois, US');
    assert.deepEqual(await resolvePlace('47.64, -122.13', async () => assert.fail('no lookup for coordinates')), { lat: 47.64, lon: -122.13, label: '' });
    await assert.rejects(resolvePlace('Springfield, Oregon', fetcher), /No place found for Springfield, Oregon/);
});
