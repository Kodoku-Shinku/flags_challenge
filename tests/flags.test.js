import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { flags } from '../docs/src/js/flags.js';

const docsRoot = resolve('docs');

test('flag catalog has unique codes and complete metadata', () => {
    assert.ok(flags.length >= 200);
    assert.equal(new Set(flags.map(flag => flag.code)).size, flags.length);
    for (const flag of flags) {
        assert.ok(flag.name, `Missing name for ${flag.code}`);
        assert.ok(flag.continent, `Missing continent for ${flag.code}`);
        assert.match(flag.code, /^[A-Z-]+$/, `Invalid code: ${flag.code}`);
    }
});

test('every catalog entry resolves to an existing local image', async () => {
    await Promise.all(flags.map(async flag => {
        assert.ok(flag.url.startsWith('assets/images/flags/'), `Unexpected URL: ${flag.url}`);
        await access(resolve(docsRoot, flag.url));
    }));
});
