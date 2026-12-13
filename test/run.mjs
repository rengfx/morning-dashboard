// Test harness: fixtures × sections coverage table, plus ICS, time, and astronomy checks.
// Run: node test/run.mjs   (exit code 1 on any failure)

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { scoreDay, solarNoonMin } from '../lib/score.js';
import { pressureAt, daySeries, workPressure, pressureWindow, swingSpans } from '../public/js/pressure.js';
import { parseICS, eventsOn, parseGame } from '../lib/ics.js';
import { dstInfo, fm } from '../public/js/time.js';
import * as astro from '../public/js/astro.js';
import cfgMod from '../config/dashboard.config.js';
import { parseClasses, classesIn, scheduleUrl } from '../lib/hume.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = cfgMod;
let fails = 0;
const rows = [];

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function subset(exp, act, path = '') {
  const bad = [];
  for (const [k, v] of Object.entries(exp)) {
    const a = act ? act[k] : undefined;
    if (v && typeof v === 'object' && !Array.isArray(v)) bad.push(...subset(v, a, `${path}${k}.`));
    else if (!eq(v, a === undefined && v === null ? null : a)) bad.push(`${path}${k}: want ${JSON.stringify(v)} got ${JSON.stringify(a)}`);
  }
  return bad;
}

// ---- 1. scorer fixtures ----
const files = readdirSync(join(root, 'fixtures')).filter((f) => f.endsWith('.json')).sort();
const types = ['humeAM', 'humeDay', 'surf', 'sun', 'lakers', 'humePM', 'basketball', 'rollerblade'];
const table = [];
for (const f of files) {
  const fx = JSON.parse(readFileSync(join(root, 'fixtures', f), 'utf8'));
  if (!fx.input) continue; // raw source samples (e.g. hume-sample.json)
  const out = scoreDay(fx.input, cfg);
  const row = { fixture: f.replace('.json', ''), order: eq(out.order, fx.expected.order) ? 'pass' : 'FAIL' };
  const notes = [];
  if (row.order === 'FAIL') notes.push(`order: want ${fx.expected.order} got ${out.order}`);
  for (const t of types) {
    const exp = fx.expected.sections.find((s) => s.type === t);
    const act = out.sections.find((s) => s.type === t);
    if (!exp) { row[t] = act ? 'extra?' : '—'; if (act) notes.push(`${t}: not expected`); continue; }
    const bad = subset(exp, act);
    row[t] = bad.length ? 'FAIL' : 'pass';
    notes.push(...bad.map((b) => `${t}.${b}`));
  }
  if (fx.expected.banners) {
    const bad = subset({ b: fx.expected.banners }, { b: out.banners });
    row.banners = bad.length ? 'FAIL' : 'pass'; notes.push(...bad);
  } else row.banners = '—';
  if (notes.length) fails++;
  table.push(row);
  if (notes.length) rows.push(`  ${row.fixture}\n    ${notes.join('\n    ')}`);
}
console.log('\nSCORER · fixtures × sections');
console.table(table);
if (rows.length) console.log('Failures:\n' + rows.join('\n'));

// ---- 2. ICS, time, astronomy checks ----
const checks = [];
const check = (name, ok, info = '') => { checks.push({ check: name, result: ok ? 'pass' : 'FAIL', info }); if (!ok) fails++; };

const lakersText = readFileSync(join(root, 'fixtures/lakers-sample.ics'), 'utf8');
const lakers = parseICS(lakersText);
check('lakers feed complete', lakers.complete);
const g25 = eventsOn(lakers, '2026-10-25').map((e) => parseGame(e))[0];
check('Oct 25 tip-off 14:00 LA (Denver 15:00)', g25 && g25.tipoff === '14:00', JSON.stringify(g25));
check('Oct 25 away · Jazz · Delta Center · LOCAL', g25 && !g25.home && g25.opponentName === 'Jazz' && g25.arena === 'Delta Center' && g25.tv === 'LOCAL');
const g27 = eventsOn(lakers, '2026-10-27').map((e) => parseGame(e))[0];
check('Oct 27 20:00 home · Trail Blazers · NBC / Peacock', g27 && g27.tipoff === '20:00' && g27.home && g27.opponentName === 'Trail Blazers' && g27.arena === 'Crypto.com Arena' && g27.tv === 'NBC / Peacock', JSON.stringify(g27));
check('no Lakers game Oct 26', eventsOn(lakers, '2026-10-26').length === 0);
check('cut-off feed is rejected', parseICS(lakersText.slice(0, lakersText.length - 300)).complete === false);

const routine = parseICS(readFileSync(join(root, 'fixtures/routine-sample.ics'), 'utf8'));
const r = (d) => eventsOn(routine, d).filter((e) => /hume/i.test(e.title)).map((e) => `${e.start}-${e.end}`).join(',');
check('weekly Hume Oct 25 (PDT)', r('2026-10-25') === '07:00-10:00,16:00-19:00', r('2026-10-25'));
check('weekly Hume Nov 1 keeps 07:00 after DST', r('2026-11-01') === '07:00-10:00,16:00-19:00', r('2026-11-01'));
check('EXDATE removes Nov 8 AM', r('2026-11-08') === '16:00-19:00', r('2026-11-08'));
check('RECURRENCE-ID moves Nov 15 AM to 08:00', r('2026-11-15') === '08:00-10:00,16:00-19:00', r('2026-11-15'));
check('no Hume on a Tuesday', r('2026-10-27') === '', r('2026-10-27'));

check('DST: Oct 31 → back tonight', eq(dstInfo('2026-10-31'), { when: 'tonight', direction: 'back' }));
check('DST: Nov 1 → today', eq(dstInfo('2026-11-01'), { when: 'today', direction: 'back' }));
check('DST: Oct 30 → none', dstInfo('2026-10-30') === null);

