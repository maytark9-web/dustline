/* bot ride through every level: proves tracks are completable and gives par times */
const DL = require('../js/physics.js');
const LV = require('../js/levels.js');

function ride(ops, label) {
  const t = DL.buildTerrain(ops);
  const b = new DL.Bike(t);
  b.spawnOn(90);
  const finish = t.maxX - 420;
  const dt = 1 / 120;
  let time = 0, falls = 0, respawn = 0, cp = -1, maxKmh = 0;
  // checkpoints like the game
  const cps = [];
  let next = 1100;
  for (let x = 400; x < finish - 300; x += 30) {
    const g = t.sample(x);
    if (!g.solid || Math.abs(g.ny) < 0.94) continue;
    if (x < next) continue;
    cps.push(x); next = x + 1300;
  }
  for (let i = 0; i < 120 * 300; i++) {
    b.throttle = 1;
    b.brake = 0;
    if (!b.grounded) {
      const target = Math.atan2(b.vel.y, Math.max(60, b.vel.x));
      b.lean = (b.ang < target - 0.15) ? 1 : (b.ang > target + 0.35 ? -1 : 0);
    } else {
      b.lean = 0;
    }
    b.step(dt);
    time += dt;
    maxKmh = Math.max(maxKmh, b.kmh());
    if (b.crashed && respawn <= 0) { falls++; respawn = 0.85; }
    if (respawn > 0) { respawn -= dt; if (respawn <= 0) { b.spawnOn(cp >= 0 ? cps[cp] : 90); b.ang = 0; } }
    while (cp + 1 < cps.length && b.pos.x > cps[cp + 1]) cp++;
    if (b.pos.x >= finish) break;
    if (!isFinite(b.pos.x)) return { label, ok: false, time, falls };
  }
  return { label, ok: b.pos.x >= finish, time, falls, maxKmh, len: Math.round(t.maxX), cps: cps.length };
}

let allOk = true;
for (const L of LV.LEVELS) {
  const r = ride(L.ops, L.name);
  const par = 4.5 + r.len / 880;
  console.log(
    String(L.id).padStart(2), r.label.padEnd(12),
    r.ok ? 'FINISH' : 'STUCK ',
    'bot=' + r.time.toFixed(1) + 's',
    'par=' + par.toFixed(1) + 's',
    'gold=' + par.toFixed(1),
    'falls=' + r.falls,
    'max=' + r.maxKmh.toFixed(0) + 'km/h',
    'cps=' + r.cps
  );
  if (!r.ok) allOk = false;
}
const e = ride(LV.endlessOps(9).slice(0, 30), 'endless');
console.log('endless', e.ok ? 'FINISH' : 'STUCK', e.time.toFixed(1), 'falls', e.falls);
console.log(allOk ? 'ALL LEVELS COMPLETABLE' : 'SOME LEVELS STUCK');
