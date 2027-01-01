# Jimmy Sudekum | Editor

A standalone portfolio and built-in editor. The site runs as a single Node process. There is no build step or hosted CMS account. `npm install` adds the visitor location databases; the site also runs without them.

## Open the site

On this Mac, double-click **Start Portfolio.command**. Keep its Terminal window open while reviewing. You can also use Node.js 22 or newer and run `npm start` in this folder.

- [Portfolio](http://127.0.0.1:4173/)
- [More Work](http://127.0.0.1:4173/more-work)
- [Editor](http://127.0.0.1:4173/admin)

Scroll or swipe vertically to move one panel at a time. The title is also clickable. The arrow keys, Page Up and Page Down move between panels. Home and End jump to the title and bio.

Select a project and press Play. Escape, browser Back, a downward swipe, or a tap on the black margin returns to the same project. An embedded provider may take keyboard focus when you interact with its controls. Use the margin or Back in that case. A player in fullscreen may use the first Escape to leave fullscreen.

## Wheel and project link update

For an existing installation of this version, replace only `public/site.mjs` in the source project and redeploy. Keep the current data directory, uploads, hosting settings and persistent volume. No editor changes or republishing are required.

Try scrolling up through several cards without pausing. Reverse direction during a slide to go back when it finishes. A fading trackpad gesture should still move just one card.

Projects created in the editor use the current title in public links. For example, “Sample Reel” gives `/#sample-reel` for its card and `/#film/sample-reel` for its film. Grid films use `/more-work#film/sample-reel`. Previous ID links still open the same published project. Existing short links such as `/#youngla` stay unchanged.

The site adds a number when names overlap or conflict with navigation links. Reordering cards keeps these links intact. After renaming a project or changing which duplicate titles are visible, copy the current address before sharing it.

## Change the portfolio

1. Open **Editor**. Click a project title or choose **Add project**.
2. Enter the title and any confirmed credits. Leave unknown fields blank.
3. Paste a YouTube, Vimeo, MP4, WebM or HLS link. For a direct video link, an H.264 MP4 with AAC audio works well across browsers.
4. Choose a landscape JPG, PNG or WebP cover. A 16 × 9 image works best. The optional preview plays silently on Home. Use the phone slider to adjust the crop.
5. Choose **Save to draft**. Use the arrows to set order. The menu beside a project moves it between **Home**, **More Work** and **Hidden**. A hidden project stays available to edit. Its files can still be reached by anyone with the file link.
6. Edit the bio and email at the bottom. Select **Preview** to review the draft, then **Publish** to update the site. Reload any already-open portfolio tab to see the update.

A draft belongs to the current browser tab. Publish before closing the tab. **Discard changes** clears the draft. **Restore previous version** immediately switches the live site back one publication. Removing a project keeps its uploaded files on disk so restoration works. Treat uploaded media as public.

## Content to confirm before launch

The title, bio, card order and YoungLA credits follow the supplied mockup. The email comes from Jimmy’s [contact page](https://www.jimmysudekum.com/about). Project covers and previews load from Cloudflare R2 or the film host. The films open through their original hosts.

| Placement | Project source                                                   | Film host               |
| --------- | ---------------------------------------------------------------- | ----------------------- |
| Home      | [Inside FF7 Rebirth](https://www.jimmysudekum.com/squareenix)    | YouTube, episode one    |
| Home      | [YoungLA](https://www.jimmysudekum.com/yla)                      | Squarespace             |
| More Work | [DoorDash × ESPN](https://www.jimmysudekum.com/doordash)         | Squarespace, first spot |
| More Work | [Amazon — Why I’m Here](https://www.jimmysudekum.com/amazon)     | Squarespace             |
| More Work | [ESPN × TJ Maxx](https://www.jimmysudekum.com/espn)              | Squarespace             |
| More Work | [Airtable — Baker Hughes](https://www.jimmysudekum.com/airtable) | Squarespace             |

Confirm the selected grid, email, credits and permission to publish the media with the client. The font ships with this project; covers and previews are hosted externally. **Keep the original Squarespace account active until all five linked films have been moved.** If retiring Squarespace, upload the original film files through the editor or use replacement embed links. Review each new link in Preview. No code change is needed.

## Traffic

**Traffic** in the Editor shows visitors, their approximate city and network, where they came from, and recent visits. To tell links apart, add `?ref=name` to one you send, for example `https://jimmysudekum.com/?ref=netflix`.

IP addresses are not stored. Bots and browsers that have signed in to the Editor are not counted. Statistics live in `traffic.jsonl` in the data directory. Locations come from [DB-IP Lite](https://db-ip.com) (CC BY 4.0) and are installed by `npm install`.

## Hosting notes for the developer

Use a single Node.js 22+ process behind HTTPS with a persistent writable disk. Set these environment variables through your host.

| Setting          | Value                                                                                |
| ---------------- | ------------------------------------------------------------------------------------ |
| `NODE_ENV`       | `production`                                                                         |
| `ADMIN_PASSWORD` | A unique, long password stored in the host’s secret settings                         |
| `DATA_DIR`       | An absolute persistent path, for example `/var/lib/jimmy-portfolio`                  |
| `HOST`           | `127.0.0.1` behind a local reverse proxy or `0.0.0.0` on a private container network |
| `PORT`           | The internal port, default `4173`                                                    |

Run `node server.mjs`. Forward the original Host and X-Forwarded-Proto headers. Allow byte ranges and set the proxy upload limit and timeout to suit the film sizes. Keep the Node port private. Never expose the password-free development server through a tunnel. Production editing stays locked without a password. Sign-in sessions last 12 hours and survive server restarts.

Use **Download backup** in the editor for a verified ZIP containing `content.json`, the previous version, and `uploads/`; restore it with **Restore backup…**. See [RECOVERY.md](RECOVERY.md). Backups deliberately exclude sign-in sessions and traffic data. By default local data lives in `data/`. A new installation starts from `portfolio.json`. After the first publication the data directory takes precedence.

Before launch, check a real iPhone and Android handset on the final HTTPS domain. Test the phone crop, one swipe per card, reverse swipe, landscape rotation, full-film audio, Back, Escape, returning from the grid, and a CMS preview. Third-party playback can depend on the host, browser and allowed embed domains.

## Repeat the checks

Run `npm run check` for formatting, lint, type/syntax checking, unit/integration tests, HTML validation, internal-link checking, desktop and mobile axe accessibility checks, health-endpoint verification, and a data-directory backup/restore test. GitHub Actions runs the same checks plus Chromium/Firefox/WebKit browser tests and a production dependency audit on pull requests and pushes to `main`. Formatting covers configuration, workflows, scripts and this README; the hand-compacted application and browser-test code is deliberately excluded until it is reformatted in its own change. Type checking runs in two passes: `tsconfig.json` syntax/import-checks every module, and `tsconfig.check.json` adds real `checkJs` type checking for the core modules that pass today (`metadata.mjs`, `backup.mjs`, `public/seo.mjs`, `public/media.mjs`), to be widened as the remaining modules are cleaned up. For the browser tests, run `npm ci`, `npx playwright install chromium firefox webkit`, then `npm run test:browser`. These tests use temporary content and local media. The YouTube iframe is stubbed in this repeatable suite. Browser checks cover ten viewport sizes, wheel and keyboard movement, touch, dialog history, the grid, uploads, reordering, hiding, draft preview, publishing, playback and recovery.

A separate Lighthouse workflow runs manually or weekly and never blocks a pull request or push. It starts the site locally with a temporary data directory, audits the home and More Work pages with `@lhci/cli` fetched through `npx` (not a project dependency), and uploads the reports as a workflow artifact. To run it locally, start the site on port 4173 and run `npx --yes @lhci/cli@0.14 autorun`; reports land in `.lighthouseci/`.

The title is live Bricolage Grotesque text. Font and hls.js licenses are in `public/fonts` and `public/vendor`.
