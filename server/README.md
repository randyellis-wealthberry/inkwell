# The desks service

Inkwell Pro's five desks, read through [Composio](https://composio.dev) and returned already shaped for the paper.

```
inkwell-daily  →  inkwell-pro  →  this service  →  Composio  →  Gmail, Slack,…
   (paper)        (plugin)        (holds the key)   (sessions)    (the user's own accounts)
```

The Composio project key lives here and nowhere else. A published npm package is readable, so shipping the key inside `inkwell-pro` would hand it to every customer and put every mailbox in one project. The plugin gets a license key and a URL; this service gets the key.

Needs Node **22.22.3** or later — that is `@composio/core`'s own floor, and it is why this package is ESM. The free paper still runs on Node 20; only the service needs the newer runtime.

## Run it

```bash
cd server
cp .env.example .env          # then edit it
node scripts/new-license.mjs  # print a key for INKWELL_LICENSES
npm install
node --env-file=.env index.js # Node 20.6+; or export the vars yourself
```

Check it:

```bash
curl -s localhost:8787/health
export LICENSE=...            # the key you put in INKWELL_LICENSES
curl -s -H "Authorization: Bearer $LICENSE" localhost:8787/status
```

`/status` says `{"ok":true,"connected":false,"status":"missing"}` until Gmail is authorized. Ask for a Connect Link:

```bash
curl -s -X POST -H "Authorization: Bearer $LICENSE" \
  -H "content-type: application/json" -d '{"toolkit":"gmail"}' \
  localhost:8787/connect
```

Open the `url` it returns, finish the provider's consent screen, then ask `/status` again. The Pro sheet in the menu bar app does exactly these two calls.

A desk, once connected:

```bash
curl -s -H "Authorization: Bearer $LICENSE" \
  "localhost:8787/desk/gmail?to=2026-11-07&tz=Europe/London" | jq
```

## Routes

| Route | Answer |
| --- | --- |
| `GET /health` | `{ ok: true }`. No license. For a load balancer. |
| `GET /status` | `{ ok, connected, status }`. `status` is `missing`, `ACTIVE`, or `error` with an `error` string. `?toolkit=` defaults to `gmail`. |
| `POST /connect` | `{ ok, url }`. Body `{ "toolkit": "gmail" }`. The `url` is Composio's Connect Link. |
| `GET /connect?t=` | No license. Verifies a signed token from an integrations card, then redirects to Composio. |
| `GET /desk/:id` | One desk, shaped. `id` is `gmail`, `slack`, `notion`, `calendar` or `basecamp`. |
| `GET /integrations` | `{ ok, integrations, total, connected }`. The 25 most popular Composio toolkits, each with `connected`. |
| `POST /telemetry` | `{ v, events }`. Anonymous performance events, 1 KB, allowlisted fields only. No IP or headers are stored; 204 on success. |
| `GET /sections` | `{ ok, sections }`. The reader folds, grouped by desk. `?date=YYYY-MM-DD&tz=Area/City`. |
| `GET /license` | `{ ok, plan, major }`. What the key is, for the app's Pro badge: `subscription`, `lifetime` (with its major version) or `comp`. |
| `GET /plans` | No license. `{ ok, plans: [{ id, url }] }`, the checkout links for the Buy buttons. |
| `POST /webhooks/lemonsqueezy` | No license; signed by Lemon Squeezy. Holds a bought key for the app's claim. |
| `GET /claim` | No license. `X-Inkwell-Claim` header. `{ ok, key }` once, or `404 { pending: true }`. |
| `?to=YYYY-MM-DD` | The edition's date. Defaults to today (UTC). |
| `?from=YYYY-MM-DD` | The start of the desk's window. Notion uses it; the rest fix their own. |
| `?tz=Area/City` | How times are printed. The plugin sends the reader's zone. |

`/status` and `/connect` are the contract `menubar/Sources/InkwellCore/HostedDeskClient.swift` already speaks, and `server/test/router.test.js` mirrors the Swift tests. Change one and change the other.

Every desk answers with the shape `inkwell-daily`'s `lib/sources.js` already cleans:

```json
{
  "state": "open | empty | expired | offline | error | closed",
  "note": "why, when it is not open",
  "action": { "label": "Connect Gmail", "href": "https://…" },
  "sections": [{ "kicker": "", "headline": "", "deck": "", "items": [{ "time": "", "title": "", "detail": "", "tag": "" }] }],
  "meter": [{ "label": "Unread", "value": "4" }],
  "classifieds": [{ "kind": "NOTICE", "text": "" }]
}
```

