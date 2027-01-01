const path = require('node:path');
const fs = require('node:fs/promises');
const net = require('node:net');
const crypto = require('node:crypto');
const WebSocket = require('ws');

// Aggregates only: counts and ages, never titles or content.
function tallyLocal(items, now = Date.now()) {
    const counts = { running: 0, needsInput: 0, errors: 0, ready: 0, waitMinutes: 0 };
    const minutes = at => { const ms = now - Date.parse(at); return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 60000) : 0; };
    for (const { status, modifiedAt } of items) {
        if (!Number.isSafeInteger(status) || status < 0 || status & 64) continue;
        if (status & 16) { counts.needsInput++; counts.waitMinutes = Math.max(counts.waitMinutes, minutes(modifiedAt)); }
        else if (status & 2) counts.errors++;
        else if (status & 8) counts.running++;
        else if (status & 1 && !(status & 32)) counts.ready++;
    }
    return counts;
}

function readHost(entry) {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://localhost/?tkn=${encodeURIComponent(entry.connectionToken)}`, {
            createConnection: () => net.createConnection(entry.endpoint.path),
            handshakeTimeout: 2500, maxPayload: 2 * 1024 * 1024,
        });
        const finish = (error, items) => {
            clearTimeout(timeout);
            socket.terminate();
            if (error) reject(error);
            else resolve(items);
        };
        const timeout = setTimeout(() => finish(new Error('Agent Host timed out.')), 5000);
        let id = 0;
        const summaries = [];
        const cursors = new Set();
        const send = (method, params) => socket.send(JSON.stringify({
            jsonrpc: '2.0', id: ++id, method, params: { channel: 'ahp-root://', ...params },
        }));
        socket.on('open', () => send('initialize', {
            protocolVersions: ['1.1.0', '1.0.0', '0.10.0', '0.7.0'],
            clientId: 'blobby-bridge',
        }));
        socket.on('message', data => {
            try {
                const message = JSON.parse(data.toString('utf8'));
                if (message?.id !== id) return;
                if (message.error || !message.result) throw new Error('Agent Host rejected the request.');
                if (id === 1) return send('listSessions', { limit: 100 });
                const { items, nextCursor } = message.result;
                if (!Array.isArray(items)) throw new Error('Invalid Agent Host session list.');
                for (const item of items) {
                    if (typeof item?.resource === 'string')
                        summaries.push({ resource: item.resource, status: item.status, modifiedAt: item.modifiedAt });
                }
                if (!nextCursor) return finish(null, summaries);
                if (typeof nextCursor !== 'string' || cursors.has(nextCursor) || cursors.size >= 99)
                    throw new Error('Agent Host session catalogue did not finish.');
                cursors.add(nextCursor);
                send('listSessions', { limit: 100, cursor: nextCursor });
            } catch {
                finish(new Error('Cannot read this Agent Host session catalogue.'));
            }
        });
        socket.on('error', () => finish(new Error('Cannot connect to Agent Host.')));
        socket.on('close', () => finish(new Error('Agent Host disconnected.')));
    });
}

async function readLocal(userData) {
    const directory = path.join(userData, 'agent-host', 'local-endpoint', 'entries');
    let names;
    try { names = await fs.readdir(directory); }
    catch (error) {
        if (error.code === 'ENOENT') throw new Error('No local Agent Host endpoints were published.');
        throw new Error('Cannot read the local Agent Host registry.');
    }
    const entries = [];
    for (const name of names) {
        if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
        try {
            const file = path.join(directory, name);
            const info = await fs.lstat(file);
            if (!info.isFile() || info.size > 8192) continue;
            if (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077))) continue;
            const entry = JSON.parse(await fs.readFile(file, 'utf8'));
            if (entry?.schemaVersion !== 2 || !Number.isSafeInteger(entry.pid) || entry.pid <= 0 ||
                entry.endpoint?.type !== 'socket' || typeof entry.endpoint.path !== 'string' ||
                typeof entry.connectionToken !== 'string' || !/^[\w-]{16,256}$/.test(entry.connectionToken)) continue;
            if (process.platform === 'win32' ? !entry.endpoint.path.startsWith('\\\\.\\pipe\\') :
                !path.isAbsolute(entry.endpoint.path)) continue;
            try { process.kill(entry.pid, 0); } catch (error) { if (error.code !== 'EPERM') continue; }
            entries.push(entry);
        } catch (error) {
            if (!(error instanceof SyntaxError) && error.code !== 'ENOENT')
                throw new Error('Cannot read an Agent Host registry entry.');
        }
    }
    const results = await Promise.allSettled(entries.map(readHost));
    const sessions = new Map(), connected = results.filter(result => result.status === 'fulfilled');
    if (!connected.length) throw new Error('No compatible local Agent Host is available.');
    for (const result of connected) {
        for (const item of result.value) sessions.set(item.resource, item);
    }
    return { connectedHosts: connected.length, unavailableHosts: entries.length - connected.length,
        ...tallyLocal(sessions.values()), sessions: sessionKeys(sessions.values()) };
}

