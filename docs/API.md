# REST API v1

Base: `/api/v1/`. Every endpoint requires `Authorization: Bearer <Firebase ID token>`
unless explicitly marked public. Identity is verified server-side, including
revocation, live active membership, organization and resource ownership. Admin
means the trusted employee record role, never a request field or arbitrary claim.

Success: `{"success":true,"data":...}`. Error:
`{"success":false,"error":{"code":"VALIDATION_ERROR","message":"..."}}`.
Creation returns 201; reads/updates and idempotent balance initialization return 200. Errors include 400 validation,
401 session, 403 permission, 404 missing resource/route, 409 conflict, 413 upload
limit, 503 file-storage unavailability and sanitized 500 internal failures. Unknown route/method combinations return 404; unsupported HTTP verbs are rejected by Next.js with 405.
No tokens, private keys or stack traces are returned.

## Routes

| Method | Route                         | Access / body                                                           |
| ------ | ----------------------------- | ----------------------------------------------------------------------- |
| GET    | `/api/health`                 | Public liveness only; no database call                                  |
| GET    | `/me`                         | Own employee profile + organizationId                                   |
| PATCH  | `/me`                         | Own name and/or designation only                                        |
| GET    | `/employees`                  | Admin; search, departmentId, active, page, limit                        |
| POST   | `/employees`                  | Admin; name, email, departmentId (nullable), role, active, designation  |
| GET    | `/employees/:id`              | Admin; details                                                          |
| PATCH  | `/employees/:id`              | Admin; name, designation, departmentId, role, active; email immutable   |
| DELETE | `/employees/:id`              | Admin; deactivates, disables Auth and revokes sessions                  |
| GET    | `/departments`                | Members; list including archived                                        |
| POST   | `/departments`                | Admin; name, minimumStaffing (default 0), active                        |
| GET    | `/departments/:id`            | Members; department details                                             |
| PATCH  | `/departments/:id`            | Admin; name, minimumStaffing, active                                    |
| DELETE | `/departments/:id`            | Admin; archives only without active employees                           |
| GET    | `/leave/requests`             | Admin all; employee own; filters below                                  |
| POST   | `/leave/requests`             | Members; leaveTypeCode, leaveStartDate, leaveEndDate, reason            |
| GET    | `/leave/requests/:id`         | Own or admin; private reason/details                                    |
| PATCH  | `/leave/requests/:id`         | Author; pending reason only (10-1000 characters)                        |
| POST   | `/leave/requests/:id/approve` | Admin, excluding self; `{remarks}` optional                             |
| POST   | `/leave/requests/:id/reject`  | Admin, excluding self; nonempty `{remarks}` required                    |
| POST   | `/leave/requests/:id/cancel`  | Author/admin; pending or not-yet-started approved request               |
| GET    | `/leave/balances`             | Employee own; admin optional employeeId; year default current UTC year  |
| POST   | `/leave/balances`             | Admin; `{employeeId,year}` idempotently initializes missing allocations |
| PATCH  | `/leave/balances/:id`         | Admin; `{leaves:[{leaveTypeCode,allocated,balance}]}`                   |
| GET    | `/leave/types`                | Members; types including archived                                       |
| POST   | `/leave/types`                | Admin; name, uppercase code, yearlyQuota, paid, active                  |
| PATCH  | `/leave/types/:code`          | Admin; name, yearlyQuota, active; code/paid immutable                   |
| DELETE | `/leave/types/:code`          | Admin; archives type                                                    |
| GET    | `/availability`               | Members; from, to, departmentId; admin requestId for proposed request   |
| GET    | `/availability/conflicts`     | Same filters; only below-minimum rows                                   |
| GET    | `/dashboard`                  | Role-specific counts, upcoming leaves and availability                  |
| GET    | `/notifications`              | Own + admin audience; page, limit                                       |
| PATCH  | `/notifications/:id`          | Authorized recipient; `{read:true}`                                     |
| GET    | `/settings`                   | Members; name, timeZone, workingDays, logoFileId                        |
| PATCH  | `/settings`                   | Admin; `{name,timeZone,workingDays:[0,...,6]}` (0 Sunday)               |
| GET    | `/files`                      | Own metadata or admin organization's metadata                           |
| POST   | `/files`                      | Multipart `file`, `purpose`, optional employeeId/requestId              |
| GET    | `/files/:id`                  | Authorized private bytes; `?metadata=true` returns JSON metadata        |
| PATCH  | `/files/:id`                  | Authorized owner/admin; multipart replacement with stable URL           |
| DELETE | `/files/:id`                  | Authorized owner/admin; branding deletion admin only                    |

