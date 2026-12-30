const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
    const image = process.argv[2];
    assert(image, 'Pass the ESP32-C3 merged Dev image');
    const url = process.env.PASSPORT_SIM_URL || 'http://127.0.0.1:4198/';
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
        await page.goto(url);
        const notice = page.getByRole('button', { name: '我知道了' });
        if (await notice.isVisible()) await notice.click();
        await page.waitForFunction(() => !document.querySelector('#firmware-file').disabled, null, { timeout: 60000 });
        await page.getByRole('button', { name: '打开 Debug 检查器' }).click();
        await page.getByRole('button', { name: 'UART', exact: true }).click();
        await page.keyboard.press('Escape');
        await page.locator('#firmware-file').setInputFiles(image);
        const uart = () => page.locator('#uart-output').textContent();
        const value = (line, key) => line?.match(new RegExp(` ${key}=(\\S+)`))?.[1];
        const lines = async () => {
            const logs = (await uart()).split('\n');
            const diagnostic = logs.find(line => /blobby-dev: (Text overlap|Text layout check exceeded)/.test(line));
            assert(!diagnostic, diagnostic);
            const states = logs.filter(line => line.includes('blobby-dev: page=') && line.includes(' scroll='));
            for (const state of states) assert.equal(value(state, 'layout'), 'ok', `Missing or failed text layout check: ${state}`);
            return states;
        };
        async function findState(fields, after, timeout) {
            const end = Date.now() + timeout;
            do {
                const logs = await lines();
                const start = after ? logs.lastIndexOf(after) + 1 : 0;
                const match = logs.slice(start).find(line => Object.entries(fields).every(([key, val]) =>
                    value(line, key) === String(val)));
                if (match) return match;
                await page.waitForTimeout(70);
            } while (Date.now() < end);
        }
        async function expect(fields, after = '', timeout = 10000) {
            const match = await findState(fields, after, timeout);
            assert(match, `Expected ${JSON.stringify(fields)}. Last: ${(await lines()).at(-1)}`);
            return match;
        }
        async function press(key) {
            await page.keyboard.down(key);
            await page.waitForTimeout(120);
            await page.keyboard.up(key);
            await page.waitForTimeout(260);
        }
        async function step(key, fields, hold = false) {
            const after = (await lines()).at(-1) || '';
            if (hold) {
                await page.keyboard.down(key);
                try {
                    return await expect(fields, after);
                } finally {
                    await page.keyboard.up(key);
                    await page.waitForTimeout(350);
                }
            }
            await press(key);
            const match = await findState(fields, after, 1500);
            if (match) return match;
            // Retry an unobserved simulator tap, but never replay a tap that rendered a new state.
            if ((await lines()).at(-1) === after) await press(key);
            return expect(fields, after);
        }
        async function shot(name, delay = 400) {
            const dir = process.env.BLOBBY_SCREENSHOTS;
            if (!dir) return;
            await fs.mkdir(dir, { recursive: true });
            await page.waitForTimeout(delay);
            const data = await page.locator('#qemu-display').evaluate(canvas => canvas.toDataURL());
            await fs.writeFile(path.join(dir, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
        }
        const [UP, DOWN, OK] = ['ArrowUp', 'ArrowDown', 'Enter'];
        const [HOME, , NOTES, READ, QUIZ, TAKEAWAY, , DECOR, SETTINGS, , , DEV, HELP, HOW, ABOUT, EXPORT] =
            Array.from({ length: 16 }, (_, i) => i);
        const MENU = { feed: 0, play: 1, bath: 2, learn: 6, room: 9, settings: 11 };
        async function menuItem(item) {
            let line = await step(OK, { page: HOME, panel: 1 });
            let current = Number(value(line, 'menu'));
            while (current !== item) {
                const down = (item - current + 13) % 13 <= 6;
                current = (current + (down ? 1 : 12)) % 13;
                await step(down ? DOWN : UP, { menu: current });
            }
        }
        async function devPreset(index) {
            await menuItem(MENU.settings);
            await step(OK, { page: SETTINGS, sel: 0 });
            await step(UP, { page: SETTINGS, sel: 7 });
            await step(OK, { page: DEV, sel: 0 });
            for (let i = 14; i >= index; --i) await step(UP, { page: DEV, sel: i });
            return step(OK, { page: HOME });
        }
        await expect({ page: HOME, hatch: 0 }, 0, 90000);
        await page.getByRole('button', { name: '全屏显示模拟器' }).click();
        await page.locator('.passport-shell').evaluate(el => {
            el.style.transformOrigin = '50% 34%';
            el.style.transform = 'scale(1.65)';
            document.activeElement?.blur();
        });
        await step(OK, { page: HELP }, true);
        await shot('help');
        await step(OK, { page: HOW, sel: 0 });
        await shot('help-1');
        async function nextHelpPage(expected) {
            for (let tries = 0; tries < 8; ++tries) {
                const after = (await lines()).at(-1) || '';
                await press(DOWN);
                const end = Date.now() + 1000;
                do {
                    const logs = await lines();
                    const start = after ? logs.lastIndexOf(after) + 1 : 0;
                    if (logs.slice(start).some(line => value(line, 'page') === String(HOW) &&
                        value(line, 'sel') === String(expected))) return;
                    await page.waitForTimeout(70);
                } while (Date.now() < end);
            }
            assert.fail(`Could not reach Help page ${expected + 1}. Last: ${(await lines()).at(-1)}`);
        }
        for (let i = 1; i < 4; ++i) {
            await nextHelpPage(i);
            await shot(`help-${i + 1}`);
        }
        await step(UP, { page: HOW, sel: 2 });
        await step(OK, { page: HELP, sel: 0 }, true);
        await step(DOWN, { page: HELP, sel: 1 });
        const about = await step(OK, { page: ABOUT });
        await shot('about');
        if (Number(value(about, 'scroll')) > 0) {
            await press(DOWN);
            await shot('about-end');
        }
        await step(OK, { page: HELP, sel: 1 }, true);
        await step(OK, { page: HOME, hatch: 0 }, true);
        for (let i = 1; i <= 5; ++i) {
            const after = (await lines()).at(-1) || '';
            await step(OK, { warm: i, act: i === 5 ? 'hatch' : 'warm' });
            await expect({ act: 'none' }, after);
        }
        await menuItem(MENU.settings);
        await step(OK, { page: SETTINGS });
        for (const bright of [100, 30, 50, 70]) await step(OK, { page: SETTINGS, sel: 0, bright });
        await step(DOWN, { page: SETTINGS, sel: 1 });
        for (const timeout of [5, 0, 1, 2]) await step(OK, { page: SETTINGS, sel: 1, timeout });
        await step(DOWN, { page: SETTINGS, sel: 2 });
        await step(OK, { page: SETTINGS, sel: 2, volume: 100 });
        await step(OK, { page: SETTINGS, sel: 2, volume: 50 });
        await shot('room-settings');
        await step(DOWN, { page: SETTINGS, sel: 3 });
        await step(OK, { page: SETTINGS, sel: 3, muted: 1 });
        await shot('muted');
        const soundLines = async () => (await uart()).split('\n').filter(line => line.includes('blobby-dev: Sound cue='));
        const cues = async () => (await soundLines()).length;
        const silent = await cues();
        await step(DOWN, { page: SETTINGS, sel: 4, muted: 1 });
        await step(UP, { page: SETTINGS, sel: 3, muted: 1 });
        assert.equal(await cues(), silent, 'Muted menu navigation must not queue sounds');
        await step(OK, { page: SETTINGS, sel: 3, muted: 0 });
        for (const sel of [4, 5, 6]) await step(DOWN, { page: SETTINGS, sel });
        assert((await cues()) > silent, 'Unmuted menu navigation should queue feedback');
        await step(OK, { page: EXPORT, net: 'Off' });
        await shot('export');
        await step(OK, { page: EXPORT, net: 'Setup' });
        await shot('download');
        await step(OK, { page: SETTINGS, sel: 6, net: 'Off' }, true);
        await step(OK, { page: HOME }, true);
        await menuItem(MENU.learn);
        await step(OK, { page: NOTES });
        const initial = await step(OK, { page: READ, card: 0 });
        await step(OK, { page: QUIZ, card: 0 });
        await step(DOWN, { page: QUIZ, sel: 1 });
        await step(OK, { page: TAKEAWAY, card: 0, correct: 1, xp: Number(value(initial, 'xp')) + 2 });
        const earned = Number(value((await lines()).at(-1), 'xp'));
        await step(OK, { page: NOTES, sel: 0 }, true);
        await step(OK, { page: READ, card: 0 });
        await step(OK, { page: QUIZ, card: 0 });
        await step(UP, { page: QUIZ, sel: 3 });
        await step(OK, { page: TAKEAWAY, xp: earned });
        await step(OK, { page: NOTES, sel: 0 }, true);
        await step(DOWN, { sel: 1 });
        await step(DOWN, { sel: 2 });
        const long = await step(OK, { page: READ, card: 2 });
        assert(Number(value(long, 'scroll')) > 0, 'Longest reading should page instead of clipping');
        await shot('long-reading');
        await press(DOWN);
        await shot('long-reading-end');
        await step(OK, { page: QUIZ, card: 2 });
        await step(UP, { page: QUIZ, sel: 3 });
        await shot('long-quiz-last-choice');
        await step(OK, { page: TAKEAWAY, card: 2, correct: 0 });
        await step(OK, { page: READ, card: 3 });
        await step(OK, { page: QUIZ, card: 3 });
        await step(OK, { page: TAKEAWAY, card: 3, correct: 1 });
        const beforeJoke = await step(OK, { page: READ, card: 4 });
        await step(OK, { page: TAKEAWAY, card: 4, xp: value(beforeJoke, 'xp') });
        await shot('punchline');
        await step(OK, { page: NOTES, sel: 4 });
        await step(OK, { page: HOME }, true);

        const full = await devPreset(12);
        assert.equal(value(full, 'sleep'), '1');
        await menuItem(MENU.settings);
        await step(OK, { page: SETTINGS, sleep: 1 });
        await step(OK, { page: HOME, sleep: 1 }, true);
        const unchanged = { fuel: 100, joy: 100, hyg: 100, tokens: value(full, 'tokens'), xp: value(full, 'xp') };
        async function activitySounds(key, fields, screenshot, delay) {
            const lastSound = (await soundLines()).at(-1);
            const started = await step(key, fields);
            if (screenshot) await shot(screenshot, delay);
            await expect({ act: 'none' }, started);
            const sounds = await soundLines();
            return sounds.slice(sounds.lastIndexOf(lastSound) + 1).map(line => value(line, 'cue'));
        }
        await menuItem(MENU.feed);
        await step(OK, { panel: 2, sleep: 1 });
        const smile = await activitySounds(OK, { act: 'smile', sleep: 0, ...unchanged }, 'room-full-smile');
        await menuItem(MENU.bath);
        const bath = await activitySounds(OK, { act: 'bath', ...unchanged }, 'room-bath');
        await menuItem(MENU.play);
        const fetch = await activitySounds(OK, { act: 'fetch', ...unchanged });
        const pat = await activitySounds(UP, { page: HOME, act: 'pat' }, 'room-petting', 750);
        for (const sounds of [smile, bath, fetch, pat]) assert.equal(sounds.length, 1);
        await devPreset(6);
        await menuItem(MENU.feed);
        await step(OK, { panel: 2 });
        const meal = await activitySounds(OK, { act: 'eat' });
        assert.equal(meal.length, 2, 'A real meal plays a bite and one burp; a full snack only plays the smile');
        assert.equal(new Set([...smile, ...bath, ...fetch, ...pat, ...meal]).size, 6, 'Activities use distinct cues');

        const deskLine = (await uart()).split('\n').filter(line => line.includes('Roam visit=2 x=191 y=208')).at(-1) || '';
        await devPreset(13);
        await page.waitForFunction(previous => document.querySelector('#uart-output').textContent.split('\n')
            .some(line => line !== previous && line.includes('Roam visit=2 x=191 y=208') &&
                (!previous || Number(line.match(/\((\d+)\)/)?.[1]) > Number(previous.match(/\((\d+)\)/)?.[1]))),
        deskLine, { timeout: 20000 });
        await shot('room-desk');

        await devPreset(8);
        await menuItem(MENU.room);
        await step(OK, { page: DECOR, spot: 0 });
        for (let spot = 1; spot <= 7; ++spot) {
            await step(OK, { page: DECOR, spot, sel: 0 });
            await step(DOWN, { page: DECOR, spot, sel: 1 });
            if (spot === 1 || spot === 2 || spot === 7) await shot(`room-decor-${spot}`);
        }
        await step(OK, { page: HOME }, true);
        console.log('PASS Help, hatch, settings, export, Field Notes, full care, wake, activity sounds, desk travel, decor');
    } finally {
        await browser.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
