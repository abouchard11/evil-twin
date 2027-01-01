import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(readFileSync(new URL('../site/file-check.js', import.meta.url), 'utf8'), { window });
const compare = (...names) => JSON.parse(JSON.stringify(window.FileCheck.compare(...names)));

test('equal counts do not hide a missing or unexpected deed', () => {
  assert.deepEqual(compare(['deed-101.pdf', 'deed-102.pdf'], ['deed-101.pdf', 'deed-103.pdf']), {
    missing: ['deed-102.pdf'],
    unexpected: ['deed-103.pdf'],
    duplicateExpected: [],
    duplicateActual: [],
    invalidExpected: [],
    invalidActual: []
  });
});

test('case and surrounding spaces are ignored, while internal filename spaces are significant', () => {
  const result = compare([' DEED 101.pdf ', 'deed  102.pdf'], ['deed 101.PDF', 'deed 102.pdf']);
  assert.deepEqual(result.missing, ['deed  102.pdf']);
  assert.deepEqual(result.unexpected, ['deed 102.pdf']);
});

test('duplicates appear on either side and preserve the first displayed name', () => {
  const result = compare(['Deed.pdf', ' deed.PDF'], ['DEED.pdf', 'deed.pdf', 'deed.pdf']);
  assert.deepEqual(result.duplicateExpected, ['Deed.pdf (2 times)']);
  assert.deepEqual(result.duplicateActual, ['DEED.pdf (3 times)']);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.unexpected, []);
});

test('paths and non-PDF names are flagged, and blank input is ignored', () => {
  const result = compare(['', 'dir/deed.pdf', 'dir\\deed.pdf', 'deed.pdf'], ['  ', 'deed.pdf.exe']);
  assert.deepEqual(result.invalidExpected, ['dir/deed.pdf', 'dir\\deed.pdf']);
  assert.deepEqual(result.invalidActual, ['deed.pdf.exe']);
  assert.deepEqual(result.missing, ['deed.pdf']);
  assert.deepEqual(result.unexpected, []);
});

test('Mac Unicode variants match without changing displayed filenames', () => {
  assert.deepEqual(compare(['José.pdf'], ['Jose\u0301.PDF']).missing, []);
});
