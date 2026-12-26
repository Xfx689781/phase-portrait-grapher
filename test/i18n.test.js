const test = require('node:test');
const assert = require('node:assert/strict');
const TEXT = require('../src/i18n.js');

const shape = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? shape(v, at + k + '.') : [at + k + (v.includes('{d}') ? ' {d}' : '')])).sort();

for (const lang of Object.keys(TEXT)) test(`${lang} has exactly the same keys and placeholders as en`, () => {
  assert.deepEqual(shape(TEXT[lang]), shape(TEXT.en));
  assert.ok(!JSON.stringify(TEXT[lang]).includes('""'));
});
