// Dev only: replaces preview data with N synthetic jobs (?n=600), then opens the dashboard.
// Go back to the sample set with dashboard.html?reset=1.
(async function () {
  const n = +(new URLSearchParams(location.search).get('n') || 600);
  const base = await (await fetch('../../dev/sample-jobs.json')).json();
  const words = ['Northwind', 'Aster', 'Quill', 'Harbour', 'Lumen', 'Cobalt', 'Fjord', 'Orbit', 'Pine', 'Vector', 'Kite', 'Atlas', 'Moss', 'Relay', 'Signal', 'Tidal'];
  const statuses = ['new', 'new', 'new', 'new', 'saved', 'applied', 'screening', 'rejected', 'ghosted', 'skipped'];
  const jobs = [];
  for (let i = 0; i < n; i++) {
    const b = base[i % base.length];
    const id = String(4200000000 + i);
    const status = statuses[i % statuses.length];
    const day = new Date(Date.now() - (i % 60) * 86400000).toISOString();
    jobs.push({
      ...b,
      id: 'li:' + id,
      sourceId: id,
      url: `https://www.linkedin.com/jobs/view/${id}/`,
      company: `${words[i % words.length]} ${words[(i * 7) % words.length]}`,
      title: b.title + (i % 3 ? '' : ' II'),
      postedAt: day,
      applicants: (i * 13) % 400,
      status,
      appliedAt: ['applied', 'screening', 'rejected', 'ghosted'].includes(status) ? day : null,
      history: [],
      updatedAt: new Date().toISOString(),
    });
  }
  const t0 = performance.now();
  await JT.store.importData({ jobs }, { merge: false });
  document.getElementById('out').textContent = `Seeded ${n} jobs in ${Math.round(performance.now() - t0)} ms`;
  location.href = '../dashboard.html#roles';
})();
