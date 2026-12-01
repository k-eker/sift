// Fake LinkedIn in the newer layout (2025–26): hashed class names, role="button" cards keyed by
// componentkey="job-card-component-ref-<id>", detail column with data-testid="lazy-column",
// top card lines (company, title, "place · 2 weeks ago · 55 applicants", pills, buttons),
// "About the job" h2 followed by data-testid="expandable-text-box". Mirrors the structure LinkedIn
// served in late 2026; the jobs and companies are made up.
const JOBS = [
  { id: '4300000001', title: 'Technical Lead', company: 'Northgate Digital Ltd', loc: 'Manchester, England, United Kingdom', cardLoc: 'Manchester (Hybrid)',
    pay: '85K GBP/yr', meta: 'Manchester, England, United Kingdom · 2 weeks ago · 55 applicants', pills: ['85K GBP/yr', 'Hybrid', 'Full-time'], easy: true,
    desc: 'Technical Lead, C# and .NET. You will lead a team of engineers building .NET services on AWS with TypeScript and React front ends. Mentoring, stakeholder management and hands-on C# work. Hybrid, 2 days a week in Manchester.' },
  { id: '4300000002', title: 'Lead Engineer', company: 'Brightwave', loc: 'United Kingdom', cardLoc: 'United Kingdom (Remote)',
    pay: '120K GBP/yr', meta: 'United Kingdom · 17 minutes ago · 3 applicants', pills: ['120K GBP/yr', 'Remote', 'Full-time'], easy: false,
    desc: 'Lead Engineer, fully remote in the UK. TypeScript, Node.js, AWS, Three.js and WebGL for a real-time 3D product. Lead a small team.' },
  { id: '4300000003', title: 'Technical Lead', company: 'Northgate Digital Ltd', loc: 'Manchester, England, United Kingdom', cardLoc: 'Manchester (Hybrid)',
    pay: '', meta: 'Manchester, England, United Kingdom · Reposted 1 hour ago · 2 applicants', pills: ['Hybrid', 'Full-time'], easy: true, applied: false,
    desc: 'Technical Lead, C# and .NET. Same role, reposted. Salary £80,000 - £90,000. C#, .NET, AWS, TypeScript.' },
];
JOBS[0].cardState = 'Applied';

const p = (t) => `<p class="ekfjzp">${t}</p>`;
function card(j, selected) {
  return `<div data-display-contents="true"><div role="button" tabindex="0" componentkey="job-card-component-ref-${j.id}" class="ekfa1 ekfb2">
    <div componentkey="job-card-component-ref-${j.id}" class="ekfc3" style="display:flex;gap:12px">
      <figure class="ekfd4"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></figure>
      <div class="ekfe5" style="display:flex;flex-direction:column">
        <div class="ekff6"><div data-display-contents="true">${p(`${selected ? 'Selected, ' : ''}${j.title} (Verified job)`)}</div>${p(j.title)}</div>
        <div class="ekfg7">${p(j.company)}</div>
        ${p(j.cardLoc)}
        ${j.pay ? `<div>${p(`<span>${j.pay}</span>`)}</div>` : ''}
        <div class="ekfh8">${j.cardState ? p(j.cardState) : p('<span>Posted 2 weeks ago</span>')}${p('·')}${j.easy ? p('Easy Apply') : ''}</div>
      </div>
    </div></div></div>`;
}
function detail(j) {
  return `<div data-testid="lazy-column" data-component-type="LazyColumn" componentkey="a1b2c3d4-0000-4000-8000-000000000001" class="ekfkdm">
    <div class="ekftop"><div class="ekftop2"><div class="ekftop3">
      <div componentkey="auto-binding-x-${j.id}">${p(j.company)}</div>
      <div data-display-contents="true">${p(j.title)}</div>
      ${p(`<span>${j.meta.split(' · ')[0]}</span> · <span>${j.meta.split(' · ')[1]}</span> · <span>${j.meta.split(' · ')[2]}</span>`)}
      ${p('Promoted by hirer · Actively reviewing applicants')}
      <div class="ekfpills">${j.pills.map((x) => `<span class="pill">${p(x)}</span>`).join('')}</div>
      <div class="ekfbtns">${j.applied ? p('Applied 3 weeks ago · See application') : `<button id="apply" aria-label="${j.easy ? 'Easy Apply to this job' : 'Apply on company website'}"><span>${j.easy ? 'Easy Apply' : 'Apply'}</span></button>`}<button aria-label="Save the job"><span>Save</span></button></div>
    </div></div></div>
    <div class="ekfsec"><div componentkey="InitialStateHowYouFitSlot"><h2>Use AI to assess how you fit</h2>${p('Show match details')}</div>
      <div componentkey="JobDetailsPeopleWhoCanHelpSlot_${j.id}"><h2>People you can reach out to</h2>${p('Meet the hiring team')}</div>
      <div class="ekfabout"><h2>About the job</h2><div data-testid="expandable-text-box">${j.desc}</div></div>
      <div componentkey="JobDetails_AboutTheCompany_${j.id}"><h2>About the company</h2><div data-testid="expandable-text-box">${j.company} is a company. Two other roles: Senior DevOps, 4 weeks ago.</div></div>
    </div>
  </div>`;
}

const list = document.getElementById('list');
const det = document.getElementById('detail');
const current = () => new URLSearchParams(location.search).get('currentJobId') || JOBS[0].id;
function render() {
  const id = current();
  list.innerHTML = JOBS.map((j) => card(j, j.id === id)).join('');
  const j = JOBS.find((x) => x.id === id) || JOBS[0];
  det.innerHTML = detail(j);
  document.title = `${j.title} | ${j.company} | LinkedIn`;
  const btn = document.getElementById('apply');
  if (btn) btn.addEventListener('click', () => {
    window.__applyClicks = (window.__applyClicks || 0) + 1;
    if (!j.easy) return;
    const m = document.createElement('div');
    m.setAttribute('role', 'dialog');
    m.className = 'ekfmodal';
    m.innerHTML = `<h2>Apply to ${j.company}</h2><button aria-label="Submit application" id="submit">Submit application</button>`;
    document.body.append(m);
    m.querySelector('#submit').addEventListener('click', () => {
      m.innerHTML = `<h2>Application sent</h2><p>Your application was sent to ${j.company}!</p>`;
      j.applied = true;
      j.cardState = 'Applied';
    });
  });
}
list.addEventListener('click', (e) => {
  const c = e.target.closest('[role="button"][componentkey^="job-card-component-ref-"]');
  if (!c) return;
  const id = c.getAttribute('componentkey').replace('job-card-component-ref-', '');
  history.pushState({}, '', `/jobs/search-results/?currentJobId=${id}&keywords=lead`);
  render();
});
render();
