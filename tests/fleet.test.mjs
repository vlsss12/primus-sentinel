import test from "node:test";
import assert from "node:assert/strict";
import { AbiCoder } from "ethers";
import { roster, tally } from "../lib/fleet.mjs";
import { track, lines } from "../public/incidents.mjs";
import { fleetView } from "../public/rules.mjs";
const a = "0x" + "a".repeat(40),
  b = "0x" + "b".repeat(40);
const submit = (taskId, submittedAt, attestors = [a]) => ({
  name: "SubmitTask",
  args: { taskId, submittedAt, attestors },
});
const result = (taskId, attestor) => ({
  name: "ReportResult",
  args: { taskId, attestor },
});
test("Report matching requires the same task and attestor even when logs repeat or arrive out of order", () => {
  const tasks = tally(
    [a, b],
    [
      result("A", b),
      submit("A", 99, [a, b]),
      submit("A", 99, [a, b]),
      result("B", a),
      result("A", b),
      submit("C", 100),
    ],
    1000,
    900,
  );
  assert.deepEqual(tasks[0], {
    assigned: 2,
    waiting: 1,
    overdue: 1,
    reported: 0,
  });
  assert.equal(tasks[1].reported, 1);
  assert.equal(tasks[1].lastReportedAt, 99);
  assert.throws(() => tally([a], [submit("D", 1010)], 1000, 900));
});
test("Registry read interruptions do not imply a complete roster", () => {
  const entry = [true, AbiCoder.defaultAbiCoder().encode(["address"], [a])];
  assert.equal(roster([entry, [false, "0x"]]).complete, false);
  assert.equal(
    roster([entry, [false, "0x4e487b71" + "32".padStart(64, "0")]]).complete,
    true,
  );
  assert.throws(() => roster([entry, entry]));
});
function sample(i, active, tasks) {
  return {
    time: i * 10000,
    state: "Available",
    probes: [1, 2].map((k) => ({
      url: "https://rpc" + k + ".example",
      at: i * 10,
      registry: "r",
      block: i,
      activity: { counts: [0, 0] },
      fleet: {
        timeout: 900,
        gated: true,
        nodes: [{ address: a, active, listed: active, tasks }],
      },
    })),
  };
}
test("Eligibility monitoring only alerts on a loss and requires agreement for recovery", () => {
  let l = track(track(null, sample(1, false)), sample(2, false));
  assert.deepEqual(lines(l), []);
  l = track(l, sample(3, true));
  l = track(l, sample(4, false));
  l = track(l, sample(5, false));
  assert.match(lines(l)[0], /eligibility lost/);
  const mismatch = sample(6, true);
  mismatch.probes[1].fleet.nodes[0].active = false;
  assert.equal(fleetView(mismatch).agreement, false);
  l = track(l, mismatch);
  l = track(l, sample(7, true));
  assert.match(lines(l)[0], /^Open/);
  l = track(l, sample(8, true));
  assert.match(lines(l)[0], /^Resolved/);
});
test("A reporting incident stays open after the original submission ages out until later assignments have reported", () => {
  let l = track(
    track(null, sample(1, true, { lastEmptyAt: 8 })),
    sample(2, true, { lastEmptyAt: 8 }),
  );
  assert.match(lines(l)[0], /reporting gap/);
  l = track(l, sample(3, true, {}));
  l = track(l, sample(4, true, { lastReportedAt: 7 }));
  assert.match(lines(l)[0], /^Open/);
  l = track(l, sample(5, true, { lastReportedAt: 19 }));
  l = track(l, sample(6, true, { lastReportedAt: 19 }));
  assert.match(lines(l)[0], /^Resolved/);
});
test("A single log provider is reported once and unknown data is distinct from a zero count", () => {
  const s = sample(1, true, { overdue: 3, unfilled: 1 });
  assert.match(fleetView(s).lines.join(" "), /3 past deadline/);
  s.probes[1].fleet = null;
  assert.match(fleetView(s).lines[0], /Single RPC/);
  s.probes[0].fleet = null;
  assert.equal(fleetView(s), null);
});
import { corroborate } from "../lib/fleet.mjs";
test("Only confirmed empty slots count as missing. FAILED is an explicit contract status", async () => {
  const coder = AbiCoder.defaultAbiCoder();
  const id = "0x" + "7".repeat(64),
    addr = "0x" + "0".repeat(40),
    blank = "0x" + "0".repeat(64);
  const dataType =
    "tuple(string,address,address[],tuple(address,bytes32,tuple(address,tuple(string,string,string,string)[],tuple(tuple(string,string,string)[])[],string,string,uint64,string))[],uint64,uint8,address,uint8)";
  for (const status of [0, 1, 4]) {
    const slots = [
      [
        status === 1 ? a : addr,
        status === 1 ? id : blank,
        [addr, [], [], "", "", 0, ""],
      ],
    ];
    const taskInfo = coder.encode(
      [dataType],
      [["", addr, [a], slots, 1, 0, addr, status]],
    );
    const aggregate = coder.encode(
      ["tuple(bool,bytes)[]"],
      [[[true, taskInfo]]],
    );
    const fleet = { timeout: 900, nodes: [{ address: a, tasks: {} }] };
    await corroborate(
      async () => aggregate,
      b,
      { number: 2, timestamp: 999 },
      [submit(id, 1n)],
      fleet,
    );
    const t = fleet.nodes[0].tasks;
    if (status === 1) assert.deepEqual(t, { conflict: true });
    else {
      assert.equal(t.unfilled, 1);
      assert.equal(t.lastEmptyAt, 1);
      assert.equal(t.failed || 0, status === 4 ? 1 : 0);
    }
    assert.ok(!JSON.stringify(fleet).includes(id));
  }
});
