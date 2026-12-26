import { paintCard } from "./redundancy-card.mjs";
import { track, lines } from "./incidents.mjs";
let ledger;
try {
  ledger = JSON.parse(localStorage.getItem("vls-sentinel-log-v1"));
} catch {}
function observe(s) {
  ledger = track(ledger, s);
  try {
    localStorage.setItem("vls-sentinel-log-v1", JSON.stringify(ledger));
  } catch {}
  const root = $("feed");
  root.replaceChildren();
  const pending = Object.entries(ledger.items || {})
    .filter(([, v]) => v.bad && !v.open)
    .map(([k]) => k);
  const log = lines(ledger);
  for (const t of log)
    root.append(el("div", t, t.startsWith("Open") ? "warn" : "green"));
  if (pending.length)
    root.append(el("div", "Checking again · " + pending.join(", "), "warn"));
  if (!pending.length && !log.length)
    root.append(
      el(
        "small",
        "No confirmed incidents in this browser. Two matching samples confirm a change.",
      ),
    );
}
import { fleetView, inspect, advice, report, suggestions } from "./rules.mjs";
const $ = (id) => document.getElementById(id);
const el = (tag, t = "", cls = "") => {
  const e = document.createElement(tag);
  e.textContent = t;
  e.className = cls;
  return e;
};
const fmt = (n) => n.toLocaleString("en-US");
const stamp = (t) => new Date(t).toISOString().slice(11, 19) + " UTC";
const modal = document.querySelector("dialog");
let live, historyCache, historyPending, historyFailed=false, lastHistoryAttempt=0, liveFailed=false,
  busy = false;
