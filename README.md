# Primus Sentinel

**[Open Sentinel](https://primus-sentinel.vercel.app/) · [Replay observations](https://primus-sentinel.vercel.app/#history) · [Template Lab](https://primus-sentinel.vercel.app/#lab)**

Independent, read-only reliability monitor by **VLS (vlsss12)**. Investigate Base AlphaNet task activity and draft a reproducible incident report with recommended next steps. No affiliation with Primus Labs.

![Overview and RPC evidence](docs/overview.png)

## Read an observation

1. Compare one-node selection on Base PublicNode and mainnet.base.org. The monitor checks chain 8453, reads the registry from Task and simulates selectNodes with eth_call. A successful call proves only that this sample returned one address.
2. Examine SubmitTask and ReportResult counts in 24 buckets of 250 blocks. The first usable provider supplies the chart. A missing log response does not count as zero. Reports can arrive later or refer to different tasks.
3. Check the published Primus Task address, the SubmitTask, ReportResult and CallbackFailed declarations and the current npm releases of the Primus JS and Core SDKs. The monitor compares the verifyAttestation TypeScript declaration on jsDelivr with the expected boolean signature. No downloaded code executes. This is a static check, with no guarantee of runtime compatibility or issuance.
4. Choose **View agent report** to copy or download an English draft for human review. No Discord credentials, webhooks, automated posts, wallet operations or paid proof requests are involved. Advice comes from deterministic rules. It cannot establish intent or automatically repair an upstream system.

## Per-attestor observations

The dashboard reads up to 32 consecutive entries from the [Primus Node registry](https://github.com/primus-labs/network-contracts/blob/main/src/Node.sol) through Base Multicall3. Each RPC is sampled at a pinned block. The table lists observed attestor addresses, eligibility and owner allowlist membership. It never connects to addresses or URLs advertised by nodes. A partial read cannot establish the total fleet size. The agreement indicator covers registry fields only.

The [Task contract](https://github.com/primus-labs/network-contracts/blob/main/src/Task.sol) supplies the reporting deadline. For each observed address we match assignments and results by task ID and attestor within 6,000 blocks. The current timeout is applied at the observed block. For up to six recent overdue tasks we cross-check the corresponding result slot with `queryTask`. Only aggregate evidence leaves the server. An empty slot is evidence of a missing result at that block. It cannot establish who caused the gap. An explicit FAILED status is counted separately. Callback errors are reported independently.

Two fresh matching observations are required to flag loss of eligibility after prior eligibility, or a reporting gap confirmed by empty contract slots. A later assignment with a matching report must be observed twice to mark reporting as resumed. An assignment leaving the window cannot resolve the alert. Resumption does not reverse a missed deadline. These signals concern Base AlphaNet attestors. A public registry entry cannot identify a private runner process or establish that a Dev Hub proof used that node.

## Rolling 24h attestor redundancy

The **24h attestor redundancy** card answers one question: in what share of valid scheduled checks did at least two distinct attestors qualify at the same time? Its denominator is the number of valid checks, not time elapsed, number of RPC calls, or task volume. Formula: `100 × checks with 2+ eligible / all valid checks` for the UTC interval `(now − 24h, now]`.

- Require Base chain 8453 and the configured Task deployment. Both configured RPCs must independently agree on the registry and the distinct eligible address set. Each provider's report, its pinned block and its freshness are checked; missing data and selection errors do not count.
- Eligibility follows active registry status, the same predicate used in `Node._getAvailableNodes`. The set must be exhaustively enumerated or independently bounded at the same block: observed active addresses give a lower bound, and a specific insufficient-capacity revert on selection of one more gives the matching upper bound. A partial roster on its own is never treated as complete.
- The scheduled monitor retains a compact rolling record alongside the existing replay archive. Equal provider block pairs are counted once. The live card shows current eligibility separately; manual refreshes cannot add observations to the percentage.
- Coverage is the number of occupied 10-minute intervals out of 144, measured backwards from the current time. The chart groups observations into 24 consecutive one-hour ranges; an outlined bar means no valid checks, not zero. **Collecting data** means no valid history. **Partial coverage** means at least one interval lacks a valid check. A nonempty partial result describes the observed checks only.
- No chain identity or complete set is inferred for legacy snapshots. During implementation all six existing public records were excluded and the card showed no percentage. A live read on Dec 26, 2026 independently bounded one eligible attestor on each configured RPC. This is a point-in-time observation, not a 24h result, online status or uptime guarantee.

[Desktop screenshot](docs/redundancy-desktop.png) · [Mobile screenshot](docs/redundancy-mobile.png). Local entry-point QA at 1440px and 390px covered the real public archive, a synthetic 50% partial window, an HTTP 503, replay navigation, and no horizontal overflow. Run `npm test` for the calculation, validation, time-window and persistence regressions. The production frontend is static ES modules; there is no separate compile, lint or type-check script.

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

## Service diagnostics

The overview fetches the [Dev Hub](https://dev.primuslabs.xyz/) landing page and a small sample of its same-origin entry script. Availability does not establish sign-in, template creation or backend health. Compare independent regions before reporting outages. A layout change can also trigger review.

**Check this browser** requests an initialization response using the [Primus JS SDK bridge protocol](https://github.com/primus-labs/zktls-js-sdk/blob/main/src/index.ts). The signal is local and spoofable. It cannot establish identity, successful verification or fleet health. No extension result enters shared reports.

### Restricted operator checks

- On each authorized [Primus Compose host](https://github.com/primus-labs/primus-network-startup), run `node /absolute/path/to/operator/runner.mjs` from the deployment directory with a local Docker context. The script reads Compose status and checks the published loopback proxy when present. Running without a health check is inconclusive. These containers describe a local attestor deployment. There is no inventory of Primus's internal runners.
- Correlate the UTC window with provider traces, service logs and configuration changes. Keep credentials, logs and request identifiers private. External symptoms alone cannot identify the internal root cause.
- The optional macOS issuance check is excluded from Vercel and scheduled workflows. Only the authorized Sentinel owner may use the configured app. Install separately with `npm ci --ignore-scripts --prefix operator`. Run `operator/Sentinel-Test.command` only with approval for potential charges. Input is hidden. The Core SDK requests a public package version through the jsDelivr resolver using a fresh random recipient, then checks the signature, signer, source, extraction, time and value. A local exclusive marker in Application Support reserves one attempt before issuance, even on failure. This lock applies only to that macOS user on that machine. No automatic retries or public proof uploads. Review dependency advisories before use.

For local review, run `node /absolute/path/to/operator/runner.mjs --json > snapshot.json` on each authorized host. Open these files under **Runner evidence**. The export omits hostnames, container IDs, raw logs and credentials. Docker's OOMKilled flag identifies an observed container termination only. Snapshots over two minutes old are historical. Imports cannot alter live status, shared incident history or Discord drafts.
