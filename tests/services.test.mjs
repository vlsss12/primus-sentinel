import test from "node:test";
import assert from "node:assert/strict";
import { hub } from "../lib/hub.mjs";
import { summarize } from "../operator/runner.mjs";
import { issue, validate, field, target } from "../operator/check.mjs";
const page =
  '<title>Primus Developer Hub</title><script src="/assets/index.abc.js"></script>';
test("Hub page and script checked together", async () => {
  for (const [mime, expected] of [
    ["application/javascript", "Pass"],
    ["text/html", "Review"],
  ]) {
    assert.equal(
      (
        await hub(async (url) =>
          typeof url === "string"
            ? new Response(page)
            : new Response("code", { headers: { "content-type": mime } }),
        )
      ).state,
      expected,
    );
  }
});
test("Hub rejects other origins and distinguishes timeouts", async () => {
  let count = 0;
  assert.equal(
    (
      await hub(async () => {
        count++;
        return new Response(
          page.replace("/assets", "https://example.org/assets"),
        );
      })
    ).state,
    "Review",
  );
  assert.equal(count, 1);
  assert.equal(
    (
      await hub(async () => {
        throw Error();
      })
    ).state,
    "Unknown",
  );
});
test("Operator checks distinguish replicas, missing services and process health", () => {
  const result = summarize([
    { Service: "redis", State: "running", Health: "healthy" },
    { Service: "attestor-node", State: "running" },
    { Service: "attestor-node", State: "exited" },
  ]);
  assert.deepEqual(
    result.map((r) => r.state),
    ["Healthy", "Running · no health signal", "Stopped", "Missing", "Missing"],
  );
});
const sdk = { verifyAttestation: () => true };
const proof = {
  recipient: "abc",
  timestamp: Date.now(),
  request: { url: target, method: "GET" },
  reponseResolve: [field],
  attestors: [{ attestorAddr: "0x5ed3176045f68617b0958a61ac1868875c98c14d" }],
  signatures: ["mock"],
  data: '{"version":"0.3.9"}',
};
test("Synthetic proof checks reject wrong bindings, freshness, signer, signature and value", () => {
  const check = (a, b = sdk) => validate(b, a, "abc", Date.now());
  check(proof);
  for (const bad of [
    { request: {} },
    { timestamp: 1 },
    { attestors: [] },
    { recipient: "xyz" },
    { reponseResolve: [] },
    { data: "{}" },
  ])
    assert.throws(() => check({ ...proof, ...bad }));
  assert.throws(() => check(proof, { verifyAttestation: () => false }));
});
test("Failed issuance consumes one reservation, with no retry", async () => {
  let n = 0,
    locked = false;
  const attempt = () =>
    issue(
      {
        init: async () => true,
        generateRequestParams: () => ({ setAttMode() {} }),
        startAttestation: async () => {
          n++;
          throw Error();
        },
      },
      "mock",
      () => {
        if (locked) throw Error();
        locked = true;
      },
      () => {},
    );
  await assert.rejects(attempt);
  await assert.rejects(attempt);
  assert.equal(n, 1);
});
import { snapshot } from "../public/snapshots.mjs";
test("Snapshots isolate each replica and never trust uploaded text", () => {
  const units = summarize([
    { Service: "attestor-node", State: "exited", oom: true },
    { Service: "attestor-node", State: "exited" },
  ]);
  const input = {
    format: "sentinel-compose-v1",
    units,
    proxy: 200,
    time: Date.now() - 180000,
  };
  units[1].action = "untrusted text";
  const v = snapshot(input);
  assert.equal(v.old, true);
  assert.equal(v.units[1].state, "OOM killed");
  assert.equal(v.units[2].state, "Stopped");
  assert.ok(!JSON.stringify(v).includes("untrusted"));
  for (const bad of [
    { units: [] },
    { proxy: "<b>" },
    { time: Date.now() + 90000 },
    { units: [...units, { service: "redis", state: "constructor" }] },
  ])
    assert.throws(() => snapshot({ ...input, ...bad }));
});
import { checkSource } from "../operator/check.mjs";
test("Before issuance, require the exact simple release response without Jest patterns or extra fields", async () => {
  await checkSource(async () => new Response('{\n "version": "0.3.9"\n}'));
  for (const text of [
    '{"version":"0.3.10"}',
    '{"version":"0.3.9","jest":{}}',
    '{"version":"0.3.9","version":"0.3.9"}',
  ])
    await assert.rejects(checkSource(async () => new Response(text)));
});
