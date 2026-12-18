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

## Update the published APK release

`APK_URL` and `RELEASE_INFO` in `src/data/siteData.js` currently point to `v1.0.1` (`versionCode: 2`). When publishing a newer Android APK (e.g., `v1.0.2`), build with EAS, upload the APK to GitHub Releases, and update `APK_URL`, `version`, `versionCode`, `size`, `sizeBytes`, `sha256`, `releaseUrl`, and `virusTotalUrl` together in `src/data/siteData.js`.

## Interactive preview & placeholders

The interactive phone preview (`src/components/PhonePreview.jsx`) renders directly in React with Tailwind CSS and makes no backend requests. Collection names (`Multi Atmos`, `CodeConcept`, and `Bitvise Learning`) are demo placeholders with non-affiliation disclaimers.

## Community and contributors

The contributor leaderboard reads `CONTRIBUTORS` in `src/data/siteData.js` and displays an honest empty state until reviewed contributions are added.
