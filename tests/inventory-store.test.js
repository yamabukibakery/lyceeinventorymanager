const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('inventory store writes counts and ignores zero values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lycee-inventory-'));
  process.env.DATA_DIR = dir;
  delete require.cache[require.resolve('../src/inventory-store')];
  const store = require('../src/inventory-store');

  store.setCardCount('LO-0001', 3);
  store.setCardCount('LO-0001A', 0);
  const inventory = store.readInventory();

  assert.equal(inventory.counts['LO-0001'], 3);
  assert.equal(inventory.counts['LO-0001A'], undefined);

  store.mergeCounts({ 'LO-0001': 4, 'LO-7011-A': 2 });
  const merged = store.readInventory();
  assert.equal(merged.counts['LO-0001'], 4);
  assert.equal(merged.counts['LO-7011-A'], 2);

  assert.throws(() => store.setCardCount('not-a-card', 1), /Invalid card ID/);
  store.mergeCounts({ 'javascript:alert(1)': 9, 'LO-0001': 5 });
  assert.equal(store.readInventory().counts['LO-0001'], 5);
  assert.equal(store.readInventory().counts['javascript:alert(1)'], undefined);
});
