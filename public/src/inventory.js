const {
  cardMatchesFilters,
  compareNumericStrings,
  compareRarity,
  downloadCsv,
  enrichCard,
  getSelectedValues,
  loadInventoryWithMigration,
  mergeInventory,
  parseCsv,
  renderCardMarkup,
  saveCardCount,
  setOptions
} = window.Lycee;

const inventoryList = document.getElementById('inventory-list');
const inventorySummary = document.getElementById('inventory-summary');
const inventorySearch = document.getElementById('inventory-search');
const elementFilter = document.getElementById('inventory-element');
const rarityFilter = document.getElementById('inventory-rarity');
const seriesFilter = document.getElementById('inventory-series');
const boosterFilter = document.getElementById('inventory-booster');
const categoryFilter = document.getElementById('inventory-category');
const costFilter = document.getElementById('inventory-cost');
const exportButton = document.getElementById('export-inventory');
const importInput = document.getElementById('import-inventory');
const textModal = document.getElementById('text-modal');
const textModalTitle = document.getElementById('text-modal-title');
const textModalId = document.getElementById('text-modal-id');
const textModalBody = document.getElementById('text-modal-body');
const textModalClose = document.getElementById('text-modal-close');

const filterContainers = [
  elementFilter,
  rarityFilter,
  seriesFilter,
  boosterFilter,
  categoryFilter,
  costFilter
];

let ownedCards = [];
let inventoryCounts = {};

async function loadInventoryPage() {
  const [cardsResponse, counts] = await Promise.all([
    fetch('/api/cards', { cache: 'no-store' }),
    loadInventoryWithMigration()
  ]);

  if (!cardsResponse.ok) {
    throw new Error('Failed to load cards');
  }

  inventoryCounts = counts;
  const cards = await cardsResponse.json();
  ownedCards = cards
    .map(card => ({
      ...enrichCard(card),
      count: inventoryCounts[card.id] || 0
    }))
    .filter(card => card.count > 0);

  populateFilters(ownedCards);
  renderInventory();
}

function renderInventory() {
  const filteredCards = getFilteredCards();
  inventoryList.innerHTML = filteredCards.map(card => renderCardMarkup(card, card.count)).join('');
  const totalCopies = filteredCards.reduce((sum, card) => sum + card.count, 0);
  inventorySummary.textContent = `${filteredCards.length} owned card${filteredCards.length === 1 ? '' : 's'} shown, ${totalCopies} total copies`;
}

function populateFilters(cards) {
  setOptions(elementFilter, cards.flatMap(card => card.elements));
  setOptions(rarityFilter, cards.map(card => card.rarity), compareRarity);
  setOptions(seriesFilter, cards.flatMap(card => card.seriesCodes));
  setOptions(boosterFilter, cards.map(card => card.booster));
  setOptions(categoryFilter, cards.map(card => card.category));
  setOptions(costFilter, cards.map(card => card.costValue), compareNumericStrings);
}

function getFilteredCards() {
  return ownedCards.filter(card => cardMatchesFilters(card, {
    query: inventorySearch.value,
    elements: new Set(getSelectedValues(elementFilter)),
    rarities: new Set(getSelectedValues(rarityFilter)),
    series: new Set(getSelectedValues(seriesFilter)),
    boosters: new Set(getSelectedValues(boosterFilter)),
    categories: new Set(getSelectedValues(categoryFilter)),
    costs: new Set(getSelectedValues(costFilter))
  }));
}

async function updateInventoryCount(id, value) {
  inventoryCounts = await saveCardCount(id, value);
  ownedCards = ownedCards
    .map(card => ({ ...card, count: inventoryCounts[card.id] || 0 }))
    .filter(card => card.count > 0);
  populateFilters(ownedCards);
  renderInventory();
}

filterContainers.forEach(container => {
  container.addEventListener('change', event => {
    if (event.target.matches('input[type="checkbox"]')) {
      renderInventory();
    }
  });
});

inventorySearch.addEventListener('input', renderInventory);

inventoryList.addEventListener('change', event => {
  const input = event.target.closest('input[data-count-id]');
  if (!input) {
    return;
  }
  updateInventoryCount(input.dataset.countId, input.value).catch(error => {
    inventoryList.textContent = `Error saving inventory: ${error.message}`;
  });
});

inventoryList.addEventListener('click', event => {
  const button = event.target.closest('.text-expand-button');
  if (!button) {
    return;
  }

  const card = ownedCards.find(item => item.id === button.dataset.cardId);
  if (!card) {
    return;
  }

  textModalId.textContent = card.id;
  textModalTitle.textContent = card.name;
  textModalBody.textContent = card.originalTextDisplay || 'No official text cached for this card yet.';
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

exportButton.addEventListener('click', () => {
  downloadCsv(getFilteredCards());
});

importInput.addEventListener('change', async event => {
  const file = event.target.files && event.target.files[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const counts = parseCsv(text);
    inventoryCounts = await mergeInventory(counts, false);
    await loadInventoryPage();
  } catch (error) {
    inventoryList.textContent = `Error importing inventory: ${error.message}`;
  } finally {
    importInput.value = '';
  }
});

loadInventoryPage().catch(error => {
  inventoryList.textContent = `Error loading inventory: ${error.message}`;
});
