export function inspect(data, path, type) {
  if (!/^\$(?:\.[a-zA-Z_]\w*|\[\d+\]){1,12}$/.test(path))
    throw Error("Use a path like $.data.amount or $.items[0].price.");
  const parts = path.match(/[a-zA-Z_]\w*|\d+/g);
  const valid = (v) =>
    type === "decimal"
      ? typeof v === "string" && /^\d+(\.\d+)?$/.test(v)
      : typeof v === type;
  let obj = data;
  for (const key of parts)
    obj =
      obj && typeof obj === "object" && Object.hasOwn(obj, key)
        ? obj[key]
        : undefined;
  if (valid(obj)) return { state: "Pass", path };
  const options = [];
  let budget = 2000;
  function walk(v, p, d) {
    if (!v || typeof v !== "object" || d > 12 || budget <= 0) return;
    for (const [k, c] of Object.entries(v)) {
      if (--budget < 0) return;
      if (!/^(?:[a-zA-Z_]\w*|\d+)$/.test(k)) continue;
      const n = p + (Array.isArray(v) ? "[" + k + "]" : "." + k);
      if (k === parts.at(-1) && valid(c) && options.length < 5) options.push(n);
      walk(c, n, d + 1);
    }
  }
  walk(data, "$", 1);
  return { state: "Drift", path, options };
}
export function assess(probes) {
  const ok = probes.filter((p) => p.block);
  if (!ok.length) return "Unknown";
  if (
    ok.length < 2 ||
    ok[0].registry !== ok[1].registry ||
    Math.abs(ok[0].at - ok[1].at) > 60 ||
    !ok[0].registry
  )
    return "Inconclusive";
  return ok[0].state === ok[1].state &&
    ["Available", "Insufficient"].includes(ok[0].state)
    ? ok[0].state
    : "Inconclusive";
}
export function advice(s) {
  const a = s.probes.find((p) => p.activity)?.activity;
  if (s.state === "Insufficient")
    return [
      "One-node selection reverted on both providers.",
      "Confirm the active registry and compare eligibility, whitelist changes and maintenance windows at the sampled blocks.",
      "If a change was unintended, have the authorized operator restore the approved eligibility settings. Recheck selection and look for new reports before closing.",
    ];
  if (s.state !== "Available")
    return [
      "Node capacity is unconfirmed.",
      "Compare Base chain ID 8453, block timestamps and RPC responses. Check provider rate limits.",
      "Repeat on two fresh endpoints before investigating node availability.",
    ];
  if (!a)
    return [
      "Node selection succeeded. Activity is unknown.",
      "Check eth_getLogs limits and provider availability.",
      "Repeat for the same block interval before drawing conclusions.",
    ];
  if (a.callbacks)
    return [
      a.callbacks + " CallbackFailed events observed.",
      "Compare each callback transaction with its task and receiver interface. Review receiver reverts and gas use.",
      "Test the receiver against the expected Primus callback signature in staging. Check for prior delivery before retrying.",
    ];
  const view = fleetView(s);
  if (
    view?.selected.fleet.nodes.some(
      (n) => n.tasks?.unfilled && !n.tasks.conflict,
    )
  )
    return [
      "An assigned task passed its reporting deadline with an empty on-chain result slot.",
      "Compare the affected attestor with other eligible addresses. Verify owner allowlist changes and time of assignment before attributing a service outage.",
      "Check whether a proof was generated, then look for a report receipt or a reverted submission. A later report on another task indicates resumed activity only.",
    ];
  if (!a.counts[0] && !a.counts[1])
    return [
      "No Task events in this window.",
      "Check expected demand and compare a wider range. Silence alone cannot establish downtime.",
      "Trace a known public task ID across adjacent windows.",
    ];
  if (a.counts[0] && !a.counts[1])
    return [
      "Submissions observed without reports in this window.",
      "Compare submission IDs with later ReportResult events. Check for pending tasks before assuming failure.",
      "If a task exceeds its deadline, review its assignment and attestor logs before retrying.",
    ];
  return [
    "One-node selection succeeded on both providers.",
    "Match task IDs to reports across windows when diagnosing individual failures.",
    "This sample cannot establish uptime or completion for every task.",
  ];
}
export function suggestions(c) {
  if (c.kind === "hub" && c.state !== "Pass")
    return (
      "Dev Hub · " +
      c.path +
      ". Compare from another region and check the deployed entry file before attributing a backend outage."
    );
  if (c.state === "Unknown")
    return (
      c.name +
      ": Recheck endpoint reachability and rate limits before changing parsing rules."
    );
  if (c.state === "Drift" && c.kind === "abi")
    return "Primus ITask declarations differ. Compare event types and indexed fields with the deployed ABI. Replay known receipts before updating the decoder.";
  if (c.state === "Drift" && c.kind === "deployment")
    return "Review the Base deployment against the Primus startup guide. Confirm the address on chain before changing the monitor.";
  if (c.state === "Drift")
    return (
      c.name +
      ": Review " +
      (c.options?.length ? c.options.join(", ") : "the source schema") +
      " against the intended field and units. Test with a public sample before editing a template."
    );
  if (c.state === "Review")
    return (
      c.name +
      ": Compare " +
      c.pin +
      " with " +
      c.version +
      " in staging. Run signature and rejection fixtures before adopting the release."
    );
  return "";
}
export function report(s, site) {
  return [
    "**VLS Sentinel · Base AlphaNet**",
    "I’m Primus Sentinel, an independent monitoring agent built by VLS (vlsss12).",
    new Date(s.time).toISOString(),
    ...s.probes.map((p) =>
      p.block
        ? new URL(p.url).host + " · block " + p.block + " · " + p.state
        : "RPC unavailable",
    ),
    ...(s.probes[0].registry ? ["Registry " + s.probes[0].registry] : []),
    ...s.probes
      .filter((p) => p.activity)
      .map(
        (p) =>
          "Blocks " +
          p.from +
          "–" +
          p.block +
          " · " +
          p.activity.counts[0] +
          " submissions / " +
          p.activity.counts[1] +
          " reports",
      ),
    ...(s.checks
      ?.filter((c) => c.kind || c.pin)
      .map(
        (c) => c.name + " · " + c.state + (c.version ? " v" + c.version : ""),
      ) ?? []),
    ...s.probes
      .filter((p) => p.activity?.callbacks)
      .map(
        (p) =>
          "CallbackFailed events: " +
          p.activity.callbacks +
          " at " +
          new URL(p.url).host,
      ),
    ...(fleetView(s)?.lines || []),
    ...advice(s),
    ...(s.checks || []).map(suggestions).filter(Boolean),
    "Read-only sample. Cause and user impact are unconfirmed.",
    site,
  ].join("\n");
}

