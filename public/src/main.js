const {
  ELEMENT_OPTIONS,
  PLAYSET_RARITIES,
  cardMatchesFilters,
  compareNumericStrings,
  compareRarity,
  enrichCard,
  getSelectedValues,
  loadInventoryWithMigration,
  mergeInventory,
  renderCardMarkup,
  saveCardCount,
  setOptions
} = window.Lycee;

const fetchButton = document.getElementById('fetch-cards');
const stopButton = document.getElementById('stop-fetch');
const fetchStatus = document.getElementById('fetch-status');
const cardContainer = document.getElementById('card-container');
const searchFilter = document.getElementById('search-filter');
const elementFilter = document.getElementById('element-filter');
const rarityFilter = document.getElementById('rarity-filter');
const seriesFilter = document.getElementById('series-filter');
const boosterFilter = document.getElementById('booster-filter');
const categoryFilter = document.getElementById('category-filter');
const ownedFilter = document.getElementById('owned-filter');
const costFilter = document.getElementById('cost-filter');
const exFilter = document.getElementById('ex-filter');
const apFilter = document.getElementById('ap-filter');
const dpFilter = document.getElementById('dp-filter');
const spFilter = document.getElementById('sp-filter');
const dmgFilter = document.getElementById('dmg-filter');
const addPlaysetButton = document.getElementById('add-playset');
const resultsSummary = document.getElementById('results-summary');
const loadMoreButton = document.getElementById('load-more');
const textModal = document.getElementById('text-modal');
const textModalTitle = document.getElementById('text-modal-title');
const textModalId = document.getElementById('text-modal-id');
const textModalBody = document.getElementById('text-modal-body');
const textModalClose = document.getElementById('text-modal-close');

let isFetching = false;
let allCards = [];
let inventoryCounts = {};
let syncPollTimer = null;
let renderedCount = 120;
const RENDER_PAGE_SIZE = 120;
const filterContainers = {
  element: elementFilter,
  rarity: rarityFilter,
  series: seriesFilter,
  booster: boosterFilter,
  category: categoryFilter,
  cost: costFilter,
  ex: exFilter,
  ap: apFilter,
  dp: dpFilter,
  sp: spFilter,
  dmg: dmgFilter
};

function setStatus(message, className = '') {
  fetchStatus.textContent = message;
  fetchStatus.className = `status ${className}`.trim();
}

function getCount(id) {
  return inventoryCounts[id] || 0;
}

function withCounts(cards) {
  return cards.map(card => ({
    ...card,
    count: getCount(card.id)
  }));
}

async function loadCards() {
  const response = await fetch('/api/cards', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Failed to load cards');
  }

  allCards = (await response.json()).map(enrichCard);
  populateFilters(allCards);
  renderedCount = RENDER_PAGE_SIZE;
  renderCards();
  return allCards;
}

function renderCards() {
  const cards = getFilteredCards();
  const visibleCards = cards.slice(0, renderedCount);
  cardContainer.innerHTML = visibleCards.map(card => renderCardMarkup(card, card.count)).join('');
  resultsSummary.textContent = `Showing ${visibleCards.length} of ${cards.length} matching cards`;
  loadMoreButton.hidden = visibleCards.length >= cards.length;
  loadMoreButton.disabled = visibleCards.length >= cards.length;
  addPlaysetButton.disabled = getSelectedValues(boosterFilter).length !== 1;
}

async function startSync() {
  if (isFetching) {
    return;
  }

  isFetching = true;
  fetchButton.disabled = true;
  stopButton.disabled = false;
  fetchButton.textContent = 'Syncing...';
  setStatus('Starting full catalog sync...', 'loading');

  try {
    const response = await fetch('/api/fetch-cards', { method: 'POST' });
    const result = await response.json();

    if (!response.ok || result.error) {
      throw new Error(result.error || 'Failed to start sync');
    }

    beginStatusPolling();
  } catch (error) {
    isFetching = false;
    fetchButton.disabled = false;
    stopButton.disabled = true;
    fetchButton.textContent = 'Sync Cards';
    setStatus(`Error fetching cards: ${error.message}`, 'error');
  }
}

function beginStatusPolling() {
  stopStatusPolling();
  pollSyncStatus();
  syncPollTimer = setInterval(pollSyncStatus, 2000);
}

function stopStatusPolling() {
  if (syncPollTimer) {
    clearInterval(syncPollTimer);
    syncPollTimer = null;
  }
}

async function pollSyncStatus() {
  try {
    const response = await fetch('/api/sync-status', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error('Failed to read sync status');
    }

    const status = await response.json();
    updateSyncUi(status);

    if (!status.running) {
      stopStatusPolling();
      isFetching = false;
      fetchButton.disabled = false;
      stopButton.disabled = true;
      fetchButton.textContent = 'Sync Cards';

      if (status.stage === 'complete' || status.stage === 'saved' || status.stage === 'stopped') {
        await loadCards();
      }
    }
  } catch (error) {
    stopStatusPolling();
    isFetching = false;
    fetchButton.disabled = false;
    stopButton.disabled = true;
    fetchButton.textContent = 'Sync Cards';
    setStatus(`Error reading sync status: ${error.message}`, 'error');
  }
}

function updateSyncUi(status) {
  if (status.running) {
    const pageText = status.page ? ` Page ${status.page}.` : '';
    const newCardsText = typeof status.newCards === 'number' ? ` New cards: ${status.newCards}.` : '';
    setStatus(`${status.message || 'Syncing...'}${pageText}${newCardsText}`, 'loading');
    return;
  }

  if (status.stage === 'error') {
    setStatus(`Sync failed: ${status.error || status.message || 'Unknown error'}`, 'error');
    return;
  }

  if (status.stage === 'stopped') {
    setStatus(`Sync stopped. Added ${status.newCards || 0} new cards. Total cards: ${status.totalCards || allCards.length}.`, 'success');
    return;
  }

  if (status.stage === 'complete' || status.stage === 'saved') {
    const updatedText = status.updatedCards ? ` Updated cards: ${status.updatedCards}.` : '';
    setStatus(`Sync complete. Added ${status.newCards || 0} new cards.${updatedText} Total cards: ${status.totalCards || allCards.length}.`, 'success');
  }
}

