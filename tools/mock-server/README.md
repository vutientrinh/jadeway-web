# Shared mock API

This Node 22 server bundles and dispatches the web MSW handlers directly from `frontend/src/mocks/handlers/index.ts`; that source remains the single contract reference and must not be edited as part of mobile work.

```powershell
cd tools/mock-server
npm install
npm run mock
```

The API binds to `0.0.0.0:4010`, enables CORS, and logs each request without logging bodies. Persistent mock state lives in ignored `.data/local-storage.json`. Reset it with `POST http://localhost:4010/__reset`. Set `PORT` to override the port. From a phone, use the computer's LAN address (same Wi-Fi) when setting `EXPO_PUBLIC_API_URL`, for example `http://192.168.1.20:4010/api`.

Run the HTTP smoke test with `npm test`. Demo shopper login is `0900000001` / `demo123`.
