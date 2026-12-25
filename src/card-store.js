const fs = require('fs');
const path = require('path');

const DEFAULT_DATA_DIR = path.join(__dirname, '../data');
const DEFAULT_CARDS_FILE = 'cards.json';
const BACKUP_CARDS_FILE = 'cards.json.bak';
const META_FILE = 'catalog-meta.json';
const LEGACY_CARDS_FILE = path.join(__dirname, '../public/data/cards.json');

let cardsCache = {
  filePath: null,
  mtimeMs: 0,
  cards: null
};

function getDataDir() {
  return process.env.DATA_DIR || DEFAULT_DATA_DIR;
}

function getCardsFilePath() {
  return path.join(getDataDir(), DEFAULT_CARDS_FILE);
}

function getBackupCardsFilePath() {
  return path.join(getDataDir(), BACKUP_CARDS_FILE);
}

function getCatalogMetaPath() {
  return path.join(getDataDir(), META_FILE);
}

function ensureDataDir() {
  fs.mkdirSync(getDataDir(), { recursive: true });
}

function readJsonFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw);
}

function normalizeCards(parsed) {
  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.filter(card => card && card.id && card.id !== 'UNKNOWN');
}

function readCardsFromDisk(filePath) {
  return normalizeCards(readJsonFile(filePath));
}

function invalidateCardsCache() {
  cardsCache = {
    filePath: null,
    mtimeMs: 0,
    cards: null
  };
}

function readCards() {
  const filePath = getCardsFilePath();

  if (!fs.existsSync(filePath) && fs.existsSync(LEGACY_CARDS_FILE)) {
    try {
      const legacyCards = readCardsFromDisk(LEGACY_CARDS_FILE);
      if (legacyCards.length > 0) {
        writeCards(legacyCards);
        return legacyCards;
      }
    } catch (error) {
      console.error(`Failed to migrate cards from ${LEGACY_CARDS_FILE}:`, error);
    }
  }

  if (!fs.existsSync(filePath)) {
    return [];
  }

  const stats = fs.statSync(filePath);
  if (cardsCache.cards && cardsCache.filePath === filePath && cardsCache.mtimeMs === stats.mtimeMs) {
    return cardsCache.cards;
  }

  try {
    const cards = readCardsFromDisk(filePath);
    cardsCache = {
      filePath,
      mtimeMs: stats.mtimeMs,
      cards
    };
    return cards;
  } catch (error) {
    const backupPath = getBackupCardsFilePath();
    if (fs.existsSync(backupPath)) {
      console.error(`Failed to read cards from ${filePath}, using backup:`, error);
      const cards = readCardsFromDisk(backupPath);
      cardsCache = {
        filePath,
        mtimeMs: stats.mtimeMs,
        cards
      };
      return cards;
    }

    throw error;
  }
}

function writeCards(cards) {
  ensureDataDir();
  const filePath = getCardsFilePath();
  const backupPath = getBackupCardsFilePath();
  const tempFilePath = `${filePath}.tmp`;
  const normalized = normalizeCards(cards);

  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, backupPath);
  }

  fs.writeFileSync(tempFilePath, JSON.stringify(normalized), 'utf-8');
  fs.renameSync(tempFilePath, filePath);
  invalidateCardsCache();
  return normalized;
}

function readCatalogMeta() {
  const filePath = getCatalogMetaPath();
  if (!fs.existsSync(filePath)) {
    return {
      totalCards: readCards().length,
      lastSyncedAt: null,
      lastSyncNewCards: 0,
      lastSyncUpdatedCards: 0
    };
  }

  try {
    return readJsonFile(filePath);
  } catch (error) {
    console.error(`Failed to read catalog metadata from ${filePath}:`, error);
    return {
      totalCards: readCards().length,
      lastSyncedAt: null,
      lastSyncNewCards: 0,
      lastSyncUpdatedCards: 0
    };
  }
}

function writeCatalogMeta(meta) {
  ensureDataDir();
  const filePath = getCatalogMetaPath();
  const tempFilePath = `${filePath}.tmp`;
  fs.writeFileSync(tempFilePath, JSON.stringify(meta, null, 2), 'utf-8');
  fs.renameSync(tempFilePath, filePath);
  return meta;
}

module.exports = {
  ensureDataDir,
  getCardsFilePath,
  invalidateCardsCache,
  readCards,
  readCatalogMeta,
  writeCards,
  writeCatalogMeta
};
