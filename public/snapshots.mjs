const units = ["redis", "attestor-service", "attestor-proxy", "attestor-node"];
const action = {
  "OOM killed":
    "Reported memory termination. Check peak usage and container limits.",
  Missing: "Check the Compose project and deployment.",
  Stopped: "Check exit status and startup logs.",
  Healthy: "Container health check passed.",
  Starting: "Wait for initialization and sample again.",
  Unhealthy: "Review local health check failures.",
  "Running · no health signal":
    "Process running. Inspect service readiness locally.",
};
export function snapshot(data, now = Date.now()) {
  if (
    data?.format !== "sentinel-compose-v1" ||
    !Number.isSafeInteger(data.time) ||
    data.time > now + 30000 ||
    data.time < 1 ||
    !Array.isArray(data.units) ||
    data.units.length > 100 ||
    !units.every((service) => data.units.some((u) => u.service === service)) ||
    !(
      data.proxy === null ||
      (Number.isInteger(data.proxy) && data.proxy >= 100 && data.proxy < 600)
    )
  )
    throw Error();
  const old = now - data.time > 120000;
  return {
    time: new Date(data.time).toISOString(),
    old,
    proxy: data.proxy === null ? "Unknown" : "HTTP " + data.proxy,
    units: data.units.map(({ service, state, instance }) => {
      if (
        !units.includes(service) ||
        typeof state !== "string" ||
        !Object.hasOwn(action, state) ||
        (instance !== undefined &&
          (!Number.isSafeInteger(instance) || instance < 1 || instance > 100))
      )
        throw Error();
      return {
        name: service + (instance ? " #" + instance : ""),
        state,
        detail: action[state],
      };
    }),
  };
}
