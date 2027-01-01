// Serves the Agents workroom prototype with the repo's real sprites, icons, Field Notes, and care rules.
// Run from the repo: node extension/prototype/serve.cjs, then open http://127.0.0.1:4192/
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..');
const routes = {
    '/': path.join(__dirname, 'workroom.html'),
    '/pet.cjs': path.join(repo, 'extension', 'pet.cjs'),
    '/main/field-notes.json': path.join(repo, 'main', 'field-notes.json'),
    '/hearth': path.join(__dirname, 'hearth.html'),
};
for (const name of ['hearth-office.png', 'blobby-hearth.webp', 'blobby-hearth-still.webp', 'native-sample.png']) {
    routes[`/${name}`] = path.join(repo, 'extension', 'tamagotchi-plugin', 'com.github.copilot', 'extensions', 'tamagotchi', 'game', 'assets', name);
}
const types = { '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.ttf': 'font/ttf', '.cjs': 'text/javascript', '.json': 'application/json' };
const port = Number(process.env.PORT) || 4192;

http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file = routes[url.pathname];
    if (!file && url.pathname.startsWith('/assets/')) {
        const assets = path.join(repo, 'assets');
        file = path.resolve(repo, decodeURIComponent(url.pathname.slice(1)));
        if (!file.startsWith(assets + path.sep)) file = undefined;
    }
    if (!file) { res.statusCode = 404; return res.end(); }
    fs.readFile(file, (error, data) => {
        if (error) { res.statusCode = 404; return res.end(); }
        res.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
        res.setHeader('cache-control', 'no-store');
        res.end(data);
    });
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
