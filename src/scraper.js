const { readCards, writeCards, writeCatalogMeta, getCardsFilePath } = require('./card-store');

const CARD_LIST_URL = 'https://lycee-tcg.com/card/';
const PAGE_SIZE = 200;
const FETCH_TIMEOUT_MS = 15000;
const FETCH_RETRIES = 2;
const DECODER_FALLBACKS = ['utf-8', 'shift_jis', 'euc-jp', 'iso-2022-jp'];
const CARD_ID_PATTERN = 'LO-\\d{4,5}(?:-?[A-Z])?';
const CARD_ID_RE = new RegExp(`^${CARD_ID_PATTERN}$`);
const USER_AGENT = process.env.CRAWL_USER_AGENT || 'LyceeInventoryManager/1.1 (personal collection sync)';
const CRAWL_DELAY_MS = Number.isFinite(Number(process.env.CRAWL_DELAY_MS))
  ? Math.max(0, Number(process.env.CRAWL_DELAY_MS))
  : 1000;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function decodeHtml(html) {
  return html
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function stripTags(value) {
  return decodeHtml(String(value || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTextLines(value) {
  return decodeHtml(String(value || ''))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<div[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function getCharset(contentType = '') {
  const match = contentType.match(/charset=([^;]+)/i);
  return match ? match[1].trim().toLowerCase() : 'utf-8';
}

function normalizeCharset(charset) {
  return charset.replace(/_/g, '-');
}

function decodeResponseHtml(response, bytes) {
  const preferredCharset = normalizeCharset(getCharset(response.headers.get('content-type')));
  const charsetCandidates = [preferredCharset, ...DECODER_FALLBACKS.filter(charset => charset !== preferredCharset)];

  for (const charset of charsetCandidates) {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch (error) {
      // Try the next supported encoding.
    }
  }

  return new TextDecoder('utf-8').decode(bytes);
}

async function fetchPageHtml(pageNum) {
  const url = `${CARD_LIST_URL}?page=${pageNum}&limit=${PAGE_SIZE}`;
  let lastError;

  for (let attempt = 0; attempt <= FETCH_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml'
        },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch page ${pageNum}: ${response.status}`);
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      return decodeResponseHtml(response, bytes);
    } catch (error) {
      lastError = error;
      if (attempt === FETCH_RETRIES) {
        break;
      }
      await sleep(500 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }

  if (lastError?.name === 'AbortError') {
    throw new Error(`Timed out while fetching page ${pageNum}`);
  }

  throw lastError;
}

function extractCardId(chunk) {
  const match = chunk.match(new RegExp(`<td width="100">(${CARD_ID_PATTERN})</td>`));
  return match ? match[1] : '';
}

function parseCardChunk(chunk) {
  const imageMatch = chunk.match(/<img src="([^"]+)"/i);
  const firstRowMatch = chunk.match(
    new RegExp(
      `<td width="100">(${CARD_ID_PATTERN})<\\/td>\\s*<td colspan="7"[^>]*><a href="\\.\\/card_detail\\.pl\\?cardno=[^"]+">([\\s\\S]*?)<\\/a><\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>\\s*<td>([\\s\\S]*?)<\\/td>`,
      'i'
    )
  );
  const metaRowMatch = chunk.match(
    /<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td colspan="2">([\s\S]*?)<\/td>\s*<\/tr>/i
  );
  const textRows = [...chunk.matchAll(/<tr>\s*<td colspan=["']10["'][^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi)];
  const versionMatch = chunk.match(/Version : ([\s\S]*?)<\/td>/i);
  const illustratorMatch = chunk.match(/illust : ([\s\S]*?)<\/td>/i);

  if (!imageMatch || !firstRowMatch || !metaRowMatch || textRows.length === 0) {
    return null;
  }

  const id = firstRowMatch[1];
  if (!CARD_ID_RE.test(id)) {
    return null;
  }

  const bodyLines = textRows.flatMap(row => splitTextLines(row[1]));
  const originalText = bodyLines.filter(line => !/^初出\s*:/.test(line) && !/^\[.*カードを使用したデッキ/.test(line));
  const release = bodyLines.find(line => /^初出\s*:/.test(line)) || '';
  const name = stripTags(firstRowMatch[2]);

  return {
    id,
    name: name || id,
    image: new URL(imageMatch[1], CARD_LIST_URL).href,
    category: stripTags(firstRowMatch[3]),
    rarity: stripTags(firstRowMatch[4]),
    attribute: stripTags(metaRowMatch[1]),
    ex: stripTags(metaRowMatch[2]),
    cost: stripTags(metaRowMatch[3]),
    restriction: stripTags(metaRowMatch[4]),
    ap: stripTags(metaRowMatch[5]),
    dp: stripTags(metaRowMatch[6]),
    sp: stripTags(metaRowMatch[7]),
    dmg: stripTags(metaRowMatch[8]),
    types: stripTags(metaRowMatch[9]),
    version: versionMatch ? stripTags(versionMatch[1]) : '',
    illustrator: illustratorMatch ? stripTags(illustratorMatch[1]) : '',
    release,
    originalText,
    originalTextDisplay: originalText.join('\n')
  };
}

function listCardIds(html) {
  return [...String(html || '').matchAll(new RegExp(`<td width="100">(${CARD_ID_PATTERN})</td>`, 'g'))]
    .map(match => match[1]);
}

function parseCardPage(html) {
  const source = String(html || '');
  const chunks = source.split(/<tr>\s*<td rowspan="\d+"[^>]*>/i).slice(1);
  const cards = [];
  const skippedIds = [];
  const listedIds = listCardIds(source);

  for (const chunk of chunks) {
    const card = parseCardChunk(chunk);
    if (card) {
      cards.push(card);
    } else {
      skippedIds.push(extractCardId(chunk) || 'UNKNOWN');
    }
  }

  const parsedIds = new Set(cards.map(card => card.id));
  for (const id of listedIds) {
    if (!parsedIds.has(id) && !skippedIds.includes(id)) {
      skippedIds.push(id);
    }
  }

  return {
    cards,
    rowCount: chunks.length,
    listedCount: listedIds.length,
    skippedIds
  };
}

function parseCardsFromHtml(html) {
  return parseCardPage(html).cards;
}

function cardsAreEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function scrapeAndUpdateCards(shouldStop = () => false, onProgress = () => {}) {
  const filePath = getCardsFilePath();
  const existingCards = readCards();
  const incremental = String(process.env.SYNC_MODE || 'full').toLowerCase() === 'incremental';

  console.log(`Found ${existingCards.length} existing cards`);
  onProgress({
    stage: 'starting',
    existingCards: existingCards.length,
    page: 0,
    message: `Found ${existingCards.length} existing cards`
  });

  const cardMap = new Map(existingCards.map(card => [card.id, card]));
  const knownIDs = new Set(existingCards.map(card => card.id));
  const seenIDs = new Set();
  const newCards = [];
  let updatedCards = 0;
  let pageNum = 1;
  let consecutiveEmptyPages = 0;
  let consecutiveKnownPages = 0;
  let stopped = false;
  const maxEmptyPages = 2;
  const maxKnownPages = 3;

  while (true) {
    if (shouldStop()) {
      console.log('Fetch stopped by user');
      stopped = true;
      onProgress({ stage: 'stopped', page: pageNum, message: 'Fetch stopped by user', newCards: newCards.length });
      break;
    }

    console.log(`Checking page ${pageNum}...`);
    onProgress({ stage: 'fetching', page: pageNum, message: `Checking page ${pageNum}...`, newCards: newCards.length });

    try {
      const html = await fetchPageHtml(pageNum);
      const parsedPage = parseCardPage(html);
      const cardsOnPage = parsedPage.cards;

      if (parsedPage.skippedIds.length > 0 || parsedPage.cards.length !== parsedPage.listedCount) {
        throw new Error(
          `Failed to parse ${parsedPage.skippedIds.length || (parsedPage.listedCount - parsedPage.cards.length)} card(s) on page ${pageNum}: ${parsedPage.skippedIds.slice(0, 8).join(', ')}`
        );
      }

      console.log(`Found ${cardsOnPage.length} valid cards on page ${pageNum}`);
      onProgress({
        stage: 'parsed',
        page: pageNum,
        message: `Found ${cardsOnPage.length} valid cards on page ${pageNum}`,
        pageCards: cardsOnPage.length,
        newCards: newCards.length
      });

      if (cardsOnPage.length === 0) {
        consecutiveEmptyPages += 1;
        if (consecutiveEmptyPages >= maxEmptyPages) {
          console.log('Reached the end of the result set.');
          onProgress({ stage: 'complete', page: pageNum, message: 'Reached the end of the result set.', newCards: newCards.length });
          break;
        }

        pageNum += 1;
        if (CRAWL_DELAY_MS > 0) {
          await sleep(CRAWL_DELAY_MS);
        }
        continue;
      }

      consecutiveEmptyPages = 0;
      let freshCount = 0;

      cardsOnPage.forEach(card => {
        seenIDs.add(card.id);
        const previous = cardMap.get(card.id);
        if (!previous) {
          freshCount += 1;
          newCards.push(card);
          knownIDs.add(card.id);
        } else if (!cardsAreEqual(previous, card)) {
          updatedCards += 1;
        }
        cardMap.set(card.id, card);
      });

      if (freshCount === 0) {
        consecutiveKnownPages += 1;
        onProgress({
          stage: 'parsed',
          page: pageNum,
          message: `Page ${pageNum}: no new card IDs yet, continuing`,
          pageCards: cardsOnPage.length,
          newCards: newCards.length
        });

        if (incremental && consecutiveKnownPages >= maxKnownPages) {
          console.log('Reached several pages with no new cards. Stopping incremental sync.');
          onProgress({
            stage: 'complete',
            page: pageNum,
            message: 'Reached several pages with no new cards. Stopping incremental sync.',
            newCards: newCards.length
          });
          break;
        }
      } else {
        consecutiveKnownPages = 0;
        console.log(`Added ${freshCount} new cards from page ${pageNum}`);
        onProgress({
          stage: 'parsed',
          page: pageNum,
          message: `Added ${freshCount} new cards from page ${pageNum}`,
          pageCards: cardsOnPage.length,
          newCards: newCards.length
        });
      }

      pageNum += 1;
      if (CRAWL_DELAY_MS > 0) {
        await sleep(CRAWL_DELAY_MS);
      }
    } catch (error) {
    const partial = Array.from(cardMap.values());
    writeCards(partial);
    onProgress({
      stage: 'error',
      page: pageNum,
      message: error.message,
      newCards: newCards.length,
      totalCards: partial.length
    });
    throw error;
  }
  }

  if (!stopped && !incremental) {
    for (const id of [...cardMap.keys()]) {
      if (!seenIDs.has(id)) {
        cardMap.delete(id);
      }
    }
  }

  const merged = Array.from(cardMap.values());
  writeCards(merged);
  writeCatalogMeta({
    totalCards: merged.length,
    lastSyncedAt: new Date().toISOString(),
    lastSyncNewCards: newCards.length,
    lastSyncUpdatedCards: updatedCards,
    lastSyncMode: incremental ? 'incremental' : 'full',
    lastSyncStopped: stopped
  });
  console.log(`Wrote ${merged.length} total cards to ${filePath}`);
  onProgress({
    stage: 'saved',
    page: pageNum,
    message: `Wrote ${merged.length} total cards`,
    totalCards: merged.length,
    newCards: newCards.length,
    updatedCards
  });

  return {
    newCards: newCards.length,
    updatedCards,
    totalCards: merged.length,
    stopped
  };
}

module.exports = scrapeAndUpdateCards;
module.exports.parseCardsFromHtml = parseCardsFromHtml;
module.exports.parseCardPage = parseCardPage;
module.exports.listCardIds = listCardIds;
module.exports.CARD_ID_RE = CARD_ID_RE;
