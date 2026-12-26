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
writeFileSync(file + ".tmp", JSON.stringify(state));
renameSync(file + ".tmp", file);
const draft = report(s, "https://github.com/vlsss12/primus-sentinel");
writeFileSync("builders-help.txt", draft);
if (state.incident && !data.incident) writeFileSync("last-incident.txt", draft);
console.log(draft);
console.log(
  "Template and SDK checks:",
  s.checks.map((c) => c.name + " " + c.state),
);
