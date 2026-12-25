(function (global) {
  const STORAGE_KEY = 'lycee.inventory.v1';
  const LAST_SYNC_KEY = 'lycee.lastAutoSyncAt';
  const RARITY_ORDER = ['P', 'KR', 'SR', 'R', 'U', 'C', 'SP', 'SSP', 'SSR', 'ST', 'L', 'KC', 'CP', 'KSR', 'ER', 'XXX'];
  const PLAYSET_RARITIES = new Set(['KR', 'SR', 'R', 'U', 'C']);
  const ELEMENT_OPTIONS = ['雪', '月', '花', '日', '宙', '無'];

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function extractSeriesCodes(card) {
    const version = card.version || '';
    const match = version.match(/\(([^)]+)\)/);
    if (!match) {
      return [];
    }

    return match[1]
      .split(/[\s/,&]+/)
      .map(code => code.trim())
      .filter(code => code && code !== '-');
  }

  function extractElements(card) {
    const attribute = String(card.attribute || '');
    return ELEMENT_OPTIONS.filter(element => attribute.includes(element));
  }

  function normalizeCost(cost) {
    if (cost == null) {
      return '';
    }

    const compact = String(cost).replace(/\s+/g, '');
    if (!compact || compact === '-' || compact === '－') {
      return '-';
    }

    if (/^\d+$/.test(compact)) {
      return compact;
    }

    return String(compact.length);
  }

  function cleanStat(value) {
    return value == null ? '' : String(value).trim();
  }

  function compareLocaleJa(a, b) {
    return String(a).localeCompare(String(b), 'ja');
  }

  function compareNumericStrings(a, b) {
    if (a === '-' && b !== '-') return -1;
    if (b === '-' && a !== '-') return 1;
    return Number(a) - Number(b);
  }

  function compareRarity(a, b) {
    const order = new Map(RARITY_ORDER.map((value, index) => [value, index]));
    const aRank = order.has(a) ? order.get(a) : Number.MAX_SAFE_INTEGER;
    const bRank = order.has(b) ? order.get(b) : Number.MAX_SAFE_INTEGER;
    if (aRank !== bRank) {
      return aRank - bRank;
    }
    return compareLocaleJa(a, b);
  }

  function enrichCard(card) {
    const seriesCodes = extractSeriesCodes(card);
    const elements = extractElements(card);
    return {
      ...card,
      seriesCodes,
      series: seriesCodes[0] || '',
      elements,
      booster: card.version || '',
      costValue: normalizeCost(card.cost),
      exValue: cleanStat(card.ex),
      apValue: cleanStat(card.ap),
      dpValue: cleanStat(card.dp),
      spValue: cleanStat(card.sp),
      dmgValue: cleanStat(card.dmg),
      searchText: [
        card.name,
        card.id,
        card.originalTextDisplay,
        card.types,
        card.version,
        card.illustrator,
        card.release,
        card.category
      ].join(' ').toLowerCase()
    };
  }

  function formatMeta(card) {
    const parts = [
      (card.seriesCodes || []).join('/'),
      card.category,
      card.rarity,
      card.attribute,
      card.cost ? `Cost ${card.cost}` : '',
      card.ex ? `EX ${card.ex}` : '',
      card.ap ? `AP ${card.ap}` : '',
      card.dp ? `DP ${card.dp}` : '',
      card.sp ? `SP ${card.sp}` : '',
      card.dmg ? `DMG ${card.dmg}` : '',
      card.version
    ];
    return parts.filter(Boolean).join(' • ');
  }

  function getSelectedValues(container) {
    return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value);
  }

  function setOptions(container, values, sorter = compareLocaleJa) {
    const currentValues = new Set(getSelectedValues(container));
    const uniqueValues = [...new Set(values.filter(value => value !== '' && value != null))].sort(sorter);
    const summaryLabel = container.dataset.label || 'Options';
    container.innerHTML = '';

    const details = document.createElement('details');
    details.className = 'filter-dropdown';
    if (currentValues.size > 0) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.className = 'filter-summary';
    summary.textContent = currentValues.size > 0
      ? `${summaryLabel}: ${Array.from(currentValues).slice(0, 2).join(', ')}${currentValues.size > 2 ? ` +${currentValues.size - 2}` : ''}`
      : `All ${summaryLabel}`;
    details.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'checkbox-list';

    uniqueValues.forEach(value => {
      const label = document.createElement('label');
      label.className = 'checkbox-option';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = value;
      input.checked = currentValues.has(value);

      const text = document.createElement('span');
      text.textContent = value;

      label.appendChild(input);
      label.appendChild(text);
      list.appendChild(label);
    });

    details.appendChild(list);
    container.appendChild(details);
  }

  function matchesAny(selected, values) {
    if (selected.size === 0) {
      return true;
    }
    return values.some(value => selected.has(value));
  }

  function cardMatchesFilters(card, filters) {
    const query = (filters.query || '').trim().toLowerCase();
    const matchesQuery = !query || card.searchText.includes(query);
    const matchesElement = matchesAny(filters.elements || new Set(), card.elements || []);
    const matchesRarity = (filters.rarities || new Set()).size === 0 || filters.rarities.has(card.rarity);
    const matchesSeries = matchesAny(filters.series || new Set(), card.seriesCodes || []);
    const matchesBooster = (filters.boosters || new Set()).size === 0 || filters.boosters.has(card.booster);
    const matchesCost = (filters.costs || new Set()).size === 0 || filters.costs.has(card.costValue);
    const matchesCategory = (filters.categories || new Set()).size === 0 || filters.categories.has(card.category);
    const matchesOwned = !filters.owned || (filters.owned === 'owned' ? card.count > 0 : card.count === 0);
    const matchesEx = (filters.ex || new Set()).size === 0 || filters.ex.has(card.exValue);
    const matchesAp = (filters.ap || new Set()).size === 0 || filters.ap.has(card.apValue);
    const matchesDp = (filters.dp || new Set()).size === 0 || filters.dp.has(card.dpValue);
    const matchesSp = (filters.sp || new Set()).size === 0 || filters.sp.has(card.spValue);
    const matchesDmg = (filters.dmg || new Set()).size === 0 || filters.dmg.has(card.dmgValue);

    return matchesQuery && matchesElement && matchesRarity && matchesSeries && matchesBooster && matchesCost
      && matchesCategory && matchesOwned && matchesEx && matchesAp && matchesDp && matchesSp && matchesDmg;
  }

  function renderCardMarkup(card, count, { max = 99 } = {}) {
    const ownedClass = count > 0 ? ' owned' : '';
    const text = card.originalTextDisplay || 'Official Japanese card text will appear after the next successful sync.';
    return `
      <div class="card${ownedClass}" data-card-id="${escapeHtml(card.id)}">
        <div class="card-media">
          <img src="${escapeHtml(card.image)}" alt="${escapeHtml(card.name)}" loading="lazy">
        </div>
        <div class="card-body">
          <div class="card-head">
            <p class="card-id">${escapeHtml(card.id)}</p>
            <h3>${escapeHtml(card.name)}</h3>
          </div>
          <p class="card-meta">${escapeHtml(formatMeta(card))}</p>
          <div class="card-text-shell">
            <pre class="card-text${card.originalTextDisplay ? '' : ' card-text-empty'}">${escapeHtml(text)}</pre>
            <button class="text-expand-button secondary-button" type="button" data-card-id="${escapeHtml(card.id)}">Read Text</button>
          </div>
          <div class="card-footer">
            <label class="owned-field">
              <span>Owned</span>
              <input type="number" min="0" max="${max}" value="${count}" data-count-id="${escapeHtml(card.id)}">
            </label>
          </div>
        </div>
      </div>
    `;
  }

  function readLocalInventory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
      }
    } catch (error) {
      console.warn('Failed to read local inventory backup', error);
    }

    const migrated = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || key === STORAGE_KEY || key === LAST_SYNC_KEY || key === 'lycee_last_auto_sync_at') {
        continue;
      }
      if (!/^LO-\d{4,5}(?:-?[A-Z])?$/.test(key)) {
        continue;
      }
      const count = Number.parseInt(localStorage.getItem(key), 10) || 0;
      if (count > 0) {
        migrated[key] = count;
      }
    }
    return migrated;
  }

  function writeLocalInventory(counts) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(counts || {}));
  }

  async function fetchInventory() {
    const response = await fetch('/api/inventory', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error('Failed to load inventory');
    }
    const payload = await response.json();
    const counts = payload.counts || {};
    writeLocalInventory(counts);
    return counts;
  }

  async function saveCardCount(id, value) {
    const count = Math.max(0, Math.min(99, Number.parseInt(value, 10) || 0));
    const response = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count })
    });
    if (!response.ok) {
      throw new Error('Failed to save inventory');
    }
    const payload = await response.json();
    writeLocalInventory(payload.counts || {});
    return payload.counts || {};
  }

  async function mergeInventory(counts, replace = false) {
    const response = await fetch('/api/inventory/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ counts, replace })
    });
    if (!response.ok) {
      throw new Error('Failed to merge inventory');
    }
    const payload = await response.json();
    writeLocalInventory(payload.counts || {});
    return payload.counts || {};
  }

  async function loadInventoryWithMigration() {
    const localCounts = readLocalInventory();
    const serverCounts = await fetchInventory();
    const serverEmpty = Object.keys(serverCounts).length === 0;
    const localHasCards = Object.keys(localCounts).length > 0;

    if (serverEmpty && localHasCards) {
      return mergeInventory(localCounts, true);
    }

    return serverCounts;
  }

  function downloadCsv(cards) {
    let csv = 'CardID,CardName,Quantity,Rarity,Version\n';
    cards.forEach(card => {
      csv += `${card.id},"${String(card.name || '').replace(/"/g, '""')}",${card.count},"${String(card.rarity || '').replace(/"/g, '""')}","${String(card.version || '').replace(/"/g, '""')}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'lycee_inventory.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function parseCsv(text) {
    const lines = String(text || '').split(/\r?\n/).filter(Boolean);
    const counts = {};
    lines.slice(1).forEach(line => {
      const match = line.match(/^([^,]+),"?(.*?)"?,(\d+)/);
      if (!match) {
        const parts = line.split(',');
        if (parts.length >= 3) {
          counts[parts[0].trim()] = Number.parseInt(parts[2], 10) || 0;
        }
        return;
      }
      counts[match[1].trim()] = Number.parseInt(match[3], 10) || 0;
    });
    return counts;
  }

  global.Lycee = {
    ELEMENT_OPTIONS,
    LAST_SYNC_KEY,
    PLAYSET_RARITIES,
    cardMatchesFilters,
    compareNumericStrings,
    compareRarity,
    downloadCsv,
    enrichCard,
    escapeHtml,
    fetchInventory,
    formatMeta,
    getSelectedValues,
    loadInventoryWithMigration,
    mergeInventory,
    parseCsv,
    readLocalInventory,
    renderCardMarkup,
    saveCardCount,
    setOptions
  };
})(window);
