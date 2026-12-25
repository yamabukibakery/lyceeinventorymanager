const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadLycee() {
  const source = fs.readFileSync(path.join(__dirname, '../public/src/lycee.js'), 'utf8');
  const context = { window: {}, console };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.window.Lycee;
}

test('combo attributes match a single selected element', () => {
  const Lycee = loadLycee();
  const card = Lycee.enrichCard({
    id: 'LO-TEST',
    name: 'combo',
    attribute: '雪月花宙日',
    version: 'ビジュアルアーツ 2.0 サガプラネッツEdition(SP VA)',
    cost: '雪雪',
    originalTextDisplay: 'text'
  });

  assert.equal(Lycee.cardMatchesFilters(card, { elements: new Set(['雪']) }), true);
  assert.equal(Lycee.cardMatchesFilters(card, { elements: new Set(['無']) }), false);
  assert.equal(card.seriesCodes.join(','), 'SP,VA');
  assert.equal(Lycee.cardMatchesFilters(card, { series: new Set(['VA']) }), true);
});

test('dash costs stay distinct from cost 1', () => {
  const Lycee = loadLycee();
  const card = Lycee.enrichCard({
    id: 'LO-TEST',
    name: 'event',
    attribute: '花',
    cost: '-',
    version: 'ゆずソフト 1.0(YUZ)'
  });

  assert.equal(card.costValue, '-');
  assert.equal(Lycee.cardMatchesFilters(card, { costs: new Set(['1']) }), false);
  assert.equal(Lycee.cardMatchesFilters(card, { costs: new Set(['-']) }), true);
});
