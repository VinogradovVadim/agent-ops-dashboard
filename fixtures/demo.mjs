// Fictional examples for the local demo. Timestamps are anchored once per server run.
export function makeDemo(now = Date.now()) {
  const at = minutes => new Date(now - minutes * 60000).toISOString();
  const desk = (project, number, role, task, status, minutes) => ({
    project, number, role, task, status, checkedAt: at(minutes),
  });
  const desks = [
    desk('compiler-lab', 1, 'Build maintainer', 'Review deterministic build checks', 'working', 2),
    desk('compiler-lab', 2, 'Test reviewer', 'Wait for build artifact', 'waiting_dependency', 5),
    desk('compiler-lab', 3, 'Release engineer', 'Publish the sample package', 'done', 40),
    desk('docs-workshop', 1, 'Documentation editor', 'Draft quick-start instructions', 'working', 3),
    desk('docs-workshop', 2, 'Accessibility reviewer', 'Review keyboard navigation', 'review', 6),
    desk('release-office', 1, 'Release coordinator', 'Approve the sample release draft', 'waiting_owner', 7),
    desk('release-office', 2, 'Scheduled check', 'Daily sample verification', 'waiting_schedule', 120),
  ];
  return {
    schema: 1,
    mode: 'demo',
    projects: [
      {id: 'compiler-lab', title: 'Compiler Lab', theme: 'violet'},
      {id: 'docs-workshop', title: 'Docs Workshop', theme: 'teal'},
      {id: 'release-office', title: 'Release Office', theme: 'amber'},
    ],
    desks,
    events: [
      ...desks.map((entry, index) => {
        if (index === 0) return {...entry, detail: 'Two clean-room builds produced matching sample artifacts.'};
        if (index === 5) return {...entry, detail: 'The release coordinator is waiting for an answer on the proposed change summary.'};
        return entry;
      }),
      {
        ...desk('compiler-lab', 1, 'Build maintainer', 'Prepare build validation', 'review', 10),
        detail: 'Added the sample comparison checklist to the handoff.',
      },
      {
        ...desk('docs-workshop', 1, 'Documentation editor', 'Collect example commands', 'working', 14),
        detail: 'Verified the install and start commands in an empty working directory.',
      },
    ],
    dispatch: {
      observedAt: at(1),
      limit: 6,
      active: [
        {project: 'compiler-lab', number: 1, state: 'running'},
        {project: 'docs-workshop', number: 1, state: 'running'},
        {project: 'docs-workshop', number: 2, state: 'idle'},
      ],
      queue: [
        {project: 'compiler-lab', number: 2, task: 'Run fixture checks', reason: 'dependency', queuedAt: at(5)},
      ],
    },
  };
}
