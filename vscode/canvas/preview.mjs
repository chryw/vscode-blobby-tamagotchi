import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGameServer } from './com.github.copilot/extensions/tamagotchi/server.mjs';

// BLOBBY_GITHUB=sample fills the Office boards, the Library feeds and the Patio rain gauge with example data;
// otherwise the preview shows them disconnected. Requests for Blobby Bridge are logged instead of sent.
const now = Date.now(), hour = 3600000;
const sample = process.env.BLOBBY_GITHUB === 'sample';
const github = () => ({ connected: true, login: 'blobby-dev', fetched: Date.now(),
    issues: [{ title: 'Chat backdrop flickers when switching themes', number: 101, url: 'https://github.com/microsoft/vscode/issues/101' }],
    pulls: [{ title: 'Add an office floor tile to the chat backdrop', number: 202, url: 'https://github.com/microsoft/vscode/pull/202', draft: true }],
    reviews: [{ title: 'Agents: show session progress in the title bar', number: 303, url: 'https://github.com/microsoft/vscode/pull/303' }],
    done: { merged: [{ url: 'https://github.com/microsoft/vscode/pull/199', title: 'Fix tab order', at: Date.now() }], closed: [], reviewed: [] } });
const news = () => ({ fetched: now, sources: ['Visual Studio Code', 'GitHub Changelog'], items: [
    { title: 'Visual Studio Code 1.120', url: 'https://code.visualstudio.com/updates/v1_120', source: 'Visual Studio Code', published: now - 30 * hour, kind: 'release' },
    { title: 'Copilot code review now reads your instructions', url: 'https://github.blog/changelog/', source: 'GitHub Changelog', published: now - 50 * hour, kind: 'article' },
    { title: 'Agents that finish the job', url: 'https://code.visualstudio.com/blogs', source: 'Visual Studio Code', published: now - 80 * hour, kind: 'article' },
    { title: 'Visual Studio Code 1.119', url: 'https://code.visualstudio.com/updates/v1_119', source: 'Visual Studio Code', published: now - 700 * hour, kind: 'release' },
    { title: 'Visual Studio Code 1.118', url: 'https://code.visualstudio.com/updates/v1_118', source: 'Visual Studio Code', published: now - 1400 * hour, kind: 'release' }] });
const learn = () => ({ fetched: now, sources: ['Visual Studio Code'], items: [
    { title: 'Plan mode in five minutes', url: 'https://www.youtube.com/watch?v=sample1', source: 'Visual Studio Code', published: now - 20 * hour, kind: 'video' },
    { title: 'Custom agents for your team', url: 'https://www.youtube.com/watch?v=sample2', source: 'Visual Studio Code', published: now - 90 * hour, kind: 'video' }] });
const bugbash = () => ({ fetched: now, repo: 'microsoft/vscode', groups: [
    { name: 'Failing checks', search: 'org:microsoft is:pr is:open status:failure', count: 14,
        items: [{ title: 'Group sessions by workspace', number: 401, url: 'https://github.com/microsoft/vscode/pull/401' },
            { title: 'Run tests in the selected environment', number: 401, url: 'https://github.com/microsoft/vscode-python/pull/401' }] },
    { name: 'Pending checks', query: 'is:pr is:open status:pending', count: 9, items: [] },
    { name: 'Open bugs', query: 'is:issue is:open label:bug', count: 12, items: [] }] });
// BLOBBY_THEME=dark, light or solarized stands in for the VS Code theme the Bridge would share.
const THEMES = { dark: { kind: 'dark', base: '#191a1b', fg: '#bfbfbf', accent: '#f2c084' },
    light: { kind: 'light', base: '#f8f8f8', fg: '#3b3b3b', accent: '#005fb8' },
    solarized: { kind: 'dark', base: '#002b36', fg: '#93a1a1', accent: '#2aa198' } };
const theme = THEMES[process.env.BLOBBY_THEME];
const weather = () => ({ fetched: Date.now(), tempC: 14.5, code: 61, day: true, unit: 'celsius', place: 'Redmond, Washington, US' });
const connections = () => ({ repo: 'microsoft/vscode', tests: 3, news: 1, learn: 0, weather: weather().place });
const usage = () => ({
    quota: { snapshots: { premium_models: { remainingPercentage: 63.5 } } },
    metrics: { modelMetrics: { sample: { usage: { inputTokens: 71482, outputTokens: 8360 } } } },
});
// BLOBBY_BACKDROP_DIR saves the room pictures the canvas shares for the chat backdrop, as the Bridge would find them.
const backdrop = process.env.BLOBBY_BACKDROP_DIR
    ? (place, png, scheme) => writeFile(join(process.env.BLOBBY_BACKDROP_DIR, `backdrop-${place}${scheme === 'light' ? '-light' : ''}.png`), png) : undefined;
const { url } = await createGameServer({ preview: true, port: Number(process.env.PORT ?? 4193), native: { look: 1, gear: 2 },
    ...sample ? { github, news, learn, bugbash, weather, connections, usage } : {}, ...theme ? { shell: async () => theme } : {},
    bridge: request => console.log(`Blobby Bridge request: ${request.ask}`), backdrop, log: console.error });
console.log(`${url}preview.html`);
