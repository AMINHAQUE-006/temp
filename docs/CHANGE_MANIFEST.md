# GridFS migration change manifest

Compared with pre-migration commit `389c4cf` on `refactor/teamly-mvp`.
Ignored environment files and test logs are excluded. Their credential values are never reproduced.

## Created files

- `docs/STORAGE.md`
- `jsconfig.storage.json`
- `scripts/run-integration.mjs`
- `scripts/storage-check.mjs`
- `scripts/storage-cleanup.mjs`
- `src/lib/api/multipart.js`
- `src/lib/storage/mongodb.mjs`
- `src/lib/storage/server.js`
- `src/lib/storage/validation.mjs`
- `src/services/storage.core.mjs`
- `tests/storage.test.mjs`

## Modified files

- `.env.example`
- `.github/workflows/pr-ci.yml`
- `README.md`
- `docs/API.md`
- `docs/ARCHITECTURE.md`
- `docs/AUDIT.md`
- `docs/CHANGE_MANIFEST.md`
- `docs/CREDENTIALS.md`
- `docs/IMPLEMENTATION_REPORT.md`
- `docs/SETUP.md`
- `firebase.json`
- `package-lock.json`
- `package.json`
- `scripts/integration.mjs`
- `scripts/security-scan.mjs`
- `src/components/teamly/Leave.js`
- `src/components/teamly/Profile.js`
- `src/components/teamly/Settings.js`
- `src/firebase/admin-config.mjs`
- `src/firebase/client.js`
- `src/firebase/server.js`
- `src/lib/api/dispatch.js`
- `src/services/storage.service.js`
- `tests/domain.test.mjs`

## Deleted files

- `storage.rules`

## Dependencies

- Official runtime driver: `mongodb` 7.10.0.
- Explicit development checker for JavaScript storage modules: `typescript` 5.9.3.

Firebase packages are retained for Authentication and Firestore. No new storage provider or runtime framework was added. No AWS or GraphQL runtime package was introduced.
