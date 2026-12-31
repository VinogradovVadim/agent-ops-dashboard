# Architecture

The runtime is a Node.js HTTP server, a browser module, and a SQLite database for REST mode. There is no build step.

| Layer | Location | Responsibility |
| --- | --- | --- |
| Synthetic adapter | `fixtures/demo.mjs` | Creates fictional project, queue, and history records once per demo run. |
| Transport | `server.mjs` | Serves an explicit asset list and the local JSON API. Reads a prepared file or uses the report store in recorded mode. |
| Validation and display semantics | `src/model.mjs` | Validates the same versioned snapshot in Node and the browser, scopes agents by project, and computes observation age. |
| Recorded access | `src/auth.mjs` | Separates reporter access from viewer access and manages local browser sessions. |
| Persistence | `src/store.mjs` | Commits the current snapshot and deduplication receipt in one SQLite transaction. |
| Viewer | `public/` | Renders room maps, queue, decisions, agent details and checkpoint history. Keeps layout preferences in browser storage. |

An operator or external adapter reduces authorized inputs to the [snapshot contract](SNAPSHOT.md). The app validates the submitted snapshot before making it available. It sorts and filters confirmed history for display and computes freshness against the reported observation time. The read timestamp belongs to the browser. The receipt timestamp records when the local API first accepted a report.

Recorded submissions are complete snapshots. A producer must retain the confirmed checkpoints that should appear in history. Missing dispatch information has an explicit unknown state. Updates are ordered by acceptance. A producer should serialize updates, carry forward the freshest known observation, and reuse the same request ID when it retries. Identical normalized object content is recognized even under a different report ID. Dates, array order, and text are preserved as submitted.

SQLite stores the latest snapshot and the receipt ID, digest and receipt time for each accepted ID. It uses full synchronous mode and write-ahead logging. A process restart reopens the existing database; browser sessions must be re-established. There is no retention job for receipts. Accepted text is stored on disk, so choose a private database directory and use operating-system access controls and full-disk encryption as appropriate.

Provider integrations belong outside the core application. The adapter contract uses UTF-8 JSON and loopback HTTP so any language can publish. An adapter should use a documented source API or SDK with granted access, redact at collection, include only observed facts, preserve timestamps and minimize payload fields.
