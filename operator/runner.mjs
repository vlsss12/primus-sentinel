import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const services = [
  "redis",
  "attestor-node",
  "attestor-service",
  "attestor-proxy",
];
export function summarize(rows) {
  return services.flatMap((service) => {
    const units = rows.filter((r) => r.Service === service);
    if (!units.length)
      return [
        {
          service,
          state: "Missing",
          action: "Check the Compose project and deployment.",
        },
      ];
    return units.map((r, i) => {
      const state =
        r.State === "exited" && r.oom === true
          ? "OOM killed"
          : r.State !== "running"
            ? "Stopped"
            : r.Health === "healthy"
              ? "Healthy"
              : r.Health === "unhealthy"
                ? "Unhealthy"
                : r.Health === "starting"
                  ? "Starting"
                  : "Running · no health signal";
      return {
        service,
        instance: i + 1,
        state,
        action:
          state === "OOM killed"
            ? "Docker confirmed memory termination. Check limits and peak usage."
            : state === "Healthy"
              ? ""
              : {
                  redis: "Check Redis readiness and ACL configuration locally.",
                  "attestor-node":
                    "Check the DStack mount and node startup logs.",
                  "attestor-service":
                    "Check service readiness and Redis connectivity.",
                  "attestor-proxy": "Check proxy routing to the local service.",
                }[service],
      };
    });
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const raw = execFileSync(
      "docker",
      ["compose", "ps", "--all", "--format", "json"],
      { timeout: 8000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    const rows = raw.startsWith("[")
      ? JSON.parse(raw)
      : raw
        ? raw.split("\n").map((x) => JSON.parse(x))
        : [];
    for (const row of rows) {
      if (
        !services.includes(row.Service) ||
        row.State !== "exited" ||
        !/^[a-f0-9]{12,64}$/.test(row.ID)
      )
        continue;
      try {
        row.oom =
          execFileSync(
            "docker",
            [
              "inspect",
              "--type",
              "container",
              "--format",
              "{{.State.OOMKilled}}",
              row.ID,
            ],
            {
              timeout: 2500,
              encoding: "utf8",
              stdio: ["ignore", "pipe", "ignore"],
            },
          ).trim() === "true";
      } catch {
        /* Missing evidence must not be labeled as OOM. */
      }
    }
    const snapshot = {
      format: "sentinel-compose-v1",
      time: Date.now(),
      units: summarize(rows),
      proxy: null,
    };
    if (!process.argv.includes("--json")) console.table(snapshot.units);
    try {
      if (
        rows.some(
          (r) =>
            r.Service === "attestor-proxy" &&
            r.Publishers?.some((p) => p.PublishedPort === 18080),
        ) &&
        !process.env.DOCKER_HOST
      ) {
        const r = await fetch("http://127.0.0.1:18080/", {
          redirect: "error",
          signal: AbortSignal.timeout(3000),
        });
        snapshot.proxy = r.status;
        if (!process.argv.includes("--json"))
          console.log("Local proxy HTTP", r.status);
        await r.body?.cancel();
      }
    } catch {
      if (!process.argv.includes("--json"))
        console.error("Proxy request unavailable.");
    }
    if (process.argv.includes("--json")) console.log(JSON.stringify(snapshot));
  } catch {
    console.error(
      "Local probe incomplete. Check Docker, project context and local proxy availability.",
    );
    process.exitCode = 1;
  }
}