// Opaque per-session keys so the game can tell sessions apart (for XP) without learning their URIs or titles.
// Status is the raw Agent Host SessionStatus bitset; archived ("Mark as Done") sessions are kept.
function sessionKeys(items, limit = 500) {
    const keys = [];
    for (const { resource, status, modifiedAt } of items) {
        if (typeof resource !== 'string' || !Number.isSafeInteger(status) || status < 0) continue;
        const at = typeof modifiedAt === 'string' ? Date.parse(modifiedAt) : NaN;
        keys.push({ key: crypto.createHash('sha256').update(resource).digest('hex').slice(0, 16), status,
            modifiedAt: Number.isFinite(at) ? at : 0 });
    }
    return keys.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, limit);
}

async function readGitHub(repo, token, fetcher = fetch) {
    const request = async resource => {
        const response = await fetcher(`https://api.github.com${resource}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28' },
            redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
        return response.json();
    };
    const base = `/repos/${repo}`;
    if ((await request(base)).visibility !== 'public') throw new Error('Only public repositories are supported.');
    const user = await request('/user');
    if (typeof user.login !== 'string' || !Number.isSafeInteger(user.id))
        throw new Error('GitHub returned an invalid account.');
    const pages = async (resource, field) => {
        const result = [];
        for (let page = 1; page <= 50; page++) {
            const value = await request(`${resource}${resource.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
            const items = field ? value[field] : value;
            if (!Array.isArray(items)) throw new Error('Unexpected GitHub response.');
            result.push(...items);
            if (items.length < 100) return result;
        }
        throw new Error('GitHub results exceed the preview limit.');
    };
    const [issues, pulls, tasks] = await Promise.allSettled([
        pages(`${base}/issues?state=open&assignee=${encodeURIComponent(user.login)}`),
        pages(`${base}/pulls?state=open`),
        pages(`/agents/repos/${repo}/tasks`, 'tasks'),
    ]);
    const result = { issues: null, pullRequests: null, ci: null, cloudTasks: null };
    if (issues.status === 'fulfilled') result.issues = issues.value.filter(item => !item.pull_request).length;
    if (pulls.status === 'fulfilled') {
        const mine = pulls.value.filter(item => item.user?.id === user.id);
        result.pullRequests = mine.length;
        if (mine.length <= 20) {
            const counts = { red: 0, pending: 0, noChecks: 0 };
            const last = new Map();
            try {
                for (const pull of mine) {
                    const sha = pull.head?.sha;
                    if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha))
                        throw new Error('Invalid PR head.');
                    let checks = last.get(sha);
                    if (!checks) {
                        checks = await pages(`${base}/commits/${sha}/check-runs?filter=latest`, 'check_runs');
                        last.set(sha, checks);
                    }
                    if (checks.some(check => ['failure', 'timed_out', 'action_required'].includes(check.conclusion)))
                        counts.red++;
                    else if (checks.some(check => check.status !== 'completed')) counts.pending++;
                    else if (!checks.length) counts.noChecks++;
                }
                result.ci = counts;
            } catch (error) {
                result.ciUnavailable = error.message;
            }
        } else {
            result.ciUnavailable = 'Preview supports checks for up to 20 open PRs.';
        }
    }
    if (tasks.status === 'fulfilled') {
        const mine = tasks.value.filter(item => item.creator?.id === user.id && item.creator_type === 'user');
        result.cloudTasks = { running: 0, needsInput: 0, errors: 0, completed: 0 };
        for (const { state } of mine) {
            if (state === 'in_progress') result.cloudTasks.running++;
            if (state === 'waiting_for_user') result.cloudTasks.needsInput++;
            if (state === 'failed' || state === 'timed_out') result.cloudTasks.errors++;
            if (state === 'completed') result.cloudTasks.completed++;
        }
    }
    return result;
}

