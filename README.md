# Primus Sentinel

**[Open Sentinel](https://primus-sentinel.vercel.app/) · [Replay observations](https://primus-sentinel.vercel.app/#history) · [Template Lab](https://primus-sentinel.vercel.app/#lab)**

Independent, read-only reliability monitor by **VLS (vlsss12)**. Investigate Base AlphaNet task activity and draft a reproducible incident report with recommended next steps. No affiliation with Primus Labs.

![Overview and RPC evidence](docs/overview.png)

## Read an observation

1. Compare one-node selection on Base PublicNode and mainnet.base.org. The monitor checks chain 8453, reads the registry from Task and simulates selectNodes with eth_call. A successful call proves only that this sample returned one address.
2. Examine SubmitTask and ReportResult counts in 24 buckets of 250 blocks. The first usable provider supplies the chart. A missing log response does not count as zero. Reports can arrive later or refer to different tasks.
3. Check the published Primus Task address, the SubmitTask, ReportResult and CallbackFailed declarations and the current npm releases of the Primus JS and Core SDKs. The monitor compares the verifyAttestation TypeScript declaration on jsDelivr with the expected boolean signature. No downloaded code executes. This is a static check, with no guarantee of runtime compatibility or issuance.
4. Choose **View agent report** to copy or download an English draft for human review. No Discord credentials, webhooks, automated posts, wallet operations or paid proof requests are involved. Advice comes from deterministic rules. It cannot establish intent or automatically repair an upstream system.

## Cloud and local monitoring

The Vercel frontend requests a fresh check every 10 seconds on the visible overview. Live HTTP responses are uncached. The API coalesces calls for 3.2 seconds. A local browser journal records up to 40 transitions and shows recent recoveries for 24 hours. The first sample flags a suspected issue. Two matching fresh observations confirm a change. Lost access cannot prove a capacity recovery. GitHub Actions independently schedules checks every 10 minutes and records public measurements on the telemetry branch. Start times may slip. GitHub may disable inactive schedules. The latest 144 observations appear in Replay, with older snapshots in git history. The raw file may take several minutes to refresh.

Two successive matching insufficient-capacity samples open an incident. Both providers must agree, with advancing blocks, consistent registry addresses and fresh timestamps. Two successful samples clear it. Uncertain observations leave the incident unchanged. Replay regenerates advice using current rules.

Run with Node 24 or newer.

```sh
npm ci --ignore-scripts
npm test
npm run scan
npm start
```

Open http://127.0.0.1:4218. A scan updates history.json and builders-help.txt in the working directory. A newly confirmed capacity incident also produces last-incident.txt. The Mac installation can schedule the same command via launchd in a separate directory while logged in and awake. Local history stays separate from cloud history.

Template Lab tests simple dot and numeric array paths against user-provided public samples in the browser. A suggested replacement must match field name and type. Verify semantics and units before changing any real template. No input is uploaded. The example illustrates a moved taskId field using synthetic JSON. No DevHub templates are edited or published.

## Primus integration

Primus Sentinel is registered as a Backend project in Primus Developer Hub. Public reads require no App Secret. The deployment guide, ITask interface, Base registry and Primus JS and Core SDK declarations are the monitored sources. Read-only selection and callback counts do not prove a user verification succeeded. A repository change requires review against deployed bytecode before drawing conclusions.

## Evidence and references

- [Base deployment](https://github.com/primus-labs/primus-network-startup) · [Task interface](https://github.com/primus-labs/network-contracts/blob/main/src/interfaces/ITask.sol) · [Selection diagnostic](https://github.com/primus-labs/network-contracts/pull/1)
- [JavaScript SDK](https://github.com/primus-labs/zktls-js-sdk) · [Core SDK](https://github.com/primus-labs/zktls-core-sdk)
- [Tests and scheduled runs](https://github.com/vlsss12/primus-sentinel/actions) · [Mobile screenshot](docs/mobile.png)

The Base reader adapts the author's MIT-licensed [Primus Developer Console](https://github.com/vlsss12/primus-developer-console). MIT license.