function updateRedundancy() {
  paintCard($("redundancy"),{archive:historyCache,live:liveFailed ? null : live,error:historyFailed});
}
async function loadHistory() {
  if (historyPending) return historyPending;
  if(Date.now()-lastHistoryAttempt < (historyFailed ? 60000 : 600000)) return historyCache;
  lastHistoryAttempt=Date.now();
  historyPending=(async()=>{
    const r=await fetch("/api/history",{signal:AbortSignal.timeout(12000)});
    if(!r.ok) throw Error("Archive unavailable");
    const h=await r.json();
    if(!Array.isArray(h.samples)) throw Error("Invalid archive");
    historyCache=h; historyFailed=false; return h;
  })().catch(()=>{historyFailed=true;historyCache=undefined;return undefined;})
    .finally(()=>{historyPending=undefined; updateRedundancy();});
  return historyPending;
}
function item(target, title, value, desc, good = false) {
  const node = el("div", "", "item"),
    row = el("div", "", "row");
  row.append(el("b", title), el("span", value, good ? "green" : "warn"));
  node.append(row, el("small", desc));
  $(target).append(node);
  return node;
}
function download(filename, text) {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function draft(s, local = false) {
  $("content").textContent = [
    report(s, location.origin),
    ...(local ? lines(ledger) : []),
  ].join("\n");
  $("copy").textContent = "Copy report";
  modal.showModal();
}
function chart(s) {
  const p = s.probes.find((v) => v.activity),
    root = $("chart");
  root.replaceChildren();
  if (!p) {
    root.append(
      el("p", "Event logs unavailable. No activity count can be inferred."),
    );
    return;
  }
  const { counts, bins } = p.activity;
  const facts = el("div", "", "facts"),
    bars = el("div", "", "bars");
  for (let k = 0; k < 2; k++) {
    const f = el("span");
    f.append(
      el("i", "", k ? "dot blue" : "dot"),
      el("b", fmt(counts[k])),
      k ? "Reports" : "Submissions",
    );
    facts.append(f);
  }
  const max = Math.max(1, ...bins.flat());
  bins.forEach((pair, i) => {
    const group = el("div");
    group.title =
      "Blocks " +
      fmt(p.from + i * 250) +
      " – " +
      fmt(p.from + i * 250 + 249) +
      " · " +
      pair.join(" submissions / ") +
      " reports";
    group.tabIndex = 0;
    group.setAttribute("aria-label", group.title);
    for (const n of pair) {
      const bar = el("i");
      bar.style.height = (100 * n) / max + "%";
      group.append(bar);
    }
    group.onfocus = group.onpointerenter = () =>
      (caption.textContent = group.title);
    group.onblur = group.onpointerleave = () => (caption.textContent = initial);
    bars.append(group);
  });
  const initial =
    fmt(p.from) +
    " – " +
    fmt(p.block) +
    " · " +
    (!counts[0] && !counts[1]
      ? "No submissions or reports"
      : new URL(p.url).host);
  const caption = el("small", initial);
  root.append(
    facts,
    bars,
    caption,
    el(
      "small",
      "CallbackFailed events · " + (p.activity.callbacks ?? "Unknown"),
    ),
  );
}
function render(s) {
  live = s; liveFailed=false; updateRedundancy();
  if (Math.abs(s.time - Date.now()) < 120000) observe(s);
  $("clock").textContent = stamp(s.time);
  $("notice").textContent =
    Date.now() - s.time > 120000
      ? "Stale sample · refresh before relying on this report."
      : "";
  $("state").textContent = {
    Available: "Selection available",
    Insufficient: "Selection constrained",
    Unknown: "RPC data unavailable",
    Inconclusive: "Selection uncertain",
  }[s.state];
  $("explain").textContent =
    advice(s)[0] + " This read-only check does not measure node uptime.";
  $("draft").disabled = $("export").disabled = false;
  for (const id of ["providers", "checks", "advice"]) $(id).replaceChildren();
  chart(s);
  showNodes(s);
  for (const p of s.probes)
    item(
      "providers",
      new URL(p.url).host,
      p.state,
      p.block
        ? "Block " +
            fmt(p.block) +
            " · " +
            p.ms +
            " ms · " +
            (p.activity ? "Logs received" : "Logs unavailable")
        : "No fresh sample · Check connectivity",
      p.state === "Available",
    );
  for (const c of s.checks)
    item(
      "checks",
      c.name,
      c.state,
      c.pin
        ? "Baseline " +
            c.pin +
            " / npm " +
            (c.version || "unavailable") +
            " · verifyAttestation " +
            (c.api || "unavailable")
        : c.path + " · " + c.type,
      ["Aligned", "Pass"].includes(c.state),
    );
  const steps = advice(s).slice(1);
  for (const [i, t] of steps.entries())
    item("advice", i ? "Next step" : "Investigate", "0" + (i + 1), t);
  for (const c of s.checks)
    if (suggestions(c)) item("advice", c.name, c.state, suggestions(c));
}
async function refresh() {
  if (busy || document.hidden || location.hash === "#lab") return;
  const requested = location.hash;
  busy = true;
  $("refresh").disabled = true;
  try {
    if (location.hash === "#history") {
      const h = await loadHistory();
      if (!h) throw Error();
      if (!h.samples.length) { $("archive").textContent="No archived checks yet."; return; }
      $("archive").replaceChildren();
      const t = h.samples.at(-1).time;
      $("clock").textContent = stamp(t);
      $("notice").textContent =
        Date.now() - t > 1800000
          ? "Archive delayed · last sample older than 30 minutes."
          : "";
      $("archive").append(
        el(
          "p",
          h.incident
            ? "Selection incident opened " +
                new Date(h.incident.since).toISOString() +
                " · awaiting two recovery samples"
            : "No confirmed open selection incident in the monitor log.",
        ),
      );
      for (const ev of (h.ledger?.events || []).slice(0, 12))
        item(
          "archive",
          ev.name,
          ev.status,
          new Date(ev.time).toISOString(),
          ev.status === "Resolved",
        );
      for (const s of [...h.samples].reverse()) {
        s.checks = s.checks.filter((c) => c.kind || c.pin);
        const row = item(
          "archive",
          new Date(s.time).toISOString().slice(0, 19).replace("T", " ") +
            " UTC",
          s.state,
          s.probes
            .map((p) => (p.block ? fmt(p.block) : "Unknown"))
            .join(" / ") +
            " · " +
            s.checks.map((v) => v.state).join(" / "),
          s.state === "Available",
        );
        const button = el("button", "Replay report →");
        button.onclick = () => draft(s);
        row.append(button);
      }
    } else {
      void loadHistory();
      const r = await fetch("/api/status", {
        cache: "no-store",
        signal: AbortSignal.timeout(9600),
      });
      if (!r.ok) throw Error();
      render(await r.json());
    }
  } catch {
    $("notice").textContent =
      "Could not refresh. Any previous observations are historical. Retry shortly.";
    $("clock").textContent = "Update failed";
    if (requested !== "#history") {
      liveFailed=true; updateRedundancy();
      observe({ time: Date.now(), unreachable: true });
      $("state").textContent = "Update unavailable";
      $("explain").textContent =
        "Previous evidence may be stale. Waiting for a fresh sample.";
      $("draft").disabled = true;
      $("export").disabled = true;
    }
  } finally {
    busy = false;
    $("refresh").disabled = false;
    if (requested !== location.hash) route();
  }
}
function route() {
  const key = ["history", "lab"].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
  for (const id of ["overview", "history", "lab"]) $(id).hidden = key !== id;
  document
    .querySelectorAll("nav a")
    .forEach((a) => a.classList.toggle("active", a.hash === "#" + key));
  $("notice").textContent = "";
  $("clock").textContent = key === "lab" ? "Local only" : "Checking…";
  $("refresh").hidden = key === "lab";
  refresh();
}
$("refresh").onclick = () => { lastHistoryAttempt=0; refresh(); };
$("draft").onclick = () => draft(live, true);
$("export").onclick = () =>
  download("sentinel.json", JSON.stringify(live, null, 2));
$("save").onclick = () =>
  download("builders-help.txt", $("content").textContent);
$("close").onclick = () => modal.close();
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("content").textContent);
    $("copy").textContent = "Copied";
  } catch {
    $("copy").textContent = "Select text manually";
  }
};
$("test").onclick = () => {
  const root = $("result");
  root.replaceChildren();
  try {
    const raw = $("json").value;
    if (raw.length > 100000) throw Error("Limit 100,000 characters.");
    const data = JSON.parse(raw),
      type = $("type").value;
    const v = inspect(data, $("path").value, type);
    root.append(
      el(
        "p",
        v.state === "Pass"
          ? "Field and type match. This is a local schema check only."
          : "Missing field or unexpected type. Review field meaning and units.",
      ),
    );
    for (const path of v.options || []) {
      const b = el("button", "Retest " + path);
      b.onclick = () => {
        $("path").value = path;
        $("test").click();
      };
      root.append(b);
    }
  } catch (e) {
    root.textContent =
      e instanceof SyntaxError
        ? "Invalid JSON. Check quotes and brackets."
        : e.message;
  }
};
window.onhashchange = route;
document.addEventListener("visibilitychange", refresh);
setInterval(refresh, 10000);
route();

