import { registrySample, tally, corroborate } from "./fleet.mjs";
import { Interface, id, toQuantity } from "ethers";
import { z } from "zod";
import { network } from "../public/network.mjs";
export const { task, providers } = network;
const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const abi = new Interface([
  "event SubmitTask(address indexed submitter,bytes32 taskId,string templateId,address[] attestors,uint64 submittedAt)",
  "event ReportResult(address indexed attestor,bytes32 taskId,address user,uint8 tokenSymbol,uint256 primusFee,uint256 attestorFee)",
  "event CallbackFailed(bytes32 taskId,address callback,string reason)",
  "function nodeContract() view returns(address)",
  "function selectNodes(bytes32,uint256) view returns(address[])",
]);
const topics = ["SubmitTask", "ReportResult", "CallbackFailed"].map(
  (n) => abi.getEvent(n).topicHash,
);
const hex = z.string().regex(/^0x([\da-fA-F]{2})*$/);
const qty = z
  .string()
  .regex(/^0x[\da-fA-F]+$/)
  .transform((s) => Number(BigInt(s)))
  .pipe(z.number().int().nonnegative());
const log = z.object({
  address: addr,
  blockNumber: qty,
  transactionHash: hash,
  logIndex: qty,
  topics: z.array(hash),
  data: hex,
  removed: z.literal(false).optional(),
});
export function classify(code, message) {
  return (code === 3 || /execution reverted/i.test(message)) &&
    /not enough nodes for select/i.test(message)
    ? "Insufficient"
    : /revert/i.test(message)
      ? "Unknown"
      : "RPC error";
}
class Fault extends Error {}
async function call(url, method, params) {
  const r = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(4400),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!r.ok || Number(r.headers.get("content-length")) > 5000000)
    throw Error("RPC");
  const body = await r.text();
  if (body.length > 5000000) throw Error("Size");
  const j = z
    .object({
      jsonrpc: z.literal("2.0"),
      id: z.literal(1),
      error: z.object({ code: z.number(), message: z.string() }).optional(),
      result: z.unknown().optional(),
    })
    .parse(JSON.parse(body));
  if (j.error) throw new Fault(classify(j.error.code, j.error.message));
  return j.result;
}
const block = z.object({ number: qty, timestamp: qty, hash });
export async function readBase(url) {
  const get = (method, ...args) => call(url, method, args);
  if ((await get("eth_chainId")) !== toQuantity(network.chainId)) throw Error("Wrong chain");
  const tip = block.parse(await get("eth_getBlockByNumber", "latest", false));
  if (Math.abs(Date.now() / 1000 - tip.timestamp) > 120) throw Error("Stale");
  const tag = toQuantity(tip.number),
    from = tip.number - 5999;
  const read = async (to, name, ...args) =>
    abi.decodeFunctionResult(
      name,
      hex.parse(
        await get(
          "eth_call",
          { to, from: task, data: abi.encodeFunctionData(name, args) },
          tag,
        ),
      ),
    );
  const source = read(task, "nodeContract").then((r) => addr.parse(r[0]));
  async function sample(count = 1) {
    let registry = null;
    try {
      registry = await source;
      const list = (
        await read(
          registry,
          "selectNodes",
          id("VLS console selection sample"),
          count,
        )
      )[0];
      const ids = list.map(a => addr.parse(a).toLowerCase());
      if (ids.length === count && new Set(ids).size === count &&
          ids.every(a => !/^0x0{40}$/.test(a)))
        return { registry, state: "Available" };
    } catch (e) {
      if (e instanceof Fault)
        return { registry, state: registry ? e.message : "Unknown" };
    }
    return { registry, state: "Unknown" };
  }
  async function events() {
    const data = z
      .array(log)
      .max(5000)
      .parse(
        await get("eth_getLogs", {
          address: task,
          fromBlock: toQuantity(from),
          toBlock: tag,
          topics: [topics],
        }),
      );
    let callbacks = 0;
    const parsed = [],
      seen = new Set(),
      counts = [0, 0],
      bins = Array.from({ length: 24 }, () => [0, 0]);
    for (const l of data) {
      const k = topics.indexOf(l.topics[0]);
      if (
        l.address.toLowerCase() !== task.toLowerCase() ||
        k < 0 ||
        l.blockNumber < from ||
        l.blockNumber > tip.number
      )
        throw Error();
      const key = l.transactionHash + ":" + l.logIndex;
      if (seen.has(key)) continue;
      seen.add(key);
      const event = abi.parseLog(l);
      if (!event) throw Error();
      if (k !== 2) parsed.push(event);
      if (k === 2) {
        callbacks++;
        continue;
      }
      counts[k]++;
      bins[Math.floor((l.blockNumber - from) / 250)][k]++;
    }
    return { counts, bins, callbacks, parsed };
  }
  const deadline = AbortSignal.timeout(6500);
  const fleetRead = source
    .then((registry) =>
      registrySample(
        (...args) => {
          deadline.throwIfAborted();
          return get(...args);
        },
        task,
        registry,
        tip.number,
      ),
    )
    .catch(() => null);
  const [selection, activity, fleet] = await Promise.all([
    sample(),
    events().catch(() => null),
    Promise.race([
      fleetRead,
      new Promise((resolve) =>
        deadline.addEventListener("abort", () => resolve(null), { once: true }),
      ),
    ]),
  ]);
  // Some array getters revert without a boundary code. A partial roster
  // alone cannot give a total. Bound the active set at this same block.
  if (fleet && !fleet.complete && !deadline.aborted) {
    try {
      const active = fleet.nodes.filter(n => n.active).length;
      if (active === 0 && selection.state === "Insufficient") fleet.insufficientAt = 1;
      if (active > 0 && selection.state === "Available") {
        const upper = await Promise.race([
          sample(active + 1),
          new Promise(resolve => deadline.addEventListener("abort", () => resolve(null), { once: true })),
        ]);
        if (upper?.state === "Insufficient") fleet.insufficientAt = active + 1;
      }
    } catch { /* Preserve the original probe when corroboration fails. */ }
  }
  if (activity) {
    if (fleet) {
      try {
        const stats = tally(
          fleet.nodes.map((n) => n.address),
          activity.parsed,
          tip.timestamp,
          fleet.timeout,
        );
        fleet.nodes.forEach((n, i) => (n.tasks = stats[i]));
        if (stats.some((r) => r.overdue) && !deadline.aborted) {
          const extra = structuredClone(fleet);
          const done = await Promise.race([
            corroborate(get, task, tip, activity.parsed, extra).then(
              () => true,
            ),
            new Promise((resolve) =>
              deadline.addEventListener("abort", () => resolve(false), {
                once: true,
              }),
            ),
          ]);
          if (done) fleet.nodes = extra.nodes;
        }
      } catch {
        /* Keep independent registry samples when log decoding fails. */
      }
    }
    delete activity.parsed;
  }
  return {
    url,
    block: tip.number,
    at: tip.timestamp,
    from,
    ...selection,
    fleet,
    activity,
  };
}
