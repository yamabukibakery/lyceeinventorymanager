const scrapeAndUpdateCards = require('./scraper');

(async () => {
  const result = await scrapeAndUpdateCards();
  if (result.stopped) {
    console.log(`Sync stopped. New cards: ${result.newCards}. Updated cards: ${result.updatedCards}. Total cards: ${result.totalCards}.`);
    return;
  }

  console.log(`Sync complete. New cards: ${result.newCards}. Updated cards: ${result.updatedCards}. Total cards: ${result.totalCards}.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
