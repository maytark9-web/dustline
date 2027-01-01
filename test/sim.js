/* node test/sim.js — headless physics checks */
const DL = require('../js/physics.js');
const LV = require('../js/levels.js');

function run(label, ops, seconds, inputs, opts = {}) {
  const t = DL.buildTerrain(ops);
  const bike = new DL.Bike(t, opts.stats);
  bike.spawnOn(opts.spawn || 60);
  const dt = 1 / 120;
  const steps = Math.round(seconds / dt);
  let maxSpeed = 0, crashes = 0, landed = 0, air = 0, tricks = [], maxAng = 0, maxRot = 0, prev = false;
  for (let i = 0; i < steps; i++) {
    const inp = inputs(i * dt, bike);
    bike.throttle = inp.gas ? 1 : 0;
    bike.brake = inp.brake ? 1 : 0;
    bike.lean = inp.lean || 0;
    bike.step(dt);
    maxSpeed = Math.max(maxSpeed, bike.speed());
    maxAng = Math.max(maxAng, Math.abs(bike.ang));
    maxRot = Math.max(maxRot, Math.abs(bike.rotAccum));
    if (bike.crashed && !prev) crashes++;
    prev = bike.crashed;
    if (bike.landedThisStep) { landed++; if (bike.trick && bike.trick.name) tricks.push(bike.trick.name); }
    if (!bike.grounded) air += dt;
    if (bike.crashed) break;
  }
  console.log(label.padEnd(20),
    'x=' + bike.pos.x.toFixed(0).padStart(6),
    'v=' + bike.kmh().toFixed(0).padStart(4),
    'max=' + (maxSpeed * 0.12).toFixed(0).padStart(4),
    'pitch=' + (maxAng * 180 / Math.PI).toFixed(0).padStart(4) + '°',
    'rot=' + (maxRot * 180 / Math.PI).toFixed(0).padStart(4) + '°',
    'crash=' + crashes, 'land=' + landed, 'air=' + air.toFixed(1),
    tricks.length ? 'tricks=' + tricks.join(',') : '');
  return { bike, crashes, maxSpeed, landed, air, tricks };
}

const tail = [{ t: 'flat', len: 4000 }];
run('flat throttle', [{ t: 'flat', len: 9000 }], 5, () => ({ gas: true }));
run('flat idle', [{ t: 'flat', len: 1000 }], 3, () => ({}));
run('rolling hills', [{ t: 'flat', len: 200 }, { t: 'hill', len: 500, h: 90 }, { t: 'flat', len: 200 },
  { t: 'dip', len: 400, h: 60 }, { t: 'hill', len: 600, h: 120 }, ...tail], 8, () => ({ gas: true }));
run('climb 25deg', [{ t: 'flat', len: 300 }, { t: 'slope', len: 700, rise: 330 }, ...tail], 7, () => ({ gas: true }));
run('climb 32deg', [{ t: 'flat', len: 300 }, { t: 'slope', len: 500, rise: 310 }, ...tail], 8, () => ({ gas: true }));
run('ramp+gap', [{ t: 'flat', len: 500 }, { t: 'ramp', len: 300, h: 70 }, { t: 'gap', len: 220 }, ...tail], 6, () => ({ gas: true }));
run('gap big', [{ t: 'flat', len: 500 }, { t: 'ramp', len: 320, h: 85 }, { t: 'gap', len: 320 }, ...tail], 6, () => ({ gas: true }));
run('wheelie hold', [{ t: 'flat', len: 6000 }], 3.5, (t) => ({ gas: true, lean: t > 1.0 ? 1 : 0 }));
run('brake', [{ t: 'flat', len: 4000 }], 5, (t) => ({ gas: t < 1.5, brake: t >= 1.5 }));
run('backflip try', [{ t: 'flat', len: 700 }, { t: 'ramp', len: 300, h: 70 }, { t: 'gap', len: 320 }, ...tail], 6,
  (t, b) => ({ gas: true, lean: (!b.grounded && b.airTime > 0.04) ? 1 : 0 }));
run('whoops', [{ t: 'flat', len: 600 }, { t: 'whoops', len: 700, n: 4, h: 16 }, ...tail], 7, () => ({ gas: true }));
run('endless chunk', LV.endlessOps(7).slice(0, 14), 14, () => ({ gas: true }));
