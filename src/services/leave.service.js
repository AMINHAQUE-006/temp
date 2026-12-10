import "server-only";
import {
  assert,
  calculateDays,
  overlap,
  reserveBalance,
  todayIn,
  transition,
} from "@/lib/domain.mjs";
import { get, id, now, requireAdmin } from "@/lib/api/server";

const balanceRef = (actor, uid, year) =>
  actor.org.collection("leaveBalances").doc(`${uid}_${year}`);
const notification = (
  tx,
  actor,
  requestId,
  event,
  recipientId,
  audience = "employee",
) => {
  tx.create(
    actor.org.collection("notifications").doc(`${requestId}_${event}`),
    {
      requestId,
      event,
      recipientId,
      audience,
      message: `Leave request ${event}.`,
      createdAt: now(),
      readBy: [],
    },
  );
};
export async function submitLeave(actor, values) {
  const request = actor.org.collection("leaveRequests").doc();
  await actor.db.runTransaction(async (tx) => {
    const employeeRef = actor.org.collection("employees").doc(actor.uid);
    const year = Number(values.leaveStartDate.slice(0, 4));
    const balRef = balanceRef(actor, actor.uid, year);
    const [org, employee, type, balance, existing] = await Promise.all([
      tx.get(actor.org),
      tx.get(employeeRef),
      tx.get(actor.org.collection("leaveTypes").doc(values.leaveTypeCode)),
      tx.get(balRef),
      tx.get(
        actor.org
          .collection("leaveRequests")
          .where("employeeId", "==", actor.uid),
      ),
    ]);
    assert(employee.data()?.active, 403, "FORBIDDEN", "Employee is inactive.");
    assert(
      type.exists && type.data().active,
      400,
      "VALIDATION_ERROR",
      "Select an active leave type.",
    );
    const chargedDates = calculateDays(
      values.leaveStartDate,
      values.leaveEndDate,
      org.data().workingDays,
    );
    assert(
      values.leaveStartDate >= todayIn(org.data().timeZone),
      400,
      "VALIDATION_ERROR",
      "Leave must start today or later.",
    );
    assert(
      !existing.docs.some(
        (doc) =>
          ["PENDING", "APPROVED"].includes(doc.data().status) &&
          overlap(values, doc.data()),
      ),
      409,
      "OVERLAPPING_LEAVE",
      "You already have leave in this date range.",
    );
    const paid = type.data().paid;
    if (paid) {
      assert(
        balance.exists,
        409,
        "BALANCE_NOT_INITIALIZED",
        "Ask your administrator to initialize this year's balances.",
      );
      const leaves = balance.data().leaves;
      const entry = leaves.find(
        (l) => l.leaveTypeCode === values.leaveTypeCode,
      );
      assert(
        entry,
        409,
        "BALANCE_NOT_INITIALIZED",
        "Leave type balance is not initialized.",
      );
      const remaining = reserveBalance(entry.balance, chargedDates.length);
      tx.update(balRef, {
        leaves: leaves.map((l) =>
          l.leaveTypeCode === values.leaveTypeCode
            ? { ...l, balance: remaining }
            : l,
        ),
        updatedAt: now(),
      });
    }
    tx.create(request, {
      ...values,
      employeeId: actor.uid,
      employeeName: employee.data().name,
      departmentId: employee.data().departmentId || null,
      type: paid ? "PAID" : "UNPAID",
      paid,
      chargedDates,
      days: chargedDates.length,
      year,
      status: "PENDING",
      reserved: paid,
      createdAt: now(),
      updatedAt: now(),
      remarks: "",
    });
    tx.update(employeeRef, { revision: (employee.data().revision || 0) + 1 });
    notification(tx, actor, request.id, "submitted", null, "admins");
  });
  return get(actor.org.collection("leaveRequests"), request.id);
}
export async function actOnLeave(actor, requestId, action, remarks) {
  const ref = actor.org.collection("leaveRequests").doc(id(requestId));
  await actor.db.runTransaction(async (tx) => {
    const [snap, org] = await Promise.all([tx.get(ref), tx.get(actor.org)]);
    assert(snap.exists, 404, "NOT_FOUND", "Leave request not found.");
    const request = snap.data();
    const status = transition(
      request,
      action,
      actor,
      todayIn(org.data().timeZone),
    );
    const employeeRef = actor.org
      .collection("employees")
      .doc(request.employeeId);
    const balRef = balanceRef(actor, request.employeeId, request.year);
    const [employee, balance] = await Promise.all([
      tx.get(employeeRef),
      tx.get(balRef),
    ]);
    if (action === "approve")
      assert(
        employee.data()?.active,
        409,
        "INACTIVE_EMPLOYEE",
        "Cannot approve leave for an inactive employee.",
      );
    if (request.reserved && ["REJECTED", "CANCELLED"].includes(status)) {
      assert(
        balance.exists,
        409,
        "BALANCE_NOT_INITIALIZED",
        "Reserved balance record is missing. Contact the administrator.",
      );
      const leaves = balance.data().leaves;
      const entry = leaves.find(
        (l) => l.leaveTypeCode === request.leaveTypeCode,
      );
      assert(
        entry && entry.balance + request.days <= entry.allocated,
        409,
        "BALANCE_CONFLICT",
        "Balance cannot be refunded. Review allocation first.",
      );
      tx.update(balRef, {
        leaves: leaves.map((l) =>
          l.leaveTypeCode === request.leaveTypeCode
            ? { ...l, balance: l.balance + request.days }
            : l,
        ),
        updatedAt: now(),
      });
    }
    tx.update(ref, {
      status,
      remarks,
      updatedAt: now(),
      processedBy: actor.uid,
      ...(status === "APPROVED" && {
        approvedBy: actor.name,
        approvedOn: now(),
      }),
      ...(status === "REJECTED" && {
        rejectedBy: actor.name,
        rejectedOn: now(),
      }),
      ...(["REJECTED", "CANCELLED"].includes(status) && { reserved: false }),
    });
    if (employee.exists)
      tx.update(employeeRef, { revision: (employee.data().revision || 0) + 1 });
    notification(
      tx,
      actor,
      requestId,
      action,
      request.employeeId,
      action === "cancel" ? "admins-and-employee" : "employee",
    );
  });
  return get(actor.org.collection("leaveRequests"), requestId);
}
export async function editLeave(actor, requestId, values) {
  const ref = actor.org.collection("leaveRequests").doc(id(requestId));
  await actor.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    assert(snap.exists, 404, "NOT_FOUND", "Leave request not found.");
    assert(
      snap.data().employeeId === actor.uid,
      403,
      "FORBIDDEN",
      "Only the requester can edit a reason.",
    );
    assert(
      snap.data().status === "PENDING",
      409,
      "INVALID_TRANSITION",
      "Only pending requests can be edited.",
    );
    tx.update(ref, { ...values, updatedAt: now() });
  });
  return get(actor.org.collection("leaveRequests"), requestId);
}
export async function initializeBalance(actor, uid, year) {
  requireAdmin(actor);
  id(uid);
  assert(
    Number.isInteger(year) && year >= 2000 && year <= 2200,
    400,
    "VALIDATION_ERROR",
    "Invalid balance year.",
  );
  const ref = balanceRef(actor, uid, year);
  await actor.db.runTransaction(async (tx) => {
    const [snap, employee, types] = await Promise.all([
      tx.get(ref),
      tx.get(actor.org.collection("employees").doc(uid)),
      tx.get(actor.org.collection("leaveTypes")),
    ]);
    assert(employee.exists, 404, "NOT_FOUND", "Employee not found.");
    const leaves = [...(snap.data()?.leaves || [])];
    for (const type of types.docs
      .map((d) => d.data())
      .filter((t) => t.active && t.paid)) {
      if (!leaves.some((l) => l.leaveTypeCode === type.code))
        leaves.push({
          leaveTypeCode: type.code,
          allocated: type.yearlyQuota,
          balance: type.yearlyQuota,
        });
    }
    tx.set(ref, { employeeId: uid, year, leaves, updatedAt: now() });
  });
  return get(actor.org.collection("leaveBalances"), ref.id);
}
export async function adjustBalance(actor, balanceId, values) {
  requireAdmin(actor);
  const ref = actor.org.collection("leaveBalances").doc(id(balanceId));
  await actor.db.runTransaction(async (tx) => {
    const [snap, requests, types] = await Promise.all([
      tx.get(ref),
      tx.get(actor.org.collection("leaveRequests")),
      tx.get(actor.org.collection("leaveTypes")),
    ]);
    assert(
      snap.exists,
      404,
      "NOT_FOUND",
      "Balance not found. Initialize it first.",
    );
    const old = snap.data();
    assert(
      values.leaves.length === old.leaves.length &&
        old.leaves.every((l) =>
          values.leaves.some((n) => n.leaveTypeCode === l.leaveTypeCode),
        ),
      400,
      "VALIDATION_ERROR",
      "Keep all initialized leave types.",
    );
    for (const entry of values.leaves) {
      assert(
        types.docs.some((t) => t.id === entry.leaveTypeCode && t.data().paid),
        400,
        "VALIDATION_ERROR",
        "Unknown paid leave type.",
      );
      const reserved = requests.docs
        .map((d) => d.data())
        .filter(
          (r) =>
            r.employeeId === old.employeeId &&
            r.year === old.year &&
            r.leaveTypeCode === entry.leaveTypeCode &&
            r.reserved,
        )
        .reduce((n, r) => n + r.days, 0);
      assert(
        entry.allocated - entry.balance >= reserved,
        409,
        "RESERVED_BALANCE",
        "Allocation must cover pending and approved reserved leave.",
      );
    }
    tx.update(ref, { ...values, updatedAt: now(), adjustedBy: actor.uid });
  });
  return get(actor.org.collection("leaveBalances"), balanceId);
}
