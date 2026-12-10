"use client";
import { useState } from "react";
import { useAuth } from "@/contexts/authContext";
import { useLeaveBalance, useLeaveRequests } from "@/hooks/rest/leave";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  AdminOnly,
  Empty,
  Field,
  Heading,
  Pager,
  Panel,
  PrivateFileButton,
  selectClass,
  State,
  useAction,
  useResource,
} from "./shared";
function ApplyForm({ types }) {
  const action = useAction();
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await action.mutateAsync({
        path: "leave/requests",
        body: Object.fromEntries(form),
      });
      event.target.reset();
    } catch {}
  }
  return (
    <Panel title="Apply for leave">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Leave type">
          <select
            name="leaveTypeCode"
            required
            className={selectClass}
            defaultValue=""
          >
            <option value="" disabled>
              Select leave type
            </option>
            {types
              .filter((t) => t.active)
              .map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name} ({t.paid ? "Paid" : "Unpaid"})
                </option>
              ))}
          </select>
        </Field>
        <div />
        <Field label="From date">
          <Input required type="date" name="leaveStartDate" />
        </Field>
        <Field label="To date">
          <Input required type="date" name="leaveEndDate" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Reason (visible to administrators)">
            <Textarea required minLength={10} maxLength={1000} name="reason" />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Paid leave is reserved when submitted and refunded if rejected or
          cancelled. Working days follow organization settings. Split requests
          across calendar years. Half days are outside this MVP.
        </p>
        <Button disabled={action.isPending || !types.some((t) => t.active)}>
          {action.isPending ? "Submitting..." : "Submit request"}
        </Button>
      </form>
    </Panel>
  );
}
function Review({ request, review, onClose }) {
  const action = useAction(),
    { currentUser } = useAuth();
  const [remarks, setRemarks] = useState(""),
    [reason, setReason] = useState(request.reason);
  const warnings = useResource("availability/conflicts", {
    from: request.leaveStartDate,
    to: request.leaveEndDate,
    ...(review && request.status === "PENDING" && { requestId: request.id }),
    departmentId: request.departmentId,
  });
  const files = useResource("files");
  async function act(actionName) {
    try {
      await action.mutateAsync({
        path: `leave/requests/${request.id}/${actionName}`,
        body: { remarks },
      });
      onClose();
    } catch {}
  }
  async function upload(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("purpose", form.get("purpose") || "attachments");
    form.set("requestId", request.id);
    try {
      await action.mutateAsync({ path: "files", body: form });
      event.target.reset();
    } catch {}
  }
  return (
    <Panel title={`${request.employeeName} | ${request.status}`}>
      <div className="space-y-4 text-sm">
        <p>
          {request.leaveStartDate} to {request.leaveEndDate} | {request.days}{" "}
          days | {request.type}
        </p>
        <p className="whitespace-pre-wrap">{request.reason}</p>
        {request.remarks && <p>Administrator remarks: {request.remarks}</p>}
        {review && (
          <State query={warnings}>
            {warnings.data?.length ? (
              <div
                role="status"
                className="rounded-md bg-amber-50 p-3 text-amber-900"
              >
                <strong>Staffing warning</strong>
                {warnings.data.slice(0, 10).map((row) => (
                  <p key={`${row.date}-${row.departmentId}`}>
                    {row.date} | {row.departmentName}: {row.available}{" "}
                    available, minimum {row.minimumStaffing}.
                  </p>
                ))}
                <p>
                  Warnings inform your decision and do not automatically block
                  approval.
                </p>
              </div>
            ) : (
              <p>No staffing conflicts in this date range.</p>
            )}
          </State>
        )}
        {review &&
          request.status === "PENDING" &&
          request.employeeId !== currentUser.id && (
            <>
              <Field label="Administrator remarks (required for rejection)">
                <Textarea
                  maxLength={500}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </Field>
              <div className="flex gap-2">
                <Button
                  disabled={
                    action.isPending || warnings.isLoading || warnings.isError
                  }
                  onClick={() => act("approve")}
                >
                  Approve leave
                </Button>
                <Button
                  variant="destructive"
                  disabled={action.isPending || !remarks.trim()}
                  onClick={() => act("reject")}
                >
                  Reject leave
                </Button>
              </div>
            </>
          )}
        {request.status === "PENDING" &&
          request.employeeId === currentUser.id && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await action.mutateAsync({
                    path: `leave/requests/${request.id}`,
                    method: "PATCH",
                    body: { reason },
                  });
                  onClose();
                } catch {}
              }}
              className="space-y-3"
            >
              <Field label="Edit your reason">
                <Textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <Button disabled={action.isPending}>Save reason</Button>
            </form>
          )}
        {["PENDING", "APPROVED"].includes(request.status) && (
          <Button
            variant="outline"
            disabled={action.isPending}
            onClick={() => act("cancel")}
          >
            Cancel request
          </Button>
        )}
        <form onSubmit={upload} className="flex flex-wrap items-end gap-3">
          <Field label="Attachment category">
            <select name="purpose" className={selectClass}>
              <option value="attachments">Leave attachment</option>
              <option value="medical">Medical certificate</option>
            </select>
          </Field>
          <Field label="Attach a private document (up to 5 MiB)">
            <Input
              name="file"
              type="file"
              required
              accept="image/png,image/jpeg,image/webp,application/pdf"
            />
          </Field>
          <Button disabled={action.isPending}>Upload attachment</Button>
        </form>
        <State query={files}>
          <div className="flex flex-wrap gap-2">
            {files.data
              ?.filter((f) =>
                f.objectPath.includes(`/leave-requests/${request.id}/`),
              )
              .map((f) => (
                <PrivateFileButton key={f.id} file={f} />
              ))}
          </div>
        </State>
        <Button variant="outline" onClick={onClose}>
          Close details
        </Button>
      </div>
    </Panel>
  );
}
export default function Leave({ review = false }) {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState(""),
    [selected, setSelected] = useState(null);
  const { currentUser } = useAuth();
  const query = useLeaveRequests({ page, status, mine: !review }),
    types = useResource("leave/types"),
    balances = useLeaveBalance(new Date().getFullYear(), currentUser?.id);
  const content = (
    <>
      <Heading
        title={review ? "Leave requests" : "My leave"}
        description={
          review
            ? "Review requests and assess their impact on department staffing."
            : "Request time away, follow decisions and check your balances."
        }
      />
      <div className="space-y-6">
        {!review && (
          <>
            <State query={balances}>
              <Panel title="My leave balance">
                <div className="flex flex-wrap gap-5">
                  {balances.data?.[0]?.leaves.map((l) => (
                    <p key={l.leaveTypeCode} className="text-sm">
                      <strong>{l.leaveTypeCode}</strong>: {l.balance} available
                      of {l.allocated}
                    </p>
                  ))}
                </div>
                {!balances.data?.[0]?.leaves.length && (
                  <p className="text-sm text-muted-foreground">
                    Your balances have not been initialized. Contact your
                    administrator.
                  </p>
                )}
              </Panel>
            </State>
            <State query={types}>
              <ApplyForm types={types.data || []} />
            </State>
          </>
        )}
        {selected && (
          <Review
            key={selected.id}
            request={selected}
            review={review}
            onClose={() => setSelected(null)}
          />
        )}
        <Field label="Filter status">
          <select
            value={status}
            className={selectClass}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <State query={query}>
          {query.data?.items.length ? (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b">
                  <tr>
                    {[
                      "Employee",
                      "Leave",
                      "Dates",
                      "Days",
                      "Status",
                      "Action",
                    ].map((h) => (
                      <th key={h} className="p-3">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((r) => (
                    <tr key={r.id} className="border-b">
                      <td className="p-3">{r.employeeName}</td>
                      <td className="p-3">{r.leaveTypeCode}</td>
                      <td className="p-3 whitespace-nowrap">
                        {r.leaveStartDate}
                        <br />
                        {r.leaveEndDate}
                      </td>
                      <td className="p-3">{r.days}</td>
                      <td className="p-3">
                        <Badge
                          variant={
                            r.status === "APPROVED" ? "default" : "secondary"
                          }
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="p-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelected(r)}
                        >
                          View details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No leave requests match this filter.</Empty>
          )}
          <Pager data={query.data} page={page} setPage={setPage} />
        </State>
      </div>
    </>
  );
  return review ? <AdminOnly>{content}</AdminOnly> : content;
}