function bridge(label, detail, pass = false) {
  $("extension").replaceChildren();
  item("extension", "Primus Extension", label, detail, pass);
}
bridge("Not tested", "Test the extension bridge on this origin.");
$("handshake").onclick = () => {
  if (!window.primus)
    return bridge(
      "Not detected",
      "Check installation and site access, then reload this page.",
    );
  $("handshake").disabled = true;
  bridge("Waiting", "Requesting an initialization response…");
  const timer = setTimeout(
    () => finish("Timeout", "Check extension access on this site, then retry."),
    4000,
  );
  function finish(...args) {
    clearTimeout(timer);
    window.removeEventListener("message", receive);
    $("handshake").disabled = false;
    bridge(...args);
  }
  function receive(e) {
    if (
      e.source !== window ||
      e.origin !== location.origin ||
      e.data?.target !== "padoZKAttestationJSSDK" ||
      e.data?.name !== "initAttestationRes"
    )
      return;
    const p = e.data.params;
    if (p?.result !== true)
      return finish(
        "No confirmation",
        "The local bridge did not confirm initialization.",
      );
    const v = p.data?.padoExtensionVersion;
    finish(
      "Responded",
      (/^\d+(\.\d+){1,4}$/.test(v) ? "Version " + v + " · " : "") +
        "Bridge only. Identity and issuance unverified.",
      true,
    );
  }
  window.addEventListener("message", receive);
  window.postMessage(
    {
      target: "padoExtension",
      origin: "padoZKAttestationJSSDK",
      name: "initAttestation",
      params: { sdkVersion: "0.3.16", clientType: "@primuslabs/zktls-js-sdk" },
    },
    location.origin,
  );
};
item(
  "private",
  "Runner internals",
  "Operator only",
  "Requires local container health data from each authorized host.",
);
item(
  "private",
  "zkTLS issuance",
  "Manual only",
  "One private Core SDK run. Never triggered by dashboard refresh.",
);
item(
  "private",
  "Internal cause",
  "Unconfirmed",
  "Correlate the UTC incident window with service logs and request traces.",
);

