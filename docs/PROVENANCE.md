# Provenance

Agent Ops Dashboard starts with an independently written handoff. The handoff implemented common workflow concepts from a private agent dashboard in a standalone Node project. Its included material consists of a CSS room map, synthetic reports, a read-only local server, validation, and starter tests. The handoff documented that it excluded the original private service code, deployments, integrations, assets, production records, and Git history.

The release work builds on that handoff. It refines the responsive room map and keyboard controls, makes pending decisions easier to find, adds paginated agent and checkpoint views, and enables authenticated REST reports with durable, idempotent storage. The demo remains synthetic. The screenshots render that fictional fixture and original CSS geometry. The app uses system fonts and standard Node and browser APIs. It ships without third-party runtime packages.

The following public repositories were reviewed as related projects. Their licenses apply to their respective projects. They are references for context; their code, visuals, marks and Git histories were not incorporated.

| Related repository | Public description | Declared license |
| --- | --- | --- |
| [mcornelia/agent-office](https://github.com/mcornelia/agent-office) | A local office companion for Codex agents on macOS | MIT |
| [Munizada/agent-office](https://github.com/Munizada/agent-office) | A 3D workspace for local coding agents | MIT |
| [NosytLabs/agent-office](https://github.com/NosytLabs/agent-office) | A local pixel-art dashboard for several agent runtimes | MIT |

The project is independent of the agent providers and of the repositories listed above. Contributors should document new third-party material and its license at the time it is introduced. The handoff arrived without a public license. The rights holder must authorize redistribution and the release license.
