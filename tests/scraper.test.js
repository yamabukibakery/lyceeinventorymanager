const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseCardPage, parseCardsFromHtml, CARD_ID_RE } = require('../src/scraper');

function readFixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

test('card ID pattern accepts hyphen and no-hyphen suffixes', () => {
  assert.equal(CARD_ID_RE.test('LO-7011-A'), true);
  assert.equal(CARD_ID_RE.test('LO-0001'), true);
  assert.equal(CARD_ID_RE.test('LO-0001A'), true);
  assert.equal(CARD_ID_RE.test('LO-0001K'), true);
  assert.equal(CARD_ID_RE.test('UNKNOWN'), false);
});

test('parses a current hyphenated official card', () => {
  const parsed = parseCardPage(readFixture('hyphen-card.html'));
  assert.equal(parsed.rowCount, 1);
  assert.deepEqual(parsed.skippedIds, []);
  assert.equal(parsed.cards[0].id, 'LO-7011-A');
  assert.match(parsed.cards[0].name, /夜乃/);
  assert.equal(parsed.cards[0].rarity, 'P');
  assert.ok(parsed.cards[0].originalTextDisplay.length > 0);
});

test('parses an older no-hyphen official card', () => {
  const cards = parseCardsFromHtml(readFixture('nohyphen-card.html'));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, 'LO-0001A');
  assert.match(cards[0].name, /アルトリア/);
});

test('parses official cards whose image cell uses rowspan 6', () => {
  const parsed = parseCardPage(readFixture('rowspan6-card.html'));
  assert.equal(parsed.rowCount, 1);
  assert.equal(parsed.listedCount, 1);
  assert.deepEqual(parsed.skippedIds, []);
  assert.equal(parsed.cards[0].id, 'LO-2347-S');
  assert.match(parsed.cards[0].name, /孫尚香/);
  assert.match(parsed.cards[0].originalTextDisplay, /チーム/);
  assert.match(parsed.cards[0].originalTextDisplay, /孫呉の血脈/);
});