// Select one complete observation for task counts. Never add two providers' totals.
export function fleetView(s) {
  const sources = s.probes.filter((p) => p.fleet && p.registry && p.block);
  const selected =
    sources.find((p) => p.fleet.nodes.some((n) => n.tasks)) || sources[0];
  if (!selected) return null;
  const f = selected.fleet;
  const summary = (p) =>
    JSON.stringify([
      p.registry,
      p.fleet.timeout,
      p.fleet.gated,
      p.fleet.nodes.map((n) => [n.address, n.active, n.listed]).sort(),
    ]);
  const agreement =
    sources.length === 2 &&
    Math.abs(sources[0].at - sources[1].at) <= 60 &&
    summary(sources[0]) === summary(sources[1]);
  const nodes = f.nodes;
  const total = (field) =>
    nodes.reduce((n, x) => n + (x.tasks?.[field] || 0), 0);
  const count = nodes.filter((n) => n.active).length;
  const lines = [
    (agreement
      ? "Two RPCs agree"
      : sources.length === 2
        ? "Registry samples differ"
        : "Single RPC observation") +
      " · " +
      count +
      " eligible of " +
      nodes.length +
      " observed · " +
      f.timeout +
      "s report window.",
  ];
  const excluded = nodes.filter((n) => !n.active && n.listed === false).length;
  if (f.gated && excluded)
    lines.push(
      excluded +
        " inactive and off the owner allowlist. Confirm intended access policy before changing eligibility.",
    );
  if (!count && f.complete)
    lines.push(
      "No eligible attestors in the observed registry. Check registration and activation.",
    );
  if (total("conflict"))
    lines.push(
      "Task logs disagree with stored results. Recheck the same block on another RPC.",
    );
  else if (total("overdue")) {
    lines.push(
      total("overdue") +
        " past deadline without matching logs. " +
        (total("unfilled")
          ? "Empty result slots confirmed on chain · " +
            total("unfilled") +
            ". Marked FAILED · " +
            total("failed") +
            ". "
          : "Storage confirmation unavailable. ") +
        "Trace proof generation and report submission separately.",
    );
  }
  if (total("waiting"))
    lines.push(
      total("waiting") + " assignments still within the reporting window.",
    );
  return { selected, agreement, count, lines };
}
