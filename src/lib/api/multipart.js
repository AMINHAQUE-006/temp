import "server-only";
import { assert } from "@/lib/domain.mjs";
import { maxMultipartBytes } from "@/lib/storage/validation.mjs";
export async function multipart(request) {
  const cap = maxMultipartBytes();
  assert(
    Number(request.headers.get("content-length") || 0) <= cap,
    413,
    "PAYLOAD_TOO_LARGE",
    "Upload exceeds the configured size limit.",
  );
  const reader = request.body?.getReader();
  assert(reader, 400, "INVALID_FILE", "File body required.");
  const chunks = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > cap) {
      await reader.cancel();
      assert(
        false,
        413,
        "PAYLOAD_TOO_LARGE",
        "Upload exceeds the configured size limit.",
      );
    }
    chunks.push(part.value);
  }
  const copy = new Request(request.url, {
    method: "POST",
    headers: { "content-type": request.headers.get("content-type") || "" },
    body: Buffer.concat(chunks),
  });
  try {
    return await copy.formData();
  } catch {
    assert(false, 400, "INVALID_FILE", "Invalid multipart form.");
  }
}
