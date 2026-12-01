# Contributing

Thanks for helping. A few things keep Sift easy to work on:

- **No build step.** Plain JavaScript, loaded in the order `extension/manifest.json` and the HTML
  pages list. Everything hangs off one global, `JT`. See `extension/CONTRACT.md` for the data model.
- **Nothing leaves the browser.** No servers, analytics or third-party requests. Features that need
  one should be opt-in and explained in the README's privacy section.
- **Never act for the user on LinkedIn.** Sift reads pages the user opens. It doesn't click, submit,
  crawl or open pages in the background.
- **Run the tests** before opening a pull request: `npm test` (or `npm run test:score` for the
  scoring checks only).

## LinkedIn layout changes

LinkedIn changes its markup often. When Sift stops reading a page:

1. Run `JT.li.debug()` in the console of the LinkedIn jobs page (pick Sift's context in the
   console's context dropdown) and note what's missing.
2. Fix the reader in `extension/content/linkedin.js`.
3. Add the new structure to the fake pages in `extension/dev/fixtures/` and a check to
   `extension/dev/e2e.js`, so it stays fixed.

Use made-up companies and people in fixtures. Don't paste real pages: they contain your name,
profile picture and tracking IDs.

## Towns

`extension/lib/places.js` has a hand-made table (aliases, business parks) and a generated one with
every UK town of 5,000+ people. To regenerate the second part:

```sh
curl -LO https://download.geonames.org/export/dump/cities5000.zip && unzip cities5000.zip
node extension/dev/build-places.js cities5000.txt
```
