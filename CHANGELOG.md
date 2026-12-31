# Changelog

## 0.2.0

- Import one Codex CLI run from its documented JSON event stream. Review its start and confirmed outcome as a local report.
- Try the same command with a fictional run and no model activity. The importer discards raw item payloads, provider IDs, errors, and usage information.
- Follow the hosted demo links to the Codex import guide and the GitHub project.

The initial importer creates a standalone file per run. Queue and slot states remain unknown, and ongoing collection across sessions is a roadmap item.

## 0.1.0

### Explore the dashboard

- Open the [interactive GitHub Pages demo](https://vinogradovvadim.github.io/agent-ops-dashboard/) with three fictional projects and fixed sample reports. No account, credentials, or installation are needed.
- Inspect occupied workstations, queues, pending decisions, and per-agent checkpoint history. Hide, restore, and reorder rooms with keyboard, touch, or pointer controls.
- Read the English or Russian README, inspect desktop and mobile screenshots, or watch the short animated walkthrough.

### Use your own reports

- Run on localhost with Node.js 22.13 or later without npm dependencies.
- Load a prepared JSON snapshot or send validated snapshots to the localhost REST adapter. Recorded mode has separate viewer and reporter credentials. SQLite preserves the current snapshot and deduplication receipts.
- See observation and checkpoint dates alongside the browser read time. Dispatch with no observation is marked unknown.

### Develop and contribute

- Added issue forms, a pull request template, a roadmap, and release notes validation.
- CI checks Node.js 22 and 24 and audits the lockfile. Dependabot checks GitHub Actions and npm updates. Published releases deploy the demo, and a weekly workflow reports public repository counters.

Direct agent collectors, Docker packaging, notifications, and time-series analytics are roadmap items.
