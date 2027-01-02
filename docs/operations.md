# Development and deployment

[简体中文](operations.zh-cn.md)

## Run and verify

Use the installation and sync commands in the [README](../README.md), then `pnpm dev`. All three servers bind to loopback. Run `pnpm check` to test, type check, build and validate the three outputs together. Run `pnpm test:browser` after the build. Playwright uses the installed Edge on Windows and Chrome elsewhere for H.264 playback. Set `PLAYWRIGHT_CHANNEL` to `chrome` or `msedge` to override it.

The browser fixture intercepts requests to the three build origins and reads the corresponding files from disk. It applies the production security headers and serves video ranges. A live site, access token and preview server are unnecessary for this check.

## Workflow and script responsibilities

Name files for the resource and operation they own. Reserve `-checks.yml` for verification. Use `-delivery.yml` and a matching Actions display name for workflows that change production traffic. When renaming a workflow, review callers, operations links and the job names required by branch protection.

[Website delivery](../.github/workflows/website-delivery.yml) publishes the same artifact verified in that run. Pull requests run only `verify`. With delivery enabled on upstream `dev`, `configuration` checks production configuration and `publish` handles rollout, live acceptance and rollback. Only those last two jobs reference the `production` environment.

- [Source reconciliation](../scripts/delivery.mjs) compares inputs and records the verified revisions.
- [Cloudflare delivery](../scripts/cloudflare-delivery.mjs) uses `check-build` for offline artifact checks and `check-access` for read-only production checks. Only `publish` and `rollback` change traffic.
- [Browser tests](../scripts/browser.mjs) exercise website behavior. Keep traffic changes out of tests.

## Update content