A `closed` or `expired` desk carries an `action` whose `href` is Composio's own Connect Link. The plugin's `safeHref` only lets `https://` and `inkwell-daily://` through, so nothing else can be clicked from a desk.

## What the session may do

One Composio session per license, reused for ten minutes, narrowed to five toolkits and, inside each, to one read-only tool:

| Desk | Toolkit | Tool | Docs |
| --- | --- | --- | --- |
| mail | `gmail` | `GMAIL_FETCH_EMAILS` | [gmail](https://docs.composio.dev/toolkits/gmail) |
| daybook | `googlecalendar` | `GOOGLECALENDAR_EVENTS_LIST` | [googlecalendar](https://docs.composio.dev/toolkits/googlecalendar) |
| city | `slack` | `SLACK_SEARCH_MESSAGES` | [slack](https://docs.composio.dev/toolkits/slack) |
| notebook | `notion` | `NOTION_SEARCH_NOTION_PAGE` | [notion](https://docs.composio.dev/toolkits/notion) |
| project | `basecamp` | `BASECAMP_GET_MY_ASSIGNMENTS` | [basecamp](https://docs.composio.dev/toolkits/basecamp) |

Three further limits, in `lib/composio.js`:

- `toolkits.enable` lists only those five, so no other app is reachable.
- `tools.<toolkit>.enable` lists one slug, so no send, no delete, no create.
- `tags.disable: ["destructiveHint"]` blocks deleting tools outright.

The sandbox is off: it runs arbitrary code and sits outside Composio's zero-data-retention coverage. A newspaper does not need it. Add tools to a desk by adding the slug to both the enable list and `lib/desks.js`, and check the toolkit page first — slugs are not guessable.

### Section readers

`lib/readers.js` is a second, separate allowlist for the folds that report on connected integrations. One read tool each:

| Section | Toolkit | Tool |
| --- | --- | --- |
| The Code Report | `github` | `GITHUB_LIST_ISSUES_ASSIGNED_TO_THE_AUTHENTICATED_USER` |
| The Code Report | `linear` | `LINEAR_GET_CURRENT_USER`, `LINEAR_LIST_LINEAR_ISSUES` |
| The Shelf | `googledrive` | `GOOGLEDRIVE_LIST_FILES` |

Adding an integration is one entry in that file: the toolkit, its read tool, and a `shape`. The session's tool allowlist is derived from it, so a tool that is not in the registry cannot run.

### Scopes

The allowlist above keeps *us* from calling a writing tool. It does not narrow the OAuth grant. Composio's managed Gmail auth asks for Composio's own scopes, which can include modify — the token would allow more than the paper promises, even though we never use it.

Create one auth config per toolkit in the dashboard with read scopes only (`gmail.readonly`, `calendar.readonly`, `channels:history` and `search:read` for Slack, Notion's read content scopes, read-only Basecamp) and put each id in `COMPOSIO_AUTH_CONFIG_<TOOLKIT>`. The session then asks for those instead.

Set `INKWELL_REQUIRE_CUSTOM_AUTH=1` in production. Without a config for a toolkit, the service then refuses to create a session and names what is missing, rather than silently using the wider managed grant. A deploy that forgets one fails loudly instead of quietly over-reaching.

## Licenses and limits

There is no user database. A key is hashed with SHA-256 and the hash is the Composio `user_id` (`ink_<24 hex>`). The raw key is never stored, logged, or sent to Composio, and it is compared in constant time.

Two sources are merged:

- `INKWELL_LICENSES`, comma separated, fixed for the life of the process.
- `INKWELL_LICENSE_FILE`, a JSON array or `{ "licenses": [...] }`, re-read whenever its mtime or size changes.

To issue a key, run `node scripts/new-license.mjs` and add the result to either; it works on the next request. A key shorter than 16 characters, or one that starts with `dev`, `test`, `example`, `change`, `your`, `sample` or `demo`, is treated as a placeholder: accepted while developing, and **dropped when `NODE_ENV=production`**. A copied example therefore leaves the service with no valid keys instead of a free account, and the startup log says so. To revoke a key, remove it from the file: the next request is refused, on every instance, with no restart. The service also drops that license's cached Composio session at that moment, and sessions otherwise live ten minutes, so a revoked key has no way back in.

That ten minutes is the point. A session is cheap to recreate and carries the user's identity, so its lifetime is the longest a revocation can lag behind. It is what makes revocation work on more than one instance without a shared store.

Each license gets `INKWELL_RATE_LIMIT` calls an hour (default 60) and `INKWELL_MAX_IN_FLIGHT` desk calls open at once (default 2). Over budget, the answer is `429` with a `Retry-After`. The buckets are in memory, so with several instances a license gets one budget per instance — approximate rather than wrong at this scale, and the first thing to move to a shared store if it grows.

### Demo keys

A key in `INKWELL_DEMO_LICENSES` (comma separated) is a comp license whose five desks are always connected and always full of made-up mail, Slack messages, Notion pages, calendar events and Basecamp to-dos (`lib/demo.js`). Its requests never reach Composio: every Composio call for a demo user goes to a stand-in client, which answers each desk's one tool with raw output in the toolkit's shape, so the real shaping in `lib/desks.js` still runs. Times come from the edition's dates, so any day prints a full paper. Generate demo keys with `node scripts/new-license.mjs`; the placeholder rules apply to them as to any key.

### Purchased keys (Lemon Squeezy)

`lib/entitlements.js` sits in front of `lib/licenses.js`. A key on the hand-made list is a **comp** license: good for every version, with the same `ink_<24 hex>` user it always had. Any other key is checked against Lemon Squeezy's License API (`POST /v1/licenses/validate`) and judged by its variant:

| Setting | Meaning |
| --- | --- |
| `LEMONSQUEEZY_STORE_ID` | Only keys from this store are accepted. A key from any other store validates at Lemon Squeezy too, so this check matters. |
| `LEMONSQUEEZY_SUBSCRIPTION_VARIANTS` | Comma-separated variant ids. Every version of Inkwell while the subscription is paid; Lemon Squeezy expires the key when the subscription ends. |
| `LEMONSQUEEZY_LIFETIME_VARIANTS` | `major:variant` pairs, such as `1:201,2:202`. A lifetime key opens the desks on its own major version and earlier ones, never a later one. |

If any of the three is missing, purchased keys are refused and only hand-made keys work.

A purchased key's Composio user is `ink_ls_<24 hex>`, made from the store and the **customer** id, not the key. Upgrading from Pro 1 to Pro 2, or moving between lifetime and a subscription, issues a new key to the same customer, and the reader's connected accounts carry over.

Answers are cached by key hash: a good answer for 10 minutes, a refusal for 1. When Lemon Squeezy can't be reached (network error, timeout, 5xx or 429), a key that was good keeps working for 72 hours on its last answer, and the service stops asking for 30 seconds after each failed call, so an outage doesn't make every request wait out a timeout. Concurrent checks of one key share a single call. A key with no good answer on file gets `503` with `Retry-After: 60`, and that does **not** count as a failed attempt against the address, so an outage cannot block readers. An expired key gets `401 { "error": "expired" }` so the app can offer to renew; any other refusal is `401 { "error": "license" }`. A key that was good and is then refused drops its customer's Composio session at once.

A license is looked up by hash in a set, so a request costs the same whether you have ten customers or ten thousand. Failed attempts are capped separately: `INKWELL_AUTH_FAILURES` (default 20) per address per ten minutes, after which every request from that address is a `429` with `Retry-After` — including one with a good key, so a shared address cannot be used to grind. Brute force against a 256-bit key is impractical either way; the cap is there so the attempts cost nothing.

Behind a proxy, set `INKWELL_TRUST_PROXY=1`. The cap then keys on the last `X-Forwarded-For` hop — the address your proxy itself saw — not the first, which a client can invent.

### Major versions

Every request from Inkwell carries `X-Inkwell-Version` (no header means 1.x, which is every release before it existed). A subscription or a comp key opens every version. A lifetime key opens its own major version and earlier ones; on a newer Inkwell every route but `/license` answers `403 { "error": "upgrade", "licensed": 1, "needed": 2 }`, which the app and the paper show as "upgrade to keep your integrations". That is a real key, so it never counts against the address. `/license` still answers, with `allowed: false`, `needed`, and `discount` (the code in `LEMONSQUEEZY_UPGRADE_DISCOUNT`) so only an older lifetime key's holder is offered the upgrade price.

The version is the client's own claim. A modified app could report an older one, and nothing on this side can tell. The gate keeps honest copies on the plan that was bought; when a major release changes the API, giving it its own routes makes lying about the version stop working.

### Buying and delivery

The app's **Buy** buttons ask `GET /plans` (no license) for the checkout links in `LEMONSQUEEZY_CHECKOUT_MONTHLY`, `_YEARLY` and `_LIFETIME`, then open one with a hidden one-time claim: 32 random bytes the app made and kept, passed as `checkout[custom][claim]`. Lemon Squeezy returns custom data in its license-key webhooks, so when the purchase completes:

1. `POST /webhooks/lemonsqueezy` checks `X-Signature` (the hex HMAC-SHA256 of the raw body with `LEMONSQUEEZY_WEBHOOK_SECRET`) before reading anything. A `license_key_created` event for this store with a well-formed claim holds the new key under the claim's **hash**. Every signed request gets `200` so Lemon Squeezy doesn't retry; anything unsigned gets `401`.
2. The app polls `GET /claim` with the claim in an `X-Inkwell-Claim` header and gets the key exactly once (`404 { pending: true }` until then).

Only the app that made the claim knows it, and at 256 bits it can't be guessed. The app never accepts a key from a link, so no web page can push a key into it. An uncollected key is dropped after a day (the reader still has it in the receipt email). Claims live in memory, and in `INKWELL_CLAIMS_FILE` (0600) when set, so this assumes one instance.

## Logs

One JSON line per request goes to stdout:

```json
{"at":"2026-11-08T06:40:11.204Z","ip":"203.0.113.7","method":"GET","path":"/desk/gmail","user":"ink_9f2c…","outcome":"desk:open","status":200,"ms":412}
```

`user` is the Composio user: a hash of the license for hand-made keys, and of the Lemon Squeezy customer for purchased ones, so an incident can answer "who read which desk, when" without the key ever being in a log. There is no body, no subject line, no token. `INKWELL_AUDIT=0` silences it; `INKWELL_AUDIT_FILE` writes a `0600` file instead.

## Before you ship this

Not done yet, and each one matters:

1. **A real callback.** `INKWELL_PRO_CALLBACK` must point at a page you own, otherwise a user lands wherever Composio's default sends them after consent.
2. **Read-only auth configs, and the strict switch.** Composio's managed auth asks for wider scopes than the paper promises; see [Scopes](#scopes). Set all five `COMPOSIO_AUTH_CONFIG_*` values and `INKWELL_REQUIRE_CUSTOM_AUTH=1` before a customer.
3. **TLS in front.** This process speaks plain http. Terminate TLS at the proxy, and keep the proxy's read timeout above the plugin's 20 seconds.
4. **A privacy line the reader can believe.** Their mail, messages and pages pass through this service and Composio. Say so in the paper's Privacy section, and turn on zero-data-retention for the project if you are promising it.
5. **Set `INKWELL_SIGNING_SECRET`.** It signs the Connect links on the integrations page. Production refuses to start without it; without a stable value, every link dies on restart.
6. **Keep the audit log.** It writes one line per request to stdout already. Ship it somewhere with a retention period, and keep the rule: never a body, a token, a license, or a subject.
7. **Check the store in Lemon Squeezy's test mode, end to end.** Buy each plan once and confirm: the webhook's `meta.custom_data.claim` arrives and the app turns Pro on by itself; a cancelled subscription's key reads `expired`; a refund disables the key; a second purchase with the same email lands on the **same customer** (the "your connected accounts are kept" promise depends on it); a lifetime key on a newer major version gets `upgrade`. Lemon Squeezy can't reach `127.0.0.1`, so test against the deployed service or a tunnel.

### Releasing a new major version (2.0, 3.0, …)

Do these on the service **before** the new apps go out, or every new buyer's key is refused (an unknown variant is "not accepted", and counts against their address):

1. Create the new lifetime variant (Pro 2) in Lemon Squeezy, with license keys on.
2. Add `2:<variant id>` to `LEMONSQUEEZY_LIFETIME_VARIANTS`, keeping the old pairs.
3. Point `LEMONSQUEEZY_CHECKOUT_LIFETIME` at the new variant.
4. Create the upgrade discount in Lemon Squeezy, limited to the new variant and with a usage cap (one code goes to every older lifetime holder and can be passed around), and put it in `LEMONSQUEEZY_UPGRADE_DISCOUNT`.
5. Only then bump `package.json` to the new major version and release **the app and the paper together**. The app checks the license with its own version and the paper reads the desks with its own; released apart, the menu can say "Upgrade needed" while the paper still prints the desks, or the other way round.

## Tests

```bash
cd server && npm test
```

The tests use fixtures, not the network: `lib/desks.js` and `lib/json.js` are pure, and `index.js` takes an injected `composio` so routing and auth run without `COMPOSIO_API_KEY` and without `@composio/core` installed.
