import { Interface, toQuantity } from "ethers";
const multicall = "0xcA11bde05977b3631167028862bE2a173976CA11";
const abi = new Interface([
  "function aggregate3((address,bool,bytes)[]) view returns((bool,bytes)[])",
  "function nodeAttestors(uint256) view returns(address)",
  "function taskTimeout() view returns(uint64)",
  "function getNodeInfos(address[]) view returns((uint64 version,uint8 status,address owner,address attestor,address recipient,string meta,string[] urls,uint256 created,uint256 history,uint256 lastFailure,uint256 failures,uint256 successes)[])",
  "function whitelist(address) view returns(bool)",
  "function whitelistEnabled() view returns(bool)",
]);
const zero = /^0x0{40}$/i;
export function tally(ids, events, now, timeout) {
  const counts = new Map(
    ids.map((id) => [
      id.toLowerCase(),
      { assigned: 0, reported: 0, waiting: 0, overdue: 0 },
    ]),
  );
  const results = new Set();
  const assignments = new Map();
  for (const ev of events) {
    if (ev.name === "ReportResult")
      results.add(ev.args.taskId + ":" + ev.args.attestor.toLowerCase());
    if (ev.name === "SubmitTask") {
      const time = Number(ev.args.submittedAt);
      if (!Number.isSafeInteger(time) || time < 1 || time > now)
        throw Error("Invalid task timestamp");
      for (const id of ev.args.attestors) {
        const addr = id.toLowerCase(),
          key = ev.args.taskId + ":" + addr;
        if (counts.has(addr)) assignments.set(key, { addr, time });
      }
    }
  }
  for (const [key, { addr, time }] of assignments) {
    const c = counts.get(addr);
    c.assigned++;
    if (results.has(key)) {
      c.reported++;
      c.lastReportedAt = Math.max(c.lastReportedAt || 0, time);
    } else if (now - time > timeout) c.overdue++;
    else c.waiting++;
  }
  return Array.from(counts.values());
}
// Bounded enumeration. Only a known array boundary counts as a complete roster.
export function roster(entries) {
  const ids = [];
  for (const [ok, bytes] of entries) {
    if (!ok) {
      const boundary = bytes === "0x4e487b71" + "32".padStart(64, "0");
      return { ids, complete: boundary };
    }
    const id = abi.decodeFunctionResult("nodeAttestors", bytes)[0];
    if (zero.test(id) || ids.includes(id))
      throw Error("Registry entry invalid");
    ids.push(id);
  }
  return { ids, complete: false };
}
export async function registrySample(get, task, registry, number) {
  const invoke = async (to, name, ...args) => {
    const result = await get(
      "eth_call",
      { to, data: abi.encodeFunctionData(name, args) },
      toQuantity(number),
    );
    return abi.decodeFunctionResult(name, result)[0];
  };
  const call = (name, ...args) => [
    registry,
    true,
    abi.encodeFunctionData(name, args),
  ];
  const batch = (reqs) => invoke(multicall, "aggregate3", reqs);
  const first = await batch([
    [task, false, abi.encodeFunctionData("taskTimeout")],
    call("whitelistEnabled"),
    ...Array.from({ length: 32 }, (_, i) => call("nodeAttestors", i)),
  ]);
  const timeout = Number(
    abi.decodeFunctionResult("taskTimeout", first[0][1])[0],
  );
  if (!Number.isSafeInteger(timeout)) throw Error("Unknown timeout");
  const gated = first[1][0]
    ? abi.decodeFunctionResult("whitelistEnabled", first[1][1])[0]
    : null;
  const { ids, complete } = roster(first.slice(2));
  if (!ids.length && !complete) throw Error("Roster not available");
  const info = ids.length ? await invoke(registry, "getNodeInfos", ids) : [];
  if (info.length !== ids.length) throw Error("Record count mismatch");
  const membership = info.length
    ? await batch(info.map((n) => call("whitelist", n.owner))).catch(() => [])
    : [];
  const nodes = info.map((n, i) => {
    if (n.attestor !== ids[i] || zero.test(n.owner) || n.status > 1n)
      throw Error("Registry mismatch");
    return {
      address: n.attestor,
      active: n.status === 1n,
      listed: membership[i]?.[0]
        ? abi.decodeFunctionResult("whitelist", membership[i][1])[0]
        : null,
    };
  });
  return { timeout, gated, complete, nodes };
}

// Use assignment and status fields only. Do not retain proof contents or task IDs.
const query = new Interface([
  "function queryTask(bytes32) view returns((string,address,address[],(address,bytes32,(address,(string,string,string,string)[],((string,string,string)[])[],string,string,uint64,string))[],uint64,uint8,address,uint8))",
]);
export async function corroborate(get, task, tip, events, fleet) {
  const keys = new Set(
    events
      .filter((e) => e.name === "ReportResult")
      .map((e) => e.args.taskId + ":" + e.args.attestor.toLowerCase()),
  );
  const late = events
    .filter(
      (e) =>
        e.name === "SubmitTask" &&
        tip.timestamp - Number(e.args.submittedAt) > fleet.timeout &&
        e.args.attestors.some(
          (id) => !keys.has(e.args.taskId + ":" + id.toLowerCase()),
        ),
    )
    .sort((a, b) => Number(b.args.submittedAt) - Number(a.args.submittedAt))
    .slice(0, 6);
  if (!late.length) return;
  const reqs = late.map((e) => [
    task,
    true,
    query.encodeFunctionData("queryTask", [e.args.taskId]),
  ]);
  const out = await get(
    "eth_call",
    { to: multicall, data: abi.encodeFunctionData("aggregate3", [reqs]) },
    toQuantity(tip.number),
  );
  const records = abi.decodeFunctionResult("aggregate3", out)[0];
  for (let i = 0; i < late.length; i++) {
    if (!records[i]?.[0]) continue;
    const { attestors, submittedAt, taskId } = late[i].args;
    const result = query.decodeFunctionResult("queryTask", records[i][1])[0];
    if (
      result[4] !== submittedAt ||
      result[2].length !== attestors.length ||
      result[3].length !== attestors.length ||
      !attestors.every(
        (address, k) => result[2][k].toLowerCase() === address.toLowerCase(),
      )
    )
      continue;
    for (const [k, address] of attestors.entries()) {
      const node = fleet.nodes.find(
        (n) => n.address.toLowerCase() === address.toLowerCase(),
      );
      if (!node?.tasks || keys.has(taskId + ":" + address.toLowerCase()))
        continue;
      const row = node.tasks;
      if (!zero.test(result[3][k][0])) {
        row.conflict = true;
        continue;
      }
      if (result[7] === 4n) row.failed = (row.failed || 0) + 1;
      if ([0n, 2n, 3n, 4n].includes(result[7])) {
        row.unfilled = (row.unfilled || 0) + 1;
        row.lastEmptyAt = Math.max(row.lastEmptyAt || 0, Number(submittedAt));
      }
    }
  }
}
