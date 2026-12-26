import { readBase, providers, task } from "./base.mjs";
import { inspect, assess } from "../public/rules.mjs";
const tests = [
  [
    "Coinbase ETH/USD",
    "https://api.coinbase.com/v2/prices/ETH-USD/spot",
    "$.data.amount",
    "decimal",
  ],
  [
    "Kraken server time",
    "https://api.kraken.com/0/public/Time",
    "$.result.unixtime",
    "number",
  ],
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
    if (pin) {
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
    if (data.error?.length || data.errors || (!data.data && !data.result))
      throw Error();
    if (
      !pin &&
      type === "decimal" &&
      (data.data?.base !== "ETH" || data.data?.currency !== "USD")
    )
      throw Error();
    return { ...meta, ...inspect(data, path, type) };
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
    Promise.all(tests.map(check)),
  ]);
  return { time: Date.now(), task, probes, checks, state: assess(probes) };
}
