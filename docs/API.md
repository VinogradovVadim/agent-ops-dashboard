# Local REST and JSON adapter

The base URL is `http://127.0.0.1:4178`. The server binds only to IPv4 loopback. Use the same host consistently for browser sessions.

## Read a local JSON file

Generate a viewer token from 32 bytes of randomness, keep it in a secret manager or set it for the server process, and export it as `AOD_VIEWER_TOKEN`. This command generates a token. Run it in a private terminal.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Start with a validated, sanitized UTF-8 file kept outside Git.

```sh
npm start -- --snapshot /path/to/snapshot.json
```

The server reads it once at startup and serves it as a recorded snapshot. Enter the viewer token in the dashboard. Restart the process to read a revised file.

### Import a Codex CLI run

The [Codex report script](../scripts/codex-report.mjs) reads one fresh [Codex CLI JSONL run](https://learn.chatgpt.com/docs/non-interactive-mode#make-output-machine-readable) from standard input. It accepts a single started turn with a confirmed completed or failed outcome. Use `--sample` to try the same import path with fictional input. See the [command-line examples](../README.md#import-a-codex-run).

The script takes only the event type from the provider stream. Names and task labels are supplied by the operator. Keep task labels free of private content. The script discards prompts, commands, messages, reasoning, provider IDs, usage, and error bodies. Timestamp fields record when the importer received the lifecycle events. This report leaves dispatch unknown because the stream does not establish queue sizes or occupied slots.

The script writes a standalone report for one agent. Use `--out` with a new file path and open that file in snapshot mode. It refuses to overwrite an existing file, or to emit a report from a stream without a confirmed outcome. A producer that needs to preserve other rooms must combine data into a full snapshot before using the REST adapter.

## Accept REST reports

Set `AOD_VIEWER_TOKEN` and `AOD_REPORTER_TOKEN` to **two separately generated** tokens. POSIX shells use `export NAME=value`. In PowerShell, use `$env:NAME = 'value'`. Supply the actual values privately or inject them with your secret manager.

```sh
npm start -- --recorded
```

Set `AOD_DB_PATH` to choose a private database file. The default is `.runtime/reports.sqlite` relative to the process directory. The browser prompts for the viewer token. With a new database it shows an empty state until a report is accepted.

| Request | Access | Result |
| --- | --- | --- |
| `GET /health` | Loopback | Server availability and mode. |
| `GET /api/snapshot` | Demo access, or viewer bearer token / session in recorded mode | Validated snapshot with no caching. A fresh store returns `404 no_report` after authentication. |
| `POST /api/reports` | Reporter bearer token in REST mode | Accepts a UTF-8 `application/json` snapshot up to 2 MiB, in recorded mode. |
| `POST /api/session` | Same-origin browser and viewer token | Accepts `{"token":"..."}`, returns 204 and sets a 12-hour HttpOnly session cookie. |
| `DELETE /api/session` | Same-origin browser | Revokes the current browser session and returns 204. |

### Try a fictional report

Start the server in `--recorded` mode as above with a **new test database**:
the example replaces the current snapshot. In another terminal at the
repository root, set `AOD_REPORTER_TOKEN` to the server's reporter token
and pass its IPv4 loopback address (use the port you started it on):

```sh
node scripts/submit-demo.mjs http://127.0.0.1:4178 --repeat
```

The script sends the projects, desks, events and dispatch from
[`makeDemo()`](../fixtures/demo.mjs) with fresh observation times and
`mode: "recorded"`. It reads no agent logs or private files. `--repeat`
sends the same JSON and report ID twice. Expect `201 accepted`, then
`200 duplicate` with the same receipt time. Omit `--repeat` to send once.
Starting the script again creates a new report, not a retry.

### Submit a report

Choose an opaque report ID of 8–80 characters. It must begin with an ASCII letter or digit and may contain letters, digits, dots, underscores, and dashes. Send it as `Idempotency-Key`. Reuse it after a timeout or uncertain response.

The following Node.js example reads a prepared file, uses a token already set in the adapter process environment, and prints only the outcome and local receipt time. Save it as a local script and run `node submit-report.mjs /path/to/report.json report-0001`.

```js
import {readFile} from 'node:fs/promises';

const [, , filename, reportId] = process.argv;
const token = process.env.AOD_REPORTER_TOKEN;
if (!filename || !reportId || !token) throw new Error('Set the token and pass a file and report ID.');
const response = await fetch('http://127.0.0.1:4178/api/reports', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
    'Idempotency-Key': reportId,
  },
  body: await readFile(filename),
});
console.log(response.status, await response.json());
if (!response.ok) process.exitCode = 1;
```

A new report returns `201` with `{"status":"accepted","receivedAt":"..."}`. A retry of the same normalized JSON returns `200` with `duplicate` and its original receipt time. Object key order and whitespace are immaterial. Array order is significant. The same ID with changed content returns `409`. Replaying identical content under a new ID leaves the latest snapshot in place. Send a full report with `mode: "recorded"` for each update.

Other errors include `400` for malformed input, `401` for missing or invalid credentials, `403` for an invalid host or browser origin, `405` for unsupported methods, `413` for oversized bodies, `415` for media type, and `422` for a schema violation. Local storage failures return `500` with a generic error code. Check the status and retry a temporary failure with the original ID. The app logs its startup address and uses fixed diagnostic messages.

The [schema reference](SNAPSHOT.md) covers required fields and the meaning of observations. `receivedAt` reflects API intake. It does not replace the source's observation or checkpoint dates.
