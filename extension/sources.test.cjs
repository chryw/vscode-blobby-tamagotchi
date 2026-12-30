const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { WebSocketServer } = require('ws');
const { readGitHub, readLocal, tallyLocal } = require('./sources.cjs');

test('waiting and archived AHP sessions are not counted as running', () => {
    const sessions = [8, 24, 2 | 32, 8 | 64, 1, undefined].map(status => ({ status }));
    assert.deepEqual(tallyLocal(sessions), { running: 1, needsInput: 1, errors: 1 });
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
                items: [{ resource: 'ahp-session:/mock', status: 24, title: 'Not part of the output' }],
            };
            ws.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
        });
    });
    assert.deepEqual(await readLocal(root), { connectedHosts: 1, unavailableHosts: 0,
        running: 0, needsInput: 1, errors: 0 });
});
