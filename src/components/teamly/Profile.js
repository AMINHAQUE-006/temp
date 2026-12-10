"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  Heading,
  Panel,
  PrivateFileButton,
  PrivateImage,
  selectClass,
  State,
  useAction,
  useResource,
} from "./shared";
export default function Profile() {
  const query = useResource("me"),
    files = useResource("files"),
    action = useAction();
  async function save(event) {
    event.preventDefault();
    await action
      .mutateAsync({
        path: "me",
        method: "PATCH",
        body: Object.fromEntries(new FormData(event.currentTarget)),
      })
      .catch(() => {});
  }
  async function upload(event) {
    event.preventDefault();
    try {
      await action.mutateAsync({
        path: "files",
        body: new FormData(event.currentTarget),
      });
      event.target.reset();
    } catch {}
  }
  return (
    <>
      <Heading
        title="My profile"
        description="Manage your name and private documents."
      />
      <div className="space-y-5">
        <State query={query}>
          {query.data && (
            <Panel title={query.data.name}>
              <PrivateImage
                key={query.data.profileFileId}
                fileId={query.data.profileFileId}
                alt="Your profile image"
                size={80}
              />
              <p className="mb-4 mt-3 text-sm">
                {query.data.email} | {query.data.role}
              </p>
              <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name">
                  <Input
                    name="name"
                    required
                    maxLength={100}
                    defaultValue={query.data.name}
                  />
                </Field>
                <Field label="Designation">
                  <Input
                    name="designation"
                    maxLength={100}
                    defaultValue={query.data.designation}
                  />
                </Field>
                <Button disabled={action.isPending}>Save profile</Button>
              </form>
            </Panel>
          )}
        </State>
        <Panel title="Private files">
          <form onSubmit={upload} className="grid gap-4 sm:grid-cols-2">
            <Field label="File purpose">
              <select className={selectClass} name="purpose">
                <option value="profile">Profile image</option>
                <option value="documents">Employee document</option>
              </select>
            </Field>
            <Field label="File (profile: 2 MiB; documents: 5 MiB default)">
              <Input
                type="file"
                required
                name="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
              />
            </Field>
            <Button disabled={action.isPending}>Upload file</Button>
          </form>
          <State query={files}>
            <ul className="mt-5 space-y-3">
              {files.data
                ?.filter((f) => f.ownerId === query.data?.id)
                .map((f) => (
                  <li key={f.id} className="flex flex-wrap gap-2">
                    <PrivateFileButton file={f} />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={action.isPending}
                      onClick={() =>
                        action.mutate({
                          path: `files/${f.id}`,
                          method: "DELETE",
                        })
                      }
                    >
                      Delete file
                    </Button>
                  </li>
                ))}
            </ul>
          </State>
        </Panel>
      </div>
    </>
  );
}