import { snapshot } from "./snapshots.mjs";
$("import").onclick = () => $("snapshots").click();
$("snapshots").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  $("hosts").replaceChildren();
  if (files.length > 20)
    return $("hosts").append(el("small", "Select up to 20 snapshots."));
  $("import").disabled = true;
  try {
    for (const [i, file] of files.entries()) {
      const label = "Host " + (i + 1);
      try {
        if (file.size > 65536) throw Error();
        const view = snapshot(JSON.parse(await file.text()));
        item(
          "hosts",
          label,
          view.old ? "Historical" : "Imported",
          view.time + " · Proxy " + view.proxy,
        );
        for (const u of view.units)
          item(
            "hosts",
            u.name,
            u.state,
            u.detail,
            !view.old && u.state === "Healthy",
          );
      } catch {
        item(
          "hosts",
          label,
          "Rejected",
          "Choose a Sentinel Compose snapshot up to 64 KB.",
        );
      }
    }
  } finally {
    $("import").disabled = false;
  }
};
function showNodes(s) {
  const root = $("roster"),
    view = fleetView(s);
  root.replaceChildren();
  $("eligible").textContent = "REGISTRY";
  if (!view) {
    root.append(el("p", "Registry unavailable. Node status is unknown."));
    return;
  }
  const { selected, agreement, count, lines } = view;
  const f = selected.fleet;
  $("eligible").textContent = count + " / " + f.nodes.length + " ELIGIBLE";
  root.append(
    el(
      "small",
      (agreement ? "Registry corroborated" : "Registry unconfirmed") +
        " · " +
        new URL(selected.url).host +
        " · block " +
        fmt(selected.block) +
        " · deadline " +
        f.timeout +
        "s" +
        (f.complete ? "" : " · observed entries only"),
    ),
  );
  const grid = el("div", "", "node-grid");
  for (const n of [...f.nodes].sort(
    (a, b) => Number(b.active) - Number(a.active),
  )) {
    const card = el("div", "", "attestor"),
      row = el("div", "", "row");
    const a = el("a", n.address.slice(0, 8) + "…" + n.address.slice(-6) + " ↗");
    a.href = "https://basescan.org/address/" + n.address;
    a.rel = "noreferrer";
    a.target = "_blank";
    a.title = n.address;
    row.append(
      a,
      el("b", n.active ? "Eligible" : "Inactive", n.active ? "green" : "muted"),
    );
    card.append(
      row,
      el(
        "small",
        n.listed === null
          ? "Owner allowlist unknown"
          : n.listed
            ? "Owner on allowlist"
            : "Owner off allowlist",
      ),
    );
    const stats = el("div", "", "task-stats");
    for (const [key, label] of [
      ["assigned", "Assigned"],
      ["reported", "Reported"],
      ["waiting", "Pending"],
      ["overdue", "Past due"],
    ]) {
      const cell = el("div");
      cell.append(
        el(
          "b",
          String(n.tasks?.[key] ?? "—"),
          key === "overdue" && n.tasks?.overdue ? "warn" : "",
        ),
        el("small", label),
      );
      stats.append(cell);
    }
    card.append(stats);
    if (n.tasks?.conflict)
      card.append(el("small", "Result mismatch · recheck RPC logs", "warn"));
    else if (n.tasks?.unfilled)
      card.append(
        el(
          "small",
          n.tasks.unfilled + " empty result slots confirmed on chain",
          "warn",
        ),
      );
    grid.append(card);
  }
  root.append(grid);
  for (const line of lines.slice(1)) root.append(el("div", line, "node-note"));
}