// HUME classes (R18): recorded feed for Fri Nov 13
const hs = JSON.parse(readFileSync(join(root, 'fixtures/hume-sample.json'), 'utf8'));
const hl = parseClasses(hs, '2026-11-13', 'America/Los_Angeles');
check('hume: 16 classes; cancelled, private, next-day dropped', hl.length === 16 && !hl.some((c) => /Cancelled|Private|Next Day/.test(c.name)), String(hl.length));
check('hume: unix time → local 06:30 first, sorted', hl[0].start === '06:30' && hl.every((c, i) => !i || hl[i - 1].start <= c.start));
const ref = hl.find((c) => c.start === '08:00' && c.name === 'Reformer Pilates');
check('hume: 08:00 Reformer full, waitlist 3 (matches public page "Waitlist")', ref && ref.state === 'FULL' && ref.waitlist === 3 && ref.left === 0);
check('hume: "HUME" as host is hidden; end = start + duration', hl.find((c) => c.start === '16:00' && /Sculpt/.test(c.name)).host === null && hl[0].end === '07:30');
const in630 = classesIn(hl, '06:30', '08:30');
check('hume: window 06:30–08:30 → 3 classes that end by 08:30 (07:45 ends 08:35, 08:00 ends 08:50: hidden)', in630.length === 3 && in630.every((c) => c.end <= '08:30'), in630.map((c) => c.start + '-' + c.end).join(','));
check('hume: class ending exactly at window end is kept', classesIn(hl, '06:30', '07:50').map((c) => c.start).join(',') === '06:30,07:00,07:00');
check('hume: window 17:30–19:30 → 0 classes (17:00 starts before)', classesIn(hl, '17:30', '19:30').length === 0);
{ const one = parseClasses({ data: { classes: [{ id: 'AO4fuYFcg3E6SVbEqFvm', name: 'Vinyasa', start_time: Date.parse('2026-11-13T15:30:00Z') / 1000, duration: 60, max_capacity: 20, total_booked: 5 }, { id: 'x"><script>', name: 'Bad', start_time: Date.parse('2026-11-13T16:30:00Z') / 1000, duration: 60 }] } }, '2026-11-13', 'America/Los_Angeles');
  check('R51 class id kept (real 20-char id); unsafe id dropped', one[0].id === 'AO4fuYFcg3E6SVbEqFvm' && one[1].id === null, JSON.stringify(one.map((c) => c.id)));
  check('R51 config: web Sign Up link per class, no app link until tested', cfg.hume.classes.classUrl.endsWith('/schedule/checkout/{id}') && cfg.hume.classes.classAppUrl === null); }
let bad = null; try { parseClasses({ data: {} }, '2026-11-13', 'America/Los_Angeles'); } catch (e) { bad = e.message; }
check('hume: changed feed shape → clear error', /unexpected feed shape/.test(bad || ''), bad);
const su = new URL(scheduleUrl(cfg.hume.classes, '2026-11-13', 'America/Los_Angeles'));
check('hume: feed URL = local day in UTC (PST)', su.searchParams.get('startDateTime') === '2026-11-13T08:00:00.000Z' && su.searchParams.get('endDateTime') === '2026-11-14T07:59:59.000Z');
const su2 = new URL(scheduleUrl(cfg.hume.classes, '2026-11-01', 'America/Los_Angeles'));
check('hume: feed URL on DST day (PDT start, PST end)', su2.searchParams.get('startDateTime') === '2026-11-01T07:00:00.000Z' && su2.searchParams.get('endDateTime') === '2026-11-02T07:59:59.000Z');
const fri = JSON.parse(readFileSync(join(root, 'fixtures/2026-11-13-fri-real.json'), 'utf8')).input;
const sF = scoreDay({ ...fri, now: '07:10' }, cfg), amF = sF.sections.find((x) => x.type === 'humeAM');
check('hume scored: AM shows 3; all started at 07:10, none at 06:00', amF.classes.length === 3 && amF.classes.every((c) => c.started) && scoreDay({ ...fri, now: '06:00' }, cfg).sections[0].classes.every((c) => !c.started));
check('hume scored: no feed → classes null (section still renders)', scoreDay({ ...fri, humeClasses: null }, cfg).sections[0].classes === null);

// R19 / R20 windows
const tue = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-27-tue.json'), 'utf8')).input;
const noGame = scoreDay({ ...tue, lakers: null }, cfg);
check('R19 weekday default PM 17:30–21:00', noGame.sections.find((x) => x.type === 'humePM').end === '21:00');
const goAfter = scoreDay({ ...tue, lakers: { ...tue.lakers, tipoff: '16:00' } }, cfg).sections.find((x) => x.type === 'humePM');
check('R11 game 16:00–18:30 → Hume PM GO AFTER 18:30', goAfter.status === 'GO AFTER' && goAfter.goAfter === '18:30', goAfter.status);
const sat = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-31-sat-real.json'), 'utf8')).input;
const satLate = scoreDay({ ...sat, now: '19:05' }, cfg).sections.find((x) => x.type === 'humeDay');
check('R19 weekend: one block 07:00–19:00, passed at 19:05', satLate.start === '07:00' && satLate.end === '19:00' && satLate.passed === true);
const satCal = scoreDay({ ...sat, calendar: [{ title: 'Hume', start: '07:00', end: '10:00' }] }, cfg);
check('R19 weekend ignores Hume event times (open hours rule)', satCal.order.filter((t) => t.startsWith('hume')).join() === 'humeDay');
const thu = JSON.parse(readFileSync(join(root, 'fixtures/2026-11-12-thu-hoops.json'), 'utf8')).input;
const bk = scoreDay(thu, cfg).sections.find((x) => x.type === 'basketball');
check('R20 Basketball uses court weather (2 °F cooler than Venice)', bk.cells.temp.f === Math.round(scoreDay({ ...thu, park: null }, cfg).sections.find((x) => x.type === 'basketball').cells.temp.f - 2), JSON.stringify(bk.cells.temp));
check('R20 Basketball: no class list; place name set', bk.classes === undefined && bk.place === 'Live Oak Park');
const bkWet = scoreDay({ ...thu, park: { hourly: { ...thu.park.hourly, precipPct: thu.park.hourly.precipPct.map((v, i) => (i >= 19 ? 60 : v)) } } }, cfg).sections.find((x) => x.type === 'basketball');
check('R20 rain at the court → RAIN', bkWet.status === 'RAIN', bkWet.status);
const satHoops = scoreDay({ ...sat, calendar: [{ title: 'Basketball', start: '10:00', end: '12:00' }] }, cfg);
check('R20 weekend Basketball adds a section, keeps the Hume day', satHoops.order.includes('basketball') && satHoops.order.includes('humeDay'), satHoops.order.join());
{ const s = scoreDay(sat, cfg).sections.find((x) => x.type === 'sun');
  check('R21/R54 sun window 90 min centred on solar noon (Oct 31 PDT: noon 12:37 → 11:52–13:22)', s.start === '11:52' && s.end === '13:22' && s.uvPeakAt === '12:37', `${s.start}–${s.end} peak ${s.uvPeakAt}`); }

