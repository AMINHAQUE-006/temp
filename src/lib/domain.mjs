export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const assert = (condition, status, code, message) => {
  if (!condition) throw new AppError(status, code, message);
};
export function dateOnly(value) {
  assert(
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
    400,
    "VALIDATION_ERROR",
    "Use YYYY-MM-DD dates.",
  );
  const date = new Date(`${value}T00:00:00Z`);
  assert(
    !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value,
    400,
    "VALIDATION_ERROR",
    "Invalid date.",
  );
  return date;
}
export function datesBetween(start, end, maxDays = 366) {
  const first = dateOnly(start),
    last = dateOnly(end);
  const days = Math.round((last - first) / 86400000) + 1;
  assert(
    days > 0 && days <= maxDays,
    400,
    "VALIDATION_ERROR",
    `Date range must be 1 to ${maxDays} days.`,
  );
  return Array.from({ length: days }, (_, i) =>
    new Date(+first + i * 86400000).toISOString().slice(0, 10),
  );
}
export function calculateDays(start, end, workingDays = [0, 1, 2, 3, 4, 5, 6]) {
  assert(
    start.slice(0, 4) === end.slice(0, 4),
    400,
    "VALIDATION_ERROR",
    "Split requests across calendar years.",
  );
  const days = datesBetween(start, end).filter((day) =>
    workingDays.includes(dateOnly(day).getUTCDay()),
  );
  assert(
    days.length > 0,
    400,
    "VALIDATION_ERROR",
    "Request must include a working day.",
  );
  return days;
}
export const overlap = (a, b) =>
  a.leaveStartDate <= b.leaveEndDate && b.leaveStartDate <= a.leaveEndDate;
export function transition(request, action, actor, today) {
  assert(
    actor.role === "admin" || request.employeeId === actor.uid,
    403,
    "FORBIDDEN",
    "This request belongs to another employee.",
  );
  if (action === "approve" || action === "reject") {
    assert(
      actor.role === "admin",
      403,
      "FORBIDDEN",
      "Administrator access required.",
    );
    assert(
      request.employeeId !== actor.uid,
      403,
      "FORBIDDEN",
      "Administrators cannot review their own leave.",
    );
    assert(
      request.status === "PENDING",
      409,
      "INVALID_TRANSITION",
      "Request has already been processed.",
    );
    return action === "approve" ? "APPROVED" : "REJECTED";
  }
  assert(action === "cancel", 400, "VALIDATION_ERROR", "Unknown action.");
  assert(
    ["PENDING", "APPROVED"].includes(request.status),
    409,
    "INVALID_TRANSITION",
    "Request cannot be cancelled.",
  );
  assert(
    request.status !== "APPROVED" || request.leaveStartDate > today,
    409,
    "INVALID_TRANSITION",
    "Approved leave can only be cancelled before it starts.",
  );
  return "CANCELLED";
}
export function reserveBalance(balance, days) {
  assert(
    Number.isFinite(balance) && balance >= days && days > 0,
    409,
    "INSUFFICIENT_BALANCE",
    "Insufficient leave balance.",
  );
  return balance - days;
}
export function availabilityForDate(
  employees,
  departments,
  requests,
  date,
  proposed,
) {
  dateOnly(date);
  const active = employees.filter((e) => e.active);
  const unavailable = new Set(
    [
      ...requests.filter((r) => r.status === "APPROVED"),
      ...(proposed ? [proposed] : []),
    ]
      .filter(
        (r) =>
          r.leaveStartDate <= date &&
          r.leaveEndDate >= date &&
          (!r.chargedDates || r.chargedDates.includes(date)),
      )
      .map((r) => r.employeeId),
  );
  return departments
    .filter((d) => d.active)
    .map((d) => {
      const staff = active.filter((e) => e.departmentId === d.id);
      const absent = staff.filter((e) => unavailable.has(e.id));
      const present = staff.filter((e) => !unavailable.has(e.id));
      return {
        date,
        departmentId: d.id,
        departmentName: d.name,
        total: staff.length,
        available: present.length,
        unavailable: absent.length,
        minimumStaffing: d.minimumStaffing,
        conflict: present.length < d.minimumStaffing,
        availableEmployees: present.map((e) => ({ id: e.id, name: e.name })),
        unavailableEmployees: absent.map((e) => ({ id: e.id, name: e.name })),
      };
    });
}
export function todayIn(timeZone = "UTC", now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function assertMembership(member, employee, orgId) {
  assert(
    member &&
      member.organizationId === orgId &&
      employee &&
      employee.active &&
      ["admin", "employee"].includes(employee.role),
    403,
    "FORBIDDEN",
    "Active organization membership required.",
  );
}
