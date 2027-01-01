/* DUSTLINE — physics core (no DOM).
   Rigid-body bike on a heightfield: suspension travel per wheel, wheel spin with
   grip/slip, rider weight shift. Crashes come from the simulation, not triggers. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DL = root.DL || {};
  Object.assign(root.DL, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DX = 8;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /* ------------------------------------------------------------------ terrain */

  function Terrain(points) {
    this.pts = points;
    this.minX = points[0].x;
    this.maxX = points[points.length - 1].x;
    this.minY = Infinity; this.maxY = -Infinity;
    for (var i = 0; i < points.length; i++) {
      if (points[i].y < this.minY) this.minY = points[i].y;
      if (points[i].y > this.maxY) this.maxY = points[i].y;
    }
  }

  Terrain.prototype.indexAt = function (x) {
    var pts = this.pts, lo = 0, hi = pts.length - 1;
    if (x <= pts[0].x) return 0;
    if (x >= pts[hi].x) return hi - 1;
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (pts[mid].x <= x) lo = mid; else hi = mid;
    }
    return lo;
  };

  Terrain.prototype.sample = function (x) {
    var pts = this.pts;
    if (x < pts[0].x || x > pts[pts.length - 1].x) return { y: -1e9, nx: 0, ny: 1, solid: false };
    var i = this.indexAt(x), a = pts[i], b = pts[i + 1];
    if (!a.solid || !b.solid) return { y: a.y, nx: 0, ny: 1, solid: false };
    var span = (b.x - a.x) || 1;
    var t = (x - a.x) / span;
    var y = a.y + (b.y - a.y) * t;
    var dx = b.x - a.x, dy = b.y - a.y;
    var l = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / l, ny = dx / l;
    if (ny < 0) { nx = -nx; ny = -ny; }
    return { y: y, nx: nx, ny: ny, solid: true };
  };

  function buildTerrain(ops, opt) {
    opt = opt || {};
    var dx = opt.dx || DX;
    var pts = [];
    var x = opt.x || 0, y = opt.y || 0;
    pts.push({ x: x, y: y, solid: true });
    for (var k = 0; k < ops.length; k++) {
      var op = ops[k];
      var len = op.len;
      var n = Math.max(1, Math.round(len / dx));
      var step = len / n;
      var y0 = y;
      for (var i = 1; i <= n; i++) {
        var t = i / n;
        var py = y0, solid = op.t !== 'gap';
        switch (op.t) {
          case 'flat': py = y0; break;
          case 'slope': py = y0 + op.rise * t; break;
          case 'hill': py = y0 + op.h * Math.sin(Math.PI * t); break;
          case 'dip': py = y0 - op.h * Math.sin(Math.PI * t); break;
          case 'whoops': py = y0 + op.h * Math.sin(Math.PI * 2 * (op.n || 3) * t); break;
          case 'ramp': py = y0 + op.h * Math.pow(t, op.p || 1.7); break;
          case 'wave': py = y0 + op.h * Math.sin(Math.PI * t) * Math.cos(Math.PI * (op.n || 2) * t); break;
          case 'gap': py = y0; break;
          default: py = y0;
        }
        pts.push({ x: x + step * i, y: py, solid: solid });
      }
      x += len;
      y = pts[pts.length - 1].y;
    }
    return new Terrain(pts);
  }

  /* ------------------------------------------------------------------ bike */

  var BIKE_DEFAULTS = {
    gravity: 1500,
    mass: 1,
    inertia: 300,
    wheelBase: 44,
    wheelR: 12,
    suspLen: 11,
    travel: 10,
    extendRate: 900,
    driveTorque: 1.5,
    springK: 300,
    springC: 34,
    engineTorque: 60000,
    brakeTorque: 12000,
    wheelInertia: 22,
    grip: 1.2,
    slipK: 300,
    rollResist: 1.5,
    drag: 0.0015,
    leanGround: 20000,
    leanAir: 1400,
    weightShift: 8,
    dampAir: 1.15,
    dampGround: 3.0,
    bounce: 0.04,
    maxSpeed: 1250,
    maxSpin: 170
  };

  function Bike(terrain, stats) {
    this.terrain = terrain;
    this.stats = Object.assign({}, BIKE_DEFAULTS, stats || {});
    this.pos = { x: 0, y: 0 };
    this.vel = { x: 0, y: 0 };
    this.ang = 0;
    this.omega = 0;
    this.throttle = 0;
    this.brake = 0;
    this.lean = 0;
    this.crashed = false;
    this.airTime = 0;
    this.rotAccum = 0;
    this.grounded = false;
    this.rearContact = false;
    this.frontContact = false;
    this.landedThisStep = 0;
    this.trick = null;
    this.events = [];
    this.suspComp = 0;
    var S = this.stats;
    this.wheels = [
      { rear: true, lx: -S.wheelBase / 2, c: 0, spin: 0, contact: false, x: 0, y: 0, N: 0, slip: 0, vt: 0 },
      { rear: false, lx: S.wheelBase / 2, c: 0, spin: 0, contact: false, x: 0, y: 0, N: 0, slip: 0, vt: 0 }
    ];
  }

  Bike.prototype.place = function (x, y, ang) {
    this.pos.x = x; this.pos.y = y;
    this.vel.x = 0; this.vel.y = 0;
    this.ang = ang || 0;
    this.omega = 0;
    this.crashed = false;
    this.airTime = 0;
    this.rotAccum = 0;
    for (var i = 0; i < 2; i++) { this.wheels[i].c = 0; this.wheels[i].spin = 0; }
  };

  Bike.prototype.spawnOn = function (x) {
    var g = this.terrain.sample(x);
    this.place(x, g.y + this.stats.wheelR + this.stats.suspLen + 3, 0);
  };

  Bike.prototype.speed = function () { return Math.sqrt(this.vel.x * this.vel.x + this.vel.y * this.vel.y); };
  Bike.prototype.kmh = function () { return Math.abs(this.vel.x) * 0.12; };

  Bike.prototype.step = function (dt) {
    var S = this.stats, b = this;

    if (b.crashed) {
      b.vel.y -= S.gravity * dt;
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.omega *= (1 - 1.2 * dt);
      b.ang += b.omega * dt;
      var gw = b.terrain.sample(b.pos.x);
      if (gw.solid && b.pos.y < gw.y + 10) {
        b.pos.y = gw.y + 10;
        b.vel.y = Math.abs(b.vel.y) * 0.22;
        b.vel.x *= 0.8;
        b.omega *= 0.65;
      }
      if (b.pos.y < b.terrain.minY - 400) { b.vel.y = 0; b.pos.y = b.terrain.minY - 400; }
      return;
    }

    var ca = Math.cos(b.ang), sa = Math.sin(b.ang);
    var upx = -sa, upy = ca;
    var Fx = 0, Fy = -S.gravity * S.mass, T = 0;
    var grounded = false;
    b.landedThisStep = 0;

    /* rider weight shift moves the centre of mass fore/aft */
    var leanAuth0 = clamp(Math.abs(b.vel.x) / 320, 0, 1);
    var comOff = b.lean * S.weightShift * leanAuth0;   /* + = rider shifts back, nose lifts */
    T += (comOff * ca) * (S.gravity * S.mass);

    for (var wi = 0; wi < 2; wi++) {
      var w = b.wheels[wi];
      var ax = w.lx * ca, ay = w.lx * sa;                 /* attach point on the chassis */

      /* --- suspension travel: the wheel slides along the body's up axis --- */
      var wpx = b.pos.x + ax + upx * (-(S.suspLen - w.c));
      var wpy = b.pos.y + ay + upy * (-(S.suspLen - w.c));
      var g = b.terrain.sample(wpx);
      var pen = g.solid ? (g.y + S.wheelR) - wpy : -1e9;

      if (pen > 0) {
        var want = Math.min(S.travel, w.c + pen);
        w.c = want;
        wpx = b.pos.x + ax + upx * (-(S.suspLen - w.c));
        wpy = b.pos.y + ay + upy * (-(S.suspLen - w.c));
        var left = g.solid ? (g.y + S.wheelR) - wpy : 0;
        if (left > 0.4) {                                  /* bottomed out */
          b.pos.y += left * 0.9;
          var vnb = b.vel.x * g.nx + b.vel.y * g.ny;
          if (vnb < 0) {
            b.vel.x -= g.nx * vnb * (1 + S.bounce);
            b.vel.y -= g.ny * vnb * (1 + S.bounce);
          }
          wpy = b.pos.y + ay + upy * (-(S.suspLen - w.c));
        }
      } else if (pen < -0.5) {
        w.c = Math.max(0, w.c - Math.min(-pen, S.extendRate * dt));
        wpx = b.pos.x + ax + upx * (-(S.suspLen - w.c));
        wpy = b.pos.y + ay + upy * (-(S.suspLen - w.c));
      }

      var cd = (w.c - w.cPrev) / dt;
      w.cPrev = w.c;
      w.x = wpx; w.y = wpy;
      w.pen = Math.max(0, pen);
      w.contact = g.solid && pen > -1.2;

      var rx = wpx - b.pos.x, ry = wpy - b.pos.y;
      var cvx = b.vel.x - b.omega * ry;
      var cvy = b.vel.y + b.omega * rx;

      if (w.contact) {
        grounded = true;
        var Fs = S.springK * w.c + S.springC * clamp(cd, -1600, 1600);
        Fs = clamp(Fs, 0, 9000);
        w.N = Fs;
        /* suspension pushes the chassis along the body up axis at the attach point */
        Fx += upx * Fs; Fy += upy * Fs;
        T += ax * (upy * Fs) - ay * (upx * Fs);

        var tx = g.ny, ty = -g.nx;
        var vt = cvx * tx + cvy * ty;
        w.vt = vt;
        var mu = S.grip * Fs;

        var thrust = 0;
        if (w.rear && b.throttle > 0) {
          var revLim = 1 - 0.6 * clamp(Math.abs(vt) / S.maxSpeed, 0, 1);
          thrust += b.throttle * (S.engineTorque / S.wheelR) * revLim;
        }
        if (b.brake > 0) {
          var dir = vt > 4 ? 1 : (vt < -4 ? -1 : 0);
          thrust -= b.brake * (S.brakeTorque / S.wheelR) * dir;
        }
        var Ft = clamp(thrust, -mu, mu);
        w.slip = thrust - Ft;
        Fx += tx * Ft; Fy += ty * Ft;
        T += (rx * (ty * Ft) - ry * (tx * Ft)) * S.driveTorque;
        w.spin = vt / S.wheelR + clamp(w.slip * 0.02, -14, 14);
      } else {
        w.N = 0;
        if (w.rear && b.throttle > 0) w.spin += (b.throttle * 26 - w.spin * 0.6) * dt;
        else w.spin *= (1 - 0.5 * dt);
      }
    }

    b.grounded = grounded;
    b.rearContact = b.wheels[0].contact;
    b.frontContact = b.wheels[1].contact;
    b.suspComp = (b.wheels[0].c + b.wheels[1].c) / 2;

    /* pitch assist, measured against the slope under the bike:
       the rider holds the bike level with the ground unless you ask for a wheelie */
    if (grounded) {
      var gA1 = b.terrain.sample(b.pos.x - 22), gA2 = b.terrain.sample(b.pos.x + 22);
      var s1 = gA1.solid ? Math.atan2(-gA1.nx, gA1.ny) : 0;
      var s2 = gA2.solid ? Math.atan2(-gA2.nx, gA2.ny) : 0;
      var slopeA = (s1 + s2) / 2;
      var hiL = slopeA + 0.20 + (b.lean > 0 ? 0.95 : 0);
      var loL = slopeA - 0.30 - (b.lean < 0 ? 0.60 : 0);
      if (b.ang > hiL) {
        T -= (b.ang - hiL) * 250000;
        if (b.omega > 0.9) b.omega = 0.9;
      } else if (b.ang < loL) {
        T += (loL - b.ang) * 250000;
        if (b.omega < -0.9) b.omega = -0.9;
      }
    }

    /* lean: on the ground the rider's weight does most of it, in the air it is a gyro */
    var leanAuth = clamp(Math.abs(b.vel.x) / 320, 0, 1);
    T += b.lean * (grounded ? S.leanGround * leanAuth : S.leanAir);
    /* at walking pace the bike cannot loop over itself */
    if (grounded && Math.abs(b.vel.x) < 140 && Math.abs(b.ang) > 0.42) {
      T -= Math.sign(b.ang) * 42000;
    }
    T -= b.omega * (grounded ? S.dampGround : S.dampAir);

    /* air stability: with no lean input the bike settles toward its flight path,
       so bumps do not flip you. Leaning still spins you for flips. */
    if (!grounded && b.lean === 0 && Math.abs(b.ang) < 1.35) {
      var flight = Math.atan2(b.vel.y, b.vel.x);
      if (b.vel.x > 60) T += normAngle(flight - b.ang) * 520;
    }

    /* landing assist: near the dirt, ease toward the slope angle (never mid-flip) */
    if (!grounded && b.airTime > 0.06 && Math.abs(b.ang) < 1.3) {
      var gA = b.terrain.sample(b.pos.x);
      if (gA.solid) {
        var dist = b.pos.y - (gA.y + S.wheelR);
        if (dist < 78) {
          var slopeAng = Math.atan2(-gA.nx, gA.ny);
          T += normAngle(slopeAng - b.ang) * 1300 * (1 - Math.max(0, dist) / 78);
        }
      }
    }

    var sp = Math.sqrt(b.vel.x * b.vel.x + b.vel.y * b.vel.y);
    Fx -= b.vel.x * sp * S.drag;
    Fy -= b.vel.y * sp * S.drag;

    b.vel.x += (Fx / S.mass) * dt;
    b.vel.y += (Fy / S.mass) * dt;
    b.pos.x += b.vel.x * dt;
    b.pos.y += b.vel.y * dt;
    b.omega += (T / S.inertia) * dt;
    b.omega = clamp(b.omega, -16, 16);
    b.ang += b.omega * dt;

    /* hard floor: never let the chassis sink through the surface */
    var gi = b.terrain.sample(b.pos.x);
    if (gi.solid && b.pos.y < gi.y + 6) {
      b.pos.y = gi.y + 6;
      if (b.vel.y < 0) b.vel.y = 0;
    }

    b.vel.x = clamp(b.vel.x, -2400, 2400);
    b.vel.y = clamp(b.vel.y, -2400, 2400);

    /* air time and flip tracking */
    if (!grounded) {
      b.airTime += dt;
      b.rotAccum += b.omega * dt;
    } else {
      if (b.airTime > 0.3) {
        b.landedThisStep = b.airTime;
        var absr = Math.abs(b.rotAccum);
        var flipName = null;
        if (absr > Math.PI * 1.6) {
          var flips = Math.round(absr / (Math.PI * 2)) || 1;
          flipName = (b.rotAccum > 0 ? 'BACKFLIP' : 'FRONTFLIP') + (flips > 1 ? ' x' + flips : '');
        }
        b.trick = { air: b.airTime, rot: b.rotAccum, name: flipName };
        b.events.push('land');
      }
      b.airTime = 0;
      b.rotAccum = 0;
    }

    /* crash: the rider's head or body is through the dirt */
    var headL = { x: -3, y: 26 }, bodyL = { x: 0, y: 11 };
    var hx = b.pos.x + headL.x * ca - headL.y * sa;
    var hy = b.pos.y + headL.x * sa + headL.y * ca;
    var bx = b.pos.x + bodyL.x * ca - bodyL.y * sa;
    var by = b.pos.y + bodyL.x * sa + bodyL.y * ca;
    var gh = b.terrain.sample(hx), gb = b.terrain.sample(bx);
    if ((gh.solid && hy < gh.y + 2) || (gb.solid && by < gb.y + 1)) {
      b.crashed = true;
      b.events.push('crash');
      b.vel.x *= 0.4; b.vel.y *= 0.4;
      b.omega = clamp(b.omega, -9, 9);
    }
    if (b.pos.y < b.terrain.minY - 300) { b.crashed = true; b.events.push('fall'); }
    if (!isFinite(b.pos.x) || !isFinite(b.pos.y)) { b.crashed = true; b.events.push('fall'); }
  };

  return {
    Terrain: Terrain, buildTerrain: buildTerrain, Bike: Bike,
    BIKE_DEFAULTS: BIKE_DEFAULTS, clamp: clamp, lerp: lerp, normAngle: normAngle
  };
});
