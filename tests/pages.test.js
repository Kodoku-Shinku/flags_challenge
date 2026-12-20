import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

for (const page of ['index', 'singleplayer', 'multiplayer']) {
    test(`${page}: local resources and navigation targets exist`, async () => {
        const html = await readFile(resolve('docs', `${page}.html`), 'utf8');
        const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
        assert.equal(new Set(ids).size, ids.length, 'Duplicate element IDs');
        assert.match(html, /src\/css\/design\.css/);
        assert.match(html, /<main\b/);
        for (const [, target] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
            if (target.startsWith('#')) {
                assert.ok(ids.includes(target.slice(1)), `Unknown anchor: ${target}`);
            } else if (target.startsWith('/socket.io/')) {
                continue;
            } else {
                await access(resolve('docs', target));
            }
        }
    });
}

for (const mode of ['singleplayer', 'multiplayer']) {
    test(`${mode}: game controller elements survive the redesign`, async () => {
        const html = await readFile(resolve('docs', `${mode}.html`), 'utf8');
        const scriptName = mode === 'multiplayer' ? 'online-multiplayer.js' : `${mode}.js`;
        const script = await readFile(resolve('docs/src/js', scriptName), 'utf8');
        for (const [, id] of script.matchAll(/getElementById\('([^']+)'\)/g)) {
            assert.ok(html.includes(`id="${id}"`), `Missing controller element: ${id}`);
        }
    });
}
