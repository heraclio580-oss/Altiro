# Store screenshots

Re-shoots the store screenshots (ten for the App Store, eight for Google Play) with a demo account, in English and Spanish, at the App Store's 6.7"
iPhone size (1290x2796) and Google Play's phone size (1080x1920), into `docs/store/screenshots/`.
Needs Playwright (`npm i -D playwright && npx playwright install chromium`, or set `CHROMIUM` to a Chrome
binary) and the site served locally:

```bash
npx serve www -l 8765 &          # or: cd www && python3 -m http.server 8765
npm run store-screenshots
```

`FRAME=light-mode node scripts/store-screenshots/compose.js` remakes just the frames with that in their name.
The 6.3" set (1179x2556) is the 6.7" one made smaller.

Captions are in `compose.js` (keep them in step with `docs/store/listing.md`). The demo account's profile is
in `capture.js`, and its workout history comes from the app's own plan engine (`demo-data.js`).

## The seven store pictures (from Dec 30, 2026)

What Altiro does for you, one idea a picture, for both stores -- these are the ones in `docs/store/screenshots/` now
(the earlier ten and eight, made by the scripts above, are in git's history). They use some of the screens above too, so:

```bash
npm run store-screenshots                                  # the screens (it also makes the earlier pictures: delete those)
node scripts/store-screenshots/six-demo-data.js
node scripts/store-screenshots/six-capture.js && LANG_CODE=es node scripts/store-screenshots/six-capture.js
node scripts/store-screenshots/six-compose.js
```

The second picture is a real run of the owner's, on a photo from that run (`story-photo.jpg`), used with their OK. Its
route (`story-route.json`) is only the shape shown on the picture, with no location.

The third is two more of the owner's workouts: a run (`track-map.png`, its map with the town, the road numbers and the
start left out, and `track-elev.png`) and an arm workout, whose card the app draws in each language.

The seventh is the owner's own best efforts, with badges the app works out from a made-up training history.
