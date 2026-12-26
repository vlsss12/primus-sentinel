import { Interface, id, toQuantity } from "ethers";
import { z } from "zod";
export const task = "0x151cb5eD5D10A42B607bB172B27BDF6F884b9707";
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
export const providers = [
  "https://base-rpc.publicnode.com",
  "https://mainnet.base.org",
];
export async function readBase(url) {
  const get = (method, ...args) => call(url, method, args);
  if ((await get("eth_chainId")) !== "0x2105") throw Error("Wrong chain");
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
  async function sample() {
    let registry = null;
    try {
      registry = addr.parse((await read(task, "nodeContract"))[0]);
      const list = (
        await read(
          registry,
          "selectNodes",
          id("VLS console selection sample"),
          1,
        )
      )[0];
      if (list.length === 1 && !/^0x0{40}$/.test(addr.parse(list[0])))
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
    const seen = new Set(),
      counts = [0, 0],
      bins = Array.from({ length: 24 }, () => [0, 0]);
    for (const l of data) {
      const k = topics.indexOf(l.topics[0]);
      if (
        l.address.toLowerCase() !== task.toLowerCase() ||
        k < 0 ||
        l.blockNumber < from ||
        l.blockNumber > tip.number ||
        !abi.parseLog(l)
      )
        throw Error();
      const key = l.transactionHash + ":" + l.logIndex;
      if (seen.has(key)) continue;
      seen.add(key);
      if (k === 2) {
        callbacks++;
        continue;
      }
      counts[k]++;
      bins[Math.floor((l.blockNumber - from) / 250)][k]++;
    }
    return { counts, bins, callbacks };
  }
  const [selection, activity] = await Promise.all([
    sample(),
    events().catch(() => null),
  ]);
  return {
    url,
    block: tip.number,
    at: tip.timestamp,
    from,
    ...selection,
    activity,
  };
}
