// node dev/score-test.js : scores the sample jobs with the sample profile (dev/sample-profile.json,
// a made-up full-stack developer in Leeds), then runs regression checks.
globalThis.structuredClone ??= (o) => JSON.parse(JSON.stringify(o));
for (const f of ['ns', 'text', 'profile', 'salary', 'places', 'score']) require(`../lib/${f}.js`);
const JT = globalThis.JT;
const rows = require('./sample-jobs.json');
const P = JT.mergeProfile(require('./sample-profile.json'));
const all = {};
for (const r of rows) all[r.id] = { ...r, companyKey: JT.text.companyKey(r.company) };
const out = rows.map((r) => ({ r, s: JT.score.compute(all[r.id], P, all) })).sort((a, b) => b.s.total - a.s.total);
for (const { r, s } of out) {
  const p = s.parts;
  console.log(`${String(s.total).padStart(3)} ${s.verdict.padEnd(7)} ${r.title} @ ${r.company}`);
  console.log(`      pay ${p.pay.score} (${p.pay.label}) | fit ${p.fit.score} (${p.fit.label}) | loc ${p.location.score} (${p.location.label}) | lvl ${p.level.score} (${p.level.label}) | odds ${p.odds.score} (${p.odds.label})`);
  console.log(`      matched: ${s.matched.join(', ')} | missing: ${s.missing.join(', ')}`);
  console.log(`      flags: ${s.flags.map((f) => `${f.level}:${f.text}`).join(' | ')}`);
  const d = s.dup;
  if (d.sameRole || d.similar.length || d.company.length) console.log(`      dup: same=${!!d.sameRole} similar=${d.similar.map((x) => x.title)} company=${d.company.map((x) => x.title)}`);
}
// salary parser spot checks
for (const t of ['£90K/yr - £110K/yr', '£550/day - £650/day', '£80-95k + bonus', 'Up to £100,000 per annum', '$160K/yr - $190K/yr', '£45,000 - £55,000 a year', '£40/hr', 'Salary: £85,000 – £100,000 + equity', '€70.000 - €85.000'])
  console.log(t, '→', JSON.stringify(JT.salary.parse(t)));
console.log(JT.salary.findInText('We raised £20m last year.\nSalary: £95,000 - £110,000 plus bonus. Hybrid.'));
console.log(JT.text.titleSimilarity('Senior Full Stack Engineer', 'Senior Full-Stack Engineer'), JT.text.titleSimilarity('Senior Full Stack Engineer', 'Senior Backend Engineer'), JT.text.titleSimilarity('Senior Software Engineer (Remote, UK)', 'Senior Software Engineer'));

// Regression checks.
const assert = require('assert');
const mk = (o) => ({ id: o.id || `t:${Math.random()}`, description: '', applicants: 50, postedAt: new Date().toISOString(), ...o, companyKey: JT.text.companyKey(o.company) });
// A London job at a top payer whose legal footer mentions "US-based candidates": the UK location must win.
const footer = 'Build developer tools with customers. TypeScript, Python, LLMs. '.repeat(3) + 'Qualified applicants will be considered in accordance with the California Fair Chance Act, for US-based candidates.';
const toppay = mk({ id: 'li:1', title: 'Applied AI Engineer', company: 'Jane Street', location: 'London, England, United Kingdom', workplace: 'hybrid', description: footer });
let s = JT.score.compute(toppay, P, { 'li:1': toppay });
assert(!s.flags.some((f) => /outside the uk|not from the uk/i.test(f.text)), 'UK location blocked by a US footer');
assert(s.total > 30, `top payer capped: ${s.total}`);
assert(s.pay.estimated && s.pay.annualMax > 150000, `top payer estimate too low: ${s.pay.annualMax}`);
// An explicit "must be based in the US" on a UK posting warns, doesn't block.
const strict = mk({ title: 'Engineer', company: 'X', location: 'United Kingdom', workplace: 'remote', description: 'Great job. You must be based in the US. '.repeat(3) });
s = JT.score.compute(strict, P, {});
assert(s.flags.some((f) => /based abroad/.test(f.text)) && !s.flags.some((f) => f.level === 'bad') && s.parts.location.score === 100, 'strong abroad phrase on a UK job');
// No UK location: the footer phrase still counts.
const us = mk({ title: 'Engineer', company: 'X', location: 'Remote', workplace: 'remote', description: 'Great job here for US-based candidates only working Pacific time. '.repeat(2) });
assert(JT.score.compute(us, P, {}).flags.some((f) => /not from the uk/i.test(f.text)), 'US remote not flagged');
// Pay in the title counts as posted.
const titled = mk({ title: 'AI Engineer (up to £130k)', company: 'Brightloop', location: 'London', workplace: 'hybrid' });
s = JT.score.compute(titled, P, {});
assert(!s.pay.estimated && s.pay.annualMax === 130000, 'title pay not read');
// With 3+ similar posted roles, the estimate comes from them, not the table.
const seen = { a: 120000, b: 100000, c: 110000 };
const seenJobs = Object.fromEntries(Object.entries(seen).map(([id, n]) => [id, mk({ id, title: 'AI Engineer', company: id, location: 'London', workplace: 'hybrid', salary: { min: n, max: n, currency: 'GBP', period: 'year' } })]));
const plain = mk({ id: 'z', title: 'AI Engineer', company: 'Somewhere', location: 'London', workplace: 'hybrid' });
s = JT.score.compute(plain, P, { ...seenJobs, z: plain });
assert(s.pay.basis === 'similar' && Math.abs((s.pay.annualMin + s.pay.annualMax) / 2 - 110000) < 1000, `learned estimate off: ${JSON.stringify(s.pay)}`);