Request listing filters: `mine=true`, `status` (PENDING, APPROVED, REJECTED,
CANCELLED), `employeeId`, `leaveTypeCode`, inclusive overlap `from`/`to`, `page`,
`limit`. Employees cannot override ownership with a query parameter. Paginated
responses contain `{items,totalCount,totalPages,currentPage}`. Page starts at 1,
limit defaults to 20 and is capped at 100. Dates are YYYY-MM-DD; availability
ranges are at most 93 days (366 for an admin request preview).

```js
// Native fetch example. Firebase refreshes expired ID tokens automatically.
const token = await auth.currentUser.getIdToken();
const response = await fetch("/api/v1/leave/requests", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    leaveTypeCode: "PL",
    leaveStartDate: "2027-03-08",
    leaveEndDate: "2027-03-10",
    reason: "Planned personal time away.",
  }),
});
const result = await response.json();
```

Amounts are whole days. No client-supplied employee, organization, payment policy,
status or deduction amount is accepted when submitting leave. `paid`, `days`,
`chargedDates`, `reserved` and `year` are derived server-side. Adjustments include
all initialized types and preserve enough used allocation for reservations.

File purposes: `profile`, `documents`, `attachments` (requestId required),
`medical` (requestId required), `branding` (admin). employeeId defaults to self and may target another employee
only for an administrator. Limits default to 2 MiB for profile/logo images and 5 MiB for documents/attachments/medical certificates. Validate extension, MIME and content for PNG/JPEG/WebP/PDF; profile
and branding require images. Private images use authenticated fetch + local blob
URLs in the UI. Metadata never supplies a public download URL.

## Legacy operation migration

| Previous operation                  | REST replacement                                     |
| ----------------------------------- | ---------------------------------------------------- |
| searchUser                          | GET employees?search= (admin)                        |
| getAllLeaveRequests                 | GET leave/requests                                   |
| getMyLeaveRequests                  | GET leave/requests?mine=true                         |
| getLeaveBalance                     | GET leave/balances?employeeId=&year=                 |
| getLeaveTypes                       | GET leave/types                                      |
| getAllEmployeesLeaveBalance         | GET employees + GET leave/balances?year=             |
| getLeaveBalanceStats                | GET dashboard + balances (no fixed SL/PL/LWP totals) |
| createLeave                         | POST leave/types                                     |
| applyLeave                          | POST leave/requests                                  |
| approveLeave                        | POST leave/requests/:id/approve                      |
| rejectLeave                         | POST leave/requests/:id/reject                       |
| cancelLeaveRequest                  | POST leave/requests/:id/cancel (history retained)    |
| updateEmployeeLeaveBalanceBulk      | PATCH leave/balances/:id                             |
| initializeLeaveBalance              | POST leave/balances                                  |
| v0 admin users CRUD                 | employees routes; DELETE deactivates                 |
| v1 leave initialization             | POST leave/balances                                  |
| v1 CSV import                       | Removed; explicit balance editor replaces it         |
| birthday reminders / FCM token APIs | Removed; transactional in-app notifications          |

The six retained leave data hook responsibilities live in
`src/hooks/rest/leave.js`: useAllEmployeesLeaveBalance, useLeaveBalance,
useLeaveRequests, useLeaveStatsQuery, useMyLeaveRequests, useUpdateLeaveBalance.
TanStack Query handles loading/error/cache states, request cancellation, polling
and mutation invalidation. New generic UI resources use the same REST client.
All old schemas/resolvers/scalars/providers/fetch wrappers and runtime packages
were removed; no compatibility endpoint executes GraphQL.
