const DL = require('../js/physics.js');
const t = DL.buildTerrain([{t:'flat',len:3000}]);
const b = new DL.Bike(t);
b.spawnOn(60);
console.log('spawn', b.pos, 'ground', t.sample(60).y);
const dt=1/120;
for(let i=0;i<30;i++){
  b.throttle=1;
  b.step(dt);
  console.log(i, 'x='+b.pos.x.toFixed(2),'y='+b.pos.y.toFixed(2),'vx='+b.vel.x.toFixed(1),'vy='+b.vel.y.toFixed(1),
   'ang='+(b.ang*180/Math.PI).toFixed(1),'w0c='+b.wheels[0].c.toFixed(2),'w0N='+b.wheels[0].N.toFixed(0),
   'spin='+b.wheels[0].spin.toFixed(1),'contact='+b.wheels[0].contact,'g='+b.grounded);
}
