"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AdminOnly,
  Empty,
  Field,
  Heading,
  Panel,
  PrivateFileButton,
  State,
  useAction,
  useResource,
} from "./shared";
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
function TypeForm({ type, onClose }) {
  const action = useAction();
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      name: form.get("name"),
      yearlyQuota: Number(form.get("yearlyQuota")),
      active: form.has("active"),
    };
    if (!type) {
      values.code = form.get("code");
      values.paid = form.has("paid");
    }
    try {
      await action.mutateAsync({
        path: type ? `leave/types/${type.id}` : "leave/types",
        method: type ? "PATCH" : "POST",
        body: values,
      });
      onClose();
    } catch {}
  }
  return (
    <form
      onSubmit={save}
      className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
    >
      <Field label="Leave type name">
        <Input name="name" required maxLength={100} defaultValue={type?.name} />
      </Field>
      <Field label="Code (uppercase, permanent)">
        <Input
          name="code"
          required
          pattern="[A-Z][A-Z0-9_]{0,15}"
          defaultValue={type?.code}
          disabled={Boolean(type)}
        />
      </Field>
      <Field label="Yearly allocation">
        <Input
          name="yearlyQuota"
          type="number"
          required
          min={0}
          max={366}
          defaultValue={type?.yearlyQuota ?? 12}
        />
      </Field>
      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="paid"
            defaultChecked={type?.paid ?? true}
            disabled={Boolean(type)}
          />
          Paid leave (permanent)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="active"
            defaultChecked={type?.active ?? true}
          />
          Active
        </label>
      </div>
      <div className="flex gap-2">
        <Button disabled={action.isPending}>Save type</Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
    </form>
  );
}
export default function Settings() {
  const query = useResource("settings"),
    types = useResource("leave/types"),
    files = useResource("files"),
    action = useAction();
  const [selected, setSelected] = useState(undefined);
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await action
      .mutateAsync({
        path: "settings",
        method: "PATCH",
        body: {
          name: form.get("name"),
          timeZone: form.get("timeZone"),
          workingDays: form.getAll("workingDays").map(Number),
        },
      })
      .catch(() => {});
  }
  return (
    <AdminOnly>
      <Heading
        title="Organization settings"
        description="Configure your organization, leave policies and branding."
      />
      <div className="space-y-6">
        <State query={query}>
          {query.data && (
            <Panel title="Organization">
              <form
                key={`${query.data.name}-${query.data.workingDays}`}
                onSubmit={save}
                className="space-y-4"
              >
                <Field label="Organization name">
                  <Input
                    required
                    name="name"
                    maxLength={100}
                    defaultValue={query.data.name}
                  />
                </Field>
                <Field label="Time zone (IANA)">
                  <Input
                    required
                    name="timeZone"
                    defaultValue={query.data.timeZone}
                    placeholder="Asia/Kolkata"
                  />
                </Field>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">
                    Counted working days for new leave requests
                  </legend>
                  <div className="flex flex-wrap gap-4">
                    {weekdays.map((day, i) => (
                      <label
                        key={day}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          name="workingDays"
                          value={i}
                          defaultChecked={query.data.workingDays.includes(i)}
                        />
                        {day}
                      </label>
                    ))}
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">
                    All seven days are counted by default, preserving the
                    previous inclusive calendar-day policy. Changes affect new
                    requests only. No holiday or half-day calculations.
                  </p>
                </fieldset>
                <Button disabled={action.isPending}>Save settings</Button>
              </form>
            </Panel>
          )}
        </State>
        <Panel title="Organization logo">
          <form
            className="flex flex-wrap gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              form.set("purpose", "branding");
              try {
                await action.mutateAsync({ path: "files", body: form });
                e.target.reset();
              } catch {}
            }}
          >
            <Field label="Logo image (2 MiB default limit)">
              <Input
                type="file"
                required
                name="file"
                accept="image/png,image/jpeg,image/webp"
              />
            </Field>
            <Button className="self-end" disabled={action.isPending}>
              Upload logo
            </Button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {files.data
              ?.filter((f) => f.purpose === "branding")
              .map((f) => (
                <PrivateFileButton key={f.id} file={f} />
              ))}
          </div>
        </Panel>
        <Panel title="Leave types">
          <Button className="mb-4" onClick={() => setSelected(null)}>
            Create leave type
          </Button>
          {selected !== undefined && (
            <TypeForm
              key={selected?.id || "new"}
              type={selected}
              onClose={() => setSelected(undefined)}
            />
          )}
          <State query={types}>
            <ul className="divide-y">
              {types.data?.map((type) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"
                  key={type.id}
                >
                  <span>
                    <strong>{type.name}</strong> ({type.code}) ?{" "}
                    {type.yearlyQuota} days | {type.paid ? "Paid" : "Unpaid"} |{" "}
                    {type.active ? "Active" : "Archived"}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelected(type)}
                    >
                      Edit
                    </Button>
                    {type.active && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={action.isPending}
                        onClick={() =>
                          action.mutate({
                            path: `leave/types/${type.id}`,
                            method: "DELETE",
                          })
                        }
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {!types.data?.length && <Empty>No leave types yet.</Empty>}
          </State>
        </Panel>
      </div>
    </AdminOnly>
  );
}
