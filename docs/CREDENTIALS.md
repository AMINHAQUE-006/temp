# Teamly credentials

Never include credential values in reports, commits or frontend configuration.
.env and .env.local are ignored; .env.example contains placeholders only.

| Variable                                          | Purpose                                   | Where configured                                            |
| ------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| NEXT_PUBLIC_FIREBASE_API_KEY                      | Public Web App identifier                 | Firebase Web App settings                                   |
| NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN                  | Auth domain                               | Firebase Web App settings                                   |
| NEXT_PUBLIC_FIREBASE_PROJECT_ID                   | Public project ID                         | New owned Firebase project                                  |
| NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID          | Web App identifier                        | Firebase Web App settings                                   |
| NEXT_PUBLIC_FIREBASE_APP_ID                       | Web App identifier                        | Firebase Web App settings                                   |
| FIREBASE_PROJECT_ID                               | Admin target                              | Same project as client                                      |
| TEAMLY_ALLOWED_FIREBASE_PROJECT_ID                | Explicit target safeguard                 | Repeat intended project ID                                  |
| FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY      | Confidential Admin identity/key           | Server-only; new owned service account                      |
| GOOGLE_APPLICATION_CREDENTIALS                    | Optional external ADC key path            | Server-only, outside repository                             |
| TEAMLY_ADMIN_NAME / TEAMLY_ADMIN_EMAIL            | Bootstrap identity                        | Amin's configured values; not an API authorization shortcut |
| TEAMLY_ORGANIZATION_ID / TEAMLY_ORGANIZATION_NAME | Default organization                      | Optional server configuration                               |
| NEXT_PUBLIC_APP_URL                               | Application origin                        | Local/production origin                                     |
| MONGODB_URI                                       | Confidential file database connection URI | Existing Teamly MongoDB account; server-only                |
| MONGODB_DB_NAME                                   | File database name                        | Actual database; default teamly                             |
| MONGODB_BUCKET_NAME                               | GridFS collection prefix                  | Default teamly_files                                        |
| TEAMLY_*_MAX_BYTES                                | File category limits                      | Server-only; see STORAGE.md                                 |

Firebase Auth and Firestore initialization never require MongoDB. File operations
validate MongoDB configuration lazily. Server errors and storage checks never print
the URI, password, raw driver connection errors or private keys.

Firebase client identifiers are public; Admin private keys and MongoDB credentials
are confidential. No MongoDB value uses a public environment prefix. Keep production,
test and development settings separate. Use a restricted MongoDB database user and
appropriate TLS/network settings; configure secrets through your deployment host.

The old client bucket configuration, storage emulator settings and storage-specific
rules were removed. No cloud file account was accessed during this replacement.
Existing old file content is not automatically migrated; see STORAGE.md.

Historical audit: initial commit fcfc78f contains former public Firebase configuration
in public/firebase-messaging-sw.js and .firebaserc. No matching private key block,
AWS access key, GitHub token or literal MongoDB URI was detected in available initial
history. Legacy ignored environment values were cleared during the earlier migration.
The new MongoDB value was supplied separately in ignored .env and is never reproduced.

If confidential credentials were previously shared, rotate them through their owner.
Review repository/deployment secret stores manually. No external credential was
revoked and no history was rewritten. Secret scanning reports paths/types without
printing matched values. If a secret is later found: revoke/rotate first, identify
the commit/path without quoting it, coordinate cleanup in a separate clone, and
obtain explicit authorization before any history rewrite or force push.