// R54 solar noon vs an independent method: the NOAA Solar Calculator spreadsheet (Meeus equation of time),
// not astro.js. Held-out dates: none of these were used to build the code. Venice lon −118.47, America/Los_Angeles.
{ const noaa = (date, lon, utcOffH) => {
    const R = Math.PI / 180, [y, mo, d] = date.split('-').map(Number);
    let t = 720 - 4 * lon + utcOffH * 60;
    for (let k = 0; k < 3; k++) {
      const T = (Date.UTC(y, mo - 1, d) / 864e5 + 2440587.5 + (t - utcOffH * 60) / 1440 - 2451545) / 36525;
      const L = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
      const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
      const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * R);
      const yv = Math.tan(eps / 2 * R) ** 2;
      const eot = 4 / R * (yv * Math.sin(2 * L * R) - 2 * e * Math.sin(M * R) + 4 * e * yv * Math.sin(M * R) * Math.cos(2 * L * R) - 0.5 * yv * yv * Math.sin(4 * L * R) - 1.25 * e * e * Math.sin(2 * M * R));
      t = 720 - 4 * lon - eot + utcOffH * 60;
    }
    return t; };
  const cases = [['2026-12-13', -8], ['2026-07-04', -7], ['2026-03-08', -7], ['2026-03-07', -8], ['2026-11-01', -8], ['2026-02-11', -8], ['2026-06-21', -7], ['2027-01-20', -8]];
  for (const [dt, off] of cases) {
    const got = solarNoonMin(dt, cfg.location, cfg.location.tz), want = noaa(dt, cfg.location.lon, off);
    check(`R54 solar noon ${dt} = ${fm(want)} (NOAA) ±15 s`, Math.abs(got - want) <= 0.25, `got ${fm(got)} (${got.toFixed(2)}) want ${want.toFixed(2)}`);
  }
  const dec = { ...sat, date: '2026-12-13', weekday: 'SUN' }, sd = scoreDay(dec, cfg).sections.find((x) => x.type === 'sun');
  check('R54 Sun Dec 13 2026: window 11:03–12:33, peak 11:48 (not on the hour)', sd.start === '11:03' && sd.end === '12:33' && sd.uvPeakAt === '11:48', `${sd.start}–${sd.end} @${sd.uvPeakAt}`);
  const jul = { ...sat, date: '2026-07-04', weekday: 'SAT' }, sj = scoreDay(jul, cfg).sections.find((x) => x.type === 'sun');
  check('R54 Sat Jul 4 2026 (PDT): peak ~12:58, window 12:13–13:43', sj.uvPeakAt === '12:58' && sj.start === '12:13' && sj.end === '13:43', `${sj.start}–${sj.end} @${sj.uvPeakAt}`);
  // Same hourly UV data, different dates → the window moves with the date. Old code gave the same HH:15 every time.
  const starts = ['2026-02-14', '2026-05-02', '2026-08-15', '2026-11-07'].map((dt) => scoreDay({ ...sat, date: dt }, cfg).sections.find((x) => x.type === 'sun').start);
  check('R54 window start follows the date, not the forecast hour (4 dates, same UV data → 4 different starts)', new Set(starts).size === 4, starts.join(' '));
  const f01 = JSON.parse(readFileSync(join(root, 'fixtures/2026-11-01-sun-real.json'), 'utf8')).input, s01 = scoreDay(f01, cfg).sections.find((x) => x.type === 'sun');
  check('R54 Nov 1: UV 3.7@11, 4.1@12, 3.7@13 → value at noon 11:37 ≈ 4.0 (between hours, ≤ hourly max)', s01.uvPeak >= 3.9 && s01.uvPeak <= 4.1, `${s01.uvPeak}@${s01.uvPeakAt}`);
  const f25 = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-25-sun-real.json'), 'utf8')).input, s25 = scoreDay(f25, cfg).sections.find((x) => x.type === 'sun');
  check('R54 Oct 25: UV 2.2@10 → 3.1@11 → sunscreen from 10:55 (to 5 min, not 11:00)', s25.sunscreen[0] === '10:55', JSON.stringify(s25.sunscreen)); }


// R29 walk home at closing (Fri Nov 13 evening: 20% at 20:00, 22% at 21:00, 25% at 22:00)
const evening = (pcts) => ({ ...tue, lakers: null, hourly: { ...tue.hourly, precipPct: tue.hourly.precipPct.map((v, i) => (i in pcts ? pcts[i] : 0)) } });
const wk1 = scoreDay(evening({ 18: 14, 19: 17, 20: 20, 21: 22, 22: 25 }), cfg).sections.find((x) => x.type === 'humePM');
check('R29 weekday PM ends 21:00 (close): "Walk home 21:00: 22% rain, rising."', /Walk home 21:00: 22% rain, rising\./.test(wk1.advice), wk1.advice);
const wk2 = scoreDay(evening({ 21: 55 }), cfg).sections.find((x) => x.type === 'humePM');
check('R29 ≥40% → "Rain on the walk home at 21:00 (55%)", no duplicate "Rain after"', /Rain on the walk home at 21:00 \(55%\)/.test(wk2.advice) && !/Rain after 21:00/.test(wk2.advice), wk2.advice);
const wk3 = scoreDay(evening({}), cfg).sections.find((x) => x.type === 'humePM');
check('R29 dry evening → just "Dry." (no repeat)', wk3.advice.startsWith('Dry.') && !/Walk home/.test(wk3.advice), wk3.advice);
const wk6 = scoreDay(evening({ 18: 30 }), cfg).sections.find((x) => x.type === 'humePM');
check('R29 rain early in the block, dry at 21:00 → "Walk home 21:00: dry."', /Walk home 21:00: dry\./.test(wk6.advice), wk6.advice);
const wk4 = scoreDay({ ...evening({ 20: 60 }), calendar: [{ title: 'Hume', start: '17:30', end: '19:30' }] }, cfg).sections.find((x) => x.type === 'humePM');
check('R29 block ending before close (19:30) → no walk-home note', !wk4.walkHome && !/Walk home|walk home/.test(wk4.advice), wk4.advice);
const wk5 = scoreDay({ ...sat, now: '09:00', hourly: { ...sat.hourly, precipPct: sat.hourly.precipPct.map((v, i) => (i === 19 ? 45 : v)) } }, cfg).sections.find((x) => x.type === 'humeDay');
check('R29 weekend day block ends 19:00 (close) → walk-home note', wk5.walkHome && wk5.walkHome.at === '19:00' && /walk home at 19:00 \(45%\)/.test(wk5.advice), wk5.advice);

// R36 low UV from (first time after the peak that UV < 3)
{ const f25 = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-25-sun-real.json'), 'utf8')).input;
  const s25 = scoreDay(f25, cfg).sections.find((x) => x.type === 'sun');
  check('R36 Oct 25: UV 3.1@15 → 2.2@16 → low UV from 15:05; sunscreen ends 15:05', s25.lowUvFrom === '15:05' && s25.sunscreen[1] === '15:05', JSON.stringify([s25.lowUvFrom, s25.sunscreen]));
  const f01 = JSON.parse(readFileSync(join(root, 'fixtures/2026-11-01-sun-real.json'), 'utf8')).input;
  check('R36 Nov 1: UV 3.7@13 → 2.6@14 → 13:40', scoreDay(f01, cfg).sections.find((x) => x.type === 'sun').lowUvFrom === '13:40');
  const low = scoreDay({ ...f25, hourly: { ...f25.hourly, uv: f25.hourly.uv.map((v) => Math.min(v, 2.5)) } }, cfg).sections.find((x) => x.type === 'sun');
  check('R36 peak UV under 3 → "ALL DAY", no sunscreen window', !low || (low.lowUvFrom === 'ALL DAY' && low.sunscreen === null), low && JSON.stringify([low.lowUvFrom, low.sunscreen])); }

