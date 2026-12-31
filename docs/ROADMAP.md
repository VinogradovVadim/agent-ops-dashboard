# Roadmap

Agent Ops Dashboard helps one operator supervise several projects from a trusted workstation. Today it accepts a local file or an authenticated REST snapshot and can import lifecycle checkpoints from one Codex CLI run. Project, slot and task facts can come from different reporting sources.

## What informed the priorities

[mcornelia/agent-office](https://github.com/mcornelia/agent-office) gives decisions and completed work dedicated places in its local Codex office. That supports focusing the dashboard on two questions: who needs help and what has actually finished?

[NosytLabs/agent-office](https://github.com/NosytLabs/agent-office) and [IluvatarLabs/sitrep](https://github.com/IluvatarLabs/sitrep) cover workflows across runtimes or machines. [agenthud](https://github.com/neochoon/agenthud) highlights session status and summaries. These products provide useful design signals about normalization, visibility and the distinction between idle and unknown. The priorities below are hypotheses to validate with users of this dashboard.

The [OpenCode handoff issue in NosytLabs/agent-office](https://github.com/NosytLabs/agent-office/issues/18) illustrates why adapter acceptance should cover an installed runtime as well as fixtures, including missing events and permission failures.

## Next

1. **Make reports easy to produce.** Add a small CLI importer with dry-run validation and a provider-independent example. Document stable IDs, complete snapshots, retry behavior, and the fields needed for a decision or slot.
2. **Improve queue and project supervision.** Group waiting tasks by reason and age. Support finer project-level freshness where the source provides it. Preserve a distinct unknown state. Rooms and project filters already work.
3. **Extend the Codex CLI importer.** The first release of the importer uses selected lifecycle events from [codex exec JSON output](https://developers.openai.com/blog/eval-skills). Evaluate opt-in collection across multiple runs, stable local run identifiers, and restart behavior. Continue testing with fictional events in CI. Evaluate the official SDK where it simplifies a documented use case.
4. **Publish a minimal Docker setup.** Keep the host-side default bound to loopback. Verify access controls and persistent SQLite storage before documenting recorded mode in a container.

## After the first adapter is validated

- **Claude Code.** Evaluate [documented hooks](https://code.claude.com/docs/en/hooks) for decisions and task completion. Forward only the agreed status fields with opt-in.
- **OpenCode.** Evaluate the [official API](https://opencode.ai/docs/build/api) or [SDK](https://opencode.ai/docs/build/sdk/) for authorized session and status events. Pin a documented interface version.
- **Notifications.** Start with an opt-in local alert when a project first needs an answer. Suppress duplicates and support quiet periods. Evaluate external delivery once a workflow calls for it.
- **Statistics.** Start with observed queue age, decision wait time, and counts of confirmed checkpoints. Document coverage and gaps. Add configurable local retention before rolling data up over time.
- **Multiple projects.** Improve cross-project filters and saved views. Shared hosting or organization-level access would require a separate security design.

Keep the core and demo usable without paid APIs. Actual provider usage follows the operator's existing account and entitlement.

## Feedback

In a feature or adapter issue, describe one real workflow and share a fictional example. The most helpful reports identify where someone misses a decision, confuses stale data with an idle agent, or struggles to prepare a report.
