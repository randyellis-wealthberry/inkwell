# Anonymous performance data

Inkwell can send a small, anonymous summary of how the app runs. It is **off** unless you turn it on in **Settings ▸ Privacy** (or run `inkwell-daily telemetry on --accept`). This page says exactly what is sent and what is not.

## What we collect

- App version, build channel, operating system, and processor architecture.
- Whether a build or morning run succeeded, failed, or was skipped, and how long it took, rounded to the nearest second.
- Which Settings page you opened, which theme you chose, and whether Pro is free, active, expired, refused or unverified.
- Which integrations are connected — Gmail, Slack, Notion, Google Calendar, Basecamp — by name only.
- The date of each event, to the day.

## What we never collect

- Prompts, messages, mail, calendar events, pages, files, commit messages, or repository names.
- File paths, folder names, machine name, user name, or email address.
- Your licence key, API keys, or any account credentials.
- Your location, IP address, advertising identifier, or any persistent identifier. There is no install ID and no cookie, so the data cannot be tied back to you or your machine.

## Why we collect it

To see which platforms fail, which features are used, and where the app is slow — so we fix the failures that matter instead of guessing.

## How it is sent

Events are queued on your machine, sent at most once a day over HTTPS in a payload under 1 KB, and deleted from the queue after seven days whether or not they were sent. Nothing is sent while the setting is off. Turning it off stops collection immediately and clears the queue.

## How long we keep it

Aggregate counts are kept for up to 12 months. Because the data contains no identifier, we cannot retrieve or delete an individual record; turning the setting off stops all future collection.

## Your choices

Turning this on is your consent. You can withdraw it at any time in Settings or with `inkwell-daily telemetry off`. `inkwell-daily telemetry show` prints the exact payload before it leaves your machine.

## Legal

We do not sell, rent, trade, or share this data with advertisers or data brokers. It is processed by our hosting provider only to receive and count events, under a data-processing agreement. If you are in the EEA or UK, our legal basis is your consent (GDPR Article 6(1)(a)), which you may withdraw at any time. If you are in California, we do not sell or share personal information as defined by the CCPA/CPRA. The data is not used for profiling, automated decision-making, or advertising. The service is not directed at children under 13. We may update this disclosure; material changes will be shown in the app and require you to opt in again. Questions or requests: open an issue at github.com/randyellis-wealthberry/inkwell-daily, or use the contact in the About panel.

**Effective 7 December 2026 · Version 1.0**

## For developers

- Queue: `telemetry.jsonl` in the data folder; state: `telemetry-state.json`.
- Endpoint: `https://telemetry.inkwell.app/v1/events`, overridable with `config.json`'s `telemetryUrl` or `INKWELL_TELEMETRY_URL`.
- Payload: `{ "v": 1, "events": [{ "e": "build", "p": { "ok": "ok", "duration": "3-5", "os": "darwin", ... } }] }`.
- The allowlist lives in `lib/telemetry.js` and `server/lib/telemetry.js`; change both together.
