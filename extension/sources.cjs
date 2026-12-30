const path = require('node:path');
const fs = require('node:fs/promises');
const net = require('node:net');
const WebSocket = require('ws');

function tallyLocal(items) {
    const counts = { running: 0, needsInput: 0, errors: 0 };
    for (const { status } of items) {
        if (!Number.isSafeInteger(status) || status < 0 || status & 64) continue;
        if (status & 16) counts.needsInput++;
        else if (status & 2) counts.errors++;
        else if (status & 8) counts.running++;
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
                    if (typeof item?.resource === 'string') summaries.push({ resource: item.resource, status: item.status });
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
        ...tallyLocal(sessions.values()) };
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

module.exports = { readLocal, readGitHub, tallyLocal };
