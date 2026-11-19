# Deploying to Vercel

Production URL: **https://exorcise-fit.vercel.app** (Vercel project `exorcise-fit`, account `denmark1125`).

Vercel's defaults build this Vite app (`npm run build`, output `dist/`), so there is no `vercel.json`. Only `dist/` is served; source files, `.kiro/` and `.env.local` return 404.

## Redeploy
Run in the project root:

```sh
npx --yes vercel@66.2.0 whoami                 # if it fails: npx --yes vercel@66.2.0 login
npx --yes vercel@66.2.0 deploy --prod --yes
```

Before deploying, `npm test` and `npx vite build --mode development` must pass (competition.md).

On a fresh clone, link the project once first: `npx --yes vercel@66.2.0 link --yes --project exorcise-fit`.
Linking writes `.vercel/` and `.env.local` (a short-lived Vercel token). Both are in `.gitignore`; never commit them.

## Check after deploying
- Open the URL on a phone; the browser asks for the camera; the app runs.
- On desktop, open the Network tab: the only external requests are the two MediaPipe assets (jsDelivr WASM and the pose model on storage.googleapis.com).

## Roll back
`npx --yes vercel@66.2.0 rollback` switches production back to the previous deployment. To pick a specific one, list them with `npx --yes vercel@66.2.0 ls` and run `npx --yes vercel@66.2.0 rollback <deployment-url>`.