- `pnpm sync` reads the public [desktop releases](https://github.com/TunneldeDev/Tunnelde/releases). The stable version and a newer public beta, when available, must have the five expected installers. Only official, versioned asset URLs are accepted. A failed refresh must leave the previous deployment in place.
- The documentation build reads Markdown from the desktop release commits and the pinned [SDK](https://github.com/TunneldeDev/Tunnelde-plugin-sdk). The English and Simplified Chinese source trees are paired by path. The SDK also supplies English-only pages. Their translations retain the original anchors and API identifiers. In `apps/docs`, run `node scripts/refresh.mjs --dry-run` to inspect an SDK update. Run it without the flag to update the pin.
- The Hub combines the reviewed [registry](https://github.com/TunneldeDev/Tunnelde-hub) with pinned permission manifests and documentation. Follow the [refresh procedure](../apps/hub/scripts/README.md) when the registry changes.
- Review pin changes, sync from the workspace root and rerun both checks. Only the pinned metadata belongs in Git. Cached sources, release JSON, local paths and service credentials stay out of the repository.
- For a GitHub rate limit, pass a read-only `GITHUB_TOKEN` to the sync step. Browser code never needs this token.

### Desktop previews

`pnpm sync` reads the frontend from the same stable release commit as the guide. It stages only browser modules, styles, translations, brand assets and notices. Native sources, debugger fixtures and upstream installation scripts stay out of the build. The website owns the locked toolchain. Review dependency and adapter changes if a release changes the desktop imports.

`pnpm build:desktop` builds the [preview adapter](../packages/desktop/build.mjs) into the site and Hub before either Astro build. The workbench uses the desktop React shell, xterm, the two file panes, monitor charts, CodeMirror and the plugin marketplace. Quick Commands uses four [pinned UI files](../packages/desktop/quick-commands.mjs) from the official plugin. Review their new revision and hashes together when adopting changes. The registry supplies public metadata, palettes, icons and preview declarations. No plugin entry point runs.

The frame loads near the viewport and releases its resources when it stays off screen. Its origin is opaque. It receives public scene state over a private message port. The terminal shows fixed transcripts. Transfers, chart history and editor documents use sample data. The frame has no native bridge, server connections, input or access to the parent document. Only the generated public assets at `/desktop/` receive cross-origin read access. During development, each Astro server also starts a temporary loopback server for those built assets. Restart `pnpm dev` after changing the adapter.

Check `/desktop/source.json` and `/desktop/notices.txt` on both sites after delivery. Browser checks use the rendered terminal, file rows, chart values, editor and command panel. A changed production component must pass these checks before publication.

### Languages and translated content

The [language registry](../packages/ui/languages.mjs) defines the ten routes. Explicit routes take precedence. Routes without a language prefix and error pages try the shared preference, the local preference, browser languages in order, then English. A Chinese script tag (`Hans` or `Hant`) takes precedence over the region. The same route, query and section are kept when switching languages where a matching destination exists.

Write for developers and system administrators. Name the feature or task in headings, such as “Workbench overview” or “SFTP file transfers”. Use verbs for buttons and describe the target and result of each operation. Follow the desktop application's terminology and distinguish local and remote hosts in connection and forwarding examples. Avoid conversational invitations, slogans and unnecessary jargon.

Simplified Chinese and English interface text lives in the site components and shared UI code. When a section title changes, review navigation, accessible names and captions together. Other UI locales live in `packages/ui/translations` and all captions in `apps/site/public/media`. Reviewed prose is keyed by source sentence in `apps/docs/translations`, including Chinese passages in English plugin guides. Keep inline placeholders, commands, versions and names intact. Search indexes are built from each localized page.

After `pnpm sync`, run `pnpm check:translations` and `python scripts/translate.py --check` (Python 3.11+). For new sentences, install the pinned dependencies in a virtual environment with `python -m pip install --only-binary=:all: --require-hashes -r scripts/translation-requirements.txt`, then run `pnpm translate`. The first generation downloads and verifies a local model of about 3 GB. Review changed wording, especially permissions and steps that can change user data. Run the checks again before building.

CI restores cached additions and translates only missing sentences in the disposable checkout. Reviewed entries in Git take priority. The generated text is part of the verified build. CI leaves the repository unchanged. If validation fails, check the language and missing sentences before retrying. A passing structural check cannot guarantee translation quality.

## Publish to Cloudflare

| Origin variable      | Public host          | Assets            | Worker        |
| -------------------- | -------------------- | ----------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev         | `apps/site/dist`  | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev    | `apps/docs/dist`  | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | plugins.tunnelde.dev | `apps/hub/dist`   | tunnelde-hub  |
| 308 redirect         | www.tunnelde.dev     | `apps/www/public` | tunnelde-www  |

The zone's **HTTPS for Tunnelde website, docs and plugins** Single Redirect upgrades HTTP for the three content hosts with a 308, retaining the hostname, path and query. Keep www out of this rule. Its [static redirect](../apps/www/public/_redirects) takes both HTTP and HTTPS straight to the secure apex in one hop.

### Enable automatic delivery

1. Keep `dev` as the default protected branch of `TunneldeDev/Tunnelde-web`. Require review of website changes including workflows and require **Static sites and browser checks**. Protect the Hub's `main` registry through review and restrict release tags in the source repositories.
2. Bind all four Workers above in advance. Disable workers.dev, preview URLs, HTML rewriting and RUM injection. Confirm that www already serves the [original 308 rule](../apps/www/public/_redirects). Its SHA-256 seeds the comparison for a Worker that predates version annotations.
3. Restrict the GitHub `production` environment to `dev`. Add environment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Limit the token to the target account with Workers Scripts Write, including reads of custom domains, versions and deployments. Grant no DNS, zone or route writes. For unattended releases, avoid a mandatory approval on each environment run.
4. Set the repository variable `WEB_DELIVERY_ENABLED=true` last. Run **Website delivery** manually on `dev` for the first deployment. Without the flag, pushes and PRs still run CI, while scheduled and external updates stay off. Missing secrets produce a warning and a skipped publisher. The configuration check does not create a GitHub deployment. Turn the flag off before removing credentials.

After adding or rotating a token, run **Website delivery** on `dev`. If all inputs and public sites are current, **Check production configuration** reads the four domain bindings, deployments and active version annotations and compares them with the public snapshot. This path needs no build or upload and leaves traffic unchanged. Only a subsequent deployment can confirm write access. If sources changed or a site needs repair, the normal build and publication process runs instead. Unchanged scheduled and upstream events skip the credentials check.

The [Website delivery workflow](../.github/workflows/website-delivery.yml) uses the three HTTPS origins above. Local builds default to loopback and noindex. To reproduce a public build, export the values in [the example](../.env.example) before running `pnpm sync`, `pnpm check` and `pnpm test:browser`. Windows uses Edge by default. CI uses Chrome.

### Source notifications

A push to `dev`, a manual run there, or any notification checks **all** channels. A fallback is scheduled every 30 minutes at minutes 17 and 47 of each hour UTC. If scheduling lapses, re-enable the workflow and run it manually. A trusted external relay can post one of the following bodies to `POST /repos/TunneldeDev/Tunnelde-web/dispatches` after publication or review.

| Event body                         | Source                                                        |
| ---------------------------------- | ------------------------------------------------------------- |
| `{"event_type":"desktop-release"}` | `TunneldeDev/Tunnelde` public stable or newer Beta            |
| `{"event_type":"sdk-release"}`     | `TunneldeDev/Tunnelde-plugin-sdk` latest stable release       |
| `{"event_type":"hub-registry"}`    | `TunneldeDev/Tunnelde-hub` reviewed `registry.json` on `main` |

Empty payloads tolerate delayed notifications. To assert an exact source, include `client_payload` with `source_repo` as above, `source_sha` (40 lowercase hex, resolved commit) and `tag` for releases only. Optional `source_digest` is the lowercase SHA-256 of the raw registry or of the selected Markdown using [digest](../apps/docs/scripts/sources.mjs). Stale or inconsistent assertions stop the run. Payloads cannot select a checkout, download URL or Worker.

The relay needs repository dispatch access (Contents write on this website only). Keep it outside source workflows. The scheduled path requires no relay. Website jobs use the default read-only `GITHUB_TOKEN` and never commit pins or write to source repositories.

### Verification and recovery

- The probe compares the website SHA, published releases, resolved tags and registry digest with `https://tunnelde.dev/web-delivery.json`. When inputs match, the probe also checks the snapshot digest and app identity at the same path on Docs and the Hub, plus the path and query string on a www redirect. Only a match across all four origins skips the build. A missing or stale peer marker triggers a repair. The first run expects a 404 at the apex. Keep these markers accessible and exclude them from fixed cache rules.
- Every build, including PR checks, validates fresh SDK and Hub pins in a disposable checkout before `pnpm sync`. This checks documentation, plugin ZIP metadata, manifests and readmes. Sync resolves the current desktop releases and verifies the resulting pins. Committed pins remain a local baseline. PRs cannot access production or supply deployment artifacts.
- Stable and current Beta releases require all five installers and SHA-256 digests. Older records that arrive incomplete show the notes and the GitHub release page until all five files have digests. The snapshot retains the public identities of verified installers and plugins after they leave the recent list or registry. Reappearing packages must respect those identities and version floors. A stable release retires a superseded Beta from the active channel. When no newer Beta is available, the download and release pages label the highest complete public Beta in recent history as archived and link to stable. This fallback never selects a documentation version or changes update checks.
- CI archives the tested sites, Worker files and matching release JSON together for seven days. It checks the production sitemap hosts, reports per-Worker file counts and enforces the 25 MiB file limit. Review Workers plan capacity above 20,000 files per site. The upper guard is 100,000. Only the same run's successful `dev` artifact can reach production. The job verifies the archive SHA-256 and current branch head before rollout.
- The publisher verifies the existing bindings and checks the previous snapshot against the active site's version message. It records deployment IDs, version IDs and traffic shares in the job summary before using Wrangler `versions upload`. A changed rule or an incorrect redirect updates www. If the apex is current, the publisher repairs affected origins individually. The publisher switches traffic with the Workers deployments API, site last. It never provisions domains or publishes triggers.
- Before testing the new sites, delivery retains one generation of missing, fingerprinted Astro and desktop assets when the previous verified archive is available. The read-only Actions lookup accepts only successful upstream `dev` runs and checks the complete public snapshot before copying files. The current build always owns HTML, configuration, entry points and existing paths. Previously carried files expire on the next release.
- Production checks the actual HTML references for the homepages, feature directory and theme browser against the new build, in addition to checking the delivery markers. After propagation, `pnpm test:live` runs without credentials against the public UI, www redirect, headers, sitemaps and video ranges. A failure triggers reverse-order restoration. A deployment ID or, after a lost response, this attempt’s unique deployment annotation must establish ownership before rollback. A separate deployment of the same version retains control. If the runner is lost or another deployment intervenes, compare the active IDs with the summary and restore affected allocations manually. Use the matching artifact's `packages/content/releases.json` and checkout for a live retest. Pause automatic delivery during manual recovery. Investigate digest mismatches before retrying.

## Media

Only the two MP4 paths run the [range handler](../apps/site/film-worker.mjs) before serving assets. Preserve the generated `_headers` file with its per-film byte counts. These let the Worker stream a requested interval when the asset binding omits the content length. Keep the two route paths in sync when renaming the films.

Both web editions of Encore and the matching WebVTT files live in `apps/site/public/media`. The landscape and portrait videos are separate H.264/AAC compositions. Leave the masters outside Git. See [asset notices](../LICENSES/README.md).

The hero uses the desktop project's `assets/brand/tunnelde-mark-1024.png` as its front face. All three sites use a byte-for-byte copy of `128x128.png` from that directory as `mark.png`. To refresh the artwork, check out the desired desktop revision and run `uv run scripts/brand.py hero --desktop ../Tunnelde` in the website repository. This also regenerates the WebGL face texture `emblem.webp` by downsampling the original transparent artwork to 896 × 896 with Lanczos and saving at quality 92. Check the two dots, arch and curved path against the desktop mark in both the interactive and static views. If the camera or fibre paths move, update the six tracks in `apps/site/src/components/Tunnel.astro` from `.tmp/artwork/paths.txt`.

Run `uv run scripts/brand.py <model>` to regenerate a single illustration. The homepage uses `laptop`, `folder`, `desktop`, `relay`, `server` and `dock`. The laptop and server also supply smaller copies to the documentation site. Use `download` for the download page. This optional step uses an isolated Python 3.11 and Blender environment. Intermediates stay in `.tmp/artwork`. After refreshing the hero, run `node scripts/share-art.mjs` to rebuild the shared link preview using the local browser and site fonts. Site builds consume the checked-in AVIF, WebP, PNG and JPEG files directly.
