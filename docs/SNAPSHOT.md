# Snapshot schema v1

A snapshot is the full display state. Every item is a fact from an authorized reporter or a declared synthetic fixture. Required fields are listed below. The validator rejects unrecognized fields and reference errors.

| Field | Contract |
| --- | --- |
| `schema` | Integer `1`. |
| `mode` | `demo` for the synthetic fixture or `recorded` for REST submission. File input is displayed in recorded mode. |
| `projects` | Up to 100 objects `{id,title,theme}`. IDs are unique and match `^[a-z][a-z0-9-]{0,39}$`. A title is up to 80 characters. Themes are `violet`, `teal`, `amber`, `rose`, `blue`. |
| `desks` | Up to 5,000 objects `{project,number,role,task,status,checkedAt}`. Project must exist. Number is an integer from 1 to 99,999, unique within its project. Role is up to 80 characters and task up to 240. |
| `events` | Up to 5,000 distinct confirmed checkpoints. Same fields as a desk, with optional `detail` text of up to 600 characters. Each checkpoint belongs to an existing desk. Keep task, decision or outcome summaries that have been confirmed by the source. |
| `dispatch` | `null` without an observation. Otherwise `{observedAt,limit,active,queue}`. Limit is an integer from 1 to 500. |
| `dispatch.active` | Up to `limit` objects `{project,number,state}`. Entries refer to unique known desks and are `running` or `idle`. Both states occupy a slot. |
| `dispatch.queue` | Up to 5,000 distinct `{project,number,task,reason,queuedAt}` entries. Number is a known desk number in the project or `null`. Reason is `slot` or `dependency`. Queue time is at or before the observation time. |

Desk and checkpoint statuses are `working`, `review`, `waiting_owner`, `waiting_dependency`, `waiting_schedule`, `paused`, `done`, and `blocked`. Text must be nonblank and free of control characters. Dates are valid UTC timestamps of the form `YYYY-MM-DDTHH:mm:ssZ` or `YYYY-MM-DDTHH:mm:ss.sssZ`, with a two-minute tolerance for clock skew. The REST body limit is 2 MiB even if the item counts fit the table.

The slot count comes from `dispatch.active`. The queue comes from `dispatch.queue`. A `null` dispatch is unknown. Reading a report leaves all source timestamps unchanged.

### Synthetic example

```json
{
  "schema": 1,
  "mode": "recorded",
  "projects": [{"id":"example-room","title":"Example Room","theme":"teal"}],
  "desks": [{
    "project":"example-room","number":1,"role":"Example reviewer",
    "task":"Review the sample checklist","status":"waiting_owner","checkedAt":"2026-01-15T13:54:00Z"
  }],
  "events": [{
    "project":"example-room","number":1,"role":"Example reviewer",
    "task":"Review the sample checklist","status":"waiting_owner","checkedAt":"2026-01-15T13:54:00Z",
    "detail":"The reviewer flagged one item for the owner to decide."
  }],
  "dispatch": {
    "observedAt":"2026-01-15T13:55:00Z","limit":3,
    "active":[],"queue":[]
  }
}
```

The built-in [demo fixture](../fixtures/demo.mjs) includes occupied slots, a dependency queue, and multiple checkpoints. Keep real snapshots out of Git. Add only sanitized summaries to an adapter feed.
