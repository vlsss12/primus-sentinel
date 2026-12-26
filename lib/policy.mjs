import { archiveRows } from "../public/redundancy.mjs";

export function evaluate(samples) {
  const s = samples.at(-1),
    prev = samples.at(-2);
  const repeated = (state) =>
    s?.state === state &&
    prev?.state === state &&
    s.time - prev.time >= 240000 &&
    s.time - prev.time < 3600000 &&
    s.probes.length === 2 &&
    s.probes.every(
      (p, i) =>
        p.block > prev.probes[i]?.block &&
        p.registry &&
        p.registry === prev.probes[i].registry &&
        Math.abs(p.at * 1000 - s.time) < 120000,
    );
  return repeated("Insufficient")
    ? "open"
    : repeated("Available")
      ? "clear"
      : "hold";
}
export function plan(history, sample) {
  const samples = [...history.samples, sample].slice(-144);
  const action = evaluate(samples);
  const incident =
    action === "clear"
      ? null
      : (history.incident ??
        (action === "open"
          ? { since: sample.time, delivery: "draft only" }
          : null));
  return { samples, incident, redundancyV1: archiveRows(history, sample) };
}
