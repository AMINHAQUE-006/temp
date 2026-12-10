"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AdminOnly,
  Empty,
  Field,
  Heading,
  Pager,
  Panel,
  selectClass,
  State,
  useAction,
  useResource,
} from "./shared";
function EmployeeForm({ employee, departments, onClose }) {
  const action = useAction();
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      name: form.get("name"),
      designation: form.get("designation"),
      departmentId: form.get("departmentId") || null,
      role: form.get("role"),
      active: form.get("active") === "true",
    };
    if (!employee) values.email = form.get("email");
    try {
      await action.mutateAsync({
        path: employee ? `employees/${employee.id}` : "employees",
        method: employee ? "PATCH" : "POST",
        body: values,
      });
      onClose();
    } catch {}
  }
  return (
    <Panel title={employee ? "Employee details" : "Create employee"}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <Input
            name="name"
            required
            maxLength={100}
            defaultValue={employee?.name}
          />
        </Field>
        <Field label="Email">
          <Input
            name="email"
            type="email"
            required
            disabled={Boolean(employee)}
            defaultValue={employee?.email}
          />
        </Field>
        <Field label="Designation">
          <Input
            name="designation"
            maxLength={100}
            defaultValue={employee?.designation}
          />
        </Field>
        <Field label="Department">
          <select
            name="departmentId"
            className={selectClass}
            defaultValue={employee?.departmentId || ""}
          >
            <option value="">Unassigned</option>
            {departments
              .filter((d) => d.active)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Role">
          <select
            name="role"
            defaultValue={employee?.role || "employee"}
            className={selectClass}
          >
            <option value="employee">Employee</option>
            <option value="admin">Administrator</option>
          </select>
        </Field>
        <Field label="Account status">
          <select
            name="active"
            defaultValue={String(employee?.active ?? true)}
            className={selectClass}
          >
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </Field>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          New employees set their own password using Forgot your password on the
          sign-in page. Balances are initialized separately. Deactivation
          preserves leave history.
        </p>
        <div className="flex gap-2">
          <Button disabled={action.isPending}>Save employee</Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </form>
    </Panel>
  );
}
export default function Employees() {
  const [search, setSearch] = useState(""),
    [departmentId, setDepartment] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(undefined);
  const query = useResource("employees", { search, departmentId, page }),
    departments = useResource("departments");
  const names = Object.fromEntries(
    (departments.data || []).map((d) => [d.id, d.name]),
  );
  return (
    <AdminOnly>
      <Heading
        title="Employees"
        description="Manage people, department assignments and access."
      >
        <Button onClick={() => setSelected(null)}>Create employee</Button>
      </Heading>
      <div className="space-y-5">
        {selected !== undefined && (
          <EmployeeForm
            key={selected?.id || "new"}
            employee={selected}
            departments={departments.data || []}
            onClose={() => setSelected(undefined)}
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Search employees">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Name, email or employee ID"
            />
          </Field>
          <Field label="Filter by department">
            <select
              value={departmentId}
              className={selectClass}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All departments</option>
              {(departments.data || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <State query={query}>
          {query.data?.items.length ? (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    {[
                      "Employee",
                      "Department",
                      "Access",
                      "Status",
                      "Action",
                    ].map((h) => (
                      <th className="p-3" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((e) => (
                    <tr key={e.id} className="border-b">
                      <td className="p-3">
                        <strong>{e.name}</strong>
                        <p className="text-muted-foreground">{e.email}</p>
                        <p>{e.designation}</p>
                      </td>
                      <td className="p-3">
                        {names[e.departmentId] || "Unassigned"}
                      </td>
                      <td className="p-3">{e.role}</td>
                      <td className="p-3">
                        {e.active ? "Active" : "Inactive"}
                      </td>
                      <td className="p-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelected(e)}
                        >
                          Edit details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No matching employees.</Empty>
          )}
          <Pager data={query.data} page={page} setPage={setPage} />
        </State>
      </div>
    </AdminOnly>
  );
}
