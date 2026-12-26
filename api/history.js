export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  try {
    const r = await fetch(
      "https://raw.githubusercontent.com/vlsss12/primus-sentinel/telemetry/history.json",
      { signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) throw Error();
    const data = await r.json();
    if (!Array.isArray(data.samples) || data.samples.length > 144)
      throw Error();
    res.setHeader("Cache-Control", "public, max-age=30, s-maxage=60");
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  } catch {
    res.statusCode = 503;
    res.end("{}");
  }
}
