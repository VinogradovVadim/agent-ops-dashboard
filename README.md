# Agent Ops Dashboard

A localhost dashboard for teams that collect agent operations reports. See which projects have occupied slots, what is queued, and which tasks are waiting for a decision. Open an agent to inspect its last reported task and confirmed checkpoints.

![Synthetic demo showing the project map, agent list, and queue on desktop](docs/screenshots/desktop.png)

[Mobile demo at 390 px](docs/screenshots/mobile.png)

## Run the synthetic demo

Install Node.js 22.13 or later with npm, then run from the repository root.

```sh
npm start
```

Open [127.0.0.1:4178](http://127.0.0.1:4178/). The app uses Node.js and browser APIs, with zero npm dependencies. To run the checks, use `npm run check` and `npm test`. The `PORT` environment variable selects a different local port.

The demo contains three fictional projects and a fixed set of records for that server run. The map shows observed slots, including idle agents that still occupy a slot. The queue, open decisions, and confirmed checkpoint history come from separate fields. The footer distinguishes when slots were observed, when the latest task was checked, and when the browser last read the report. Slot observations older than 15 minutes are marked as old. You can hide, restore, and reorder rooms in your browser.

## Use your own reports

- For one prepared JSON snapshot, use [file mode](docs/API.md#read-a-local-json-file).
- For ongoing submissions by an operator or an authorized adapter, use [the authenticated REST API](docs/API.md#accept-rest-reports). The local SQLite database preserves the latest accepted report and deduplication receipts across restarts.
- Use [the snapshot contract](docs/SNAPSHOT.md) to map provider data that you are authorized to read. The starter and this release offer manual input and a documented adapter contract.

The dashboard binds only to IPv4 loopback. Recorded mode is for a single trusted workstation. It accepts approved summaries and read-only views of decisions and history. Resolving tasks and forwarding answers happen in the source system.

## Development

Read the [architecture](docs/ARCHITECTURE.md), [handoff provenance](docs/PROVENANCE.md), [changelog](CHANGELOG.md), [contribution guide](CONTRIBUTING.md), and [security policy](SECURITY.md).

## License

MIT is proposed for the first release, pending confirmation from the rights holder.
