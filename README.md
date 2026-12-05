# Budjet

A mobile-first personal budget tracker. Budjet stores financial records in the browser's LocalStorage; it has no account or backend.

## Install on Android

Open the hosted app in Chrome on Android and choose **Install app** or **Add to Home screen**. The first visit and installation require an internet connection. After installation, open Budjet once while online to cache the app shell; the dashboard and locally stored records can then be used offline.

The public app URL is <https://teodoro123s.github.io/budget-tracker-mobile/>. On first setup, enable Pages in **Settings → Pages** and select **GitHub Actions** as the source. GitHub Actions then deploys changes from the `main` branch.

This is an installable web app (PWA), not an APK. Data is saved only in the current browser profile on the current device and is not synchronized between devices.

Settings shows an approximate size for saved app data and can review transactions older than the selected retention period (24 months by default). Cleanup only removes transactions after confirmation; budgets, goals, and savings activity are preserved. Export a JSON backup first if you may want to keep old records.

## Development

```sh
npm ci
npm run dev
npm run lint
npm run build
```

For production builds, the GitHub Actions workflow sets the repository subpath used by GitHub Pages and the service worker.
