# Teamly architecture

One Next.js application serves UI and `/api/v1/*` REST handlers. JavaScript,
Tailwind, existing Radix UI primitives and TanStack Query are retained. There is
no separate server or secondary database.

## Request path

1. Firebase client Auth handles email/password login, reset and logout.
2. Native fetch obtains a fresh ID token from Firebase, sends an Authorization
   bearer header to same-origin REST, and supports AbortSignal and multipart data.
3. The route verifies the token with revocation/disabled-account checking.
4. `users/{uid}` supplies a trusted organization mapping. The organization employee
   record supplies live active status and role. Client claims are not authority.
5. Validated input reaches a business service with an organization-scoped reference.
6. Responses use `{success,data}` or `{success:false,error:{code,message}}`.

Tokens are not copied into cookies or local storage by application code. Firebase
manages its own authentication persistence. REST uses no authentication cookies,
no cross-origin allowance and no credentialed cross-origin requests; CSRF cannot
supply the required bearer header. Server Admin imports have `server-only` guards.
All authenticated responses use private/no-store caching.

## Collections

- `users/{uid}`: organization membership lookup, server-only.
- `organizations/{organizationId}`: product marker, primary admin UID, organization
  name, time zone, working days, logo file ID, revision.
- Subcollections: `employees/{uid}`, `departments/{id}`, `leaveTypes/{code}`,
  `leaveBalances/{uid_year}`, `leaveRequests/{id}`, `notifications/{request_action}`,
  `files/{id}` and `fileCleanup/{gridfsId}`.

No global employee query is used for authorization. Resource IDs resolve inside
the actor's organization. A foreign organization ID is never accepted from input.
All direct browser Firestore reads/writes are denied by rules. Admin
SDK bypasses those rules, so authorization is mandatory in every service path.
Queries use one indexed equality filter and bounded in-memory filtering; no
composite indexes are currently needed. `firestore.indexes.json` is intentionally
empty. Configure indexes when future query patterns require them.

## Business policies

- Roles: admin and employee. Administrators cannot review their own requests.
  A second administrator can be created if Amin needs leave approval.
- Primary administrator and self administrator access cannot be deactivated or
  demoted through normal API operations. Bootstrap cannot transfer primary ownership.
- Employee emails and Auth UIDs are immutable in the MVP. Employees are deactivated,
  departments and leave types archived. Departments with active staff cannot archive.
- Employee creation uses a stable hashed UID and initially disabled Auth account.
  Membership is committed before enabling the account. A partial failure can be
  retried; existing unrelated email accounts are never adopted.
- New requests must start today or later in the organization's IANA time zone.
  Dates are strict YYYY-MM-DD. Endpoints reject reversed, invalid or cross-year
  requests. Full days only; split a request at year boundaries.
- Default calculation includes both endpoints and every calendar day. Administrators
  can explicitly select counted weekdays. No holiday, half-day, carry-forward or
  pro-rata automation is implied. Existing requests retain charged-date snapshots
  when organization policy changes. Time zone controls today/cancellation cutoffs.
- Paid requests reserve balance at submission in a Firestore transaction. Approval
  changes status only. Rejection or cancellation refunds a reservation exactly
  once. Unpaid leave never changes paid balances. Duplicate transitions return 409.
- Cancellation retains CANCELLED history. Pending requests can be cancelled; approved
  requests can be cancelled only before their start date. Pending reason text can
  be edited by its author; change dates/type by cancelling and submitting again.
- Overlapping pending/approved date ranges for one employee are rejected, including
  overlaps across non-working dates. An employee revision serializes submissions,
  decisions and deactivation; balance and status updates are atomic.
- Balance initialization creates missing paid-type allocations without refilling
  existing balances. Manual allocation/available adjustments cannot remove any
  reservation or exceed allocation. Archived types retain historical balances.
- In-app notifications are written in the same transaction as request transitions.
  Administrators see submission/cancellation updates; employees see their decisions.
  No push provider, cron task or SMTP credentials are required.

## Availability and privacy

Only active employees in active departments are counted. Approved charged dates
are deduplicated by employee. Department assignments reflect the employee's current
record. Unassigned active staff count in organization totals but do not appear in
a department until assigned. Preview adds one pending request without persisting
it and follows the employee's current department after reassignment. Counts below
the configured minimum generate warnings; administrators can still approve.
The calendar exposes names, dates and department availability, not reasons, emails,
private documents or balances. Ordinary employees cannot list employee profiles.

## Files

MongoDB GridFS is the only binary store. A lazy MongoClient pool is cached across
hot reload. The official mongodb driver streams bytes into GridFS files/chunks;
the server never puts Base64 files in Firestore. Firebase Auth and Firestore
initialization and seeding have no MongoDB dependency.

The existing authenticated /api/v1/files routes delegate to the centralized
storage service. Profiles, logos, employee documents, leave attachments and medical
certificates share validation and ownership checks. Defaults are 2 MiB for images
used as profiles/logos and 5 MiB for other categories. Limits are configurable.

Firestore stores stable logical IDs, current MongoDB file IDs, revisions, category,
organization/owner, safe metadata and parent summaries. A transaction publishes
metadata and references together after a successful GridFS upload. Replacement uses
a revision check; deletion unlinks references before physical cleanup. Durable,
organization-scoped cleanup markers handle cross-store outages and interrupted
uploads without deleting an active reference. See STORAGE.md for lifecycle details
and the dry-run cleanup command.

Files are private and streamed through bearer-authenticated REST. Clients never
receive MongoDB credentials or connect to it. Organization logos are visible to
members and writable only by administrators; other documents are owner/admin only.
Validation checks extension, MIME, signatures and trailers. It is not antivirus.

## Capacity and deployment

Lists paginate at up to 100 records. Calendar queries cover up to 93 days; request
review preview up to one year. Internal aggregate reads fail explicitly beyond
5,000 records per query. This avoids silently incomplete counts and targets a small
organization. Before growing beyond MVP capacity, add server-side indexed paging,
period-based queries and notification retention. Do not implement enterprise
forecasting or multi-tenant onboarding prematurely.

Use one Node.js-compatible deployment (documented Vercel path) and one independently
owned Firebase project per environment. Builds are credential-free. Managed identity
is preferred where supported; otherwise use securely injected service-account
fields. No automatic deployments or access to retired infrastructure are configured.
