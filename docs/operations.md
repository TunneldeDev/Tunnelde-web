# Development and deployment

[简体中文](operations.zh-cn.md)

## Run and verify

Use the installation and sync commands in the [README](../README.md), then `pnpm dev`. All three servers bind to loopback. Run `pnpm check` to test, type check, build and validate the three outputs together. Run `pnpm test:browser` after the build. Playwright uses the installed Edge on Windows and Chrome elsewhere for H.264 playback. Set `PLAYWRIGHT_CHANNEL` to `chrome` or `msedge` to override it.

The browser fixture intercepts requests to the three build origins and reads the corresponding files from disk. It applies the production security headers and serves video ranges. A live site, access token and preview server are unnecessary for this check.

## Update content

- `pnpm sync` reads the public [desktop releases](https://github.com/TunneldeDev/Tunnelde/releases). The stable version and a newer public beta, when available, must have the five expected installers. Only official, versioned asset URLs are accepted. A failed refresh must leave the previous deployment in place.
- The documentation build reads Markdown from the desktop release commits and the pinned [SDK](https://github.com/TunneldeDev/Tunnelde-plugin-sdk). When a translation is missing, the page identifies the English source. In `apps/docs`, run `node scripts/refresh.mjs --dry-run` to inspect an SDK update. Run it without the flag to update the pin.
- The Hub combines the reviewed [registry](https://github.com/TunneldeDev/Tunnelde-hub) with pinned permission manifests and documentation. Follow the [refresh procedure](../apps/hub/scripts/README.md) when the registry changes.
- Review pin changes, sync from the workspace root and rerun both checks. Only the pinned metadata belongs in Git. Cached sources, release JSON, local paths and service credentials stay out of the repository.
- For a GitHub rate limit, pass a read-only `GITHUB_TOKEN` to the sync step. Browser code never needs this token.

## Publish to Cloudflare

| Origin variable      | Public host          | Assets            | Worker        |
| -------------------- | -------------------- | ----------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev         | `apps/site/dist`  | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev    | `apps/docs/dist`  | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | plugins.tunnelde.dev | `apps/hub/dist`   | tunnelde-hub  |
| 308 redirect         | www.tunnelde.dev     | `apps/www/public` | tunnelde-www  |

The zone's **HTTPS for Tunnelde website, docs and plugins** Single Redirect upgrades HTTP for the three content hosts with a 308, retaining the hostname, path and query. Keep www out of this rule. Its [static redirect](../apps/www/public/_redirects) takes both HTTP and HTTPS straight to the secure apex in one hop.

1. Set all three HTTPS origins in the build process using the values in [the example](../.env.example). Use the same variables for checks and browser tests. The default build uses loopback URLs, noindex and a restrictive robots file. Public builds include canonical and language links, a sitemap and robots.txt.
2. Run `pnpm sync`, `pnpm check`, then `pnpm test:browser`. The Website workflow reads the same three repository variables. It saves the three verified outputs for dev together and does not deploy or modify DNS.
3. Use the matching source checkout and verified production build. Confirm the sitemap host in each `dist/robots.txt` and the Cloudflare account in `wrangler whoami`. Record the current Worker versions for rollback. The configurations bind the four custom domains and disable workers.dev and preview URLs. Keep automatic HTML rewriting and RUM script injection off so the browser can enforce the existing script hashes.
4. From the root, run the following commands with an authenticated Wrangler 4 CLI. Use `--dry-run` first to inspect each bundle. The www Worker only needs a new deployment when the redirect changes.

```sh
wrangler deploy --strict -c apps/docs/wrangler.jsonc
wrangler deploy --strict -c apps/hub/wrangler.jsonc
wrangler deploy --strict -c apps/site/wrangler.jsonc
wrangler deploy --strict -c apps/www/wrangler.jsonc
pnpm test:live
```

5. The live check uses a fresh browser and the public hosts in `.env.example` unless overridden by the build environment. It exercises the published UI, the single www redirect with path and query, security headers, sitemaps and actual video ranges. No Cloudflare credentials are needed for this check. If the rollout fails, restore each changed Worker to its recorded version and recheck with the matching release data.
6. After a desktop release, rerun the workflow on dev. Check the generated channels against GitHub Releases before publishing. Desktop updater endpoints and plugin installation sources remain unchanged.

## Media

Only the two MP4 paths run the [range handler](../apps/site/film-worker.mjs) before serving assets. Preserve the generated `_headers` file with its per-film byte counts. These let the Worker stream a requested interval when the asset binding omits the content length. Keep the two route paths in sync when renaming the films.

Both web editions of Encore and the matching WebVTT files live in `apps/site/public/media`. The landscape and portrait videos are separate H.264/AAC compositions. Leave the masters outside Git. To regenerate the layered hero from a supplied delivery, install Pillow and run `python scripts/brand.py DELIVERY_DIRECTORY`. See [asset notices](../LICENSES/README.md).
