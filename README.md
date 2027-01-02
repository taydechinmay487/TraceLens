# TraceLens

**[Try TraceLens live](https://tracelens-8x65.onrender.com)** — Paste a claim or public link to trace how it spread.

TraceLens is a research workspace for tracing how a claim moves between sources. It opens with a fictional aurora investigation. The sample accounts, publication times and citations are simulated. The image is AI-generated. Demo records are kept separate from user investigations.

## Run with Docker

```sh
docker compose up --build -d
```

Open [TraceLens on port 8080](http://127.0.0.1:8080). The container serves the dashboard and both search endpoints. Check `docker compose ps` for health, or stop it with `docker compose down`. The Compose port is accessible only from this computer.

The [Docker workflow](https://github.com/taydechinmay487/TraceLens/actions/workflows/docker.yml) builds and tests the Linux AMD64 image. To use the downloaded image, unzip the artifact, then run these commands.

```sh
docker load -i tracelens-linux-amd64.tar.gz
docker run --rm -p 127.0.0.1:8080:8080 tracelens:latest
```

### Host the container

[Deploy TraceLens on Render](https://render.com/deploy?repo=https://github.com/taydechinmay487/TraceLens) using the included `render.yaml`. The blueprint requests a free Docker web service with health checks at `/healthz`. Automatic redeploys are off. On other hosts, build the root Dockerfile and route HTTPS to the container's `PORT` (default 8080). The built-in server runs as an unprivileged user and only serves the compiled app and API routes.

No API credentials are required for public indexes. Search terms for news or unconfigured social platforms go to Google News and fall back to Bing News on feed errors. Search coverage identifies the index used. The server accepts optional provider credentials at runtime. Anyone who can use the service could consume their quotas. Set provider limits before enabling paid access. Investigations stay in each browser. Export them as JSON before switching hostnames.

## Run locally

Use Node.js 22.18 or later. Development and preview both include the search API.

```sh
npm ci
npm run dev
```

Open [TraceLens](http://127.0.0.1:5173). For production, run `npm run build` followed by `npm start`. The default address outside Docker is [127.0.0.1:8080](http://127.0.0.1:8080). Run `node tests/production.mjs` to check a running instance, or add `--live` to include public searches. Serving only the files in `dist` omits the live search API.

Keeping the same browser profile, hostname and port matters. Investigations are stored in IndexedDB on the current origin. Bookmarks and preferences use local storage. Clearing site data removes them. There is no account, remote sync, background crawler or continuous monitoring service.

## Trace a public link or claim

Use the top field or **New investigation → Trace**. Paste a claim, public post permalink, video link or public article URL. Select the platform icons to adjust coverage, then **Trace claim**. The app reads public metadata for a link, extracts keywords and compares dated results. Private links and secrets do not belong in this field. The destination receives a metadata request and selected providers receive search terms. Hacker News can also receive the public post ID or article slug to locate direct shares.

Each service has a limited result window. Search results are candidates and may refer to a different event. Check the first match and the records behind each connection. On maps with more than 12 sources each row shows one platform. The first icon marks its earliest observed record. Horizontal position shows ordering. Use the histogram for elapsed time. An unavailable provider and an empty result are different outcomes in **Search coverage**.

**Refresh** adds newly found records, including older ones, and recomputes the timeline. Automatic polling defaults to two minutes while the public investigation is visible. Choose 1, 2, 5, 15 or 30 minutes, or turn it off. The interval is saved locally. Direct X, Reddit or YouTube API searches default to manual refresh to control quota use. This is periodic search with possible indexing delays. It does not receive a full stream of events. Previous records are retained across searches. A removed record is excluded from future automatic additions by URL. Updates stop at 500 records. The server does not monitor closed tabs.

### Direct platform access

Set the environment variables for your chosen providers in the shell that runs TraceLens, then restart the server. Keep credentials on the server and avoid the `VITE_` prefix. The **API** badges in the platform selector indicate which providers are configured. Run a search to confirm access.

| Service | With credentials | Without credentials |
| --- | --- | --- |
| X | [Recent search](https://docs.x.com/x-api/posts/search/introduction) and [post lookup](https://docs.x.com/x-api/posts/get-post-by-id) with `X_BEARER_TOKEN`. Recent searches cover seven days. The lookup can include referenced posts. | [Public post embeds](https://docs.x.com/x-for-websites/oembed-api) and Google News index results. A post ID timestamp is used only when its day agrees with the embed. |
| Reddit | [Approved OAuth access](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki) with a descriptive `REDDIT_USER_AGENT` and either `REDDIT_ACCESS_TOKEN` or `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` for a confidential app. Includes submission search, permalink lookup and available crosspost parents. | Public embed previews and an index query with very limited coverage. Some queries have no Reddit results. |
| YouTube | Enable [YouTube Data API v3](https://developers.google.com/youtube/data/guides/authentication) and set `YOUTUBE_API_KEY`. Searches videos and looks up individual uploads. | Public video title and author previews plus indexed video results. |

Additional searches use Google News, Hacker News and a public [Mastodon hashtag timeline](https://docs.joinmastodon.org/methods/timelines/) on mastodon.social. Google News items use the publisher domain for platform attribution and may link through an index redirect. Their timestamp and headline require confirmation. For Reddit and YouTube previews without a publication time, only dated matches enter the graph. Other public articles need a precise publication time with a timezone in the page metadata. The direct adapters can incur provider costs. Check your developer account's access and usage limits.

## Review or add records manually

1. Select **New investigation** and choose **Search online** for manual review. Describe the claim. Use short search keywords if the claim is long.
2. **Search online** queries the selected Google News RSS and Hacker News search endpoints on demand. Each provider returns up to 40 candidates from its available results. Check each headline, author, date and destination before inclusion. Search terms go to the providers. Availability, ordering and coverage vary. Google News links may redirect, so they may differ from publisher links.
3. Use **Manual entry** for articles, posts, images and clips from any platform. Include a UTC publication time, original wording and permalink. If a record cites an earlier item, enter that item's exact URL in **Cited source URL**. A link in the text can also match an existing record. In manual entry, a URL records a reference. Choose **Trace** for automatic lookups.
4. Use **Import JSON** for a dated collection or a prior non-demo JSON report. A downloadable template is available in the dialog. **Add sources** repeats a search or appends new records. Duplicate URLs are skipped. Each investigation holds up to 500 records.
5. Play the timeline, select a node, follow earlier and later evidence, and inspect the confidence breakdown and supporting records for each signal. The platform legend and map filters affect the map only. The overview and exports cover the entire investigation. The table has independent search, sort and filter controls.
6. Export JSON for analysis details and records, CSV for the full source list, or print the summary. Media files and previews are excluded from exports. Imports recalculate links and scores and mark the records as imported. A reimport may have a lower score than a direct search result.

## Evidence and uncertainty

The earliest candidate is the oldest dated record with a source URL, falling back to the earliest reported time when all links are absent. Other possible origins are flagged for tied timestamps or earlier unlinked reports. Provider times and manually supplied dates can be wrong. An earlier private, deleted or unindexed post may exist. No URL is independently authenticated.

Each record has at most one incoming edge. Solid edges represent citations supplied in a record or found in its text. A citation must point to an earlier record. Dashed edges are hypotheses. The algorithm prefers an earlier matching media reference or visually similar frame, then a shared link, then similar wording. Sharing a URL alone does not prove direct copying. Word similarity uses intersection over union with a 68% threshold and at least four distinct words of three characters or more in each set. A disconnected node indicates insufficient linking evidence.

Image files and browser-decodable clips up to 120 MB are analyzed on device. The app samples one image or three frames at 10%, 50% and 90% of the clip. The 64-bit difference hash compares adjacent luminance values in a 9 by 8 sample. A distance of at most six bits suggests a visual match. Blank signatures are ignored. A shared media URL is a separate clue. Cropping, compression and visually simple scenes can cause missed or spurious matches. This comparison does not detect deepfakes or authenticate media. Only a preview, file details and fingerprints are retained.

The timing signal looks for four distinct platform and account labels posting identical normalized wording within two minutes. The text must have at least 30 normalized characters. The largest qualifying window is shown. News syndication and organic resharing can create the same pattern. Treat all signals as leads for review.

### Origin confidence

| Evidence | Points |
| --- | --- |
| Dated permalink | 20 for manual, imported, index or page metadata and X embeds, 40 for direct API results or a simulated example |
| Direct citations to the candidate | 10 per distinct other account, up to 30 |
| Additional citing platforms | 10 each, up to 20 |
| Unique earliest timestamp with no chronological conflicts | 10 when there are at least two records |

The score is a transparent evidence rubric. 80–100 is high, 50–79 is moderate, and lower scores are low. It has no statistical calibration and makes no assessment of whether the claim is true.

## Import format

Use a JSON array or an object containing `title`, `claim` and `sources`. Publication times can be ISO 8601 timestamps with a time zone or Unix milliseconds. Optional fields include `url`, `cites`, `media` (a URL) and `frames` (up to three 16-character hexadecimal fingerprints).

```json
{
  "title": "Garden opening",
  "claim": "A new public garden will open in July.",
  "sources": [
    {"author": "Local Journal", "platform": "News", "type": "Article", "time": "2026-05-01T08:45:00Z", "text": "A new public garden will open in July.", "url": "https://example.org/garden"},
    {"author": "@localnews", "platform": "X", "type": "Post", "time": "2026-05-01T10:18:00Z", "text": "July opening for the new garden, according to Local Journal.", "url": "https://example.org/update", "cites": "https://example.org/garden"}
  ]
}
```

Supported types include Post, Article, Image and Video. Platform labels include X, Reddit, Telegram, Facebook, YouTube, News, Bluesky, Mastodon, Hacker News, Instagram, TikTok and Web. Platform labels can also classify manually supplied records.

## Development

The React and TypeScript interface lives in `src`. The analysis is in `src/model.ts`, media and persistence code in `src/data.ts`, the sample investigation in `src/demo.ts`, and the trace pipeline in `server/trace.ts`, and search adapters in `server/providers.ts` and `server/search.ts`.

- `npm test` checks evidence rules, import/export and provider parsers offline.
- `npm run build` performs type checks and produces the production bundle.
- With the app running, `npm run test:ui` uses an isolated headless Chrome profile. Set `BROWSER_CHANNEL=msedge` for Edge or `APP_URL` for another port. Set `LIVE_TEST=1` to include external searches for “Northern lights”, “NASA Artemis III” and a public X permalink. Screenshots are written under `.preview`.
- The silent test video in `tests/sample.webm` was generated locally with FFmpeg's testsrc2 source at 128×72, 5 fps for two seconds.
- `npm run format` formats the source and test files.

## Sample image

The built-in image generation tool produced [public/aurora.png](public/aurora.png) using the following prompt.

> Use case: photorealistic-natural. Asset type: A single wide landscape example photograph for a fictional image provenance demo. Create a stunning realistic night photograph from an elevated midtown Manhattan rooftop overlooking the illuminated New York City skyline with the distinctive Empire State Building slightly left of center and lower Manhattan in the distance, under a dramatic brilliant luminous emerald green, mint and teal aurora borealis ribbon streaming across a midnight navy star dotted sky. A hint of muted violet at the right horizon. Bright, rich, detailed warm gold and blue lit city windows and city lights. Believable handheld travel photography, beautiful balanced saturated colors, crisp detail with subtle atmospheric haze. Composition for a wide 2.5:1 cropped banner, panoramic, skyline covers the bottom 40%, brightest flowing rippling aurora band curves low just above the skyline, city and aurora visible together within the central horizontal strip. No watermarks, text, borders, labels, graphics, UI or people.
