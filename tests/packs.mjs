import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, packMeta } from '../deploy/lib/packs.js';

test('published Pro packs provide manual guidance and preserve transcript recipe names', () => {
  assert.deepEqual(PACKS.map(pack => [pack.id, pack.recipe.name]), [
    ['dental-insurance', 'dental-insurance-verification'],
    ['freight-carrier-onboarding', 'freight-carrier-onboarding'],
    ['county-deed-records', 'county-deed-records'],
  ]);
  for (const pack of PACKS) {
    const {recipe} = pack;
    assert.match(packMeta(pack).name, /guided template/i);
    assert.match(packMeta(pack).summary, /guided template/i);
    assert.match(recipe.title, /guided template/i);
    assert.deepEqual(Object.keys(recipe.vars), ['portal_timeout']);
    assert.equal(recipe.steps.filter(step=>step.captcha).length, 1);
    assert.match(packMeta(pack).size, /KB$/);
    for (const step of recipe.steps.filter(s=>s.log)) {
      assert.deepEqual(Object.keys(step), ['log']);
      assert.doesNotMatch(step.log, /{{|authority confirmed|row appended|packet ready|portal signed in/i);
    }
    assert.match(recipe.steps.at(-1).log, /outcome unverified/i);
  }
});
