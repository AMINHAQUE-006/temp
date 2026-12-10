# Teamly

**Plan together. Work better.**

Teamly manages employee leave, department availability and staffing warnings.
It uses JavaScript, Next.js App Router, React, Tailwind/Radix UI and TanStack Query.

- Firebase Authentication: identity, login, logout and password reset.
- Cloud Firestore: employees, departments, leave, balances and file references.
- MongoDB GridFS: private file bytes, using the official MongoDB Node.js driver.
- One application and standard Next.js REST APIs; no separate backend.

## Run locally

Install Node.js 22 LTS or newer and npm, then:

```sh
npm ci
cp .env.example .env.local
# Configure Firebase Auth/Admin and your existing MongoDB connection.
npm run setup:admin
# Optional, independent of MongoDB:
npm run seed:demo
npm run dev
```

An existing ignored .env is also supported; .env.local takes precedence. Keep
credentials in ignored environment files and server-side deployment settings.

```ini
MONGODB_URI=
MONGODB_DB_NAME=teamly
MONGODB_BUCKET_NAME=teamly_files
```

MongoDB is used exclusively for files. Firebase admin setup, seeding, login and
Firestore features do not initialize or require a MongoDB connection.

## Verify

```sh
npm run storage:check
npm test
npm run typecheck
npm run lint
npm run security:scan
npm run build
npm start
```

For Firebase emulator/API regression checks: install Java 21 and run
npm run test:integration. Only Auth and Firestore emulators are needed. If
MONGODB_URI is configured, file checks use that MongoDB and delete only their
generated test files. They never use live Firebase data. Without MongoDB, those
file checks are explicitly skipped.

See [setup](docs/SETUP.md), [file storage](docs/STORAGE.md),
[REST API](docs/API.md), [architecture](docs/ARCHITECTURE.md),
[credentials](docs/CREDENTIALS.md), and [migration report](docs/IMPLEMENTATION_REPORT.md).
