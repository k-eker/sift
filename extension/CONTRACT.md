# Extension contract (data + UI boundary)

Manifest V3 Chrome extension. No build step, no bundler, no npm runtime deps.
Every script is a classic script that hangs its API off one global namespace `JT`
(`globalThis.JT`). The same files load in content scripts (via manifest order),
in the popup and in the dashboard (via `<script>` tags in this order):

```
lib/ns.js  lib/text.js  lib/profile.js  lib/salary.js  lib/score.js  lib/store.js
```

Ownership: `lib/`, `content/`, `background.js`, `manifest.json` = core (data, scraping,
scoring). `ui/` = design (overlay on LinkedIn, popup, dashboard, tokens, icons).

## Job record  (`chrome.storage.local`, one key per job: `job:<id>` → Job)

```js
{
  id: "li:4012345678",              // `${source}:${sourceId}`
  source: "linkedin",               // "linkedin" | "manual" | "greenhouse" | "lever" | ...
  sourceId: "4012345678",
  url: "https://www.linkedin.com/jobs/view/4012345678/",
  title: "Lead Software Engineer",
  company: "Northwind Labs",
  companyKey: "northwind labs",     // normalised, used for company-level dedupe
  companyLogo: "https://..." | null,
  location: "London, England, United Kingdom",
  workplace: "remote" | "hybrid" | "onsite" | null,
  employmentType: "full-time" | "contract" | "part-time" | "temporary" | null,
  salary: { min: 90000, max: 110000, currency: "GBP", period: "year" | "day" | "hour" | "month",
            text: "£90K/yr - £110K/yr" } | null,     // only what the posting says
  postedAt: "2026-11-20T00:00:00.000Z" | null,
  applicants: 43 | null,
  easyApply: true | false | null,
  reposted: false,
  description: "plain text, may be long" | "",
  status: "new" | "saved" | "applied" | "screening" | "interview" | "offer"
        | "rejected" | "ghosted" | "withdrawn" | "skipped",
  appliedAt: ISO | null,
  appliedVia: "easy-apply" | "external" | "manual" | "import" | null,
  firstSeenAt: ISO, lastSeenAt: ISO, updatedAt: ISO,
  history: [{ at: ISO, status: "applied", note: "" }],
  notes: "",
  followUpAt: ISO | null,           // next nudge (set to appliedAt + 7d on apply)
  score: Score,                     // always present after store.upsert
  detail: true | undefined,         // the full posting was read (not just a list card)
  externalClickAt: ISO | null       // clicked LinkedIn's external Apply; cleared once answered
}
```

## Score  (computed by `JT.score.compute(job, profile, allJobs)`)

```js
{
  total: 0..100,                    // integer, weighted sum of parts
  verdict: "strong" | "good" | "stretch" | "skip",   // >=75, >=55, >=35, <35
  parts: {                          // each part: score 0..100, short label, weight (sums to 100)
    pay:      { score, weight, label: "£90–110k posted" | "~£85k estimated" | "~£105k est. (6 similar)" | "~£233k est. · top payer" },
    fit:      { score, weight, label: "8 of 10 skills" },
    location: { score, weight, label: "Hybrid · London" },
    level:    { score, weight, label: "Lead" },
    odds:     { score, weight, label: "43 applicants · 4d ago" }
  },
  pay: { annualMin, annualMax, currency: "GBP", sourceCurrency, estimated: bool,
         basis?: "similar" | "table", similar?: n, tier?: "Top payer" | "Pays above market" },  // last three only when estimated
                                    // annualised (day rate × 220), always converted to GBP
  level: "lead" | "senior" | ...,   workplace: "remote" | "hybrid" | "onsite" | null,
  matched: ["C#", "Unity", "TypeScript"],      // profile skills found in the posting
  missing: ["Kubernetes", "Go"],               // tech the posting asks for that the profile lacks
  flags: [{ level: "bad" | "warn" | "good", text: "On-site only" }],
  dup: { sameRole: { id, status, appliedAt } | null,           // this job itself is already applied to
         similar:  [{ id, title, status, appliedAt }],         // same company, near-identical title
         company:  [{ id, title, status, appliedAt }] },       // other applications at same company
  computedAt: ISO
}
```

## Store API  (`JT.store`, all async)

```js
getAll()                 → { [id]: Job }
list({ sort = "score" | "recent" | "applied", status?: string[] }) → Job[]
get(id)                  → Job | null
upsert(partial)          → Job   // merges by id, recomputes score, keeps history/notes/status
setStatus(id, status, note?) → Job   // appends history, sets appliedAt on first "applied"
update(id, patch)        → Job   // notes, followUpAt, salary override, etc.
remove(id)
getProfile() / saveProfile(profile)   // rescoring all jobs on save
getExperience() → { savedAt, entries: [{ title, company, dates, city, description }] } | null
saveExperience(entries) → same    // Easy Apply experience preset (key "experience"), in export/import too
stats()                  → { total, applied, recentApplied (90 days), thisWeek,
                             responseRate (over the last 90 days), followUpsDue, byStatus: {status: n},
                             perWeek: [{ weekStart: ISO, applied: n }] (last 8 weeks) }
exportData() → object  /  importData(object, { merge: true })
onChange(callback)       // fires when jobs or profile change anywhere (other tabs too)
```

`JT.STATUS` = ordered list of `{ id, label, group: "open" | "active" | "closed" }`.

Outside the extension (plain browser preview), the store falls back to `localStorage`
and seeds itself from `dev/sample-jobs.json`, so `ui/dashboard.html` can be previewed with
`python3 -m http.server` from the `extension/` folder (`?reset=1` reseeds).

## Overlay hooks the content script calls  (`JT.ui`, implemented in `ui/overlay.js`)

The content script finds LinkedIn elements and calls these; UI renders inside its own
Shadow DOM so LinkedIn CSS never leaks in. Styles load from `ui/overlay.css`
(web-accessible) via `<link>` inside the shadow root.

```js
JT.ui.cardBadge(job | null, score)          → HTMLElement  // goes into a search-result card
JT.ui.detailPanel(job, score, actions)      → HTMLElement  // goes above the job description
   actions = { setStatus(status), saveNote(text), openDashboard(), rescan() }
JT.ui.applyGuard(job, score, actions?)      → HTMLElement | null   (actions: setStatus, dismissExternal)
JT.ui.applyConfirm(job, score)              → Promise<boolean>     (Apply-click gate, "Apply anyway" = true)
   // shown next to the Apply / Easy Apply button when sameRole or similar is set:
   // "You applied to this role on 12 Nov" — must be impossible to miss
JT.ui.presetBar({ count, savedAt, busy, message }, { fill(), save() }) → HTMLElement (+ .update(state))
   // shown on the Work experience page of Easy Apply (content/easyapply.js)
JT.ui.importBar({ found, imported, running }, actions) → HTMLElement
   // shown on LinkedIn "My jobs → Applied"; actions = { start(), stop() }
```
