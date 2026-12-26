// Require two distinct observations in the same direction. Never resolve on missing evidence.
export function track(previous, s, cloud = false) {
  const time = s.time,
    prior = previous || {},
    items = { ...prior.items },
    events = [...(prior.events || [])];
  if (!Number.isFinite(time) || time <= (prior.time || 0)) return prior;
  const readings = [];
  const add = (name, bad, detail = "") => readings.push({ name, bad, detail });
  const p = s.probes || [];
  if (s.unreachable) add("Console connection", true);
  else {
    add("Console connection", false);
    add(
      "Primus node capacity",
      s.state === "Available"
        ? false
        : s.state === "Insufficient"
          ? true
          : null,
      p.map((x) => x.block).join(" / "),
    );
    for (const x of p) add(new URL(x.url).hostname + " · RPC access", !x.block);
    add("Task log access", !p.some((x) => x.activity));
    for (const c of s.checks || []) {
      if (!c.kind && !c.pin) continue;
      add(c.name + " · source access", c.state === "Unknown");
      add(
        c.name + " · reference mismatch",
        c.state === "Unknown" ? null : ["Review", "Drift"].includes(c.state),
        c.version || c.path,
      );
    }
  }
  const gap = time - (prior.time || 0);
  const consecutive =
    gap >= (cloud ? 240000 : 4000) && gap < (cloud ? 3600000 : 45000);
  for (const { name, bad, detail } of readings) {
    const old = items[name] || {};
    const capacity = name === "Primus node capacity";
    const fresh =
      !capacity ||
      (p.length === 2 &&
        p.every(
          (x, i) =>
            x.block > prior.probes?.[i]?.block &&
            x.registry &&
            x.registry === prior.probes[i].registry &&
            Math.abs(time - x.at * 1000) < 120000,
        ));
    const current = { bad, open: !!old.open, since: old.since, detail };
    if (
      consecutive &&
      fresh &&
      bad !== null &&
      old.bad === bad &&
      bad !== current.open
    ) {
      current.open = bad;
      if (bad) current.since = time;
      events.unshift({
        name,
        time,
        since: current.since,
        status: bad ? "Detected" : "Resolved",
        detail,
      });
    }
    items[name] = current;
  }
  for (const k of Object.keys(items))
    if (!readings.some((r) => r.name === k))
      items[k] = { ...items[k], bad: null };
  return {
    time,
    items,
    events: events.slice(0, 40),
    probes: p.map(({ block, registry }) => ({ block, registry })),
  };
}
export function lines(log) {
  const rows = Object.entries(log?.items || {})
    .filter(([, v]) => v.open)
    .map(
      ([name, v]) =>
        "Open · " + name + " since " + new Date(v.since).toISOString(),
    );
  for (const e of log?.events || []) {
    if (
      e.status === "Resolved" &&
      !log.items[e.name]?.open &&
      e.time > log.time - 86400000 &&
      !rows.some((r) => r.startsWith("Resolved · " + e.name + " at"))
    )
      rows.push(
        "Resolved · " + e.name + " at " + new Date(e.time).toISOString(),
      );
  }
  return rows;
}
