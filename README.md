# Lycee Inventory Manager

Personal inventory tracker for the Lycee Overture card game.

## Run locally

```bash
npm install
npm start
```

Open [http://localhost:8000](http://localhost:8000).

The card catalog is stored in `data/cards.json`. Owned counts are stored in `data/inventory.json`.

## Sync cards

Use **Sync Cards** in the UI, or run:

```bash
npm run sync
```

The default sync walks the full official card list so new cards and errata are both picked up. Set `SYNC_MODE=incremental` to stop after several pages with no new IDs.

Optional environment variables:

- `PORT` default `8000`
- `DATA_DIR` default `./data`
- `CRAWL_DELAY_MS` default `1000`
- `SYNC_TOKEN` if set, sync endpoints require an `x-sync-token` header
- `SYNC_MODE=full|incremental`

## Tests

```bash
npm test
```

## Railway

See [DEPLOY_RAILWAY.md](./DEPLOY_RAILWAY.md). Mount a volume at `/app/data` so the catalog and inventory survive redeploys.
