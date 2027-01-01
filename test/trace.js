const DL = require('../js/physics.js');
const ops = [
  { t: 'flat', len: 700 }, { t: 'ramp', len: 300, h: 170 }, { t: 'gap', len: 700 }, { t: 'flat', len: 2000 }
];
const t = DL.buildTerrain(ops);
const b = new DL.Bike(t);
b.spawnOn(60);
const dt = 1/120;
for (let i=0;i<720;i++){
  b.throttle = 1; b.brake = 0;
  b.lean = (!b.grounded && b.airTime > 0.04) ? 1 : 0;
  b.step(dt);
  if (i % 12 === 0) console.log((i*dt).toFixed(2),
    'x='+b.pos.x.toFixed(0), 'y='+b.pos.y.toFixed(0),
    'vx='+b.vel.x.toFixed(0), 'vy='+b.vel.y.toFixed(0),
    'ang='+(b.ang*180/Math.PI).toFixed(0), 'om='+b.omega.toFixed(1),
    'g='+(b.grounded?1:0), 'air='+b.airTime.toFixed(2), b.crashed?'CRASH':'');
  if (b.crashed) break;
}
console.log('terrain y at 900,1000,1200:', [900,1000,1200].map(x=>t.sample(x).y.toFixed(0)+'/'+t.sample(x).solid));
