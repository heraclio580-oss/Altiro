# Next release notes

Changes waiting for the next website publish and app builds (Android 1.0.22, iPhone 1.0.19).
Live now: Android 1.0.21, iPhone 1.0.18.

## Done, on audit-fixes
- **Strava route comparison:** a run the phone tracked only part of the way (paused in a pocket, say)
  takes Strava's whole map, elevation and no wrong splits, even when the two distances are close and
  the missed stretch lies along the way out. Runs from the last 30 days fix themselves on the next sync.
  Full suite passed (233/0).

- **SEO audit fixes (website only):** the Runna and Edge comparisons, the hybrid training guide and the
  changelog extended past 800 words with question headings and Article markup; the changelog brought up to
  Dec 19; the sitemap's dates now come from git at each deploy. Needs a website publish to count.
- **SEO, outside the repo (for you):** HSTS header and security headers can only come from Cloudflare
  (if the site is proxied); Enforce HTTPS in GitHub Pages settings.

- **HeyCatch update (heycatch.ai/agents.md):** SDK 0.8.5 -> 0.8.6 on every page; the /get page counted too;
  short links in the guide's platform format (/x X, /i Instagram, ...); the subscription webhook sends
  subscription_started over HTTP (Deno isn't Node). Needs a website publish (the revenuecat-webhook
  function is already redeployed in Supabase).

- **Reviews on the welcome screen / homepage:** "What real Altiro users have to say" -- the two 5-star App
  Store reviews (stars, their title, their own words shortened with "…", no names), "App Store review ·
  December 2026", and a link to all the reviews (not in the Android app). Spanish: translated, and says so.
  Live on the website; the apps get it with the next builds.

## Noted, not changed yet
- **Pyramid weights at light loads:** a light pyramid can repeat a weight ("30 · 30 · 35").

## To check
- A run with only the watch (no Altiro): its map should come in from Strava on the next sync.
