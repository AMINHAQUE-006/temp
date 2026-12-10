# Repository audit

Baseline: commit `fcfc78f`; implementation branch `refactor/teamly-mvp`.

The original Next.js App Router JavaScript application uses Tailwind/Radix UI,
Firebase Authentication, MongoDB/Mongoose models and Apollo GraphQL. Leave requests,
balances, employee search and approval screens are functional implementations to
preserve at the business-workflow level. Persistence must change because the
requested primary database is Firestore. Existing MongoDB records are not read or
migrated automatically.

Findings:

- Tenant configuration contains a former organization's identity, address, plan,
  limits and public logo. Subdomain rewrites depend on that configuration.
- Client authentication stores bearer tokens in JavaScript-readable cookies;
  several legacy endpoints use numeric claims without trusted membership records.
- Leave submission deducts paid balances without a transaction. Rejection and
  cancellation refund without consistently checking paid status. Cancellation
  deletes request history. These require transactional replacements.
- No department staffing service or calendar exists. Department data is free text.
- Firebase server initialization eagerly reads a private key, preventing builds
  without credentials. Messaging includes deployment-specific configuration.
- MongoDB connection code changes DNS settings and uses tenant environment names.
- No AWS SDK or active S3 implementation is present in this checkout. There is
  therefore no existing AWS file store to contact or migrate.
- CI writes a bulk BUILD_ENV secret and builds against external configuration.
- There are no automated tests or production Firestore access rules.
- Root `.env` is ignored and contains legacy Firebase/server and MongoDB
  configuration. Values are never printed. It must be replaced before use.
- `.firebaserc` and messaging worker are tracked infrastructure configuration.
  Historical findings and rotation guidance belong in CREDENTIALS.md.

Scope decisions: keep JavaScript, App Router, existing Tailwind/UI primitives and
TanStack Query. Keep organization paths for isolation; remove subdomain routing,
numeric privilege levels, attendance ID cards/certificates, birthday jobs, bulk
spreadsheet import and optional push infrastructure. Retain in-app notifications.
Use Firebase bearer tokens with server-side membership verification, private
GridFS delivery and deny direct client database/storage writes.

Leave policy: preserve inclusive calendar-day calculation as the default. Add an
explicit organization working-day policy for new requests; snapshots preserve
the calculation on existing requests. Reject cross-year and half-day requests in
the MVP. Reserve paid balances at submission, refund on rejection/cancellation,
and never deduct a second time at approval. Document these choices in SETUP.md.

Operation mapping is maintained in API.md. No previous infrastructure was accessed.