// R39 rollerblade (evening, boardwalk): ≥60°F, wind <10 mph, rain <20 %, path dry 3 h, starts every 30 min to 20:30
{ const base = { ...tue, lakers: null };
  const rb = (over, extra = {}) => scoreDay({ ...base, ...extra, hourly: { ...base.hourly, ...over } }, cfg).sections.find((x) => x.type === 'rollerblade');
  const ok = rb({});
  check('R39 sunset 18:10 → first start 18:30 (next half hour); 62°F, 7 mph → GO 18:30–19:30', ok.status === 'GO' && ok.start === '18:30' && ok.end === '19:30', ok.status + ' ' + ok.start);
  check('R39 starts every 30 min, none after 20:30', ok.goodStarts.every((t) => t <= '20:30') && ok.goodStarts.includes('19:30'), ok.goodStarts.join(' '));
  check('R39 rain 40 % at 18–19 h → first good start 20:00 (a 19:30 start runs into the 19 h rain)', rb({ precipPct: base.hourly.precipPct.map((v, i) => (i === 18 || i === 19 ? 40 : 0)) }).start === '20:00', rb({ precipPct: base.hourly.precipPct.map((v, i) => (i === 18 || i === 19 ? 40 : 0)) }).start);
  const cold = rb({ tempF: base.hourly.tempF.map((v) => Math.min(v, 59)) });
  check('R39 59°F all evening → TOO COLD (need 60°F)', cold.status === 'TOO COLD' && /need 60°F/.test(cold.advice), cold.advice);
  const windy = rb({ windMph: base.hourly.windMph.map(() => 11) });
  check('R39 wind 11 mph → WINDY "need under 10"', windy.status === 'WINDY' && /need under 10/.test(windy.advice), windy.advice);
  const wet = rb({ precipMm: base.hourly.tempF.map((v, i) => (i === 16 ? 2 : 0)) });
  check('R39 2 mm rain at 16:00 → path wet; first start 20:00 (3 dry hours before)', wet.status === 'GO' && wet.start === '20:00', wet.status + ' ' + wet.start);
  check('R39 Basketball evening → no rollerblade section', !scoreDay({ ...base, calendar: [{ title: 'Basketball', start: '19:00', end: '22:00' }] }, cfg).sections.some((x) => x.type === 'rollerblade'));
  const late = scoreDay({ ...base, now: '19:20' }, cfg).sections.find((x) => x.type === 'rollerblade');
  check('R39 at 19:20 → 19:30 next start (earlier ones gone)', late.start === '19:30', late.start);
  const after = scoreDay({ ...base, now: '20:50' }, cfg).sections.find((x) => x.type === 'rollerblade');
  check('R39 after 20:45 → no start left, status shows the last checked slot, no GO', after.status !== 'GO', after.status);
  const kc = scoreDay(base, { ...cfg, rollerblade: { ...cfg.rollerblade, weightLb: 180 } }).sections.find((x) => x.type === 'rollerblade').kcal;
  check('R39 calories above rest: (7.5−1) × 81.6 kg × 1 h ≈ 530 kcal', kc === 530, String(kc)); }

// R42 ocean advisory banner (every day) · R44 JEFIT tag
{ const sunR = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-25-sun-real.json'), 'utf8')).input;
  const adv = scoreDay({ ...sunR, rain72hMm: 10.1, lastRain: '2026-10-24T15:00' }, cfg).banners.find((b) => b.kind === 'ocean');
  check('R42 10.1 mm, last rain Sat 15:00 → banner "UNTIL TUE 16:00 · 10.1 mm in 72 h"', adv && /UNTIL TUE 16:00 · 10\.1 mm in 72 h/.test(adv.text), adv && adv.text);
  const wkAdv = scoreDay({ ...tue, rain72hMm: 4, lastRain: '2026-10-27T05:00' }, cfg).banners.find((b) => b.kind === 'ocean');
  check('R42 weekday (no Surf section) still gets the ocean banner', wkAdv && !scoreDay(tue, cfg).sections.some((x) => x.type === 'surf'));
  check('R42 under 2.5 mm → no banner', !scoreDay({ ...tue, rain72hMm: 1.1, lastRain: '2026-10-27T05:00' }, cfg).banners.some((b) => b.kind === 'ocean'));
  const mon = scoreDay({ ...tue, weekday: 'MON' }, cfg).sections.find((x) => x.type === 'humeAM');
  const sat = scoreDay(JSON.parse(readFileSync(join(root, 'fixtures/2026-10-31-sat-real.json'), 'utf8')).input, cfg).sections.find((x) => x.type === 'humeDay');
  check('R44 Sat day block "JEFIT A", Mon AM "JEFIT B", Tue none, PM none', mon.workout === 'JEFIT B' && sat.workout === 'JEFIT A' && /^TBDL/.test(sat.workoutMoves) && /^HIP THRUST/.test(mon.workoutMoves) && !scoreDay(tue, cfg).sections.find((x) => x.type === 'humeAM').workout && !scoreDay({ ...tue, weekday: 'MON' }, cfg).sections.find((x) => x.type === 'humePM').workout); }

// R47 pressure swing (real Venice values, 2026-11-15 02:00 and 2026-11-18 07:00)
{ const ps = (pr) => scoreDay({ ...tue, pressure: pr }, cfg);
  const f = ps({ hPa: 1016, d24: 7.5, next: { d24: 1.0, at: '2026-10-28T02:00' } });
  check('R47 +7.5 hPa in 24 h → FLAG + banner "+7.5 hPa in last 24 h"', f.pressure.level === 'FLAG' && f.banners.some((b) => b.kind === 'pressure' && /\+7\.5 hPa in last 24 h/.test(b.text)), JSON.stringify(f.banners));
  const c = ps({ hPa: 1019, d24: 4.1, next: { d24: -4.1, at: '2026-10-28T06:00' } });
  check('R47 ±4.1 → WATCH, no banner', c.pressure.level === 'WATCH' && !c.banners.some((b) => b.kind === 'pressure'));
  const n = ps({ hPa: 1015, d24: -1.0, next: { d24: -5.3, at: '2026-10-28T06:00' } });
  check('R47 swing coming (−5.3 by WED 06:00) → FLAG, banner names the time', n.pressure.level === 'FLAG' && n.banners.some((b) => /coming · −5\.3 hPa by WED 06:00/.test(b.text)), JSON.stringify(n.banners));
  check('R47 calm day → CALM; no data → no pressure block', ps({ hPa: 1017, d24: 0.6, next: null }).pressure.level === 'CALM' && scoreDay(tue, cfg).pressure === null); }

