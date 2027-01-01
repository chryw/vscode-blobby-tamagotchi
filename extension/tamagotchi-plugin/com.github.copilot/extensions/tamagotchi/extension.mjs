import { CanvasError, createCanvas, joinSession } from '@microsoft/copilot-sdk/extension';
import { homedir } from 'node:os';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import declaration from './extension.json' with { type: 'json' };
import { activeNativeStores, nativeStores, readNativeBlobby } from './native.mjs';
import { createGameServer, createSave } from './server.mjs';

const [canvas] = declaration.canvases;
const [command] = declaration.commands;
const data = join(process.env.COPILOT_HOME || join(homedir(), '.copilot'), 'extension-data', canvas.id);
const save = createSave(join(data, 'local-pet.json'));
// Written by Blobby Bridge in VS Code; without it the canvas follows the system light or dark scheme.
const shell = () => readFile(join(data, 'shell.json'), 'utf8').then(JSON.parse);
const native = async () => readNativeBlobby(activeNativeStores(await shell().catch(error => {
    if (error.code !== 'ENOENT') throw error;
})));
// Also written by Blobby Bridge, from the GitHub account signed in to VS Code. Missing means the notes are disconnected.
const github = () => readFile(join(data, 'github.json'), 'utf8').then(JSON.parse);
// Library news and learning, Office tests and Patio weather, each written by Blobby Bridge from its settings.
const shared = name => () => readFile(join(data, name), 'utf8').then(JSON.parse);
const [news, learn, bugbash, weather, connections] = ['news.json', 'learn.json', 'bugbash.json', 'weather.json', 'connections.json'].map(shared);
// One-shot requests for Blobby Bridge, such as connecting GitHub; the first Bridge to see the file claims it.
async function bridge(request) {
    await mkdir(data, { recursive: true });
    const temporary = join(data, `requests.json.${process.pid}.tmp`);
    await writeFile(temporary, `${JSON.stringify(request)}\n`, { mode: 0o600 });
    await rename(temporary, join(data, 'requests.json'));
}
// The room the canvas shows, without Blobby, for Blobby Bridge's chat backdrop.
async function backdrop(place, png, scheme) {
    await mkdir(data, { recursive: true });
    const file = join(data, `backdrop-${place}${scheme === 'light' ? '-light' : ''}.png`);
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, png, { mode: 0o600 });
    await rename(temporary, file);
}
const instances = new Map();

async function localWork() {
    const { default: { readLocal } } = await import('./game/assets/sources.cjs');
    const stores = nativeStores();
    return Promise.any(stores.map(({ application }) => readLocal(join(application, '..', '..', '..'))))
        .catch(() => { throw new Error('No local Agent Host was reachable in the standard VS Code profiles.'); });
}

async function localUsage(session) {
    const [quota, metrics] = await Promise.allSettled([
        Promise.resolve().then(() => session.rpc.quota.get()),
        Promise.resolve().then(() => session.rpc.usage.getMetrics()),
    ]);
    return { quota: quota.status === 'fulfilled' ? quota.value : undefined,
        metrics: metrics.status === 'fulfilled' ? metrics.value : undefined };
}

const session = await joinSession({
    canvases: { definitions: [createCanvas({
        ...canvas,
        actions: canvas.actions.map(action => ({ ...action, async handler() {
            try {
                const { pet } = await save.read();
                const { default: rules } = await import('./game/assets/pet.cjs');
                return { level: rules.level(pet.xp), xp: pet.xp, tokens: pet.tokens, sleeping: pet.sleeping,
                    fullness: pet.fuel, vibes: pet.joy, energy: pet.energy, hygiene: pet.hygiene, tidy: 100 - pet.cache };
            } catch (error) {
                throw new CanvasError('save_unavailable', error.message);
            }
        } })),
        async open({ instanceId, session }) {
            if (!instances.has(instanceId)) {
                instances.set(instanceId, createGameServer({ save, native, work: localWork, shell, github, news, learn, bugbash,
                    weather, connections, usage: () => localUsage(session), bridge, backdrop, log: message => session.log(message) }));
            }
            try {
                return { url: (await instances.get(instanceId)).url };
            } catch (error) {
                instances.delete(instanceId);
                throw new CanvasError('game_unavailable', error.message);
            }
        },
        async onClose({ instanceId }) {
            const pending = instances.get(instanceId);
            instances.delete(instanceId);
            if (pending) (await pending).server.close();
        },
    })] },
    interaction: { commands: [{ ...command, async handler() {
        const { openCanvases } = await session.rpc.canvas.listOpen();
        const existing = openCanvases.find(item => item.canvasId === canvas.id);
        await session.rpc.canvas.open(existing
            ? { canvasId: canvas.id, extensionId: existing.extensionId, instanceId: existing.instanceId }
            : { canvasId: canvas.id, instanceId: canvas.id });
    } }] },
});
