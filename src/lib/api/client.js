"use client";
import { auth } from "@/firebase/client";
export async function api(
  path,
  { method = "GET", body, query, signal, binary = false } = {},
) {
  if (!auth?.currentUser) throw new Error("Sign in to continue.");
  const token = await auth.currentUser.getIdToken();
  const url = new URL(`/api/v1/${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query || {}))
    if (value !== undefined && value !== null && value !== "")
      url.searchParams.set(key, String(value));
  const multipart = body instanceof FormData;
  const response = await fetch(url, {
    method,
    signal,
    cache: "no-store",
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(!multipart &&
        body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && {
      body: multipart ? body : JSON.stringify(body),
    }),
  });
  if (binary && response.ok) return response.blob();
  const result = await response.json();
  if (!response.ok || !result.success) {
    const error = new Error(result.error?.message || "Request failed.");
    error.code = result.error?.code;
    error.status = response.status;
    throw error;
  }
  return result.data;
}