// The signed-in account's open work for the canvas sticky notes: issues assigned to them, pull requests they opened
// and pull requests waiting on their review, plus what they finished in the last week. Public repositories only,
// and nothing beyond a title, number, link and time per item.
async function readGitHubNotes(token, fetcher = fetch, now = Date.now()) {
    const request = async resource => {
        const response = await fetcher(`https://api.github.com${resource}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28' },
            redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
        return response.json();
    };
    const user = await request('/user');
    if (typeof user.login !== 'string' || !/^[A-Za-z\d-]{1,39}$/.test(user.login)) throw new Error('GitHub returned an invalid account.');
    const find = async (query, size) => {
        const { items } = await request(`/search/issues?q=${encodeURIComponent(`${query} is:public archived:false`)}&sort=updated&order=desc&per_page=${size}`);
        if (!Array.isArray(items)) throw new Error('Unexpected GitHub response.');
        return items.filter(item => typeof item?.html_url === 'string' && typeof item.title === 'string');
    };
    const search = async query => (await find(`${query} is:open`, 8)).filter(item => Number.isSafeInteger(item.number))
        .map(item => ({ title: item.title, number: item.number, url: item.html_url, ...item.draft === true ? { draft: true } : {} }));
    const since = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
    const finished = async (query, time) => (await find(query, 20)).map(item => ({ url: item.html_url, title: item.title,
        at: Date.parse(time(item)) })).filter(item => Number.isFinite(item.at));
    const login = user.login;
    const [issues, pulls] = await Promise.all([search(`is:issue assignee:${login}`), search(`is:pr author:${login}`)]);
    const [reviews, merged, closed, reviewed] = (await Promise.allSettled([
        search(`is:pr review-requested:${login}`),
        finished(`is:pr author:${login} is:merged merged:>=${since}`, item => item.pull_request?.merged_at ?? item.closed_at),
        finished(`is:issue assignee:${login} is:closed reason:completed closed:>=${since}`, item => item.closed_at),
        finished(`is:pr reviewed-by:${login} -author:${login} updated:>=${since}`, item => item.updated_at),
    ])).map(result => result.status === 'fulfilled' ? result.value : []);
    return { connected: true, login: user.login, fetched: now, issues, pulls, reviews, done: { merged, closed, reviewed } };
}

const LIMIT_BYTES = 1024 * 1024;

async function readCapped(response, limit = LIMIT_BYTES) {
    if (Number(response.headers?.get?.('content-length')) > limit) throw new Error('Response is too large.');
    const reader = response.body?.getReader?.();
    if (!reader) {
        const text = await response.text();
        if (Buffer.byteLength(text) > limit) throw new Error('Response is too large.');
        return text;
    }
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { reader.cancel().catch(() => undefined); throw new Error('Response is too large.'); }
        chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks).toString('utf8');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
const decodeEntities = text => text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? match;
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
});
const stripTags = text => text.replace(/<\/?[a-z][^>]*>/gi, '');

// Plain text of an element's content: CDATA kept verbatim, entities decoded, markup removed.
function feedText(raw) {
    const text = raw.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/).map(part => part.startsWith('<![CDATA[')
        ? stripTags(part.slice(9, -3)) : stripTags(decodeEntities(stripTags(part)))).join('');
    return text.replace(/\s+/g, ' ').trim();
}

function element(xml, names) {
    for (const name of names) {
        const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
        if (match) return match[1];
    }
}

// What a feed item is, so the canvas can show it on the right shelf with the right icon: a release (release notes),
// a video, or an article.
function itemKind(block, url) {
    if (/<category\b[^>]*\bterm\s*=\s*["']release["']/i.test(block) || /\/updates\/v\d/i.test(url)) return 'release';
    if (/<yt:videoId>/i.test(block) || /^https:\/\/(?:www\.)?youtube\.com\/watch/i.test(url)) return 'video';
    return 'article';
}

// A small RSS 2.0 / Atom reader: feed title plus each item's title, link, date and kind.
function parseFeed(xml, base) {
    const items = [];
    const first = xml.search(/<(?:item|entry)[\s>]/i);
    const head = first < 0 ? xml : xml.slice(0, first);
    const feed = feedText(element(head, ['title']) ?? '');
    for (const [block] of xml.matchAll(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi)) {
        const title = feedText(element(block, ['title']) ?? '').slice(0, 200);
        let link;
        const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map(([, attributes]) => ({
            href: attributes.match(/\bhref\s*=\s*["']([^"']*)["']/i)?.[1],
            rel: attributes.match(/\brel\s*=\s*["']([^"']*)["']/i)?.[1] ?? 'alternate',
        })).filter(entry => entry.href);
        link = links.find(entry => entry.rel === 'alternate')?.href ?? links[0]?.href;
        link = decodeEntities(link ?? feedText(element(block, ['link']) ?? ''));
        try { link = new URL(link, base).href; } catch { link = undefined; }
        const date = Date.parse(feedText(element(block, ['pubDate', 'published', 'updated', 'dc:date']) ?? ''));
        if (title && link?.startsWith('https:')) items.push({ title, url: link, published: Number.isFinite(date) ? date : 0, kind: itemKind(block, link) });
    }
    return { title: feed, items };
}

const shortSource = (title, url) => (title.split(/\s+[-|–—:]\s+/)[0].trim() || new URL(url).hostname).slice(0, 40);

// Headlines for a library shelf: title, link, feed name, date and kind, newest first, plus the names of the feeds read.
// Release notes are capped so a feed of past releases can't crowd out articles. A feed that fails is skipped; when
// every feed fails the read fails, so the caller keeps the last headlines.
async function readNews(urls, fetcher = fetch, now = Date.now()) {
    const feeds = (Array.isArray(urls) ? urls : []).filter(url => typeof url === 'string' && /^https:\/\//i.test(url)).slice(0, 10);
    const results = await Promise.allSettled(feeds.map(async url => {
        const response = await fetcher(url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5' },
            redirect: 'follow', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error(`Feed returned HTTP ${response.status}.`);
        const final = response.url || url;
        if (!final.startsWith('https:')) throw new Error('Feed redirected away from HTTPS.');
        const { title, items } = parseFeed(await readCapped(response), final);
        const source = shortSource(title, final);
        return items.map(item => ({ title: item.title, url: item.url, source, published: item.published, kind: item.kind }));
    }));
    if (feeds.length && results.every(result => result.status === 'rejected')) throw new Error('No news feed could be read.');
    const seen = new Set(), items = [];
    let releases = 0;
    for (const item of results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
        .sort((a, b) => b.published - a.published)) {
        if (seen.has(item.url) || item.kind === 'release' && releases === 6) continue;
        seen.add(item.url);
        releases += item.kind === 'release';
        items.push(item);
        if (items.length === 20) break;
    }
    const sources = [...new Set(results.flatMap(result => result.status === 'fulfilled' && result.value.length ? [result.value[0].source] : []))];
    return { fetched: now, items, sources };
}

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

function testSearches(queries) {
    return (Array.isArray(queries) ? queries : []).filter(group => typeof group?.name === 'string' &&
        group.name.trim() && typeof group.query === 'string' && group.query.trim()).slice(0, 4)
        .map(group => ({ name: group.name.trim().slice(0, 60), query: group.query.trim().slice(0, 200) }));
}

// Each list can target its own scope; the default repository only applies to unscoped searches.
async function readBugBash(repo, queries, token, fetcher = fetch, now = Date.now()) {
    if (typeof repo !== 'string' || repo && !REPO.test(repo)) throw new Error('Set the repository as owner/name.');
    const groups = testSearches(queries);
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        ...token ? { Authorization: `Bearer ${token}` } : {} };
    return { fetched: now, repo, groups: await Promise.all(groups.map(async ({ name, query }) => {
        const scoped = /(?:^|[\s(])(?:repo|org|user):[^\s)]+/i.test(query.replace(/"(?:\\.|[^"\\])*"/g, '""'));
        const search = repo && !scoped ? `repo:${repo} ${query}` : query;
        const response = await fetcher(`https://api.github.com/search/issues?q=${encodeURIComponent(search)}&sort=updated&order=desc&per_page=5`,
            { headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
        const { total_count: count, items } = await response.json();
        if (!Number.isSafeInteger(count) || !Array.isArray(items)) throw new Error('Unexpected GitHub response.');
        return { name, query, search, count, items: items.filter(item => typeof item?.html_url === 'string' &&
            typeof item.title === 'string' && Number.isSafeInteger(item.number)).slice(0, 5)
            .map(item => ({ title: item.title, number: item.number, url: item.html_url })) };
    })) };
}

