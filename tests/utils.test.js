import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidAnswerInput, normalizeAnswer, removeAccents } from '../docs/src/js/utils.js';

test('removeAccents handles accents, combining marks, and empty values', () => {
    assert.equal(removeAccents('España'), 'espana');
    assert.equal(removeAccents('A\u0301'), 'a');
    assert.equal(removeAccents(null), '');
    assert.equal(removeAccents(undefined), '');
});

test('normalizeAnswer trims and collapses whitespace without deleting input', () => {
    assert.equal(normalizeAnswer('  ESPAÑA   DEL\tMAR '), 'espana del mar');
    assert.equal(normalizeAnswer('Costa de Marfil'), 'costa de marfil');
    assert.equal(normalizeAnswer(null), '');
});

test('isValidAnswerInput accepts letters and supported separators', () => {
    for (const answer of ['España', 'Timor Oriental', 'Guinea-Bisáu', "Côte d'Ivoire", 'Åland']) {
        assert.equal(isValidAnswerInput(answer), true, answer);
    }
});

test('isValidAnswerInput rejects empty input and characters it must not silently strip', () => {
    for (const answer of ['', '   ', 'España123', '@España!', '<script>', 'Brasil🙂']) {
        assert.equal(isValidAnswerInput(answer), false, answer);
    }
});
