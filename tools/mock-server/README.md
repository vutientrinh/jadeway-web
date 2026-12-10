# Shared mock API

This Node 22 server bundles and dispatches the web MSW handlers directly from `frontend/src/mocks/handlers/index.ts`; that source remains the single contract reference and must not be edited as part of mobile work.

```powershell
cd tools/mock-server
npm install
npm run mock
```

The API binds to `0.0.0.0:4010`, enables CORS, and logs each request without logging bodies. Persistent mock state lives in ignored `.data/local-storage.json`. Reset it with `POST http://localhost:4010/__reset`. Set `PORT` to override the port. From a phone, use the computer's LAN address (same Wi-Fi) when setting `EXPO_PUBLIC_API_URL`, for example `http://192.168.1.20:4010/api`.

Run the HTTP smoke test with `npm test`. Demo shopper login is `0900000001` / `demo123`.

## Uploads (TASK-060, `docs/product/api/uploads.md`)

`src/uploads.mjs` answers `POST /api/uploads/presign` (422 type/size, 403 role, 429 over 30 per minute), `PUT`/`GET /api/_mock/uploads/{id}` (bytes in memory, up to 50 MB) and checks `photos: [{uploadId}]` on `POST /api/me/returns` (owner 403; unknown, wrong purpose or already used 422; the same `Idempotency-Key` may retry). The shopper API still stores photo strings, so references are swapped for the URL the bytes are served from. Other attach endpoints (products, onboarding, settings) belong to the web MSW handlers.

Demo product video: start with `MOCK_SEED_VIDEO=<path to an .mp4>` (optional `MOCK_SEED_VIDEO_SECONDS`, default 3) and the first catalog product's detail carries `video: {url, posterUrl, durationSeconds}`, served from `/api/_mock/uploads/seed-video`. Nothing is seeded without that variable (the repo has no binary assets).

