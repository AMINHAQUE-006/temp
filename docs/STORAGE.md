# Private GridFS file storage

Firebase Authentication still verifies every REST request. Firestore still stores
all application data. MongoDB GridFS stores file bytes only; no Base64 file data is
stored in Firestore or ordinary MongoDB documents.

## Configuration

| Variable                    | Purpose                                                          | Default         |
| --------------------------- | ---------------------------------------------------------------- | --------------- |
| MONGODB_URI                 | Server-only MongoDB connection URI, required for file operations | none            |
| MONGODB_DB_NAME             | Database for files; must match the database user's permissions   | teamly          |
| MONGODB_BUCKET_NAME         | GridFS collection prefix                                         | teamly_files    |
| TEAMLY_PROFILE_MAX_BYTES    | Profile image limit                                              | 2097152 (2 MiB) |
| TEAMLY_LOGO_MAX_BYTES       | Organization logo limit                                          | 2097152 (2 MiB) |
| TEAMLY_ATTACHMENT_MAX_BYTES | Leave attachments and medical certificates                       | 5242880 (5 MiB) |
| TEAMLY_DOCUMENT_MAX_BYTES   | Employee document limit                                          | 5242880 (5 MiB) |

Limits must be positive integers, up to 25 MiB per category. The deployment host
may impose a lower HTTP request limit. Use a matching filename extension, MIME type
and content: PNG, JPEG, WebP or PDF. Logos/profile pictures require images.
Validation checks format signatures and trailers; this is not malware scanning.

Use the existing MongoDB account with read/write privileges restricted to the
configured database, appropriate network access and TLS. Keep the URI out of
source control, browser variables, screenshots and logs. No MongoDB configuration
uses a public environment prefix. The connection pool is lazy, cached across
Next.js hot reload, and capped at ten connections per server process.

## Existing REST routes

| Method | Endpoint                        | Result                                                      |
| ------ | ------------------------------- | ----------------------------------------------------------- |
| GET    | /api/v1/files                   | Authorized metadata list                                    |
| POST   | /api/v1/files                   | Multipart upload; file + purpose + association              |
| GET    | /api/v1/files/:id               | Authenticated streamed file bytes                           |
| GET    | /api/v1/files/:id?metadata=true | Authorized file metadata                                    |
| PATCH  | /api/v1/files/:id               | Multipart file replacement, keeping the same logical ID/URL |
| DELETE | /api/v1/files/:id               | Unlink references and delete file content                   |

No duplicate /api/files routes were introduced. The Node.js route verifies the
Firebase token and live membership before dispatch. Employees access their own
files; administrators access files in their organization. Organization logos can
be read by members, but only administrators can change them. A foreign file ID
cannot be resolved outside the authenticated organization's Firestore namespace.

Purposes:

- profile: own employee by default; an admin may supply employeeId.
- documents: same employee ownership rules.
- attachments: supply a leave requestId; requester/admin only.
- medical: same private request ownership, categorized as a medical certificate.
- branding: admin only; organization logo.

Use the existing native-fetch client for uploads/downloads. It attaches a Firebase
ID token. Sensitive files have private/no-store caching and attachment disposition.
Images are displayed with authenticated fetch and local Blob URLs. Files are never
published via public links, signed URLs or MongoDB endpoints in the browser.

## Metadata and consistency

The Firestore files collection contains a stable logical ID, gridfsId, provider,
organization/owner/category, sanitized name, MIME type, size, revision and state.
The relevant organization, employee or leave request stores a small file summary
including the GridFS ID. The objectPath field remains a logical association label
for existing attachment UI filtering; it is not a cloud bucket or filesystem path.

GridFS uses the configured prefix's .files and .chunks collections. File bytes are
uploaded/downloaded through streams. Incoming multipart requests are buffered only
within the configured maximum, without adding a multipart parser dependency.

MongoDB and Firestore do not share a transaction:

1. Upload creates a private pending record and durable cleanup marker first.
2. GridFS receives validated bytes.
3. A Firestore transaction publishes ready metadata and parent references together.
4. A failed publication compensates the new bytes when Firestore confirms they are
   unreferenced. Ambiguous commit acknowledgements never trigger blind deletion.
5. Replacement uploads a new GridFS ID, then atomically swaps the reference using a
   revision check. Concurrent changes return 409; the previous file survives failures.
6. Deletion atomically unlinks parent references and marks the record deleting
   before removing bytes. Failed physical cleanup stays retryable and invisible in
   normal file lists. Responses expose cleanupPending when cleanup is queued.

Cleanup jobs are organization-scoped and never scan/delete unrelated MongoDB
files. Incomplete upload/replacement markers have a one-hour grace period.

```sh
# Review jobs; reads only, organization must match configured TEAMLY_ORGANIZATION_ID:
npm run storage:cleanup -- --organization teamly
# Apply only eligible recorded cleanup jobs:
npm run storage:cleanup -- --organization teamly --apply
```

The cleanup command verifies the configured Firebase project/organization. It
checks active references before removing bytes, processes at most 100 markers per
run, and never drops a database, bucket or collection. Run it after outages or as
an explicit operator maintenance task; no extra worker or service is required.

## Existing files

Old file records without a gridfsId require re-upload. PATCH can replace their
content while preserving their existing logical URL. No previous cloud storage
account is read, copied or deleted automatically. Coordinate any old-file export
or cleanup separately with its owner.

## Verification

npm run storage:check performs a read-only MongoDB ping and prints no URI.
npm test includes content/authorization checks and failure/concurrency tests for
cross-store reference consistency. npm run typecheck semantically checks the new
JavaScript storage modules using TypeScript's check-JS support; the app remains
JavaScript. The emulator integration suite exercises real GridFS upload, streaming,
metadata, replacement and deletion when MongoDB is configured.

Official driver behavior: [MongoDB GridFS documentation](https://www.mongodb.com/docs/drivers/node/current/crud/gridfs/).
