# Sift

**Apply once. Aim higher.**

Sift is a Chrome extension for job hunting on LinkedIn. It keeps a record of every application so
you never apply to the same role twice, and it scores every job you look at on pay, how well it fits
your skills, how far the office is, seniority and your odds. Everything stays in your browser.

![A job opened on a job board, with Sift's score panel above the description](docs/screenshots/job-panel.png)

## Why

After a few weeks of applying, the same roles come back as reposts, agency listings and "new"
postings, and it gets hard to remember where you've already applied. Sift remembers for you, holds
the Apply button when you've already applied to the role or one just like it, and ranks the rest so
the best-paid, best-fitting roles get your time first.

## What it does

| When | Sift |
|---|---|
| You scroll a LinkedIn job list | adds a score badge to every card, with "Applied" or "Applied at this company" where it applies |
| You open a job | reads the title, company, pay, workplace, applicants and description, then shows the score, flags, matched skills and gaps above the description |
| You click Apply on a role you've already applied to, or a repost of it | holds the click and asks first. "Don't apply" is the default |
| You reach the Work experience page of Easy Apply | shows your experience preset. **Fill from preset** rewrites each entry's description (and city) from it and removes undated or repeated entries, for that application only. **Save as preset** keeps the entries as they are on the page |
| You submit Easy Apply | records the application and sets a follow-up date a week later |
| You apply on the company's own site (Greenhouse, Lever, Ashby, Workable, Workday, Teamtailor and more) | the thank-you page marks the job as applied |
| You open a company's careers site | warns if you've already applied there |
| A follow-up date passes | shows a badge on the toolbar icon and a notification |
| 30 days pass with no reply | moves the job to "No reply" (easy to undo) |
| A job you only scrolled past is 21 days old | forgets it. Jobs you opened, saved, noted or applied to are kept |

The dashboard has a **Today** view (best roles to apply to, follow-ups, interviews, applications per
week), a sortable and filterable **Roles** list, a drag-and-drop **Pipeline**, and **Settings**.

| | |
|---|---|
| ![Already-applied dialog](docs/screenshots/already-applied.png) | ![Dashboard, Today view](docs/screenshots/today.png) |
| ![Roles list](docs/screenshots/roles.png) | ![Pipeline board](docs/screenshots/pipeline.png) |

Sift never submits anything for you and never browses LinkedIn on its own. It only reads the pages
you open.

## Install

Sift isn't on the Chrome Web Store yet, so it installs as an unpacked extension:

1. Download the latest `sift-x.y.z.zip` from [Releases](../../releases) and unzip it, or clone this
   repository.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder, or the `extension` folder of the clone.
4. Pin Sift to the toolbar (puzzle icon, then the pin).
5. Open the dashboard (toolbar icon, then **Open dashboard**) and fill in **Settings**: your home
   town, your skills and your salary floor and target. Today shows what's still missing.

It works in Chrome 116 or later and in other Chromium browsers such as Edge and Brave.

If LinkedIn's **My jobs → Applied** page has older applications you want Sift to know about, press
**Import** on the bar Sift adds to the top of that page.

## The score (0–100)

| Part | Default weight | How it's worked out |
|---|---|---|
| Pay | 35 | The posted range, annualised (a day rate × 220). Your floor scores 50, your target 85, 20% above target 100. When no salary is posted, Sift estimates one from the median posted pay of 3+ similar roles you've seen, or else from a UK table by level and city. Employers known to pay well above the market get a multiplier. Estimates never score above 70 |
| Fit | 30 | Your skills found in the posting, weighted core / strong / supporting, minus tech you've listed as not doing, plus a small bonus for title words you choose |
| Location | 15 | UK remote scores 100. Hybrid and on-site roles score by straight-line distance from your home town: full marks within 15 miles, then lower the further it is. Fewer office days soften the distance |
| Level | 10 | How well each seniority suits you. A level set to 0 is a deal-breaker |
| Odds | 10 | Fewer applicants and newer postings score higher. Reposts lose a little |

Contract roles and agency listings lose 5 points each. Deal-breakers cap the score at 30: remote but
not open to the UK, an on-site office too far away, security clearance, or any phrase you mark as a
deal-breaker. Every weight, skill, phrase and threshold can be changed in Settings.

## Privacy

- Your jobs, notes and settings are stored in `chrome.storage.local` on your computer. Nothing is
  sent anywhere: Sift has no server, no account, no analytics and makes no network requests of its own.
- Distances are worked out offline from a town table that ships with the extension, so no map
  service sees your home town.
- **Settings → Your data** exports everything as JSON (for backups or moving to another computer) or
  as CSV for a spreadsheet. Removing the extension deletes its data.

What the permissions are for:

| Permission | Why |
|---|---|
| Access to `linkedin.com` | read the job pages you open and add the badges, score panel and Apply guard |
| Careers sites (Greenhouse, Lever, Ashby, Workday and others) | spot the "thank you for applying" page, and warn when you've applied to that company before |
| `storage`, `unlimitedStorage` | keep your jobs on your computer |
| `alarms`, `notifications` | follow-up reminders, and an hourly check for overdue follow-ups and old jobs |
| `contextMenus`, `activeTab` | right-click **Track this page as a job** on any other job site |

## Limitations

- **UK-focused.** The town table, the "remote from the UK" check and the salary table are for the UK,
  and pay is compared in pounds. Pull requests for other countries are welcome.
- **LinkedIn changes its pages often.** Sift reads both the classic and the newer job page layouts. If
  it stops picking up jobs, run `JT.li.debug()` in the console of a LinkedIn jobs page (with Sift's
  context selected in the console's context menu) and open an issue with what it prints.
- English-language postings only.

## Development

There is no build step and no runtime dependency: plain JavaScript files loaded in the order
`extension/manifest.json` lists them. After editing, press the reload arrow on Sift's card in
`chrome://extensions` and refresh the LinkedIn tab.

```sh
npm install
npx playwright install chromium
npm test            # scoring checks + an end-to-end run against a fake LinkedIn page
```

- `npm run test:score` runs only the scoring checks (no browser needed).
- Preview the dashboard with sample data outside Chrome: `python3 -m http.server 8790` in
  `extension/`, then open `http://127.0.0.1:8790/ui/dashboard.html?reset=1`.
- `ui/dev/overlay-preview.html` shows every piece of the on-page overlay on a mock job board.
- `npm run screenshots` refreshes the images in `docs/screenshots`, and `npm run zip` builds the
  release zip.

Layout:

| Path | What |
|---|---|
| `extension/lib/` | data model, scoring, salary parsing, the town table, storage |
| `extension/content/linkedin.js` | reads LinkedIn pages and places the overlay |
| `extension/content/ats.js` | company careers sites |
| `extension/background.js` | reminders, the toolbar badge, auto "No reply", the right-click menu |
| `extension/ui/` | popup, dashboard, on-page overlay, design tokens |
| `extension/dev/` | tests, fixtures, made-up sample jobs and profile, the town table generator |

[`extension/CONTRACT.md`](extension/CONTRACT.md) describes the job record, the score and the storage API.
See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Credits

Town coordinates come from [GeoNames](https://www.geonames.org/) (CC BY 4.0).

Sift isn't affiliated with or endorsed by LinkedIn.

## License

[MIT](LICENSE)
