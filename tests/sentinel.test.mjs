import test from "node:test";
import assert from "node:assert/strict";
import { assess, inspect, report, advice } from "../public/rules.mjs";
import { classify } from "../lib/base.mjs";
import { plan } from "../lib/policy.mjs";
const sample = (n, state = "Insufficient") => ({
  time: 600000 * n,
  state,
  probes: [1, 2].map((i) => ({
    registry: "R",
    state,
    at: n * 600,
    block: 100 * n + i,
    url: "https://mainnet.base.org",
  })),
});
test("explicit registry revert only", () => {
  assert.equal(
    classify(3, "execution reverted: not enough nodes for select"),
    "Insufficient",
  );
  assert.equal(classify(429, "not enough nodes for select"), "RPC error");
  assert.equal(classify(3, "execution reverted"), "Unknown");
});
test("agreement", () => assert.equal(assess(sample(1).probes), "Insufficient"));
test("insufficient evidence", () => {
  assert.equal(assess([{}, {}]), "Unknown");
  assert.equal(assess([sample(1).probes[0], {}]), "Inconclusive");
});
test("mixed results and stale pairs", () => {
  const p = sample(1).probes;
  p[0].state = "Available";
  assert.equal(assess(p), "Inconclusive");
  p[0].state = "Insufficient";
  p[0].at -= 90;
  assert.equal(assess(p), "Inconclusive");
});
test("confirmation, persistence and recovery", () => {
  let h = plan({ samples: [] }, sample(1));
  assert.equal(h.incident, null);
  h = plan(h, sample(2));
  assert.ok(h.incident);
  h = plan(h, sample(3));
  assert.equal(h.incident.since, 1200000);
  h = plan(h, sample(4, "Available"));
  assert.ok(h.incident);
  assert.equal(plan(h, sample(5, "Available")).incident, null);
});
test("duplicates and long gaps cannot confirm", () => {
  const h = plan({ samples: [] }, sample(1));
  for (const n of [1, 10]) assert.equal(plan(h, sample(n)).incident, null);
});
test("array paths and zero values", () =>
  assert.equal(inspect({ a: [0] }, "$.a[0]", "number").state, "Pass"));
test("repair candidate requires same field and type", () =>
  assert.deepEqual(
    inspect(
      { new: { price: "20" }, other: { price: false } },
      "$.price",
      "decimal",
    ).options,
    ["$.new.price"],
  ));
test("no evaluation or inherited properties", () => {
  assert.throws(() => inspect({}, "$.x()", "number"));
  assert.equal(inspect({}, "$.constructor", "function").state, "Drift");
});
test("draft identifies creator and limitations", () => {
  const d = report(sample(1), "link");
  assert.match(d, /VLS/);
  assert.match(d, /unconfirmed/);
  assert.match(d, /eligibility/);
});
test("missing logs distinguished from quiet periods", () => {
  const s = sample(1, "Available");
  assert.match(advice(s)[0], /unknown/);
  s.probes[0].activity = { counts: [0, 0] };
  assert.match(advice(s)[0], /No Task/);
});
import { declaration } from "../lib/scan.mjs";
test("SDK contract drift", () => {
  const api =
    "declare class PrimusZKTLS { verifyAttestation(attestation: Attestation): boolean; }";
  assert.equal(declaration(api, "PrimusZKTLS"), "matched");
  assert.equal(
    declaration(api.replace("boolean", "string"), "PrimusZKTLS"),
    "review",
  );
});
test("no reports does not imply a failed task", () => {
  const s = sample(1, "Available");
  s.probes[0].activity = { counts: [1, 0] };
  assert.match(advice(s)[1], /pending/);
});
import { matchesReference } from "../lib/scan.mjs";
import { abi, task } from "../lib/base.mjs";
test("official Task deployment guard", () => {
  assert.ok(matchesReference("| base-mainnet | 8453 | " + task, "deployment"));
  assert.ok(!matchesReference("| base-mainnet | 1 | " + task, "deployment"));
});
test("event indexing changes require review", () => {
  const raw = abi.fragments
    .filter((f) => f.type === "event")
    .map((f) => f.format("full"))
    .join(";");
  assert.ok(matchesReference(raw, "abi"));
  assert.ok(!matchesReference(raw.replace("indexed ", ""), "abi"));
});
test("callback events yield specific checks", () => {
  const s = sample(2, "Available");
  s.probes[0].activity = { counts: [0, 0], callbacks: 1 };
  assert.match(advice(s)[1], /receiver/);
});
import { track, lines } from "../public/incidents.mjs";
const read = (n, state = "Insufficient") => {
  const s = sample(n, state);
  s.time = n * 10000;
  s.probes.forEach((p) => {
    p.at = n * 10;
    p.activity = { counts: [0, 0] };
  });
  return s;
};
test("incident persists across connection loss and is resolved only after fresh success twice", () => {
  let l = track(null, read(1));
  assert.equal(lines(l).length, 0);
  l = track(l, read(2));
  assert.match(lines(l)[0], /^Open/);
  l = track(l, { time: 30000, unreachable: true });
  assert.match(lines(l)[0], /Open/);
  l = track(l, read(4, "Available"));
  assert.match(lines(l)[0], /Open/);
  l = track(l, read(5, "Available"));
  assert.match(lines(l)[0], /^Resolved/);
  l = track(l, read(6, "Available"));
  assert.equal(l.events.length, 2);
});
test("unchanged block cannot resolve an incident", () => {
  let l = track(track(null, read(1)), read(2));
  const a = read(3, "Available");
  l = track(l, a);
  l = track(l, { ...a, time: 40000 });
  assert.match(lines(l)[0], /Open/);
});
test("a missing reference cannot resolve a mismatch", () => {
  let l;
  for (let i = 1; i <= 4; i++)
    l = track(l, {
      ...read(i, "Available"),
      checks: [
        { name: "Primus", kind: "abi", state: i < 3 ? "Drift" : "Unknown" },
      ],
    });
  assert.ok(
    lines(l).some((x) => x.startsWith("Open · Primus · reference mismatch")),
  );
});