fetchButton.addEventListener('click', () => {
  startSync();
});

stopButton.addEventListener('click', async () => {
  try {
    await fetch('/api/stop-fetch', { method: 'POST' });
    stopButton.disabled = true;
    setStatus('Stopping fetch after the current page finishes...', 'loading');
  } catch (error) {
    setStatus(`Error stopping fetch: ${error.message}`, 'error');
  }
});

Promise.all([loadInventoryWithMigration(), loadCards()])
  .then(([counts]) => {
    inventoryCounts = counts;
    renderCards();
    pollSyncStatus();
  })
  .catch(error => {
    setStatus(`Error loading cards: ${error.message}`, 'error');
  });

function populateFilters(cards) {
  setOptions(elementFilter, [...ELEMENT_OPTIONS, ...cards.flatMap(card => card.elements)]);
  setOptions(rarityFilter, cards.map(card => card.rarity), compareRarity);
  setOptions(seriesFilter, cards.flatMap(card => card.seriesCodes));
  setOptions(boosterFilter, cards.map(card => card.booster).filter(Boolean));
  setOptions(categoryFilter, cards.map(card => card.category).filter(Boolean));
  setOptions(costFilter, cards.map(card => card.costValue).filter(Boolean), compareNumericStrings);
  setOptions(exFilter, cards.map(card => card.exValue).filter(Boolean), compareNumericStrings);
  setOptions(apFilter, cards.map(card => card.apValue).filter(Boolean), compareNumericStrings);
  setOptions(dpFilter, cards.map(card => card.dpValue).filter(Boolean), compareNumericStrings);
  setOptions(spFilter, cards.map(card => card.spValue).filter(Boolean), compareNumericStrings);
  setOptions(dmgFilter, cards.map(card => card.dmgValue).filter(Boolean), compareNumericStrings);
}

function getFilteredCards() {
  const filters = {
    query: searchFilter.value,
    elements: new Set(getSelectedValues(elementFilter)),
    rarities: new Set(getSelectedValues(rarityFilter)),
    series: new Set(getSelectedValues(seriesFilter)),
    boosters: new Set(getSelectedValues(boosterFilter)),
    categories: new Set(getSelectedValues(categoryFilter)),
    costs: new Set(getSelectedValues(costFilter)),
    owned: ownedFilter.value,
    ex: new Set(getSelectedValues(exFilter)),
    ap: new Set(getSelectedValues(apFilter)),
    dp: new Set(getSelectedValues(dpFilter)),
    sp: new Set(getSelectedValues(spFilter)),
    dmg: new Set(getSelectedValues(dmgFilter))
  };

  return withCounts(allCards).filter(card => cardMatchesFilters(card, filters));
}

async function updateCount(id, value) {
  try {
    inventoryCounts = await saveCardCount(id, value);
    renderCards();
  } catch (error) {
    setStatus(`Error saving inventory: ${error.message}`, 'error');
  }
}

Object.values(filterContainers).forEach(container => {
  container.addEventListener('change', event => {
    if (event.target.matches('input[type="checkbox"]')) {
      renderedCount = RENDER_PAGE_SIZE;
      renderCards();
    }
  });
});

searchFilter.addEventListener('input', () => {
  renderedCount = RENDER_PAGE_SIZE;
  renderCards();
});

ownedFilter.addEventListener('change', () => {
  renderedCount = RENDER_PAGE_SIZE;
  renderCards();
});

loadMoreButton.addEventListener('click', () => {
  renderedCount += RENDER_PAGE_SIZE;
  renderCards();
});

addPlaysetButton.addEventListener('click', async () => {
  const selectedBoosters = getSelectedValues(boosterFilter);
  if (selectedBoosters.length !== 1) {
    setStatus('Select exactly one booster first to add a playset.', 'error');
    return;
  }

  const booster = selectedBoosters[0];
  const playsetCards = allCards.filter(card => card.booster === booster && PLAYSET_RARITIES.has(card.rarity));
  const nextCounts = { ...inventoryCounts };
  playsetCards.forEach(card => {
    nextCounts[card.id] = 4;
  });

  try {
    inventoryCounts = await mergeInventory(nextCounts, false);
    setStatus(`Added playset entries for ${playsetCards.length} KR/SR/R/U/C cards from ${booster}.`, 'success');
    renderCards();
  } catch (error) {
    setStatus(`Error saving playset: ${error.message}`, 'error');
  }
});

cardContainer.addEventListener('change', event => {
  const input = event.target.closest('input[data-count-id]');
  if (!input) {
    return;
  }
  updateCount(input.dataset.countId, input.value);
});

cardContainer.addEventListener('click', event => {
  const button = event.target.closest('.text-expand-button');
  if (!button) {
    return;
  }

  const card = allCards.find(item => item.id === button.dataset.cardId);
  if (!card) {
    return;
  }

  textModalId.textContent = card.id;
  textModalTitle.textContent = card.name;
  textModalBody.textContent = card.originalTextDisplay || 'Official Japanese card text will appear after the next successful sync.';
  textModal.showModal();
});

textModalClose.addEventListener('click', () => {
  textModal.close();
});

textModal.addEventListener('click', event => {
  if (event.target === textModal) {
    textModal.close();
  }
});
