# Next release notes

Changes waiting for the next website publish and app builds (Android 1.0.22, iPhone 1.0.19).
Live now: Android 1.0.21, iPhone 1.0.18.

## Done, on audit-fixes
- **Strava route comparison:** a run the phone tracked only part of the way (paused in a pocket, say)
  takes Strava's whole map, elevation and no wrong splits, even when the two distances are close and
  the missed stretch lies along the way out. Runs from the last 30 days fix themselves on the next sync.
  Full suite passed (233/0).

## Noted, not changed yet
- **Pyramid weights at light loads:** a light pyramid can repeat a weight ("30 · 30 · 35").

## To check
- A run with only the watch (no Altiro): its map should come in from Strava on the next sync.
