import test from "node:test";
import assert from "node:assert/strict";
import {
  employeePatch,
  departmentPatch,
  leaveTypePatch,
  balanceSchema,
  leaveSchema,
} from "../src/lib/validation/schemas.js";
test("partial updates never inject creation defaults", () => {
  assert.deepEqual(employeePatch.parse({ active: false }), { active: false });
  assert.deepEqual(employeePatch.parse({ name: "Amin" }), { name: "Amin" });
  assert.deepEqual(departmentPatch.parse({ name: "Operations" }), {
    name: "Operations",
  });
  assert.deepEqual(leaveTypePatch.parse({ yearlyQuota: 10 }), {
    yearlyQuota: 10,
  });
});
test("privilege and ownership fields are rejected on leave submissions", () => {
  const valid = {
    leaveTypeCode: "PL",
    leaveStartDate: "2027-01-01",
    leaveEndDate: "2027-01-02",
    reason: "Planned personal leave.",
  };
  assert.equal(leaveSchema.safeParse(valid).success, true);
  for (const field of [
    "employeeId",
    "organizationId",
    "role",
    "status",
    "days",
    "paid",
  ])
    assert.equal(
      leaveSchema.safeParse({ ...valid, [field]: "forged" }).success,
      false,
    );
});
test("adjustments reject negative, excessive and duplicate balances", () => {
  for (const leaves of [
    [{ leaveTypeCode: "PL", allocated: 10, balance: -1 }],
    [{ leaveTypeCode: "PL", allocated: 10, balance: 11 }],
    [
      { leaveTypeCode: "PL", allocated: 10, balance: 5 },
      { leaveTypeCode: "PL", allocated: 10, balance: 5 },
    ],
  ])
    assert.equal(balanceSchema.safeParse({ leaves }).success, false);
});
