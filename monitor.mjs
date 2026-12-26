import { track, lines } from "./public/incidents.mjs";
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { scan } from "./lib/scan.mjs";
import { plan } from "./lib/policy.mjs";
import { report } from "./public/rules.mjs";
const file = "history.json";
const data = existsSync(file)
  ? JSON.parse(readFileSync(file))
  : { samples: [], incident: null };
const s = await scan();
const state = plan(data, s);
state.ledger = track(data.ledger, s, true);
writeFileSync(file + ".tmp", JSON.stringify(state));
renameSync(file + ".tmp", file);
const draft = [
  report(s, "https://primus-sentinel.vercel.app/"),
  ...lines(state.ledger),
].join("\n");
writeFileSync("builders-help.txt", draft);
if (state.incident && !data.incident) writeFileSync("last-incident.txt", draft);
console.log(draft);
console.log(
  "Template and SDK checks:",
  s.checks.map((c) => c.name + " " + c.state),
);
