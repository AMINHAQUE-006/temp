# Optional Teamly fixtures

Run `npm run setup:admin`, then `npm run seed:demo` with your own project or all
three emulators configured. Deterministic IDs, create-only writes, and one atomic
transaction prevent duplicate data or overwriting non-demo records.

Six departments and seven fictional employees demonstrate balances, pending,
approved, upcoming and rejected requests. Engineering demonstrates staffing
warnings. Dates use the organization time zone. Re-running preserves existing
dates and balances. Demo employees use `.invalid` emails and have no Authentication
accounts; they cannot sign in. Create real accounts using Employees. Amin is
initialized separately; no demo administrator or hardcoded password is created.
