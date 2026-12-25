const express = require('express');
const path = require('path');
const zlib = require('zlib');
const scrapeAndUpdateCards = require('./scraper');
const {
  ensureDataDir,
  readCards,
  readCatalogMeta
} = require('./card-store');
const {
  mergeCounts,
  readInventory,
  setCardCount
} = require('./inventory-store');

const app = express();
const port = Number(process.env.PORT) || 8000;
const syncToken = process.env.SYNC_TOKEN || '';
let shouldStopFetch = false;
let activeFetchPromise = null;
let syncState = {
  running: false,
  stage: 'idle',
  page: 0,
  message: 'Idle',
  newCards: 0,
  updatedCards: 0,
  totalCards: 0,
  startedAt: null,
  finishedAt: null,
  error: null
};

function updateSyncState(patch) {
  syncState = {
    ...syncState,
    ...patch
  };
}

function requireSyncAuth(req, res, next) {
  if (!syncToken) {
    next();
    return;
  }

  const provided = req.get('x-sync-token') || '';
  if (provided !== syncToken) {
    res.status(401).json({ error: 'Sync token required' });
    return;
  }

  next();
}

function sendJson(req, res, payload) {
  const body = JSON.stringify(payload);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');

  res.set('Cache-Control', 'no-store');
  res.set('Content-Type', 'application/json; charset=utf-8');

  if (acceptEncoding.includes('gzip')) {
    zlib.gzip(body, (error, buffer) => {
      if (error) {
        res.status(500).json({ error: 'Failed to compress response' });
        return;
      }

      res.set('Content-Encoding', 'gzip');
      res.send(buffer);
    });
    return;
  }

  res.send(body);
}

ensureDataDir();

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/api/health', (req, res) => {
  const meta = readCatalogMeta();
  let totalCards = meta.totalCards || 0;
  try {
    totalCards = readCards().length;
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message || 'Failed to read cards' });
    return;
  }

  res.json({
    ok: true,
    totalCards,
    lastSyncedAt: meta.lastSyncedAt || null
  });
});

function requireKnownCardIds(ids) {
  const knownIds = new Set(readCards().map(card => card.id));
  const unknown = ids.filter(id => !knownIds.has(id));
  if (unknown.length > 0) {
    throw new Error(`Unknown card ID: ${unknown[0]}`);
  }
}

app.get('/api/cards', (req, res) => {
  try {
    sendJson(req, res, readCards());
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to read cards' });
  }
});

app.get('/api/inventory', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(readInventory());
});

app.put('/api/inventory/:cardId', (req, res) => {
  try {
    requireKnownCardIds([req.params.cardId]);
    const inventory = setCardCount(req.params.cardId, req.body?.count);
    res.json(inventory);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to update inventory' });
  }
});

app.post('/api/inventory/merge', (req, res) => {
  try {
    const counts = req.body?.counts || {};
    requireKnownCardIds(Object.keys(counts));
    const inventory = mergeCounts(counts, { replace: Boolean(req.body?.replace) });
    res.json(inventory);
  } catch (error) {
    res.status(400).json({ error: error.message || 'Failed to merge inventory' });
  }
});

app.post('/api/stop-fetch', requireSyncAuth, (req, res) => {
  shouldStopFetch = true;
  console.log('Stop signal received');
  res.json({ message: 'Stop signal sent' });
});

app.post('/api/fetch-cards', requireSyncAuth, async (req, res) => {
  try {
    if (!activeFetchPromise) {
      console.log('Starting card fetch process...');
      shouldStopFetch = false;
      updateSyncState({
        running: true,
        stage: 'starting',
        page: 0,
        message: 'Starting card fetch process...',
        newCards: 0,
        updatedCards: 0,
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: null
      });
      activeFetchPromise = scrapeAndUpdateCards(
        () => shouldStopFetch,
        progress => {
          updateSyncState({
            ...progress,
            running: !['saved', 'complete', 'stopped', 'error'].includes(progress.stage)
          });
        }
      )
        .then(result => {
          updateSyncState({
            running: false,
            stage: result.stopped ? 'stopped' : 'complete',
            message: result.stopped ? 'Sync stopped by user' : 'Sync complete',
            newCards: result.newCards,
            updatedCards: result.updatedCards,
            totalCards: result.totalCards,
            finishedAt: new Date().toISOString(),
            error: null
          });
          return result;
        })
        .catch(error => {
          updateSyncState({
            running: false,
            stage: 'error',
            message: error.message || 'Sync failed',
            error: error.message || 'Sync failed',
            finishedAt: new Date().toISOString()
          });
        })
        .finally(() => {
          activeFetchPromise = null;
        });
    } else {
      console.log('Fetch already in progress, joining existing run...');
    }

    res.status(202).json({
      started: true,
      running: true,
      ...syncState
    });
  } catch (error) {
    console.error('Error during card fetch:', error);
    res.status(500).json({
      error: error.message || 'Failed to fetch new cards'
    });
  }
});

app.get('/api/sync-status', (req, res) => {
  res.json(syncState);
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
