# Teamly GridFS migration report

This replaces the former cloud file-storage implementation. Firebase Authentication
and Cloud Firestore remain the identity and application-data services. File bytes
now use MongoDB GridFS exclusively through the official mongodb driver.

## Implemented

- Lazy MongoClient pooling cached across Next.js hot reload; bounded pool and
  sanitized connection failures. File configuration is not required by unrelated
  Firebase initialization, admin setup, seeding or builds.
- Upload, authenticated streamed download, metadata lookup, replacement and deletion
  at the existing /api/v1/files routes. PATCH replaces content without changing
  logical IDs or existing UI URLs.
- Profile pictures, organization logos, employee documents, leave attachments and
  medical certificates. Only storage-related labels/category controls changed in
  existing UI components.
- Server-side Firebase identity/role checks, organization isolation and owner/admin
  permissions. Logos are member-readable and admin-writable.
- Filename sanitization, extension/MIME/content checks, configurable 2 MiB image
  and 5 MiB document/attachment defaults, and bounded multipart parsing.
- GridFS file IDs and safe metadata stored in Firestore file records and associated
  organization/employee/leave documents. No Base64 binary persistence.
- Transactional Firestore reference updates, revision checks for concurrent
  replacement, compensating uploads, retryable deletion tombstones and durable
  scoped cleanup markers. A dry-run operator cleanup command handles outages.
- No public file URLs, MongoDB credentials in frontend code or new storage provider.

## Modified and created files

| Area                      | Files                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------- |
| MongoDB connection/config | src/lib/storage/mongodb.mjs; server.js                                             |
| Validation and limits     | src/lib/storage/validation.mjs                                                     |
| Central service           | src/services/storage.core.mjs; storage.service.js                                  |
| Existing REST integration | src/lib/api/dispatch.js; new multipart.js                                          |
| Firebase cleanup          | src/firebase/admin-config.mjs; server.js; client.js; firebase.json                 |
| Environment/dependencies  | .env.example; package.json; package-lock.json                                      |
| Related UI only           | Profile.js and Settings.js limit labels; Leave.js medical category                 |
| Scripts                   | storage-check.mjs; storage-cleanup.mjs; integration.mjs; security-scan.mjs         |
| Tests/type checks         | tests/storage.test.mjs; domain.test.mjs; jsconfig.storage.json                     |
| Documentation/CI          | README.md; SETUP.md; STORAGE.md; API.md; ARCHITECTURE.md; CREDENTIALS.md; workflow |

Deleted: storage.rules. Removed all application imports/initialization and client,
server, emulator and validation configuration for the former storage provider.
Shared Firebase packages remain because Authentication and Firestore need them.
No AWS implementation or dependency was introduced.

The existing .env MongoDB value was used without displaying it. Obsolete storage
settings were removed from ignored environment files without changing the MongoDB
URI or other credentials. No previous project infrastructure was accessed.

## Verification

| Check                                  | Result                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Configured MongoDB connection          | Passed read-only ping using .env                                         |
| Unit tests                             | 32 passed, including 13 storage validation/consistency/failure tests     |
| Scoped JavaScript type checking        | Passed; no TypeScript source migration                                   |
| Production build                       | Passed with lazy storage initialization                                  |
| ESLint                                 | Passed                                                                   |
| Built browser assets | Passed; no configured MongoDB URI or Admin private key values found |
| Source/credential scan                 | Passed; URI/password values are never printed                            |
| Dependency audit                       | Zero reported vulnerabilities after driver/tooling lock update           |
| REST/Auth/Firestore/GridFS integration | Passed: 15 checks, using local Firebase emulators and configured MongoDB |

Storage unit tests cover streaming CRUD, profile/logo/medical references,
cross-organization/owner permissions, forged formats, category limits, failed
publication, failed replacement, ambiguous commit acknowledgement, queued physical
deletion, concurrent replacement and stale cleanup markers. Integration tests use
local Firebase Auth/Firestore emulators and generated fixtures in the configured
MongoDB. Bootstrap and seeding also pass with deliberately unavailable MongoDB configuration. They never drop collections or touch unrelated files.

## Remaining configuration and limits

- The configured MongoDB connection has been verified. Set MONGODB_DB_NAME to your
  actual file database if it differs from teamly; MONGODB_BUCKET_NAME defaults to
  teamly_files. Deploy these server-only values with the application.
- Keep the MongoDB database user's permissions, TLS and network access restricted
  to the intended application/database. Configure optional category size overrides
  as needed; the current maximum override is 25 MiB.
- Deploy the updated Firestore rules/indexes as usual. No file-provider rule deploy
  or billing-enabled Firebase file bucket is required.
- CI file integration needs the optional MONGODB_TEST_URI repository secret and
  suitable test database network access; without it the suite explicitly skips
  GridFS and still tests Firebase features.
- Existing old file content is not automatically exported or copied. Re-upload or
  PATCH legacy file records. Any external old-file migration/cleanup needs separate
  authorization.
- Run storage:cleanup in dry-run mode after outages, then explicitly use --apply
  for eligible recorded jobs. Incomplete uploads have a one-hour grace period.
- Cross-database transactions are unavailable; cleanup can remain pending during
  outages, while Firestore references stay safe and unfinished files stay private.
- Content signature checks are not malware scanning. Deployment request limits can
  be lower than configured file limits. Verify the chosen host in staging.
- Production hosting, IAM/network setup and real email delivery were not redeployed
  by this change.

Exact environment variables, API contracts, lifecycle and commands are documented
in STORAGE.md and SETUP.md. Main and external infrastructure were not overwritten.