// R48 no rollerblade on lifting days · R49 work-hours pressure (Torrance)
{ const rbOn = (wd) => scoreDay({ ...tue, weekday: wd }, cfg).sections.some((x) => x.type === 'rollerblade');
  check('R48 rollerblade: Tue yes, Mon/Wed (lifting) no', rbOn('TUE') && !rbOn('MON') && !rbOn('WED'));
  const T = Array.from({ length: 72 }, (_, h) => `2026-10-${String(26 + Math.floor(h / 24))}T${String(h % 24).padStart(2, '0')}:00`);
  const P = T.map((_, h) => (h < 24 ? 1018 : 1018 - (h - 24) * 0.3));
  const w = workPressure(T, P, '2026-10-27', '08:30', '17:00');
  check('R49 workPressure: hours 08–17, worst 24-h change −5.1 at 17:00, range 2.7', w && w.worst.d24 === -5.1 && w.worst.at.endsWith('17:00') && w.range === 2.7, JSON.stringify(w));
  check('R49 daySeries: 24 values for the day', daySeries(T, P, '2026-10-27').length === 24 && daySeries(T, P, '2026-10-27')[0] === 1018);
  const pa = pressureAt(T, P, 30);
  check('R47 pressureAt: −1.8 in last 24 h, next 24 h swing −7.2', pa.d24 === -1.8 && pa.next.d24 === -7.2, JSON.stringify(pa));
  const o = scoreDay({ ...tue, pressure: { hPa: 1017, d24: 1, next: null }, workPressure: { place: 'Torrance', start: '08:30', end: '17:00', hPa: 1016, worst: { d24: -5.1, at: '2026-10-27T17:00' }, range: 2.7 } }, cfg);
  check('R49 Torrance −5.1 → work FLAG + banner "TORRANCE 08:30–17:00 · −5.1 hPa / 24 h at 17:00"', o.pressure.work.level === 'FLAG' && o.banners.some((b) => /TORRANCE 08:30–17:00 · −5\.1 hPa \/ 24 h at 17:00/.test(b.text)), JSON.stringify(o.banners)); }

// R52 pressure detail window + swing spans
{ const T = Array.from({ length: 96 }, (_, h) => new Date(Date.UTC(2026, 10, 18, h)).toISOString().slice(0, 13) + ':00');
  const P = T.map((_, h) => (h < 40 ? 1020 : h < 52 ? 1020 - (h - 40) * 0.6 : 1012.8));
  const win = pressureWindow(T, P, 36);
  check('R52 window: 24 h back + 48 h ahead = 73 values, now at 24, starts 2026-11-18T12:00', win.v.length === 73 && win.nowAt === 24 && win.start === '2026-11-18T12:00', JSON.stringify([win.v.length, win.nowAt, win.start]));
  const sp = swingSpans(win, 5);
  check('R52 spans: one FLAG span, from 2026-11-20T01:00, peak −7.2 hPa', sp.length === 1 && sp[0].from === '2026-11-20T01:00' && sp[0].peak === -7.2, JSON.stringify(sp));
  check('R52 spans: none at a 9 hPa limit; empty for no window', swingSpans(win, 9).length === 0 && swingSpans(null, 5).length === 0); }

