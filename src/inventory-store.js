const fs = require('fs');
const path = require('path');

const INVENTORY_FILE = 'inventory.json';
const CARD_ID_RE = /^LO-\d{4,5}(?:-?[A-Z])?$/;
const MAX_INVENTORY_CARDS = 20000;

function assertCardId(id) {
  if (!CARD_ID_RE.test(String(id || ''))) {
    throw new Error('Invalid card ID');
  }
}

function getDataDir() {
  return process.env.DATA_DIR || path.join(__dirname, '../data');
}

function getInventoryFilePath() {
  return path.join(getDataDir(), INVENTORY_FILE);
}

function ensureDataDir() {
  fs.mkdirSync(getDataDir(), { recursive: true });
}

function emptyInventory() {
  return {
    counts: {},
    updatedAt: null
  };
}

function normalizeCount(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }

  return Math.min(parsed, 99);
}

function normalizeCounts(counts) {
  const normalized = {};
  if (!counts || typeof counts !== 'object') {
    return normalized;
  }

  for (const [id, value] of Object.entries(counts)) {
    if (!CARD_ID_RE.test(String(id || ''))) {
      continue;
    }
    const count = normalizeCount(value);
    if (count > 0) {
      normalized[id] = count;
    }
  }

  if (Object.keys(normalized).length > MAX_INVENTORY_CARDS) {
    throw new Error('Inventory is too large');
  }

  return normalized;
}

function readInventory() {
  const filePath = getInventoryFilePath();
  if (!fs.existsSync(filePath)) {
    return emptyInventory();
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return {
      counts: normalizeCounts(parsed.counts || parsed),
      updatedAt: parsed.updatedAt || null
    };
  } catch (error) {
    console.error(`Failed to read inventory from ${filePath}:`, error);
    return emptyInventory();
  }
}

function writeInventory(counts) {
  ensureDataDir();
  const filePath = getInventoryFilePath();
  const tempFilePath = `${filePath}.tmp`;
  const payload = {
    counts: normalizeCounts(counts),
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(tempFilePath, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tempFilePath, filePath);
  return payload;
}

function setCardCount(id, value) {
  const inventory = readInventory();
  const count = normalizeCount(value);

  if (!id) {
    throw new Error('Card ID is required');
  }

  assertCardId(id);

  if (count > 0) {
    if (!inventory.counts[id] && Object.keys(inventory.counts).length >= MAX_INVENTORY_CARDS) {
      throw new Error('Inventory is too large');
    }
    inventory.counts[id] = count;
  } else {
    delete inventory.counts[id];
  }

  return writeInventory(inventory.counts);
}

function mergeCounts(counts, { replace = false } = {}) {
  const inventory = replace ? emptyInventory() : readInventory();
  const nextCounts = replace ? {} : { ...inventory.counts };

  for (const [id, value] of Object.entries(normalizeCounts(counts))) {
    nextCounts[id] = value;
  }

  if (!replace) {
    for (const [id, value] of Object.entries(counts || {})) {
      if (normalizeCount(value) === 0) {
        delete nextCounts[id];
      }
    }
  }

  return writeInventory(nextCounts);
}

module.exports = {
  getInventoryFilePath,
  mergeCounts,
  normalizeCount,
  readInventory,
  setCardCount,
  writeInventory
};
