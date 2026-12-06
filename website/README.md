# AKTU Notes Website (React + Vite + Tailwind CSS)

Independent landing page and interactive preview for AKTU Notes, built with React, Vite, and Tailwind CSS inside `website/`.

## Local Development

```bash
cd website
pnpm install
pnpm dev
```

Or directly via Vite:

```bash
cd website
pnpm vite
```

Then open the local URL printed by Vite (typically `http://localhost:5173`).

To build and preview the production bundle:

```bash
cd website
pnpm build
pnpm preview
```

## Render Static Site

Deploy as a **Static Site** from `itisansh/aktu-notes` alongside the API service:

- Root Directory: `website`
- Build Command: `pnpm install && pnpm build`
- Publish Directory: `dist`

## Publish the APK later

Create the Android APK using EAS, upload it to GitHub Releases, and set `APK_URL` in `src/data/siteData.js` to the release asset HTTPS URL. That switches the primary CTA, hero link, status label, and APK FAQ wording from “coming soon” to download wording.

## Interactive preview & placeholders

The interactive phone preview (`src/components/PhonePreview.jsx`) renders directly in React with Tailwind CSS and makes no backend requests. Collection names (`Multi Atmos`, `CodeConcept`, and `Bitvise Learning`) are demo placeholders with non-affiliation disclaimers.

## Community and contributors

The contributor leaderboard reads `CONTRIBUTORS` in `src/data/siteData.js` and displays an honest empty state until reviewed contributions are added.
