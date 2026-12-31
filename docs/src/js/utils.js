// Utilities for normalizing and validating answers

/**
 * Remove accents/diacritics and convert to lowercase.
 * Returns an empty string for null/undefined.
 */
function removeAccents(str) {
    if (str === null || str === undefined) return '';
    return String(str).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Normalize and clean an answer string for comparison.
 * Keeps letters a-z, spaces, hyphens and apostrophes.
 */
function normalizeAnswer(str) {
    if (str === null || str === undefined) return '';
    return removeAccents(String(str).trim()).replace(/\s+/g, ' ');
}

/** Accept letters, combining marks, whitespace, hyphens and apostrophes only. */
function isValidAnswerInput(str) {
    if (str === null || str === undefined) return false;
    const value = String(str).trim();
    return value.length > 0 && /^[\p{L}\p{M}\s'-]+$/u.test(value);
}

export { removeAccents, normalizeAnswer, isValidAnswerInput };
