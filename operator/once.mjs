import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { issue, checkSource } from "./check.mjs";
const dir = homedir() + "/Library/Application Support/VLS-Sentinel";
const lock = dir + "/issuance-once.lock";
// The launcher reserves fd 3 for status. Native SDK stdout/stderr go to /dev/null.
const output = (text) => writeFileSync(3, text);
let step = "Preflight";
let reserved = false;
function finish(message, code) {
  if (reserved) {
    try {
      writeFileSync(
        dir + "/issuance-status.json",
        JSON.stringify({
          time: new Date().toISOString(),
          stage: step,
          verified: code === 0,
        }) + "\n",
        { flag: "wx", mode: 0o600 },
      );
    } catch {
      output("Status record unavailable.\n");
    }
  }
  output(message + "\n");
  process.exit(code);
}
if (existsSync(lock)) {
  output("Attempt already reserved. No retry.\n");
  process.exit(1);
}
mkdirSync(dir, { recursive: true, mode: 0o700 });
const secret = readFileSync(0, "utf8").trim();
if (!/^(0x)?[a-f0-9]{64}$/i.test(secret))
  finish("Secret format rejected before issuance.", 2);
// Isolated CLI. Never forward SDK logging or raw failures.
process.stdout.write = process.stderr.write = () => true;
process.on("uncaughtException", () =>
  finish(step + " failed. No automatic retry.", 1),
);
try {
  await checkSource();
  const { PrimusCoreTLS } = await import("@primuslabs/zktls-core-sdk");
  await issue(
    new PrimusCoreTLS(),
    secret,
    () => {
      writeFileSync(lock, new Date().toISOString(), {
        flag: "wx",
        mode: 0o600,
      });
      reserved = true;
    },
    (s) => (step = s),
  );
  finish(
    "Verified · signed Primus Core SDK release 0.3.9 · " +
      new Date().toISOString(),
    0,
  );
} catch {
  finish(step + " failed. No automatic retry.", 1);
}
