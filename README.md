# Folio Ink – Indian Comic Library

A Vite and React comic library with Firebase Authentication, Firestore-backed reader profiles, and an interactive comic/PDF reader.

## Run locally

**Prerequisite:** Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Create a production build with `npm run build`. To preview it locally, run `npm run preview`.

## Deploy to Vercel

1. Import `rishi-builds438/ComicBook_Website` into Vercel.
2. Select **Vite** as the framework preset and keep the project root at the repository root.
3. Use `npm install` as the install command, `npm run build` as the build command, and `dist` as the output directory.
4. Deploy.

The app currently renders a single page and does not use client-side URL routes, so it does not need a Vercel SPA rewrite. Comic page images and PDFs in `public/assets` are copied into the build and must remain in the repository.

## Firebase setup

The browser app reads its Firebase web-app configuration from `firebase-applet-config.json`; the current source does not read any Vercel environment variables. This web configuration is used by Firebase client SDKs and is not an Admin SDK/service-account credential. Do not commit service-account files, private keys, or other server secrets.

Before using the deployed app:

1. In Firebase Console, confirm that **Authentication > Sign-in method > Google** is enabled.
2. Under **Authentication > Settings > Authorized domains**, add the Vercel production hostname (for example, `your-project.vercel.app`) and any custom domain used for the site. Add preview hostnames only if sign-in is needed on preview deployments.
3. Confirm the Firestore database ID in the web configuration matches the database that holds this app's data, and publish the repository's `firestore.rules` to that database.

The `.env.example` file contains only AI Studio placeholders; no Gemini key is currently read by the application, so it is not required for a Vercel deployment.
