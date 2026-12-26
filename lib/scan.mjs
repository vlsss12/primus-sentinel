import { network } from "../public/network.mjs";
import { hub } from "./hub.mjs";
import { abi, readBase, providers, task } from "./base.mjs";
import { assess } from "../public/rules.mjs";
const tests = [
  [
    "Primus JS SDK",
    "https://registry.npmjs.org/@primuslabs%2fzktls-js-sdk/latest",
    "$.version",
    "string",
    "0.3.16",
  ],
  [
    "Primus Core SDK",
    "https://registry.npmjs.org/@primuslabs%2fzktls-core-sdk/latest",
    "$.version",
    "string",
    "0.3.9",
  ],
];
export function declaration(text, cls) {
  return text.includes("class " + cls + " ") &&
    /\bverifyAttestation\s*\(\s*\w+\s*:\s*Attestation\s*\)\s*:\s*boolean\s*;/.test(
      text,
    )
    ? "matched"
    : "review";
}
async function signature(name, version) {
  const core = name.includes("Core");
  const url =
    "https://cdn.jsdelivr.net/npm/@primuslabs/zktls-" +
    (core ? "core" : "js") +
    "-sdk@" +
    version +
    "/dist/index.d.ts";
  try {
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(4200),
    });
    if (!r.ok) throw Error();
    const text = await r.text();
    if (text.length > 200000 || !text.includes("declare class")) throw Error();
    return declaration(text, core ? "PrimusCoreTLS" : "PrimusZKTLS");
  } catch {
    return "unavailable";
  }
}
async function check([name, url, path, type, pin]) {
  const meta = { name, url, path, type, pin };
  try {
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(5200),
    });
    if (!r.ok) throw Error();
    const text = await r.text();
    if (text.length > 200000) throw Error();
    const data = JSON.parse(text);
    {
      if (!/^\d+\.\d+\.\d+$/.test(data.version)) throw Error();
      const api = await signature(name, data.version);
      return {
        ...meta,
        api,
        state:
          pin !== data.version || api === "review"
            ? "Review"
            : api === "matched"
              ? "Aligned"
              : "Unknown",
        version: data.version,
      };
    }
  } catch {
    return { ...meta, state: "Unknown" };
  }
}
export function matchesReference(text, kind) {
  if (kind === "deployment")
    return text
      .split("\n")
      .some(
        (l) =>
          l.includes("base-mainnet") &&
          l.includes("8453") &&
          l.toLowerCase().includes(task.toLowerCase()),
      );
  const source = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  return ["SubmitTask", "ReportResult", "CallbackFailed"].every((name) => {
    const evt = source.match(
      new RegExp("event\\s+" + name + "\\s*\\(([^)]*)\\)"),
    )?.[1];
    if (!evt) return false;
    const parts = evt.split(",").map((s) =>
      s
        .trim()
        .replace(/\s+/g, " ")
        .replace(/^TokenSymbol /, "uint8 "),
    );
    const inputs = abi.getEvent(name).inputs;
    return (
      parts.length === inputs.length &&
      inputs.every(
        (i, k) =>
          parts[k] === i.type + " " + (i.indexed ? "indexed " : "") + i.name,
      )
    );
  });
}
async function reference(name, kind, file, path) {
  const url = "https://raw.githubusercontent.com/primus-labs/" + file;
  const meta = { name, kind, url, path, type: "Primus Labs" };
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(6500),
      redirect: "error",
    });
    if (!r.ok) throw Error();
    const t = await r.text();
    if (
      t.length > 300000 ||
      !t.includes(kind === "deployment" ? "Primus" : "ITask")
    )
      throw Error();
    return { ...meta, state: matchesReference(t, kind) ? "Pass" : "Drift" };
  } catch {
    return { ...meta, state: "Unknown" };
  }
}
export async function scan() {
  const [probes, checks] = await Promise.all([
    Promise.all(
      providers.map(async (url) => {
        const start = Date.now();
        try {
          return { ...(await readBase(url)), ms: Date.now() - start };
        } catch {
          return { url, state: "Unknown", ms: Date.now() - start };
        }
      }),
    ),
    Promise.all([
      reference(
        "Task deployment",
        "deployment",
        "primus-network-startup/main/README.md",
        "Base · chain 8453",
      ),
      reference(
        "Task event ABI",
        "abi",
        "network-contracts/main/src/interfaces/ITask.sol",
        "ITask.sol · 3 events",
      ),
      ...tests.map(check),
      hub(),
    ]),
  ]);
  return { time: Date.now(), chainId: network.chainId, task, probes, checks, state: assess(probes) };
}
