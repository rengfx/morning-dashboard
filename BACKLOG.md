# Backlog

## You (to go live) — see DEPLOY.md

- [x] Publish Routine calendar → `ICS_URL` (2026-11-11)
- [x] GitHub repo `rengfx/morning-dashboard`, code pushed (2026-11-11)
- [x] Cloudflare Pages project, live at `morning-dashboard-cdr.pages.dev`; `ICS_URL` + `ACCESS_KEY` set; `/api/health` all OK (2026-11-11)
- [x] Cloudflare side of `dash.darinwilliams.com` (CNAME setup started) (2026-11-11)
- [x] IONOS: CNAME `dash` → `morning-dashboard-cdr.pages.dev` added; public DNS resolves; Cloudflare check started (2026-11-11). Wait for the "Active" email.
- [ ] Phone: open the key link once, Add to Home Screen

## Open questions

- **B1 Travel to Hume** — walk, bike, or car? Changes `hume.windNoMph`. Default 15 mph.
- **B2 Hume default windows** — 06:30–08:30 / 17:30–19:30 are used only on days with no Routine event.
- **B3 Rain limits** — 20 % "note", 40 % "no". Confirm after a week.
- [x] **B4 DNS** — IONOS (DNS, web, and email). Dashboard uses a CNAME at IONOS + key gate (D19).
- **B6 Pressure levels** — FLAG 5 hPa / WATCH 3 hPa in 24 h are start values. Tune after a few weeks of how you feel vs the line.
- **B5 Planet motion on Sky** — true motion now (Earth moves ~1° a day). Faster planet clock or a year mode later?
- **B6 Lakers record / last result** — not in the ICS feed. Would need a scores API.

## First week after going live

- Check the live Open-Meteo numbers against what you see at the beach. Tune surf thresholds.
- Check `swell_wave_height` is in feet with `length_unit=imperial` (fixture data assumed feet).
- Watch the first real `DATA LATE` events and how often each source fails.

## Later


- Lakers TV: check the first "✓ ALSO NBC" game (Tue Nov 17, vs Hornets) — if it is blacked out on Spectrum, change the rule so a national TV channel wins.

- Rollerblade limits set 2026-11-14: 60 °F, 10 mph, 20:30. Weight via ?w= on the phone (R40); optional daily Shortcut from Apple Health.

- SeatGeek direct app link: needs the team's performer ID (`seatgeek.com/e/performers/<id>` is a universal link). SeatGeek blocked the lookup (403). Could test on the phone like the HUME link.

- [x] Bug: weather fetch timed out (8 s) on 2026-11-14 and 2026-11-18. Fixed 2026-11-18: forecast timeout 25 s (D62).

- Pier panorama photo as background (Door 3, not chosen).

- Hume log sync across devices (Cloudflare KV; needs a KV namespace in the Pages project). Marks are per browser now.

- Pier view: bright stars and constellations (only Moon and planets now).
- Sky notes: meteor showers and eclipses (not computed now).
- Basketball: the court has lights? LIGHT shows "~ DARK" after sunset; remove the mark if the court is lit.

- HUME classes Door 3 (not chosen 2026-11-11): `/hume.ics` as a separate iPhone calendar. Needs the key in the link and a filter (~100 classes a week).
- HUME classes: watch the first week for feed changes (DATA LATE · hume classes).

- 12-hour time option (offered 2026-11-11, not asked for yet).

- Second "later" surf windows: confirm the dashed-outline display with real data.
- Moon-height histogram: mark moonrise / moonset times.
- Lakers TV: the feed only names national TV; local games show `LOCAL`.

## Done (2026-12-13 session)

- Sun window on solar noon, to the minute (R54, D67). Root cause: peak = hour of max hourly UV → window always HH:15–HH:45. Now peak = solar noon from date + location (Dec 13: 11:03–12:33 @11:48). Sunscreen start to 5 min. Tests: 13 new R54 checks vs the NOAA spreadsheet method on 8 held-out dates (±15 s); 5 fixture sun windows updated. All pass.

## Done (2026-11-21 session)

- Tap the JEFIT tag to open the JEFIT app (R53).

## Done (2026-11-19 session)

- Tap the pressure banner to open a detail panel: 72 h graph, 24-h change bars, swing times, work hours (R52). Tests: 8 fixtures + 146 checks, all pass.

## Done (2026-11-18 session)

- Each class links to its own Sign Up page (R51). App-link test page `/open-class.html` (8 guesses), opened from a TEST ↗ link inside the dashboard. Result (Darin, 07:56): all 8 open only the app home → test link and page removed; web Sign Up links stay (D64). Bug fixed: the test page opened from chat showed 'Private page.' (other browser, no key cookie).

- Pressure line + swing banner (R47; FLAG 5 hPa / WATCH 3 hPa in 24 h).
- No rollerblade on lifting/basketball days (R48); Torrance work-hours pressure, pressure chart, whole-day Gantt (R49); ✕ hide for Surf/Rollerblade (R50). Bug fixed: Open-Meteo requests from Cloudflare with no cached copy took > 8 s → forecast timeout 25 s, Torrance merged into the same request (D61, D62); this also fixes the old 'weather: timeout'. Tests: 8 fixtures + 140 checks, all pass.

## Done (2026-11-16 session)

- WENT block shrinks to one line, every day, tap to open (R46, replaces R30).

## Done (2026-11-15 session)

- Lakers TV on-plan / national (R41); ocean advisory top banner (R42, bug fix); WATCH ↗ to NBA app (R43); JEFIT tags (R44; D53 3-day full body A/B/C); exercise list next to the tag (R45). Tests: 8 fixtures + 130 checks, all pass.

## Done (2026-11-14 session)

- First NBA tip-off line (R33); expandable games list + started classes removed (R34); weekend VISIT 1/2 (R35); LOW UV FROM (R36); SPORTS line with Rams/Dodgers + SeatGeek tickets (R37); UCLA FB/BB + local-venue ticket rule (R38); rollerblade evening section (R39; limits 60 °F / 10 mph / 20:30); weight on the phone via ?w= (R40). Tests: 8 fixtures + 125 checks, all pass.

## Done (2026-11-13 session)

- Morning block hides when done (R27), Hume log with weekly count (R28), walk home at closing (R29), went = hide on weekdays (R30), RESET DAY, LIVE where-to-look (R31), true horizon from terrain (R32, all 360° measured). Tests: 8 fixtures + 97 checks, all pass.
- HUME app opens directly: `humeprojects://` (confirmed on the phone).

## Done (2026-11-12 session)

- Hume windows (R19), Basketball (R20), 90-min sun + water temp (R21), sky notes + planets tonight (R22), chart grid + peak dots (R23), pier view (R24), where to look (R25), sunset reference (R26). Tests: 8 fixtures + 80 checks, all pass.

## Done (2026-11-11 session)

- Day navigation (D21).
- HUME classes in the Hume windows (R18, D22). Tests: 7 fixtures + 57 checks, all pass.

## Done (2026-10-31 session)

- Scorer R1–R17, ICS reader, fetchers, `/api/today`, Today page, Sky page with real positions.
- Home Screen app files: manifest, icons, service worker (offline last-good data).
- Key gate fallback for login.
- Tests: 6 fixtures (3 real weekends) + 37 checks, all pass.
- Fixed in preview: rain-later off by one, header wrap, moon % on previewed days, RAIN cell cut off, 4 label overlaps, stale dev server.
