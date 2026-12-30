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
        const lines = async () => (await uart()).split('\n')
            .filter(line => line.includes('blobby-dev: page=') && line.includes(' scroll='));
        const value = (line, key) => line?.match(new RegExp(` ${key}=(\\S+)`))?.[1];
        async function expect(fields, after = '', timeout = 10000) {
            const end = Date.now() + timeout;
            do {
                const logs = await lines();
                const start = after ? logs.lastIndexOf(after) + 1 : 0;
                const match = logs.slice(start).find(line => Object.entries(fields).every(([key, val]) =>
                    value(line, key) === String(val)));
                if (match) return match;
                assert(Date.now() < end, `Expected ${JSON.stringify(fields)}. Last: ${logs.at(-1)}`);
                await page.waitForTimeout(70);
            } while (true);
        }
        async function press(key, hold = false) {
            await page.keyboard.down(key);
            await page.waitForTimeout(hold ? 900 : 80);
            await page.keyboard.up(key);
            await page.waitForTimeout(hold ? 150 : 260);
        }
        async function step(key, fields, hold = false) {
            const after = (await lines()).at(-1) || '';
            await press(key, hold);
            return expect(fields, after);
        }
        async function shot(name) {
            const dir = process.env.BLOBBY_SCREENSHOTS;
            if (!dir) return;
            await fs.mkdir(dir, { recursive: true });
            await page.waitForTimeout(400);
            await page.locator('#qemu-display').screenshot({ path: path.join(dir, `${name}.png`) });
        }
        const [UP, DOWN, OK] = ['ArrowUp', 'ArrowDown', 'Enter'];
        const [HOME, , NOTES, READ, QUIZ, TAKEAWAY, , , SETTINGS, , , , HELP, HOW, ABOUT, EXPORT] =
            Array.from({ length: 16 }, (_, i) => i);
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
        await step(OK, { panel: 1 });
        await step(UP, { menu: 13 });
        await step(UP, { menu: 12 });
        await step(OK, { page: SETTINGS });
        await step(UP, { page: SETTINGS, sel: 6 });
        await step(UP, { page: SETTINGS, sel: 5 });
        await step(OK, { page: SETTINGS, sel: 5, muted: 1 });
        await shot('muted');
        const cues = async () => (await uart()).match(/blobby-dev: Sound cue=/g)?.length ?? 0;
        const silent = await cues();
        await step(DOWN, { page: SETTINGS, sel: 6, muted: 1 });
        await step(UP, { page: SETTINGS, sel: 5, muted: 1 });
        assert.equal(await cues(), silent, 'Muted menu navigation must not queue sounds');
        await step(OK, { page: SETTINGS, sel: 5, muted: 0 });
        await step(DOWN, { page: SETTINGS, sel: 6 });
        assert((await cues()) > silent, 'Unmuted menu navigation should queue feedback');
        await step(OK, { page: EXPORT, net: 'Off' });
        await shot('export');
        await step(OK, { page: EXPORT, net: 'Setup' });
        await shot('download');
        await step(OK, { page: SETTINGS, sel: 6, net: 'Off' }, true);
        await step(OK, { page: HOME }, true);
        await step(OK, { panel: 1 });
        for (const menu of [11, 10, 9, 8, 7]) await step(UP, { menu });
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
        console.log('PASS Help, hatch, sound setting, export hotspot, quiz replay, long reading, puzzle, joke');
    } finally {
        await browser.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