// Current patio weather from Open-Meteo. Coordinates are rounded to about a kilometre before the request.
async function readWeather(lat, lon, fetcher = fetch, now = Date.now(), unit = 'celsius') {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
        throw new Error('Set the location as a ZIP code or city.');
    const response = await fetcher(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,weather_code,is_day`,
        { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Open-Meteo returned HTTP ${response.status}.`);
    const current = (await response.json())?.current;
    if (!Number.isFinite(current?.temperature_2m) || !Number.isSafeInteger(current.weather_code))
        throw new Error('Unexpected Open-Meteo response.');
    return { fetched: now, tempC: current.temperature_2m, code: current.weather_code, day: current.is_day === 1,
        unit: unit === 'fahrenheit' ? 'fahrenheit' : 'celsius' };
}

// Places for a ZIP or postal code or a city name, from Open-Meteo's geocoding (no key, no account).
async function findPlaces(query, fetcher = fetch) {
    const name = typeof query === 'string' ? query.trim().slice(0, 80) : '';
    if (name.length < 2) return [];
    const response = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en&format=json`,
        { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Open-Meteo returned HTTP ${response.status}.`);
    const { results } = await response.json() ?? {};
    return (Array.isArray(results) ? results : []).filter(r => typeof r?.name === 'string' &&
        Number.isFinite(r.latitude) && Number.isFinite(r.longitude)).map(r => ({
        name: r.name, region: typeof r.admin1 === 'string' ? r.admin1 : '', country: typeof r.country === 'string' ? r.country : '',
        countryCode: typeof r.country_code === 'string' ? r.country_code : '', lat: r.latitude, lon: r.longitude,
        postcodes: Array.isArray(r.postcodes) ? r.postcodes.filter(code => typeof code === 'string').slice(0, 4) : [],
    }));
}

