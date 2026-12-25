# Deploy To Railway

This app is ready to deploy on Railway without a custom domain.

## What Railway should use

- Start command: `npm start`
- Healthcheck path: `/api/health`
- Persistent volume mount path: `/app/data`

Those settings are already defined in [railway.json](./railway.json).

## Dashboard deploy steps

1. Push the latest repo changes to GitHub.
2. In Railway, create a new project.
3. Choose `Deploy from GitHub repo` and select this repository.
4. Open the deployed service settings and confirm:
   - Healthcheck path is `/api/health`
   - Start command is `npm start`
5. Add a Volume and mount it to `/app/data`.
6. In the service `Networking` tab, click `Generate Domain`.
7. Open the generated domain and verify `/api/health` returns JSON.
8. Use the app normally and trigger card sync from the UI.

## Optional variables

- `DATA_DIR=/app/data`
- `PORT=8000`
- `SYNC_TOKEN` to protect sync endpoints on a public URL
- `CRAWL_DELAY_MS=1000`

## Notes

- Inventory counts are stored in `inventory.json` on the Railway volume.
- Card cache is stored on the same volume, so sync results survive redeploys.
- If you redeploy while a volume is attached, Railway documents that there can still be a small amount of downtime during the swap.
