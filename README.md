# Agent Ops Dashboard

A local-first dashboard for supervising AI coding agents across projects. See which workstations occupy slots, what is queued, and which tasks need a human decision. Open an agent to review its last reported task and confirmed checkpoints.

[**Try the interactive demo**](https://vinogradovvadim.github.io/agent-ops-dashboard/) · [Import a Codex run](#import-a-codex-run) · [Short GIF](docs/screenshots/demo.gif) · [Русская версия](README.ru.md)

![Desktop dashboard with three project rooms, agent status, occupied slots, and a decision queue](docs/screenshots/desktop.png)

[Mobile screenshot](docs/screenshots/mobile.png)

## Try a workflow

1. Open an occupied workstation in **Compiler Lab** to see the agent's last reported task and its checkpoints.
2. Select **Release Office** and open the pending decision under **Needs a response**.
3. Hide or reorder a room, then reload. Your room preferences stay in your browser.

The hosted demo uses fictional reports and fixed sample timestamps. It needs no account, API key, install, or access to an agent runtime.

## Run locally

Install Node.js 22.13 or later with npm, then run:

```sh
git clone https://github.com/VinogradovVadim/agent-ops-dashboard.git
cd agent-ops-dashboard
npm start
```

Open [127.0.0.1:4178](http://127.0.0.1:4178/). The localhost demo has no npm dependencies or build step. Set `PORT` to change the local port.

## Import a Codex run

Bring the outcome of one `codex exec --json` run into the dashboard as a standalone local report. Try the importer with a fictional run first:

```sh
node scripts/codex-report.mjs --sample --out .runtime/codex-sample.json
```

In your own workspace, pipe the documented Codex CLI event stream to the importer. Set a short task label suitable for the report:

```sh
codex exec --ephemeral --sandbox read-only --json "Review the setup guide for clarity" | node /path/to/agent-ops-dashboard/scripts/codex-report.mjs --project docs-work --task "Review setup guide" --out .runtime/codex-run.json
```

Open the resulting file through the [local snapshot mode](docs/API.md#read-a-local-json-file). The importer records the start and reported outcome. Prompts, messages, tool output, thread IDs, and reasoning are discarded. It leaves queue and slot status unknown. A real Codex run uses your existing CLI access. The fictional sample uses no model.

## Connect your own reports

| Mode | Use it for |
| --- | --- |
| **Synthetic demo** | Explore three fictional projects with sample dispatch and checkpoint history. |
| **JSON file** | Review a sanitized snapshot you prepared. A viewer token unlocks recorded mode. |
| **REST adapter** | Submit updates from an operator or authorized producer. A separate reporter token controls writes. SQLite stores the latest snapshot and idempotency receipts. |

See the [REST and file instructions](docs/API.md) and [snapshot schema](docs/SNAPSHOT.md). Your producer can use any language that sends JSON over local HTTP. Continuous collection and adapters for Claude Code and OpenCode are [roadmap items](docs/ROADMAP.md).

Occupied slots and queues come from explicit observations. An idle agent can still hold a slot. The footer separates when slots were observed, when the latest task was checked, and when the browser read the report. In local mode, observations older than 15 minutes are marked as old. Answer pending decisions in the source system.

## Contribute

Run `npm run check` and `npm test`. Build the static demo with `npm run build:demo`. Published GitHub releases redeploy the demo from the release tag.

[Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Provenance](docs/PROVENANCE.md)

[MIT License](LICENSE)
