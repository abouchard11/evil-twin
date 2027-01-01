import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const context = { window: {} };
for (const name of ['workflows', 'guide']) {
  vm.runInNewContext(fs.readFileSync(new URL('../site/' + name + '.js', import.meta.url), 'utf8'), context);
}
const {listings, industries, search, related} = context.window.EvilGuide;
assert.equal(industries.length,20);
assert.equal(new Set([...listings,...industries].map(i=>i.id)).size,254);
for (const group of industries) {
  assert.equal(group.starts.length,3);
  for (const item of group.starts) assert.equal(item.industry,group.name);
}
for (const [phrase, expected] of [
  ["which deed didn't download", 'county-files'],
  ['I have a folder of deed PDFs, did I get them all?', 'county-files'],
  ['free mortgage forms', null], ['repair my corrupt PDFs',null],
  ['I need deeds','recorder-deed-and-mortgage-pulls'],
  ['who owns this parcel?', 'assessor-parcel-records'],
  ['are my downloads complete?', 'county-files'],
  ['property owner by address', 'assessor-parcel-records'],
  ['find houses with unpaid property taxes','county-tax-delinquent-list-pulls'],
  ['compare two dental eligibility exports','dental-recheck'],
  ['carrier insurance dates before pickup','freight-expiry'],
  ['get mortgages from the county recorder','recorder-deed-and-mortgage-pulls'],
  ['downlod the deed','recorder-deed-and-mortgage-pulls'],
  ['find property boundaries','gis-and-parcel-map-downloads'],
  ['I want to hire a wedding photographer',null],
  ['real estate',null],['insurance',null],['xyzzy',null],['',null]
]) {
  const {items, recommend} = search(phrase);
  assert.equal(recommend, !!expected, phrase+' confidence: '+items[0]?.id);
  if (expected) assert(items[0].id.endsWith(expected),phrase + ' → '+items[0]?.id);
}
const recorder = search('I need deeds').items[0];
assert.equal(related(recorder).item.id,'county-files');
assert.equal(related(related(recorder).item),null);
assert.equal(related(listings.find(item=>item.title==='Patient recall and reminders')),null);
for (const item of listings) {
  assert(search(item.title).items.some(hit=>hit.id===item.id),item.title);
  const follow = related(item);
  if (follow) assert(follow.reason && follow.item && follow.item !== item);
}
for (const phrase of ['ship a piano','tax returns','turn my one 1700 page county PDF into a spreadsheet','Make a PDF out of my Excel spreadsheet','Did I get the right deed?']) {
  assert.equal(search(phrase).recommend,false,phrase);
}
assert.match(search('list of empty homes with absentee owners').items[0].title,/Absentee/);
console.log('PASS — industry starts, search confidence, 234 titles, optional handoffs');