// The label saved in settings: readable, and specific enough to find the same place again.
const placeLabel = place => [place.name, place.region, place.countryCode].filter(Boolean).join(', ');

// Words after the first comma narrow the search by region, country or postal code.
async function matchingPlaces(text, fetcher) {
    const [query, ...qualifiers] = text.split(',').map(part => part.trim());
    const want = qualifiers.filter(Boolean).map(part => part.toLowerCase());
    return (await findPlaces(query, fetcher)).filter(place => want.every(part =>
        [place.region, place.country, place.countryCode, ...place.postcodes].some(value => value.toLowerCase() === part)));
}

// A weather location is a place label, a ZIP or postal code, a city name, or (from older settings) latitude,longitude.
async function resolvePlace(location, fetcher = fetch) {
    const text = typeof location === 'string' ? location.trim() : '';
    const coords = text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coords) return { lat: Number(coords[1]), lon: Number(coords[2]), label: '' };
    const [match] = await matchingPlaces(text, fetcher);
    if (!match) throw new Error(`No place found for ${text}.`);
    return { lat: match.lat, lon: match.lon, label: placeLabel(match) };
}

module.exports = { readLocal, readGitHub, readGitHubNotes, readNews, parseFeed, readBugBash, testSearches, readWeather, findPlaces, matchingPlaces, placeLabel, resolvePlace, tallyLocal };
