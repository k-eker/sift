// Fake LinkedIn SPA for e2e tests: list on the left, detail on the right, Easy Apply dialog.
const JOBS = [
  { id: '4200000001', title: 'Lead Software Engineer, Real-Time 3D', company: 'Parallax XR', loc: 'London, England, United Kingdom (Hybrid)', sal: '£110K/yr - £130K/yr', easy: true,
    primary: 'London, England, United Kingdom · 2 days ago · 18 applicants', pills: ['£110K/yr - £130K/yr', 'Hybrid', 'Full-time'],
    desc: 'About the job\nWe are hiring a Lead Software Engineer to own our real-time 3D product. You will lead a team of 4 engineers. Our stack is TypeScript, React, Three.js and WebGL on the front end and Node.js on AWS. Experience with Unity or C# is a big plus. Hybrid, 2 days a week in our London office. Annual bonus and share options.' },
  { id: '4200000002', title: 'Senior Full Stack Engineer', company: 'Tiller Finance', loc: 'United Kingdom (Remote)', sal: '£95K/yr - £115K/yr', easy: true, applied: '3 weeks ago',
    primary: 'United Kingdom · 3 weeks ago · Over 100 applicants', pills: ['£95K/yr - £115K/yr', 'Remote', 'Full-time'],
    desc: 'About the job\nSenior Full Stack Engineer, fully remote in the UK. TypeScript, React, Node.js, PostgreSQL, AWS, Terraform and Kubernetes. Fintech experience preferred. Plenty more text here to make it long enough.' },
  { id: '4200000003', title: 'Senior Full-Stack Engineer', company: 'Tiller Finance Ltd', loc: 'United Kingdom (Remote)', sal: '', easy: false,
    primary: 'United Kingdom · Reposted 1 hour ago · 4 applicants', pills: ['Remote', 'Full-time'],
    desc: 'About the job\nSenior Full Stack Engineer, fully remote in the UK. Salary: £95,000 - £115,000 plus bonus. TypeScript, React, Node.js, PostgreSQL, AWS, Terraform and Kubernetes.' },
  { id: '4200000004', title: 'Senior Frontend Engineer (Three.js)', company: 'Stackwise', loc: 'United States (Remote)', sal: '$160K/yr - $190K/yr', easy: true,
    primary: 'United States · 1 day ago · 120 applicants', pills: ['$160K/yr - $190K/yr', 'Remote', 'Full-time'],
    desc: 'About the job\nSenior Frontend Engineer, Three.js, React, TypeScript. Remote, must be based in the US and work Eastern time hours. Lots of interesting 3D work.' },
];
JOBS[1].footer = 'Applied';

const list = document.getElementById('list');
const detail = document.getElementById('detail');

function renderList() {
  list.innerHTML = JOBS.map((j) => `
    <li class="jobs-search-results__list-item scaffold-layout__list-item" data-occludable-job-id="${j.id}">
      <div class="job-card-container job-card-container--clickable" data-job-id="${j.id}">
        <div class="artdeco-entity-lockup">
          <div class="artdeco-entity-lockup__content">
            <div class="artdeco-entity-lockup__title"><a class="job-card-list__title--link" href="/jobs/view/${j.id}/" aria-label="${j.title} with verification"><span aria-hidden="true"><strong>${j.title}</strong></span><span class="visually-hidden">${j.title} with verification</span></a></div>
            <div class="artdeco-entity-lockup__subtitle"><span>${j.company}</span></div>
            <div class="artdeco-entity-lockup__caption"><ul class="job-card-container__metadata-wrapper"><li>${j.loc}</li></ul></div>
            ${j.sal ? `<div class="artdeco-entity-lockup__metadata"><span>${j.sal}</span></div>` : ''}
          </div>
        </div>
        <ul class="job-card-container__footer-wrapper">
          ${j.footer ? `<li class="job-card-container__footer-job-state">${j.footer}</li>` : ''}
          <li>Promoted</li>${j.easy ? '<li><span>Easy Apply</span></li>' : ''}
        </ul>
      </div>
    </li>`).join('');
}

function renderDetail(id) {
  const j = JOBS.find((x) => x.id === id) || JOBS[0];
  detail.innerHTML = `
    <div class="job-details-jobs-unified-top-card__container--two-pane">
      <div class="job-details-jobs-unified-top-card__company-name"><a href="/company/${j.company.toLowerCase().replace(/\W+/g, '-')}/life/">${j.company}</a></div>
      <h1 class="t-24 t-bold inline job-details-jobs-unified-top-card__job-title"><a href="/jobs/view/${j.id}/">${j.title}</a></h1>
      <div class="job-details-jobs-unified-top-card__primary-description-container"><span>${j.primary}</span></div>
      <div class="job-details-preferences-and-skills">${j.pills.map((p) => `<span>${p}</span>`).join('')}</div>
      ${j.applied ? `<div class="artdeco-inline-feedback artdeco-inline-feedback--success"><span class="artdeco-inline-feedback__message">Applied ${j.applied} <a href="#">See application</a></span></div>` : `
      <div class="mt5"><div class="display-flex"><div class="jobs-s-apply jobs-s-apply--fadein inline-flex mr2">
        <div class="jobs-apply-button--top-card"><button class="jobs-apply-button artdeco-button" aria-label="${j.easy ? 'Easy Apply to' : 'Apply to'} ${j.title} at ${j.company}" id="apply"><span class="artdeco-button__text">${j.easy ? 'Easy Apply' : 'Apply'}</span></button></div>
      </div></div></div>`}
    </div>
    <article class="jobs-description__container jobs-description"><div class="jobs-box__html-content jobs-description-content__text" id="job-details"><h2>About the job</h2><p>${j.desc.replace(/^About the job\n/, '')}</p></div></article>`;
  const btn = document.getElementById('apply');
  if (btn) btn.addEventListener('click', () => {
    window.__applyClicks = (window.__applyClicks || 0) + 1;
    if (!j.easy) return;
    const m = document.createElement('div');
    m.className = 'artdeco-modal jobs-easy-apply-modal';
    m.setAttribute('role', 'dialog');
    m.innerHTML = `<h2>Apply to ${j.company}</h2><button aria-label="Submit application" id="submit">Submit application</button>`;
    document.body.append(m);
    m.querySelector('#submit').addEventListener('click', () => {
      m.innerHTML = `<h2 id="post-apply-modal">Application sent</h2><p>Your application was sent to ${j.company}!</p>`;
      j.applied = 'now';
    });
  });
}

list.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-occludable-job-id]');
  if (!li) return;
  e.preventDefault();
  const id = li.dataset.occludableJobId;
  history.pushState({}, '', `/jobs/search/?currentJobId=${id}&keywords=lead%20engineer`);
  document.querySelectorAll('li.active').forEach((x) => x.classList.remove('active'));
  li.classList.add('active');
  renderDetail(id);
});

renderList();
renderDetail(new URLSearchParams(location.search).get('currentJobId') || JOBS[0].id);
window.__fixture = { JOBS, renderDetail };
