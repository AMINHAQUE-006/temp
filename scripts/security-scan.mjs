import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const checks = [
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["AWS access key", /AKIA[A-Z0-9]{16}/],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{30,}/],
  ["MongoDB credentials", /mongodb(?:\+srv)?:\/\/[^\s"'<>]+:[^\s"'<>]+@/],
  ["embedded Firebase client key", /AIza[0-9A-Za-z_-]{30,}/],
];
let failures = 0;
// Include root/hidden config and docs; ignored local secrets are never printed.
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
)
  .split("\0")
  .filter(Boolean);
for (const file of files) {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code === "ENOENT") continue;
    throw error;
  }
  if (bytes.includes(0)) continue;
  const text = bytes.toString("utf8");
  for (const [name, pattern] of checks)
    if (pattern.test(text)) {
      console.error(file + ": detected " + name + " (value redacted)");
      failures++;
    }
  if (
    (text.includes('"use client"') || text.includes("'use client'")) &&
    /from ["'](?:mongodb|firebase-admin|@\/lib\/storage|@\/services\/storage|@\/firebase\/(?:server|admin-config))/.test(
      text,
    )
  ) {
    console.error(file + ": client imports a server SDK");
    failures++;
  }
}
const pkg = JSON.parse(await readFile("package.json", "utf8"));
for (const name of Object.keys(pkg.dependencies || {}))
  if (/graphql|apollo|aws-sdk|mongoose/.test(name)) {
    console.error("Obsolete runtime dependency: " + name);
    failures++;
  }
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
for (const name of Object.keys(lock.packages || {}))
  if (
    /node_modules\/(?:@aws-sdk\/|@apollo\/|graphql(?:\/|$)|aws-sdk(?:\/|$)|mongoose(?:\/|$))/.test(
      name,
    )
  ) {
    console.error("Obsolete locked package: " + name);
    failures++;
  }
console.log(
  failures
    ? failures + " security scan finding(s)."
    : "Security scan passed: no embedded credentials or obsolete runtime packages detected.",
);
process.exitCode = failures ? 1 : 0;
