import { randomBytes } from "node:crypto";
export const appId = "0x3bb3ac95dc09098a65f268b6bf79e4c5074f30e4";
export const target =
  "https://data.jsdelivr.com/v1/package/resolve/npm/@primuslabs/zktls-core-sdk@0.3.9";
export const field = {
  keyName: "version",
  parsePath: "$.version",
  parseType: "json",
};
export function validate(sdk, a, recipient, start) {
  const resolver = a?.reponseResolve?.[0],
    t = Number(a?.timestamp);
  const ms = t < 1e12 ? t * 1000 : t;
  if (
    a?.request?.url !== target ||
    a.request.method !== "GET" ||
    a.request.body ||
    a.recipient?.toLowerCase() !== recipient ||
    !Number.isSafeInteger(ms) ||
    ms < start - 30000 ||
    ms > Date.now() + 30000 ||
    a.reponseResolve?.length !== 1 ||
    resolver?.keyName !== field.keyName ||
    resolver.parsePath !== field.parsePath ||
    !["", "json"].includes(resolver.parseType) ||
    a.signatures?.length !== 1 ||
    a.attestors?.length !== 1 ||
    a.attestors[0].attestorAddr?.toLowerCase() !==
      "0x5ed3176045f68617b0958a61ac1868875c98c14d"
  )
    throw Error("binding");
  if (sdk.verifyAttestation(a) !== true) throw Error("signature");
  const data = JSON.parse(a.data);
  if (Object.keys(data).length !== 1 || data.version !== "0.3.9")
    throw Error("value");
}
export async function issue(sdk, secret, reserve, stage) {
  stage("SDK initialization");
  if (!(await sdk.init(appId, secret, "wasm"))) throw Error();
  stage("Request preparation");
  const recipient = "0x" + randomBytes(20).toString("hex");
  const params = sdk.generateRequestParams(
    { url: target, method: "GET", header: {}, body: "" },
    [field],
    recipient,
  );
  params.setAttMode({ algorithmType: "proxytls", resultType: "plain" });
  stage("One-use reservation");
  reserve();
  stage("Issuance");
  const start = Date.now();
  const proof = await sdk.startAttestation(params, 120000);
  stage("Proof verification");
  validate(sdk, proof, recipient, start);
}

export async function checkSource(get = fetch) {
  const r = await get(target, {
    redirect: "error",
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw Error("source");
  const raw = await r.text();
  if (!/^\s*\{\s*"version"\s*:\s*"0\.3\.9"\s*\}\s*$/.test(raw))
    throw Error("schema");
}
