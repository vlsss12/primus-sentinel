import { scan } from "../lib/scan.mjs";
let last;
export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!last || last.until < Date.now())
    last = { until: Date.now() + 14000, value: scan() };
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=12");
  res.end(JSON.stringify(await last.value));
}
