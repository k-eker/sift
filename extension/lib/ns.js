// Shared namespace. Loaded first everywhere (content scripts, popup, dashboard, worker).
(function (g) {
  const JT = g.JT || (g.JT = {});
  JT.version = '0.1.0';

  JT.STATUS = [
    { id: 'new', label: 'New', group: 'open' },
    { id: 'saved', label: 'Saved', group: 'open' },
    { id: 'applied', label: 'Applied', group: 'active' },
    { id: 'screening', label: 'Screening', group: 'active' },
    { id: 'interview', label: 'Interview', group: 'active' },
    { id: 'offer', label: 'Offer', group: 'active' },
    { id: 'rejected', label: 'Rejected', group: 'closed' },
    { id: 'ghosted', label: 'No reply', group: 'closed' },
    { id: 'withdrawn', label: 'Withdrawn', group: 'closed' },
    { id: 'skipped', label: 'Not for me', group: 'closed' },
  ];
  JT.statusById = Object.fromEntries(JT.STATUS.map((s) => [s.id, s]));

  // Every status that means "you have sent an application" (used for double-apply checks).
  JT.APPLIED_STATES = new Set(['applied', 'screening', 'interview', 'offer', 'rejected', 'ghosted', 'withdrawn']);
  JT.isApplied = (job) => !!job && (JT.APPLIED_STATES.has(job.status) || !!job.appliedAt);

  JT.DAY = 86400000;
  JT.now = () => new Date().toISOString();
})(globalThis);
