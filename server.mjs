import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import status from "./api/status.js";
import history from "./api/history.js";
createServer(async (req, res) => {
  const p = req.url.split("?")[0];
  res.status = (n) => {
    res.statusCode = n;
    return res;
  };
  if (p === "/api/status") return status(req, res);
  if (p === "/api/history") return history(req, res);
  const type = {
    "/": "text/html",
    "/style.css": "text/css",
    "/app.mjs": "text/javascript",
    "/incidents.mjs": "text/javascript",
    "/rules.mjs": "text/javascript",
    "/network.mjs": "text/javascript",
    "/redundancy.mjs": "text/javascript",
    "/redundancy-card.mjs": "text/javascript",
    "/snapshots.mjs": "text/javascript",
    "/mark.svg": "image/svg+xml",
  }[p];
  if (!type) return res.status(404).end();
  res.setHeader("Content-Type", type + "; charset=utf-8");
  res.end(await readFile("public" + (p === "/" ? "/index.html" : p)));
}).listen(4218, "127.0.0.1");
