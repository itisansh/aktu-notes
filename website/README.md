# AKTU Notes static landing page

Deploy this folder as a static site, independently of the API. It requires no Node dependencies, build step, API calls, credentials or environment variables. All file links are relative so it also works under a subdirectory.

## Preview

From the repository root, use any static file server with `website` as its document root. Opening `website/index.html` directly also works in browsers that permit local iframes.

## Render Static Site

Create a **Static Site** from `itisansh/aktu-notes` alongside the existing API service:

- Branch: the branch containing this folder (normally `main` after review/push).
- Root Directory: `website`
- Build Command: `echo "Static files ready"` (or leave empty if allowed).
- Publish Directory: `.`
- Optional custom domain: `aktunotes.itsansh.xyz`.

Keep the existing API service and its API domain configured separately. No backend settings or deployment configuration were changed. Commit and push this folder before creating the static site; Render cannot use local-only changes.

## Publish the APK later

Create the Android APK using EAS, then upload it to this repo’s GitHub Releases. Set `APK_URL` at the top of `app.js` to the actual HTTPS release asset URL. That switches the primary release button, hero link, status and APK FAQ from “coming soon” to download wording. Until then, the site links to GitHub Releases and does not claim an APK exists. It does not query GitHub or guess a filename.

## Design source

`demo.html` is derived directly from `../artifacts/aktu-notes-screens.html`: its interactive, scrollable phone and navigation are preserved. The surrounding developer notes and screen switcher are not shown. The wrapper fits the landing page, starts light, and uses sample-only credentials. Public demo collections use fictional sailing names (Captain Cram, Last-Minute Mariners and Sail the Syllabus). Reader pages are original illustrative copy, not third-party PDFs. Counts and paper lists are sample data. The original reference file is unchanged. Merge this copy deliberately when the reference changes so real publisher names are not reintroduced.

The landing page uses the supplied AKTU Notes logo, locally bundled Manrope, light gray panels, glass surfaces, dark pill buttons and amber accents. `logo.svg` is the primary logo; its inline form inherits the locally loaded Manrope face. `icon.svg` is the supplied small-size fallback. `fonts/OFL.txt` contains the font licence. There are no external font or image requests. `polish.css` and `demo-polish.css` hold the focused visual refinements. The demo makes no backend requests and provides no real authentication or PDFs. Production features and privacy wording follow the current repository implementation rather than the prototype’s guest-access rules or sample counts.

## Community and contributors

The contributor panel is intentionally small and static. It shows an honest empty state until reviewed contributions are entered in `CONTRIBUTORS` in `app.js`; it does not invent names, scores or a live database. It shows the top three by points: 10 per accepted original notes set and 5 per accepted correction. Obtain permission to show each public credit name. Contributions without redistribution rights and duplicates receive no points. These are the initial editorial rules, editable in both copy and script.

The share link opens the visitor's email client with fields for the subject, semester, author, permission/licence and optional public credit. It does not upload files or send email automatically. Accept original work, public-domain material, or properly licensed/authorised contributions. Owning a purchased copy is not redistribution permission. The static page changes do not inspect, license or remove anything from the production backend catalogue.

`privacy.html` describes the app and this static page. Review it when data practices change. `styles.css` supports mobile layouts, keyboard focus and reduced motion.
