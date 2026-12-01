// Salary parsing (from LinkedIn pills or free text) and estimates when nothing is posted.
(function (g) {
  const JT = g.JT;
  const S = (JT.salary = {});

  const SYM = { '£': 'GBP', $: 'USD', '€': 'EUR' };
  // Rough conversion for ranking only (not shown as exact figures).
  S.TO_GBP = { GBP: 1, USD: 0.79, EUR: 0.85, CAD: 0.57, AUD: 0.52, CHF: 0.9 };
  S.ANNUAL = { year: 1, month: 12, week: 46, day: 220, hour: 1650 };

  const NUM = String.raw`(\d{1,3}(?:[,.]\d{3})+|\d+(?:\.\d+)?)\s*(k|K)?`;
  const AMOUNT = new RegExp(String.raw`([£$€])\s*` + NUM, 'g');

  const toNumber = (raw, k) => {
    let s = raw;
    if (/^\d{1,3}([,.]\d{3})+$/.test(s)) s = s.replace(/[,.]/g, '');
    let n = parseFloat(s);
    if (k) n *= 1000;
    return n;
  };

  const periodOf = (text) => {
    const t = text.toLowerCase();
    if (/\/\s*(day|d)\b|per day|a day|daily|day rate|p\/d\b|\bpd\b/.test(t)) return 'day';
    if (/\/\s*(hr|hour|h)\b|per hour|an hour|hourly|p\/h\b|\bph\b/.test(t)) return 'hour';
    if (/\/\s*mo(nth)?\b|per month|a month|monthly/.test(t)) return 'month';
    return null;
  };

  // LinkedIn's newer layout writes pay with a currency code: "85K GBP/yr", "100K-120K GBP/yr",
  // "GBP 550/day". Rewrite those to the symbol form the parser below understands.
  const CODE_SYM = { GBP: '£', USD: '$', EUR: '€' };
  const withSymbols = (t) => {
    const m = t.match(/\b(GBP|USD|EUR)\b/);
    if (!m || /[£$€]\s*\d/.test(t)) return t;
    const sym = CODE_SYM[m[1]];
    return t.replace(/\b(GBP|USD|EUR)\b\s*/g, '').replace(/(^|[^\d.,£$€])(\d[\d,.]*\s*[kK]?)/g, (all, pre, num) => `${pre}${sym}${num}`);
  };

  // Parse "£90K/yr - £110K/yr", "£550/day - £650/day", "£80-95k + bonus", "Up to £100,000", "85K GBP/yr".
  S.parse = (text) => {
    if (!text) return null;
    const orig = String(text).replace(/\u00a0/g, ' ');
    const t = withSymbols(orig);
    const out = [];
    let currency = null;
    let m;
    AMOUNT.lastIndex = 0;
    while ((m = AMOUNT.exec(t))) {
      currency = currency || SYM[m[1]];
      out.push({ n: toNumber(m[2], m[3]), k: !!m[3], end: AMOUNT.lastIndex });
    }
    if (!out.length) return null;
    // "£80-95k": the second number has no symbol.
    if (out.length === 1) {
      const rest = t.slice(out[0].end);
      const r = rest.match(new RegExp(String.raw`^\s*(?:-|–|—|to)\s*` + NUM));
      if (r) out.push({ n: toNumber(r[1], r[2]), k: !!r[2] });
    }
    if (out.length >= 2 && out[1].k && !out[0].k && out[0].n < 1000) out[0].n *= 1000;
    let nums = out.slice(0, 2).map((o) => o.n).filter((n) => n > 0);
    if (!nums.length) return null;
    let min = Math.min(...nums);
    let max = Math.max(...nums);
    let period = periodOf(t);
    if (!period) {
      // Guess from size: 25–150 → hourly, 150–2000 → daily, above → yearly.
      if (max < 150) period = 'hour';
      else if (max < 2000) period = 'day';
      else if (max < 15000) period = 'month';
      else period = 'year';
    }
    if (/\bup to\b/i.test(t) && nums.length === 1) min = null;
    if (/\bfrom\b/i.test(t) && nums.length === 1) max = null;
    return { min, max, currency: currency || 'GBP', period, text: JT.text.clean(orig).slice(0, 80) };
  };

  // Find a salary line inside a job description ("Salary: £90,000 – £105,000 + bonus").
  S.findInText = (text) => {
    if (!text) return null;
    const lines = String(text).split(/\n|(?<=[.!?])\s+/);
    const scored = [];
    for (const line of lines) {
      if (!/[£$€]\s*\d/.test(line)) continue;
      let w = 0;
      if (/salary|compensation|base|package|pay|per annum|p\.?a\.?|day rate|rate|ote/i.test(line)) w += 2;
      if (/\d\s*k\b|\d{2,3}[,.]\d{3}/i.test(line)) w += 1;
      if (/funding|raised|revenue|valuation|million|billion|\bm\b|\bbn\b|customers|users/i.test(line)) w -= 3;
      if (w > 0) scored.push({ line, w });
    }
    scored.sort((a, b) => b.w - a.w);
    for (const { line } of scored) {
      const p = S.parse(line);
      if (p && (p.max || p.min) >= 100) return p;
    }
    return null;
  };

  // Annualised range in GBP for ranking.
  S.annual = (sal) => {
    if (!sal) return null;
    const mult = S.ANNUAL[sal.period] || 1;
    const fx = S.TO_GBP[sal.currency] ?? 1;
    const min = sal.min != null ? sal.min * mult * fx : null;
    const max = sal.max != null ? sal.max * mult * fx : null;
    // Annual figures are always GBP; sourceCurrency is what the posting used.
    return { annualMin: min ?? max, annualMax: max ?? min, currency: 'GBP', sourceCurrency: sal.currency, estimated: false };
  };

  // Ballpark UK pay by level and where the role is (GBP/yr). Used only when nothing is posted.
  const EST = {
    head: { london: 135000, manchester: 115000, remote: 120000, other: 105000 },
    principal: { london: 125000, manchester: 105000, remote: 110000, other: 95000 },
    staff: { london: 120000, manchester: 100000, remote: 105000, other: 92000 },
    lead: { london: 105000, manchester: 88000, remote: 92000, other: 80000 },
    manager: { london: 105000, manchester: 88000, remote: 92000, other: 80000 },
    senior: { london: 85000, manchester: 72000, remote: 78000, other: 65000 },
    mid: { london: 62000, manchester: 52000, remote: 56000, other: 48000 },
    junior: { london: 42000, manchester: 35000, remote: 38000, other: 32000 },
  };

  S.estimate = (level, area) => {
    const row = EST[level] || EST.mid;
    const mid = row[area] || row.other;
    return { annualMin: Math.round(mid * 0.9), annualMax: Math.round(mid * 1.1), currency: 'GBP', estimated: true };
  };
})(globalThis);
