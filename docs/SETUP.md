# Teamly setup and deployment

Use Amin's own Firebase project and the MongoDB connection already configured for
Teamly. Files do not require a Firebase billing-enabled storage service.

## 1. Install

Install Git, Node.js 22 LTS or newer and npm. Java 21 is recommended for Firebase
emulator tests. Clone the repository and use the implementation branch:

```sh
git clone https://github.com/AMINHAQUE-006/temp.git
cd temp
git switch refactor/teamly-mvp
npm ci
cp .env.example .env.local
```

PowerShell can use Copy-Item .env.example .env.local. An existing ignored .env
also works. Avoid duplicate settings: .env.local takes precedence.

## 2. Firebase Authentication and Firestore

1. In Firebase Console create/use Amin's independently owned project.
2. Register a Web App in Project settings > Your apps.
3. Enable Authentication > Email/Password. Configure Teamly password-reset email
   branding, password policy and authorized localhost/production domains.
4. Create the default Cloud Firestore database in production mode in your chosen region.
5. Copy the public Web App API key, auth domain, project ID, sender ID and app ID
   into the matching NEXT_PUBLIC_FIREBASE_* placeholders.
6. Set FIREBASE_PROJECT_ID and intentionally repeat it as TEAMLY_ALLOWED_FIREBASE_PROJECT_ID.
   These must match the public project ID; the retired project's fingerprint is blocked.
7. Use managed Application Default Credentials where supported, or configure a
   new server-only FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY from that
   project's Admin service account. Keep JSON key files outside the repository.
   Escaped newlines or actual multiline keys are supported.
8. Set NEXT_PUBLIC_APP_URL to your origin and TEAMLY_ADMIN_EMAIL to Amin's real
   email. No administrator password or UID is hardcoded.

## 3. MongoDB file storage

Use the MongoDB database user and connection URI you obtained. Grant that user
read/write permissions on the intended file database and permit the application
host's network access. Use TLS for remote connections. Configure server-side only:

```ini
MONGODB_URI=
MONGODB_DB_NAME=teamly
MONGODB_BUCKET_NAME=teamly_files
```

Set the actual URI privately; never paste credentials into source, public
environment variables or deployment logs. Use your actual database name if it
differs from teamly. GridFS creates its files/chunks collections and indexes when
needed. No manual file collection creation, AWS provider or separate backend is needed.

```sh
npm run storage:check
```

This command only pings MongoDB. File size overrides and cleanup procedures are
documented in [STORAGE.md](STORAGE.md).

## 4. Initialize the administrator and optional fixtures

```sh
npm run setup:admin
# Optional fictional records:
npm run seed:demo
```

These scripts require Firebase configuration only. They do not connect to or
require MongoDB. Bootstrap is idempotent and refuses primary-owner changes.
Use Forgot your password on the sign-in page to set Amin's password. No password
or reset URL is logged by bootstrap. Create employees in the UI and initialize
their annual leave balances explicitly. Demo employees cannot sign in.

## 5. Deploy Firestore rules and indexes

```sh
npx --yes firebase-tools login
npx --yes firebase-tools deploy --only firestore:rules,firestore:indexes --project YOUR_NEW_PROJECT_ID
```

Always supply the correct explicit project ID. Direct browser Firestore access is
denied; REST enforces membership and ownership independently of Admin SDK rules.

## 6. Run and check

```sh
npm run dev
npm test
npm run typecheck
npm run lint
npm run security:scan
npm run build
npm start
```

Builds do not need MongoDB or Firebase credentials. Runtime file operations connect
lazily to MongoDB. Missing file storage does not disable login, leave management,
administrator creation or seeding.

## 7. Emulator tests

Configure both Firebase emulators with matching demo-teamly project IDs:

```ini
FIREBASE_PROJECT_ID=demo-teamly
TEAMLY_ALLOWED_FIREBASE_PROJECT_ID=demo-teamly
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-teamly
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=localhost
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=000000000000
NEXT_PUBLIC_FIREBASE_APP_ID=demo-app
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
```

Leave Admin key/ADC settings empty for emulators. Run npm run emulators, then
bootstrap/seed/dev in another terminal. Local password reset URLs are visible in
the emulator console; do not share them.

npm run test:integration builds and starts Auth/Firestore emulators, uses fictional
identities and creates only emulator application records. If MONGODB_URI is present,
it performs file CRUD against that configured MongoDB and cleans up its generated
test files. Use a test database if your operating policy requires it. No database
or bucket is dropped. With no MongoDB URI, file checks are explicitly skipped.

## 8. Deploy

Use one Next.js-compatible Node host, such as the existing Vercel deployment path.
Install with npm ci and build with npm run build. Configure the Firebase client
variables at build time and Firebase Admin/MongoDB secrets server-side at runtime.
Do not set emulator variables in production. Add the host to Firebase Auth's
authorized domains, deploy Firestore rules/indexes to that environment, and run
setup:admin from a trusted terminal.

Confirm MongoDB network access and read/write permissions from the deployment,
and verify its request size limits against your configured file limits. Test real
password-reset email delivery and private uploads in staging. CI checks code but
does not automatically deploy or initialize accounts.

## Troubleshooting

- File service 503: check URI, credentials, database permissions and network allowlist.
  The service returns sanitized errors and never prints credentials.
- File 400/413: check extension/MIME/content and the category's configured size limit.
- File 409 during replacement: refresh; another operation changed the file.
- Old file requires upload: replace/re-upload its content into GridFS.
- cleanupPending: retry deletion or run the scoped cleanup command after the outage.
- Firebase bootstrap fails: verify project consistency, Amin's email and Admin permissions.
- No balances: initialize the employee/year in Leave balances.