check('R53 JEFIT link is a jefit.com page (universal link opens the app)', /^https:\/\/www\.jefit\.com\//.test(cfg.jefitUrl));

// Astronomy: reference values (Venus inferior conjunction 2026-10-24; full Moon 2026-10-26).
const jd = (iso) => astro.julian(new Date(iso));
const he = astro.helio('earth', jd('2026-10-24T07:00:00Z')), hv = astro.helio('venus', jd('2026-10-24T07:00:00Z'));
const dl = Math.abs(((he.lon - hv.lon + 540) % 360) - 180);
check('Venus–Earth longitude < 2° on Oct 24 (inferior conjunction)', dl < 2, `${dl.toFixed(2)}°`);
const full = astro.nextPhase(new Date('2026-10-20T00:00:00Z'), 180);
check('full Moon on Oct 26 UTC', full.toISOString().startsWith('2026-10-26'), full.toISOString());
// Published times (calendar-12.com, checked 2026-10-31): full 10-26 04:13Z, last qtr 11-01 20:30Z, new 11-09 07:03Z, first qtr 11-17 11:49Z.
for (const [name, deg, ref] of [['full', 180, '2026-10-26T04:13Z'], ['last quarter', 270, '2026-11-01T20:30Z'], ['new', 0, '2026-11-09T07:03Z'], ['first quarter', 90, '2026-11-17T11:49Z']]) {
  const got = astro.nextPhase(new Date('2026-10-20T00:00:00Z'), deg), mins = Math.abs(got - new Date(ref)) / 60000;
  check(`${name} Moon within 30 min of published`, mins <= 30, `${mins.toFixed(0)} min off`);
}
const VEN = { lat: 33.985, lon: -118.47 };
const altNight = astro.moonAltAz(new Date('2026-10-26T05:00:00Z'), VEN).alt; // Oct 25 22:00 PDT
const altDay = astro.moonAltAz(new Date('2026-10-25T17:00:00Z'), VEN).alt;   // Oct 25 10:00 PDT
check('full-ish Moon high at 22:00, below horizon at 10:00', altNight > 20 && altDay < 0, `${altNight.toFixed(1)}° / ${altDay.toFixed(1)}°`);
const sunNoon = astro.sunAltAz(new Date('2026-10-25T19:45:00Z'), VEN).alt;
check('Sun altitude near local noon ≈ 43°', Math.abs(sunNoon - 43) < 2, `${sunNoon.toFixed(1)}°`);
const rs = astro.riseSet(new Date('2026-10-25T07:00:00Z'), VEN);
check('sunrise ≈ 07:05 PDT Oct 25 (±4 min)', Math.abs(rs.riseMin - (7 * 60 + 5)) <= 4, `${Math.round(rs.riseMin)} min`);

// R22 sky events (references: forecastbar.com Mars–Jupiter 2026-11-16 02:04Z 1.19°; whenthecurveslineup.com Moon–Saturn Nov 20 ≈5.7°)
const SE = await import('../public/js/skyevents.js');
const ven = { lat: 33.985, lon: -118.47 };
let best = { s: 99 };
for (let t = Date.parse('2026-11-13T00:00Z'); t < Date.parse('2026-11-19T00:00Z'); t += 3600e3) {
  const m = astro.planetAltAz('mars', new Date(t), ven), j = astro.planetAltAz('jupiter', new Date(t), ven);
  const s = Math.hypot(((m.lon - j.lon + 540) % 360) - 180, m.lat - j.lat); if (s < best.s) best = { s, t };
}
check('Mars–Jupiter closest within 1 day of 2026-11-16 02:04Z, gap within 0.5° of 1.19°', Math.abs(best.t - Date.parse('2026-11-16T02:04Z')) < 864e5 && Math.abs(best.s - 1.19) < 0.5, `${new Date(best.t).toISOString()} ${best.s.toFixed(2)}°`);
const evA = SE.findSkyEvents({ fromDate: '2026-11-11', days: 4, obs: ven });
check('sky: thin Moon after sunset on Nov 11 (seen and photographed)', evA.some((e) => e.date === '2026-11-11' && /Thin Moon after sunset/.test(e.title)), evA.map((e) => e.date + ' ' + e.title).join('; '));
check('sky: Jupiter + Mars listed once (best day only)', evA.filter((e) => /Jupiter and Mars/.test(e.title)).length === 1);
const evB = SE.findSkyEvents({ fromDate: '2026-11-19', days: 3, obs: ven });
const sat20 = evB.find((e) => e.title === 'Moon near Saturn');
check('sky: Moon near Saturn on Nov 20 evening (published 5.7°)', sat20 && sat20.date === '2026-11-20' && parseFloat(sat20.detail) < 7, sat20 && sat20.detail);
const clouds = { start: '2026-11-11T00:00', pct: Array.from({ length: 168 }, (_, i) => (i === 17 ? 90 : i === 41 ? 45 : 10)) };
const evC = SE.findSkyEvents({ fromDate: '2026-11-11', days: 2, obs: ven, clouds });
check('sky: 90% cloud → cloudy (grey), 45% → partly', evC.find((e) => e.date === '2026-11-11' && /Thin/.test(e.title)).sky === 'cloudy' && evC.find((e) => e.date === '2026-11-12' && /Thin/.test(e.title)).sky === 'partly', evC.map((e) => e.sky).join());
check('sky: no cloud data → "unknown" (no label)', evA.every((e) => e.sky === 'unknown'));
const plt = SE.planetsTonight({ date: '2026-11-12', obs: ven });
check('sky: Saturn in the evening, Venus before dawn (Nov 12)', plt[0].body === 'saturn' && plt.some((p) => p.body === 'venus' && p.from >= '04:00'), plt.map((p) => p.body + ' ' + p.from).join(', '));

// R25 where to look
const P3 = await import('../public/js/pier3d.js');
const satMs = SE.planetsTonight({ date: '2026-11-12', obs: ven }).find((p) => p.body === 'saturn').bestMs;
const w3 = P3.pier3dSvg({ body: 'saturn', ms: satMs, obs: ven });
check('where: Saturn at best time = planet position (S, 57° up, 6 fists)', Math.round(w3.pos.alt) === 57 && /Face S \(18[01]°\) and look 57° up, about 6 fists/.test(P3.lookText('saturn', w3.pos)), P3.lookText('saturn', w3.pos));
check('where: SVG names the object and its direction', w3.svg.includes('SATURN') && /S 18[01]°/.test(w3.svg));
check('where: below the horizon → says so, no sight line', /below the horizon/.test(P3.lookText('venus', { alt: -5, az: 100 })) && !P3.pier3dSvg({ body: 'venus', ms: Date.parse('2026-11-13T04:00Z'), obs: ven }).svg.includes('fists'));

const ssN = P3.lastSunset(satMs, ven);
check('R26 last sunset before Saturn 21:02 = Nov 12 ~16:51, WSW', ssN && Math.abs(ssN.ms - Date.parse('2026-11-13T00:51Z')) < 4 * 60e3 && astro.compass(ssN.az) === 'WSW', ssN && new Date(ssN.ms).toISOString() + ' ' + ssN.az.toFixed(0));
const ssM = P3.lastSunset(Date.parse('2026-11-15T13:46Z'), ven);
check('R26 morning event (Sun 05:46) → previous evening sunset (Sat)', ssM && new Date(ssM.ms).toISOString().startsWith('2026-11-15T00:'), ssM && new Date(ssM.ms).toISOString());
check('R26 sunset drawn in the 3D scene', w3.svg.includes('SUNSET') && w3.sunset);

// R28 Hume log (localStorage stand-in)
{ const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const HL = await import('../public/js/humelog.js');
  HL.toggle('2026-11-09', 'am'); HL.toggle('2026-11-12', 'am'); HL.toggle('2026-11-12', 'pm'); HL.toggle('2026-11-15', 'day'); HL.toggle('2026-11-16', 'am');
  check('humelog: week Mon 9 – Sun 15 counts 4 (Mon 16 is next week)', HL.weekCount('2026-11-12') === 4 && HL.weekCount('2026-11-16') === 1, `${HL.weekCount('2026-11-12')} / ${HL.weekCount('2026-11-16')}`);
  HL.toggle('2026-11-12', 'pm');
  check('humelog: second tap removes the mark', !HL.marks('2026-11-12').pm && HL.marks('2026-11-12').am === true && HL.weekCount('2026-11-12') === 3);
  HL.toggle('2026-11-13', 'am'); HL.toggle('2026-11-13', 'am');
  check('humelog: clear by hand → amKeep set, not counted as a visit', HL.marks('2026-11-13').amKeep === true && !HL.marks('2026-11-13').am && HL.weekCount('2026-11-13') === 3);
  HL.toggle('2026-11-14', 'day'); HL.toggle('2026-11-14', 'day2');
  check('humelog: weekend VISIT 1 + VISIT 2 count as 2 visits', HL.weekCount('2026-11-14') === 5, String(HL.weekCount('2026-11-14')));
  HL.resetDay('2026-11-14');
  HL.resetDay('2026-11-13');
  check('humelog: RESET DAY clears marks and keep flags', Object.keys(HL.marks('2026-11-13')).length === 0);
  globalThis.localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  check('humelog: blocked storage → no crash, toggle returns false', HL.toggle('2026-11-12', 'am') === false && HL.weekCount('2026-11-12') === 0);
  delete globalThis.localStorage; }

// R32 true horizon (Copernicus GLO-90): known landmarks from the pier end
const HZ = await import('../public/js/horizon.js');
check('horizon: N hills 1.45° · San Gabriels (60°) 1.36° · Palos Verdes (156°) 0.73° · open sea W = 0', HZ.horizonAt(0) === 1.45 && HZ.horizonAt(60) === 1.36 && HZ.horizonAt(156) === 0.73 && HZ.horizonAt(240) === 0);
check('horizon: wraps and interpolates (−3° = 357°; 1.5° between rays)', HZ.horizonAt(-3) === HZ.horizonAt(357) && Math.abs(HZ.horizonAt(1.5) - (1.45 + 1.46) / 2) < 1e-9);
check('horizon: Santa Monica Mtns (330°) 2.19° · Malibu coast rises from 282° · no provisional values', HZ.horizonAt(330) === 2.19 && HZ.horizonAt(279) === 0 && HZ.horizonAt(282) === 0.32 && !/PROVISIONAL/.test(HZ.HORIZON.built));
check('horizon: no hill above 2.5° (old hand-drawn line reached 5°)', Math.max(...HZ.HORIZON.alt) < 2.5, String(Math.max(...HZ.HORIZON.alt)));
check('where: object above 0° but under the hills → "behind the hills"', /behind the hills .*ENE, 0\.8° up; the hills reach 1\.\d° there/.test(P3.lookText('moon', { az: 66, alt: 0.8 })), P3.lookText('moon', { az: 66, alt: 0.8 }));
const fullEv = SE.findSkyEvents({ fromDate: '2026-11-23', days: 2, obs: ven }).find((e) => /Full Moon/.test(e.title));
check('sky: full Moon time = when it clears the hills', fullEv && /Clears the hills/.test(fullEv.detail), fullEv && fullEv.detail);

// R33 first NBA tip-off (ESPN scoreboard, recorded Sat 2026-11-14 / Sun 2026-11-15)
{ const NB = await import('../lib/nba.js'); const ns = JSON.parse(readFileSync(join(root, 'fixtures/nba-sample.json'), 'utf8'));
  const sa = NB.parseScoreboard(ns.sat, 'America/Los_Angeles'), su = NB.parseScoreboard(ns.sun, 'America/Los_Angeles');
  check('nba: Sat first tip 16:00 DEN @ NO, 5 games (postponed dropped, unsorted feed sorted)', sa.first.tip === '16:00' && sa.first.matchup === 'DEN @ NO' && sa.count === 5, JSON.stringify(sa.first) + ' ' + sa.count);
  check('nba: Sun first tip 10:00 IND @ PHI (before Lakers 13:00)', su.first.tip === '10:00' && su.first.matchup === 'IND @ PHI');
  check('nba: no games → null; changed feed → clear error', NB.parseScoreboard({ events: [] }, 'America/Los_Angeles') === null && (() => { try { NB.parseScoreboard({}, 'UTC'); return false; } catch (e) { return /unexpected feed shape/.test(e.message); } })());
  const lv = NB.parseScoreboard(ns.live, 'America/Los_Angeles').games;
  check('nba: games list — final "DEN 123 – NO 111 · Final", live "DAL 74 – CLE 70 · Q3 5:12", not started = no score', lv[0].score === 'DEN 123 – NO 111' && lv[0].detail === 'Final' && lv[1].score === 'DAL 74 – CLE 70' && lv[1].detail === 'Q3 5:12' && lv[2].score === null && lv[2].detail === null, JSON.stringify(lv.map((g) => [g.score, g.detail])));
  const sun2 = NB.parseScoreboard(ns.sun, 'America/Los_Angeles').games, lacG = sun2.find((g) => g.home === 'LAC');
  check('sports: Sun CHA @ LAC is a Clippers home game at Intuit Dome (ticket link applies)', lacG && lacG.tip === '13:30' && lacG.venue === 'Intuit Dome' && cfg.nba.tickets.LAC.includes('seatgeek.com'));
  const rams = NB.teamGames(ns.nflSun, 'NFL', ['LAR'], 'America/Los_Angeles');
  check('sports: NFL filter keeps only Rams (LAR @ ARI 13:05, away)', rams.length === 1 && rams[0].tip === '13:05' && rams[0].league === 'NFL' && rams[0].isHome === false, JSON.stringify(rams.map((r) => [r.matchup, r.tip])));
  check('sports: Dodgers offseason → no MLB games, no error', NB.teamGames({ events: [] }, 'MLB', ['LAD'], 'America/Los_Angeles').length === 0);
  const fb = NB.teamScheduleGames(ns.uclaFb, 'UCLA FB', 'UCLA', '2026-11-13', 'America/Los_Angeles');
  check('ucla: Fri Nov 13 18:00 ILL @ UCLA (02:00Z Sat) lands on the Pacific date, home, final 31–17', fb.length === 1 && fb[0].tip === '18:00' && fb[0].isHome && fb[0].score === 'ILL 17 – UCLA 31' && fb[0].detail === 'Final', JSON.stringify(fb));
  check('ucla: Sat Nov 14 → no football game (bye)', NB.teamScheduleGames(ns.uclaFb, 'UCLA FB', 'UCLA', '2026-11-14', 'America/Los_Angeles').length === 0);
  const bb = NB.teamScheduleGames(ns.uclaBb, 'UCLA BB', 'UCLA', '2026-11-16', 'America/Los_Angeles');
  check('ucla: Mon Nov 16 19:00 LBSU @ UCLA at Pauley, not started', bb.length === 1 && bb[0].tip === '19:00' && bb[0].venue === 'Pauley Pavilion' && bb[0].state === 'pre' && bb[0].score === null);
  check('tickets: keys are league-scoped (UCLA FB vs UCLA BB; Rams at Chargers ≠ Clippers link)', cfg.nba.tickets['UCLA FB:UCLA'].includes('football') && cfg.nba.tickets['UCLA BB:UCLA'].includes('basketball') && !cfg.nba.tickets['NFL:LAC'] && cfg.nba.tickets.LAC.includes('clippers'));
  check('lakers tv: Spectrum game → on plan; Prime Video only → not on plan; Spectrum + NBC → on plan, also NBC; no game → null',
    NB.lakersTv(ns.lakersTv, '2026-11-15', 'America/Los_Angeles').onPlan === true
    && JSON.stringify(NB.lakersTv(ns.lakersTv, '2026-11-28', 'America/Los_Angeles')) === '{"onPlan":false,"national":["Prime Video"]}'
    && JSON.stringify(NB.lakersTv(ns.lakersTv, '2026-11-18', 'America/Los_Angeles')) === '{"onPlan":true,"national":["NBC"]}'
    && NB.lakersTv(ns.lakersTv, '2026-11-20', 'America/Los_Angeles') === null);
  check('nba: URL uses the local date', NB.scoreboardUrl(cfg.nba.scoreboardUrl, '2026-11-14').endsWith('?dates=20261114')); }

// ---- 3. fetchers with a fake network (no real API calls) ----
const { buildDay } = await import('../lib/fetch.js');
const SECRET = 'https://p01-caldav.icloud.com/published/2/SECRET-TOKEN-123';
const fxR = JSON.parse(readFileSync(join(root, 'fixtures/2026-10-31-sat-real.json'), 'utf8')).input;
const hrs = (d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`);
const days = ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'];
const fake = {
  'api.open-meteo.com': {
    hourly: {
      time: days.flatMap(hrs),
      temperature_2m: days.flatMap(() => fxR.hourly.tempF), precipitation_probability: days.flatMap(() => fxR.hourly.precipPct),
      precipitation: days.flatMap((d) => Array(24).fill(d === '2026-10-30' ? 0.2 : 0)), uv_index: days.flatMap(() => fxR.hourly.uv),
      wind_speed_10m: days.flatMap(() => fxR.hourly.windMph), wind_direction_10m: days.flatMap(() => fxR.hourly.windDir),
      pressure_msl: days.flatMap((d, i) => Array.from({ length: 24 }, (_, h) => 1015 + i + h * 0.1)),
    },
    daily: { time: days, sunrise: days.map((d) => `${d}T07:11`), sunset: days.map((d) => `${d}T18:01`) },
  },
  'marine-api.open-meteo.com': { hourly: { time: days.flatMap(hrs), swell_wave_height: days.flatMap(() => fxR.marine.swellFt), swell_wave_period: days.flatMap(() => fxR.marine.swellPeriodS), swell_wave_direction: days.flatMap(() => fxR.marine.swellDirDeg) } },
  'api.tidesandcurrents.noaa.gov': { predictions: [{ t: '2026-10-30 20:12', v: '-0.323', type: 'L' }, { t: '2026-10-31 06:51', v: '3.168', type: 'L' }, { t: '2026-10-31 13:26', v: '5.492', type: 'H' }, { t: '2026-11-01 04:03', v: '3.813', type: 'H' }] },
};
const realFetch = globalThis.fetch;
const humeHits = [], omMulti = [];
globalThis.fetch = async (url) => {
  const u = new URL(url);
  if (url === SECRET) return new Response(readFileSync(join(root, 'fixtures/routine-sample.ics'), 'utf8'));
  if (u.hostname === 'nbaschedules.com') return new Response('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:x'); // cut off on purpose
  if (u.hostname === 'site.api.espn.com') return new Response(JSON.stringify(JSON.parse(readFileSync(join(root, 'fixtures/nba-sample.json'), 'utf8')).sat));
  if (u.hostname === 'widget-api-tkaeguucxq-uc.a.run.app') { humeHits.push(url); return new Response(readFileSync(join(root, 'fixtures/hume-sample.json'), 'utf8')); }
  if (u.hostname === 'api.open-meteo.com' && (u.searchParams.get('latitude') || '').includes(',')) { omMulti.push(url); const a = fake[u.hostname]; return new Response(JSON.stringify([a, { ...a, hourly: { ...a.hourly, pressure_msl: a.hourly.pressure_msl.map((v) => v - 1) } }])); } // 2 locations → array (real API)
  if (fake[u.hostname]) return new Response(JSON.stringify(fake[u.hostname]));
  return new Response('nope', { status: 404 });
};
const { day, errors } = await buildDay({ ICS_URL: SECRET.replace('https:', 'webcal:') }, cfg, new Date('2026-10-31T16:55:00Z'));
const { day: dNext } = await buildDay({ ICS_URL: SECRET }, cfg, new Date('2026-10-31T16:55:00Z'), 1);
const { day: dPrev } = await buildDay({ ICS_URL: SECRET }, cfg, new Date('2026-10-31T16:55:00Z'), '-1');
const { day: dFar } = await buildDay({ ICS_URL: SECRET }, cfg, new Date('2026-10-31T16:55:00Z'), 99);
globalThis.fetch = realFetch;
check('fetch: local date + now from UTC', day.date === '2026-10-31' && day.now === '09:55' && day.weekday === 'SAT', `${day.date} ${day.now}`);
check('fetch: 24 hourly rows for today', day.hourly.time.length === 24 && day.hourly.tempF[12] === fxR.hourly.tempF[12]);
check('fetch: sunrise/sunset from daily', day.sun.rise === '07:11' && day.sun.set === '18:01');
check('fetch: tide dayOffsets', JSON.stringify(day.tide.hilo.map((x) => x.dayOffset)) === '[-1,0,0,1]');
check('fetch: 72 h rain sum', Math.abs(day.rain72hMm - 4.8) < 0.01, String(day.rain72hMm));
check('fetch: webcal ICS read, no Hume on Saturday', Array.isArray(day.calendar) && day.calendar.length === 0);
check('fetch: cut-off Lakers feed → error, no game', day.lakers === null && errors.some((e) => e.source === 'lakers' && /cut off/.test(e.message)), JSON.stringify(errors));
check('fetch: DST banner input', JSON.stringify(day.dst) === '{"when":"tonight","direction":"back"}');
check('fetch: NBA first tip read, no error', day.nba && day.nba.first.tip === '16:00' && !errors.some((e) => e.source === 'nba'), JSON.stringify(day.nba && day.nba.first));
check('fetch: HUME feed read for that day only, no error', humeHits.length === 4 && Array.isArray(day.humeClasses) && day.humeClasses.length === 0 && !errors.some((e) => e.source === 'hume classes'), `${humeHits.length} calls`);
const blob = JSON.stringify({ day, errors, scored: scoreDay(day, cfg) });
check('day +1: Nov 1, no "now", Sunday', dNext.date === '2026-11-01' && dNext.now === null && dNext.weekday === 'SUN' && dNext.offset === 1);
check('day +1: weekly Hume events from the calendar', dNext.calendar.map((e) => e.start).join(',') === '07:00,16:00', JSON.stringify(dNext.calendar));
check('day +1: 24 hourly rows of that day; DST banner "today"', dNext.hourly.time.length === 24 && JSON.stringify(dNext.dst) === '{"when":"today","direction":"back"}');
check('day −1: Oct 30, tides shifted to that day', dPrev.date === '2026-10-30' && dPrev.tide.hilo.some((x) => x.dayOffset === 0 && x.t === '20:12'));
check('R49 fetch: Torrance rides in the forecast request (2 locations), Fri gets work pressure, Sat none, no extra error', omMulti.length >= 4 && dPrev.workPressure && dPrev.workPressure.place === 'Torrance' && dPrev.pressureDay.work.length === 24 && dPrev.pressureDay.home[0] === 1017 && dPrev.pressureDay.work[0] === 1016 && !day.workPressure && day.pressure && !errors.some((e) => /pressure/.test(e.source)), JSON.stringify([omMulti.length, dPrev.workPressure, day.pressure]));
check('day offset is clamped to +6', dFar.offset === 6 && dFar.date === '2026-11-06');
const sNext = scoreDay(dNext, cfg);
check('day +1 scored: no NOW / PASSED flags', sNext.sections.every((x) => !x.now && !x.passed));
check('secret ICS_URL never in output', !blob.includes('SECRET-TOKEN') && !blob.includes('icloud'));

// ---- 4. key gate ----
const { onRequest: gate } = await import('../functions/_middleware.js');
const nxt = () => new Response('OK'), genv = { ACCESS_KEY: 'k3y' };
check('gate: no key → 401', (await gate({ request: new Request('https://d.x/'), env: genv, next: nxt })).status === 401);
check('gate: wrong key → 401', (await gate({ request: new Request('https://d.x/?key=bad'), env: genv, next: nxt })).status === 401);
const g3 = await gate({ request: new Request('https://d.x/?key=k3y'), env: genv, next: nxt });
check('gate: right key → cookie + redirect', g3.status === 302 && /HttpOnly/.test(g3.headers.get('set-cookie')));
check('gate: cookie → page', (await gate({ request: new Request('https://d.x/api/today', { headers: { cookie: g3.headers.get('set-cookie').split(';')[0] } }), env: genv, next: nxt })).status === 200);
check('gate: /api/health and /robots.txt stay public', (await gate({ request: new Request('https://d.x/api/health'), env: genv, next: nxt })).status === 200 && (await gate({ request: new Request('https://d.x/robots.txt'), env: genv, next: nxt })).status === 200);
check('gate: key saved with a trailing newline still works', (await gate({ request: new Request('https://d.x/?key=k3y'), env: { ACCESS_KEY: 'k3y\n' }, next: nxt })).status === 302);
check('gate: off when ACCESS_KEY unset', (await gate({ request: new Request('https://d.x/'), env: {}, next: nxt })).status === 200);

console.log('\nICS · TIME · ASTRONOMY · FETCH · GATE');
console.table(checks);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
