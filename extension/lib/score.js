// Scoring: pay, fit, location, level, odds → 0..100 plus flags, gaps and duplicate info.
(function (g) {
  const JT = g.JT;
  const T = JT.text;
  const S = JT.salary;
  const SC = (JT.score = {});

  const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
  const lerp = (x, x0, x1, y0, y1) => (x <= x0 ? y0 : x >= x1 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));

  const UK = /united kingdom|\bengland\b|scotland|wales|northern ireland|\buk\b|\bgb\b|great britain|london|manchester|birmingham|leeds|bristol|edinburgh|glasgow|cambridge|oxford|cardiff|belfast|liverpool|newcastle|sheffield|nottingham|brighton|reading|guildford/i;
  const WIDE = /\bemea\b|europe|\beu\b|worldwide|anywhere|global/i;
  // Description phrases saying the job can't be done from the UK. Strong ones are explicit; weak ones
  // also turn up in legal footers of UK postings ("California Fair Chance Act, for US-based candidates").
  const ABROAD_STRONG = /(must|need to|required to|should) (be )?(be )?(based|located|reside|live) in (the )?(us|usa|united states|u\.s\.|canada|north america|americas|eu |european union|germany|netherlands|spain|france|india|australia)|\b(us|usa|u\.s\.)[- ]only\b/i;
  const ABROAD_WEAK = /\bus[- ]based\b|eastern time|\best hours\b|pacific time|\bpst\b|\bus time ?zones?\b|authori[sz]ed to work in the (us|united states)|\bus work authori[sz]ation\b/i;
  const NON_UK_LOC = /united states|\busa\b|\bus\b|canada|india|germany|france|spain|netherlands|poland|portugal|ireland|australia|singapore|new york|san francisco|california|texas|toronto|berlin|amsterdam|dublin|lisbon|madrid|paris|bengaluru|bangalore/i;
  const AGENCY = /recruit|staffing|resourcing|talent (acquisition|partners|solutions|group)|\bsearch\b|executive search|\bhays\b|harnham|robert half|michael page|\breed\b|hunter|people source|it jobs|tech jobs|careers? (group|ltd)|consultancy group|\bsthree\b|computer futures|real staffing|nigel frank|jefferson frank|oliver bernard|la fosse|understanding recruitment|burns sheehan|opus/i;

  SC.levelOf = (title) => {
    const t = String(title || '').toLowerCase();
    if (/\b(head of|director|vp|vice president|cto|chief)\b/.test(t)) return 'head';
    if (/\bprincipal\b/.test(t)) return 'principal';
    if (/\bstaff\b/.test(t)) return 'staff';
    if (/\b(intern|internship|graduate|junior|jr|entry|apprentice|trainee|placement)\b/.test(t)) return 'junior';
    if (/\b(lead|leader)\b/.test(t)) return 'lead';
    if (/\b(engineering|software|development|delivery) manager\b|\bmanager\b/.test(t)) return 'manager';
    if (/\b(senior|sr)\b/.test(t)) return 'senior';
    if (/\b(mid|intermediate|ii)\b/.test(t)) return 'mid';
    return 'mid';
  };
  const LEVEL_LABEL = { head: 'Head / Director', principal: 'Principal', staff: 'Staff', lead: 'Lead', manager: 'Manager', senior: 'Senior', mid: 'Mid / unstated', junior: 'Junior' };

  SC.workplaceOf = (job) => {
    if (job.workplace) return job.workplace;
    const t = `${job.title} ${job.location} ${job.description || ''}`.toLowerCase();
    if (/\b(fully remote|remote[- ]first|100% remote|work from home|wfh)\b/.test(t) || /\bremote\b/.test(`${job.title} ${job.location}`.toLowerCase())) return 'remote';
    if (/\bhybrid\b/.test(t)) return 'hybrid';
    if (/\b(on[- ]site|onsite|office[- ]based|in the office (5|five) days)\b/.test(t)) return 'onsite';
    return null;
  };

  // Office days from "2 days a week in our London office", "3 days in the office", "in office twice a week".
  SC.officeDays = (text) => {
    const t = String(text || '').toLowerCase();
    const words = { one: 1, two: 2, three: 3, four: 4, five: 5, once: 1, twice: 2 };
    let m = t.match(/\b([1-5]|one|two|three|four|five)\s*(?:-|to)?\s*(?:[1-5]\s*)?days?\s*(?:a|per|each|every)?\s*(?:week)?\s*(?:in|at|from)\s*(?:the|our)?\s*(?:[a-z]+\s)?(?:office|studio|hq|site)/);
    if (m) return words[m[1]] || +m[1];
    m = t.match(/(?:office|studio|on[- ]site|onsite|in[- ]person)\s*(?:for\s*)?(?:at least\s*)?([1-5]|one|two|three|four|five)\s*days?/);
    if (m) return words[m[1]] || +m[1];
    m = t.match(/\b(once|twice)\s*(?:a|per)\s*week\b/);
    if (m) return words[m[1]];
    return null;
  };

  // Office place: the posting's location, else a town named in the description ("office in Leeds").
  const placeOf = (job) => JT.places.find(job.location) || JT.places.findInText(job.description);
  // London and Manchester have their own rows in the pay table; everywhere else is "other".
  // Offices within 12 miles of central London or 5 of central Manchester count as those cities.
  const LONDON = { lat: 51.507, lon: -0.128 };
  const MANCHESTER = { lat: 53.481, lon: -2.243 };
  const areaOf = (job) => {
    const p = placeOf(job);
    if (!p) return null;
    return JT.places.miles(p, LONDON) <= 12 ? 'london' : JT.places.miles(p, MANCHESTER) <= 5 ? 'manchester' : null;
  };

  // Distance score: 100 up to `nearMiles`, then falls away (about 88 at 27 mi, 73 at 50, 41 at 150).
  // Office days scale how much the distance hurts: once a week counts half, every day counts 1.4x.
  const DAYS_FACTOR = { 1: 0.5, 2: 0.75, 3: 1, 4: 1.2, 5: 1.4 };
  SC.distanceScore = (miles, days, L) => {
    const near = L.nearMiles ?? 15;
    const base = miles <= near ? 100 : 100 / (1 + (miles - near) / (L.halfMiles ?? 90));
    const f = DAYS_FACTOR[days] ?? 0.85;
    return clamp(100 - (100 - base) * f);
  };

  const estAreaOf = (workplace, area) => (workplace === 'remote' ? 'remote' : area === 'london' || area === 'manchester' ? area : 'other');

  // Kind of role, for comparing pay between postings: AI/ML, games/3D or general software.
  const FAMILIES = [
    ['ai', /\b(ai|a\.i|ml|machine learning|artificial intelligence|llms?|gen ?ai|applied scientist|research engineer|data scien\w*)\b/i],
    ['games', /\b(unity|unreal|games?|gameplay|roblox|xr|vr|3d|graphics)\b/i],
  ];
  SC.familyOf = (title) => (FAMILIES.find(([, re]) => re.test(title || '')) || ['software'])[0];

  // Pay written into the title: "AI Engineer (up to £130k)".
  const titleSalary = (title) => {
    if (!/[£$€]\s*\d|\d\s*[kK]?\s*(GBP|USD|EUR)\b/.test(title || '')) return null;
    const s = S.parse(title);
    return s && (s.max || s.min) >= 20 ? s : null;
  };
  SC.postedSalary = (job) => job.salary || titleSalary(job.title);

  // Employer known to pay well above the UK market (profile.payTiers), matched on the company name.
  const tierOf = (job, profile) => {
    const key = job.companyKey || T.companyKey(job.company);
    if (!key) return null;
    return (profile.payTiers || []).find((t) => (t.companies || []).some((c) => T.companyKey(c) === key)) || null;
  };

  // Median posted pay of similar roles you have seen (same kind of role, same level), moved to this
  // job's area with the estimate table's ratios. Yearly GBP postings only; needs at least 3.
  function learnedPay(job, level, estArea, allJobs, profile) {
    if (!allJobs) return null;
    const fam = SC.familyOf(job.title);
    const here = S.estimate(level, estArea).annualMax;
    const vals = [];
    for (const o of Object.values(allJobs)) {
      if (!o || o.id === job.id) continue;
      const sal = SC.postedSalary(o);
      if (!sal || sal.currency !== 'GBP' || sal.period === 'day' || sal.period === 'hour') continue;
      if (SC.levelOf(o.title) !== level || SC.familyOf(o.title) !== fam) continue;
      const a = S.annual(sal);
      if (!a || !a.annualMax) continue;
      const there = S.estimate(level, estAreaOf(SC.workplaceOf(o), areaOf(o))).annualMax;
      vals.push(((a.annualMin + a.annualMax) / 2) * (here / there));
    }
    if (vals.length < 3) return null;
    vals.sort((a, b) => a - b);
    const h = vals.length >> 1;
    return { mid: vals.length % 2 ? vals[h] : (vals[h - 1] + vals[h]) / 2, n: vals.length };
  }

  function payPart(job, profile, level, workplace, area, flags, allJobs) {
    const posted = SC.postedSalary(job);
    let pay = posted ? S.annual(posted) : null;
    let label;
    if (pay && pay.annualMax) {
      label = `${T.moneyRange(posted.min, posted.max, posted.currency, posted.period)} posted`;
      if (posted.currency !== 'GBP') flags.push({ level: 'warn', text: `Pay in ${posted.currency}` });
      if (posted.period === 'day' || posted.period === 'hour') flags.push({ level: 'warn', text: 'Day rate, no holiday pay or pension' });
    } else {
      // No salary: similar postings you have seen, else the UK table; then the employer's pay tier.
      const estArea = estAreaOf(workplace, area);
      const tier = tierOf(job, profile);
      const learned = learnedPay(job, level, estArea, allJobs, profile);
      // Top payers rarely put a level in the title; an unstated level there is senior at least.
      const tableLevel = tier && level === 'mid' ? 'senior' : level;
      const table = S.estimate(tableLevel, estArea);
      let mid = learned ? learned.mid : (table.annualMin + table.annualMax) / 2;
      if (tier) mid *= tier.mult || 1;
      pay = {
        annualMin: Math.round(mid * 0.9),
        annualMax: Math.round(mid * 1.1),
        currency: 'GBP',
        estimated: true,
        basis: learned ? 'similar' : 'table',
        similar: learned ? learned.n : 0,
        tier: tier ? tier.name : null,
      };
      label = tier ? `~${T.money(mid)} est. · ${tier.name.toLowerCase()}` : learned ? `~${T.money(mid)} est. (${learned.n} similar)` : `~${T.money(mid)} estimated`;
      flags.push({ level: 'warn', text: 'No salary posted' });
      if (tier) flags.push({ level: 'good', text: tier.name });
    }
    const { floor, target } = profile.salary;
    const v = (pay.annualMin + 2 * pay.annualMax) / 3; // lean towards the top of the band
    let score;
    if (v < floor) score = lerp(v, floor * 0.85, floor, 0, 50);
    else if (v < target) score = lerp(v, floor, target, 50, 85);
    else score = lerp(v, target, target * 1.2, 85, 100);
    if (pay.estimated) score = Math.min(score, 70); // unknown pay never ranks as top pay
    if (!pay.estimated) {
      if (pay.annualMax < floor) flags.push({ level: 'bad', text: `Pay below your ${T.money(floor)} floor` });
      else if (pay.annualMin >= target) flags.push({ level: 'good', text: `Pay at or above ${T.money(target)}` });
    }
    return { part: { score: Math.round(score), label }, pay };
  }

  function fitPart(job, profile, flags) {
    const desc = job.description || '';
    const text = `${job.title}\n${desc}`;
    const matched = [];
    let have = 0;
    for (const s of profile.skills || []) {
      if (T.hasAny(text, s.terms)) {
        matched.push(s.name);
        have += s.weight;
      }
    }
    const missing = [];
    for (const gap of profile.gaps || []) if (T.hasAny(text, gap.terms)) missing.push(gap.name);
    const titleHit = (profile.titleBoost || []).some((t) => T.hasTerm(job.title || '', t));
    let score;
    let label;
    if (!profile.skills.length) {
      score = 50;
      label = 'Add your skills in Settings';
    } else if (desc.length < 60) {
      score = titleHit ? 60 : 40;
      label = 'Title only, open the job to check';
    } else {
      score = (100 * have) / (have + 2 * missing.length + 4) + (titleHit ? 10 : 0);
      label = `${matched.length} skills matched${missing.length ? ` · ${missing.length} gap${missing.length > 1 ? 's' : ''}` : ''}`;
    }
    return { part: { score: Math.round(clamp(score)), label }, matched, missing };
  }

  function locationPart(job, profile, workplace, flags) {
    const L = profile.locations;
    const loc = job.location || '';
    const text = `${loc}\n${job.description || ''}`;
    // A UK location on the posting wins over the description: at most a warning for an explicit
    // "must be based in the US", nothing for footers and time zones.
    // "Birmingham, Alabama, United States" names a UK city but isn't the UK.
    const ukLoc = !/united states|\busa\b|canada|australia/i.test(loc) && (UK.test(loc) || !!JT.places.find(loc));
    const ukish = ukLoc || WIDE.test(loc);
    const abroadOnly = !ukLoc && (ABROAD_STRONG.test(text) || ABROAD_WEAK.test(text) || (!ukish && NON_UK_LOC.test(loc)));
    if (ukLoc && ABROAD_STRONG.test(job.description || '')) flags.push({ level: 'warn', text: 'Description says based abroad, check' });
    const days = SC.officeDays(job.description);
    const dayTxt = days ? ` · ${days} day${days > 1 ? 's' : ''}` : '';
    // How far the office is from home, when both are known.
    const home = JT.places.lookup(L.home);
    const place = placeOf(job);
    const miles = home && place ? Math.round(JT.places.miles(home, place)) : null;
    const where = place ? `${place.name} · ${miles != null ? `${place.approx ? '~' : ''}${miles} mi` : 'distance unknown'}` : loc.split(',')[0] || 'office not stated';
    let score = 30;
    let label = loc || 'Location not stated';
    let block = false;

    if (abroadOnly) {
      score = 5;
      block = true;
      flags.push({ level: 'bad', text: workplace === 'remote' ? 'Remote, but not from the UK' : 'Outside the UK' });
      label = workplace === 'remote' ? `Remote · ${loc}` : loc;
    } else if (workplace === 'remote') {
      score = L.remote ? 100 : 40;
      label = 'Remote · UK';
      if (L.remote) flags.push({ level: 'good', text: 'Remote' });
      if (days) {
        score = miles != null ? Math.min(score, SC.distanceScore(miles, Math.min(days, 2), L)) : score - days * 8;
        label = `Remote · ${days} office day${days > 1 ? 's' : ''}${place ? ` · ${where}` : ''}`;
      }
    } else if (workplace === 'hybrid') {
      label = `Hybrid · ${where}${dayTxt}`;
      if (miles != null) {
        score = SC.distanceScore(miles, days, L);
        if (miles <= (L.nearMiles ?? 15)) flags.push({ level: 'good', text: 'Office close to home' });
      } else {
        score = 45;
        flags.push({ level: 'warn', text: 'Office location unclear, check' });
      }
      if (miles != null && miles > (L.farMiles ?? 100)) flags.push({ level: 'warn', text: `Office ${miles} mi from home` });
      if (days && days > L.maxOfficeDays) flags.push({ level: 'warn', text: `${days} days a week in the office` });
    } else if (workplace === 'onsite') {
      label = `On-site · ${where}`;
      const tooFar = miles == null || miles > (L.onsiteMaxMiles ?? 35);
      score = miles != null ? SC.distanceScore(miles, 5, L) : 10;
      if (!L.onsite) {
        score *= 0.4;
        flags.push({ level: 'bad', text: 'On-site only' });
      }
      if (tooFar) {
        block = true;
        flags.push({ level: 'bad', text: miles == null ? 'On-site, office unclear' : `On-site ${miles} mi from home` });
      }
    } else {
      score = miles != null ? SC.distanceScore(miles, 3, L) - 10 : 30;
      label = `${where} · workplace not stated`;
    }
    return { part: { score: Math.round(clamp(score)), label }, block, miles };
  }

  // A level scored 0 in Settings is a deal-breaker.
  function levelPart(job, profile, level, flags) {
    const score = profile.levels[level] ?? 45;
    const block = score === 0;
    if (block) flags.push({ level: 'bad', text: `${LEVEL_LABEL[level]} level` });
    return { score, label: LEVEL_LABEL[level], block };
  }

  function oddsPart(job, flags) {
    const n = job.applicants;
    const age = T.daysSince(job.postedAt);
    const a = n == null ? 60 : n <= 25 ? 100 : n <= 50 ? 85 : n <= 100 ? 70 : n <= 200 ? 50 : 30;
    const f = age == null ? 60 : age <= 2 ? 100 : age <= 7 ? 85 : age <= 14 ? 65 : age <= 30 ? 45 : 25;
    let score = (a + f) / 2;
    if (job.reposted) {
      score -= 10;
      flags.push({ level: 'warn', text: 'Reposted' });
    }
    if (n != null && n > 200) flags.push({ level: 'warn', text: `${n}+ applicants` });
    if (age != null && age > 30) flags.push({ level: 'warn', text: 'Posted over a month ago' });
    if (n != null && n <= 25 && age != null && age <= 3) flags.push({ level: 'good', text: 'Early, few applicants' });
    const bits = [];
    if (n != null) bits.push(`${n} applicant${n === 1 ? '' : 's'}`);
    if (job.postedAt) bits.push(T.ago(job.postedAt));
    return { score: Math.round(clamp(score)), label: bits.join(' · ') || 'No data' };
  }

  // Duplicate / prior-application info against every other tracked job.
  SC.dupInfo = (job, allJobs) => {
    const sameRole = JT.isApplied(job) ? { id: job.id, status: job.status, appliedAt: job.appliedAt } : null;
    const similar = [];
    const company = [];
    if (job.companyKey && allJobs) {
      for (const o of Object.values(allJobs)) {
        if (!o || o.id === job.id || o.companyKey !== job.companyKey || !JT.isApplied(o)) continue;
        const row = { id: o.id, title: o.title, status: o.status, appliedAt: o.appliedAt, url: o.url };
        if (T.titleSimilarity(o.title, job.title) >= 0.75) similar.push(row);
        else company.push(row);
      }
    }
    const byDate = (a, b) => String(b.appliedAt).localeCompare(String(a.appliedAt));
    return { sameRole, similar: similar.sort(byDate), company: company.sort(byDate) };
  };

  SC.compute = (job, profile, allJobs) => {
    profile = profile || JT.defaultProfile;
    const flags = [];
    const level = SC.levelOf(job.title);
    const workplace = SC.workplaceOf(job);
    const area = areaOf(job);
    const desc = `${job.title}\n${job.description || ''}`;

    const pay = payPart(job, profile, level, workplace, area, flags, allJobs);
    const fit = fitPart(job, profile, flags);
    const loc = locationPart(job, profile, workplace, flags);
    const lvl = levelPart(job, profile, level, flags);
    const odds = oddsPart(job, flags);

    let block = loc.block || lvl.block;
    for (const f of profile.flags) {
      if (T.hasAny(desc, f.terms)) {
        flags.push({ level: f.level, text: f.text });
        if (f.block) block = true;
      }
    }
    // Small penalties: contracts lack the security of a permanent hire, and agency ads often repeat a direct listing.
    let penalty = 0;
    if (job.employmentType === 'contract' || /\bcontract\b|\binside ir35\b|\boutside ir35\b/i.test(`${job.title} ${job.description || ''}`)) {
      flags.push({ level: 'warn', text: 'Contract role' });
      penalty += 5;
    }
    if (AGENCY.test(job.company || '') || /\bour client\b|\bmy client\b|on behalf of (a|our) client/i.test(job.description || '')) {
      flags.push({ level: 'warn', text: 'Agency listing, may duplicate a direct role' });
      penalty += 5;
    }

    const w = profile.weights;
    const wsum = w.pay + w.fit + w.location + w.level + w.odds || 1;
    const parts = {
      pay: { ...pay.part, weight: Math.round((100 * w.pay) / wsum) },
      fit: { ...fit.part, weight: Math.round((100 * w.fit) / wsum) },
      location: { ...loc.part, weight: Math.round((100 * w.location) / wsum) },
      level: { score: lvl.score, label: lvl.label, weight: Math.round((100 * w.level) / wsum) },
      odds: { ...odds, weight: Math.round((100 * w.odds) / wsum) },
    };
    let total =
      (parts.pay.score * w.pay + parts.fit.score * w.fit + parts.location.score * w.location + parts.level.score * w.level + parts.odds.score * w.odds) / wsum;
    total -= penalty;
    if (block) total = Math.min(total, 30);
    total = Math.round(clamp(total));

    // De-duplicate flags by text, bad first.
    const order = { bad: 0, warn: 1, good: 2 };
    const seen = new Set();
    const uniq = flags.filter((f) => (seen.has(f.text) ? false : seen.add(f.text))).sort((a, b) => order[a.level] - order[b.level]);

    return {
      total,
      verdict: total >= 75 ? 'strong' : total >= 55 ? 'good' : total >= 35 ? 'stretch' : 'skip',
      parts,
      level,
      workplace,
      pay: pay.pay,
      miles: loc.miles,
      matched: fit.matched,
      missing: fit.missing,
      flags: uniq,
      dup: SC.dupInfo(job, allJobs),
      computedAt: JT.now(),
    };
  };
})(globalThis);
