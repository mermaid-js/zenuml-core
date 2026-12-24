# ZenUML Web Renderer Deployment

This document describes how the ZenUML demo site / web renderer is deployed to
**Cloudflare Workers** (using Workers Static Assets, not Cloudflare Pages).

## Deployment Strategy

- **Production**: pushes to `main` deploy the `zenuml-web-renderer` worker
- **Staging**: pushes to any other branch deploy the `zenuml-web-renderer-staging` worker

Both environments are defined in `wrangler.toml` and serve the static `dist/`
output produced by `bun run build:site`.

The release website at [core.zenuml.com](https://core.zenuml.com) has a separate
Worker (`wrangler.website.toml`). Its `/renderer` and `/embed` pages reuse the
app entry points and load the same exact npm release as the website home page.
The Workbench root and staging previews still run their source build.

## Public Page Cutover

1. Build the release website with `bun run build:website --version <published-version>`.
   Deploy the website Worker first. The `deploy-website` job does this after
   publishing npm, so a main push alone does not deploy the website.
2. Verify `/renderer` with real diagram code and `/embed` in an iframe. Check
   the pinned runtime with
   `bun run check:surfaces --add-page renderer=https://core.zenuml.com/renderer --add-page embed=https://core.zenuml.com/embed`.
3. Set `PUBLIC_SURFACES_REDIRECT = "on"` in the production section of
   `wrangler.toml`, then deploy the Workbench Worker. Check the extensionless,
   `.html`, and trailing-slash entry points on the old host. Renderer
   navigations and embed requests explicitly marked `Sec-Fetch-Dest: document`
   receive a reversible HTTP 307. The redirect copies the query and the
   browser carries the fragment. For rollback, set the switch to `"off"` and
   redeploy the Workbench Worker to restore the old static pages.
4. Verify the old embed inside an iframe using the old origin as the
   `postMessage` target and sender filter. Frames and clients without a
   recognized destination stay on the legacy origin. The Worker serves the
   released embed only if the website returns frameable HTML with the inline
   module marker. The request has a single 2.5-second deadline for the headers
   and complete body. If it expires, the Worker cancels the request and serves
   the Workbench's own embed. Both released pages inline their entry module
   and pin their npm import. A website deploy or rollback cannot remove a
   separate website module from a document already received by the browser.
   For a downstream migration, change the iframe URL, target and sender filter
   in the same release. Browser theme preferences are scoped to each origin.
   A top-level redirect cannot carry stored preferences to the website.
   The legacy iframe retains access to the old origin's storage where the
   browser allows it. Verify the Workbench root and staging preview too.
5. After the new URLs pass, add both canonical pages to the scheduled
   `check-surfaces` invocation using the flags above. The probe reads the
   loaded version. Use browser checks for diagram rendering, iframe messages,
   PNG export and fonts.

## GitHub Actions Workflow

Deployment is automated in `.github/workflows/cd.yml` (job `deploy-to-cloudflare`):

1. **Triggers**: every push and pull request (except docs/markdown-only changes)
2. **Gates**: the deploy job runs only after the unit tests (`test`) and the
   Playwright suite (`e2e`, via `.github/workflows/e2e.yml`) pass
3. **Build**: `bun install` then `bun run build:site`
4. **Deploy**: `cloudflare/wrangler-action` runs `wrangler deploy --env production`
   on `main`, or `wrangler deploy --env staging` on other branches
5. On pull requests, a comment with the staging URL is posted to the PR

## Required Configuration

These GitHub Actions **variables** (Settings → Secrets and variables → Actions → Variables)
must be set on the repository:

- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with Workers permissions
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID

## Manual Deployment

```bash
# Local dev against the worker
bun run worker:dev

# Deploy to staging
bun run worker:deploy:staging

# Deploy to production
bun run worker:deploy
```

## Project Structure

- `apps/workbench/index.html`, `apps/embed/embed.html`, `apps/renderer/renderer.html`: site pages, published as `index.html`, `embed.html` and `renderer.html` (see `pages` in `vite.config.ts`)
- `dist/`: build output directory (created by `bun run build:site`)
- `wrangler.toml`: Cloudflare Workers configuration (production + staging envs)

## URLs

- **Production**: `https://zenuml-web-renderer.<account-subdomain>.workers.dev`
- **Staging**: `https://zenuml-web-renderer-staging.<account-subdomain>.workers.dev`