// Distance from home (Leeds in the sample profile): the closer the office, the higher the location score.
const hyb = (location, description = '') => JT.score.compute(mk({ title: 'Senior Engineer', company: 'X', location, workplace: 'hybrid', description }), P, {});
const loc = (location, description) => hyb(location, description).parts.location;
assert(loc('Bradford, England, United Kingdom').score === 100, 'Bradford should be full marks');
assert(loc('Manchester, England, United Kingdom').score > loc('Birmingham, England, United Kingdom').score, 'Manchester should beat Birmingham');
assert(loc('Birmingham, England, United Kingdom').score > loc('London Area, United Kingdom').score, 'Birmingham should beat London');
assert(loc('London Area, United Kingdom', 'Hybrid, one day a week in the office. '.repeat(3)).score > loc('London Area, United Kingdom', 'Hybrid, 3 days a week in the office. '.repeat(3)).score, 'fewer office days should soften distance');
assert(/Hybrid · Manchester · 36 mi/.test(loc('Greater Manchester, England, United Kingdom').label), `label: ${loc('Greater Manchester, England, United Kingdom').label}`);
assert(/Leeds/.test(loc('United Kingdom', 'This is a hybrid role with 2 days a week in our Leeds office.').label), 'office town from the description');
assert(hyb('United Kingdom').flags.some((f) => /office location unclear/i.test(f.text)), 'unknown office should warn');
assert(hyb('London Area, United Kingdom').parts.pay.label && JT.score.compute(mk({ title: 'Engineer', company: 'X', location: 'Birmingham, Alabama, United States', workplace: 'hybrid' }), P, {}).flags.some((f) => /outside the uk/i.test(f.text)), 'US Birmingham is not the UK one');
const onsite = (location) => JT.score.compute(mk({ title: 'Senior Engineer', company: 'X', location, workplace: 'onsite' }), { ...P, locations: { ...P.locations, onsite: true } }, {});
assert(!onsite('Wakefield, England, United Kingdom').flags.some((f) => f.level === 'bad') && onsite('London, England, United Kingdom').total <= 30, 'on-site: Wakefield fine, London a deal-breaker');
const noHome = JT.score.compute(mk({ title: 'Senior Engineer', company: 'X', location: 'London Area, United Kingdom', workplace: 'hybrid' }), { ...P, locations: { ...P.locations, home: '' } }, {}).parts.location;
assert(noHome.score === 45 && /distance unknown/.test(noHome.label), `no home set: ${JSON.stringify(noHome)}`);
// Towns from the GeoNames part of the table work too, and nation names aren't towns.
assert(/Exeter · 2\d\d mi/.test(loc('Exeter, England, United Kingdom').label) && /Truro/.test(loc('Truro, England, United Kingdom').label), 'far towns');
assert(/Kirkcaldy/.test(loc('Kirkcaldy, Scotland, United Kingdom').label), 'GeoNames town');
assert(JT.places.find('Wales, United Kingdom') === null, '"Wales" is not a town');
// Pay areas by distance: a London borough is London, Leeds isn't.
assert(JT.score.compute(mk({ title: 'Senior Engineer', company: 'X', location: 'Croydon, England, United Kingdom', workplace: 'hybrid' }), P, {}).pay.annualMax
  > JT.score.compute(mk({ title: 'Senior Engineer', company: 'X', location: 'Leeds, England, United Kingdom', workplace: 'hybrid' }), P, {}).pay.annualMax, 'London pay area');

// A level scored 0 is a deal-breaker (junior in the sample profile, not in the defaults).
const junior = mk({ title: 'Junior Developer', company: 'X', location: 'Leeds, England, United Kingdom', workplace: 'hybrid', description: 'TypeScript and React. '.repeat(5) });
s = JT.score.compute(junior, P, {});
assert(s.total <= 30 && s.flags.some((f) => f.text === 'Junior level'), `junior not blocked: ${s.total}`);
const D = JT.mergeProfile(null);
s = JT.score.compute(junior, D, {});
assert(!s.flags.some((f) => f.text === 'Junior level'), 'default profile blocks juniors');
// A new install has no skills yet: fit is neutral and says what to do.
assert(s.parts.fit.score === 50 && /Settings/.test(s.parts.fit.label), `empty skills fit: ${JSON.stringify(s.parts.fit)}`);
assert(D.locations.home === '' && D.skills.length === 0, 'defaults should be blank');
console.log('regression checks passed');
