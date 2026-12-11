# AKTU announcements

The app shows three recent announcements near the top of Home. View all opens the cached feed with automatic category filters. Original titles, dates, departments and official notice links are retained; categories are inferred, not supplied by AKTU.

## Source and collection

- Official entry page: https://aktu.ac.in/circulars.html
- Its actual embedded list: https://erp.aktu.ac.in/Webpages/Public/Circular/frmCircularForWebsite.aspx
- The embedded page was retrieved on 9 December 2026. A three-row excerpt is kept in test/fixtures/aktu-circulars.html; the live response parsed into 200 recent records.
- No documented API is assumed. Cheerio parses the public table; no login or browser automation is required.
- The backend syncs at startup and every 30 minutes while running. Requests have a 45-second overall deadline and a 16 MiB response limit. Simultaneous sync calls share one request.
- Up to 200 notices are stored as one atomic snapshot in MongoDB's announcementFeed collection. Document URLs provide stable IDs. Re-imports update titles without duplicating notices; notices missing from a subsequent response remain until evicted by the 200-item cap.
- Empty/changed HTML, blocked responses and timeouts preserve existing notices and mark the feed stale. Shutdown stops the interval and aborts the fetch. A sync failure never blocks server startup.
- GET /api/announcements is public and reads MongoDB only. App refresh does not trigger an upstream scrape. Returned fields: items, lastUpdated, stale, source. Each item contains id, title, department, publishedAt, url, category.
- HTTP attachment URLs published by AKTU are upgraded to HTTPS and restricted to the fms.aktu.ac.in circular-PDF path. The app offers the official circulars page as a fallback. PDF-host availability is outside this app's control.

## App cache

The app saves the public feed in a separate SQLite database, retains cached notices on network errors, and labels cached data. It does not store student account data in this cache. An unsynced backend response cannot overwrite an existing local cache. External notices use the existing browser opener and fallback rather than a second implementation. The full-list modal closes with Android Back.

## Deployment and verification

1. Deploy the latest backend code on Render. This repository currently disables automatic deployment, so a GitHub push alone does not deploy it. No new credentials or environment variables are required.
2. The database user needs read/write access to announcementFeed; the collector creates the snapshot on its first successful sync. The configured single Render instance runs the timer. Sleeping/stopped services cannot collect notices until they resume.
3. Check GET /api/announcements after the startup sync. Confirm a non-null lastUpdated, stale=false, current titles matching the official list, and attachment links. If stale or empty (for example if Render's outbound region cannot reach `erp.aktu.ac.in`), run `npm run sync:announcements` from a connected machine with `.env` configured to populate `announcementFeed` directly. Do not replace it with an unverified third-party source.
4. Build and install the updated APK. Check the Home preview, View all, filters, modal Back, browser opening, refresh and offline relaunch with a previously cached feed.
5. If AKTU changes its table IDs or moves its list, update the parser only after inspecting the official source; failure retains the last working snapshot.

## Checks and limits

Automated tests cover real source markup, parsing, dates, URL restrictions, deduplication, revised titles, atomic snapshots, stale-cache retention, response bounds, scheduler lifecycle, the public API, and app cache/offline behaviour. Existing backend, resources and navigation regression suites also run.

Live verification limits in this workspace: PowerShell retrieved the official entry/list successfully; Node's direct live request failed with a connection timeout. HTTPS PDF-host requests also timed out. Therefore outbound source access must be verified on Render, and APK/UI verification remains pending. No production backend or database was changed during development.
