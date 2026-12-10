"use client";
import { cloneElement, useEffect, useId, useState } from "react";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/authContext";
export const useResource = (path, query = {}) =>
  useQuery({
    queryKey: [path, query],
    queryFn: ({ signal }) => api(path, { query, signal }),
  });
export function useAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }) =>
      api(path, { method, body }),
    onSuccess: () => {
      cache.invalidateQueries();
      toast.success("Changes saved.");
    },
    onError: (error) => toast.error(error.message),
  });
}
export function State({ query, children }) {
  if (query.isLoading) return <p role="status">Loading...</p>;
  if (query.error)
    return (
      <div role="alert" className="space-y-3 rounded-lg border p-5">
        <p className="text-destructive">{query.error.message}</p>
        <Button variant="outline" onClick={() => query.refetch()}>
          Try again
        </Button>
      </div>
    );
  return children;
}
export function AdminOnly({ children }) {
  const { currentUser } = useAuth();
  return currentUser?.role === "admin" ? (
    children
  ) : (
    <p role="alert">Administrator access required.</p>
  );
}
export function Heading({ title, description, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1>{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </div>
  );
}
export function Empty({ children = "No records yet." }) {
  return (
    <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
export function Panel({ title, children }) {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      {title && <h2 className="mb-4 text-lg">{title}</h2>}
      {children}
    </section>
  );
}
export function Field({ label, children }) {
  const generatedId = useId();
  const controlId = children.props.id || generatedId;
  return (
    <div className="grid gap-2 text-sm font-medium">
      <label htmlFor={controlId}>{label}</label>
      {cloneElement(children, { id: controlId })}
    </div>
  );
}
export const selectClass =
  "h-10 w-full rounded-md border bg-background px-3 text-sm";
export function Pager({ data, page, setPage }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm">
      <span>
        {data?.totalCount || 0} records | Page {page} of {data?.totalPages || 1}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={page >= (data?.totalPages || 1)}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
export function PrivateFileButton({ file }) {
  const [pending, setPending] = useState(false);
  async function download() {
    setPending(true);
    try {
      const blob = await api(`files/${file.id}`, { binary: true });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={download}>
      {pending ? "Downloading..." : file.name}
    </Button>
  );
}

export function PrivateImage({ fileId, alt, size = 44 }) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    if (!fileId) return;
    const controller = new AbortController();
    let url;
    api(`files/${fileId}`, { binary: true, signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSource(url);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileId]);
  return source ? (
    <Image
      unoptimized
      src={source}
      width={size}
      height={size}
      alt={alt}
      className="rounded-md object-cover"
    />
  ) : null;
}
