/* DUSTLINE — renderer: sky, ridges, terrain, bike, rider, particles (canvas 2D) */
(function () {
  'use strict';

  function rnd(seed) {
    var s = seed;
    return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  }

  function Renderer(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.w = 0; this.h = 0; this.dpr = 1;
    this.scale = 1;
    this.cam = { x: 0, y: 0, sx: 0, sy: 0, shake: 0 };
    this.pal = null;
    this.ridges = null;
    this.particles = [];
    this.stars = null;
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = this.cv.clientWidth || window.innerWidth;
    var h = this.cv.clientHeight || window.innerHeight;
    this.dpr = dpr;
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.scale = Math.max(1.0, Math.min(2.4, h / 250));
  };

  Renderer.prototype.setLevel = function (pal, seed) {
    this.pal = pal;
    var r = rnd(seed || 7);
    this.ridges = [];
    for (var i = 0; i < 3; i++) {
      var pts = [];
      var phase = r() * 100;
      var amp = 40 + i * 26;
      for (var j = 0; j <= 60; j++) {
        var t = j / 60;
        pts.push(
          Math.sin(t * 6.1 + phase) * amp * 0.5 +
          Math.sin(t * 13.7 + phase * 2) * amp * 0.28 +
          Math.sin(t * 2.3 + phase * 0.5) * amp * 0.6
        );
      }
      this.ridges.push({ pts: pts, amp: amp, seed: phase });
    }
    var rs = rnd(seed * 31 + 5);
    this.stars = [];
    for (var k = 0; k < 90; k++) this.stars.push([rs(), rs() * 0.6, rs() * 1.6 + 0.4]);
    this.particles.length = 0;
  };

  Renderer.prototype.worldToScreen = function (x, y) {
    var s = this.scale;
    return {
      x: (x - this.cam.sx) * s + this.w * 0.34,
      y: this.h * 0.60 - (y - this.cam.sy) * s
    };
  };

  /* ---------------------------------------------------------------- sky */
  Renderer.prototype.drawSky = function (t) {
    var ctx = this.ctx, p = this.pal, w = this.w, h = this.h;
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, p.skyTop);
    g.addColorStop(0.55, p.skyMid);
    g.addColorStop(1, p.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (p.stars) {
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      for (var i = 0; i < this.stars.length; i++) {
        var st = this.stars[i];
        var tw = 0.55 + 0.45 * Math.sin(t * 2 + i);
        ctx.globalAlpha = tw * 0.9;
        ctx.fillRect(st[0] * w, st[1] * h, st[2], st[2]);
      }
      ctx.globalAlpha = 1;
    }

    /* sun / moon */
    var sx = w * 0.76, sy = h * 0.34;
    var gr = ctx.createRadialGradient(sx, sy, 4, sx, sy, h * 0.62);
    gr.addColorStop(0, p.sunGlow);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(16, h * 0.075), 0, Math.PI * 2);
    ctx.fillStyle = p.sun;
    ctx.fill();

    /* parallax ridges, kept above the dirt line */
    for (var L = 0; L < 3; L++) {
      var layer = this.ridges[L];
      var par = 0.10 + L * 0.13;
      var baseY = h * (0.50 + L * 0.045);
      var ox = -(this.cam.sx * par * this.scale) % (w * 1.2);
      ctx.beginPath();
      ctx.moveTo(-40, h);
      var n = layer.pts.length;
      for (var j = 0; j <= n; j++) {
        var px = -40 + (j / n) * (w + 120);
        var idx = j % n;
        var py = baseY + layer.pts[idx] * this.scale * 0.42;
        ctx.lineTo(px + ox * 0.35, py);
      }
      ctx.lineTo(w + 40, h);
      ctx.closePath();
      ctx.fillStyle = p.ridge[L];
      ctx.fill();
    }
    ctx.fillStyle = p.haze;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);
  };

  /* ---------------------------------------------------------------- terrain */
  Renderer.prototype.drawTerrain = function (terrain, finishX) {
    this.terrain = terrain;
    var ctx = this.ctx, p = this.pal, s = this.scale, w = this.w, h = this.h;
    var pts = terrain.pts;
    var left = this.cam.sx - (w * 0.34) / s - 40;
    var right = left + (w / s) + 80;
    var i0 = terrain.indexAt(left), i1 = terrain.indexAt(right);
    var bottom = h + 40;

    ctx.beginPath();
    var started = false;
    for (var i = i0; i <= i1; i++) {
      var pt = pts[i];
      if (!pt.solid) { started = false; continue; }
      var sx = (pt.x - this.cam.sx) * s + w * 0.34;
      var sy = h * 0.60 - (pt.y - this.cam.sy) * s;
      if (!started) { ctx.moveTo(sx, bottom); ctx.lineTo(sx, sy); started = true; }
      else ctx.lineTo(sx, sy);
    }
    /* close the last run */
    if (started) {
      var last = pts[Math.min(i1, pts.length - 1)];
      ctx.lineTo((last.x - this.cam.sx) * s + w * 0.34, bottom);
      ctx.closePath();
      var tg = ctx.createLinearGradient(0, h * 0.45, 0, h);
      tg.addColorStop(0, p.groundTop || '#16131f');
      tg.addColorStop(1, p.ground);
      ctx.fillStyle = tg;
      ctx.fill();

      /* bright edge along the surface */
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, 2.6 * s);
      ctx.strokeStyle = p.groundEdge;
      ctx.shadowColor = p.groundGlow;
      ctx.shadowBlur = 12 * s;
      ctx.beginPath();
      started = false;
      for (var k = i0; k <= i1; k++) {
        var q = pts[k];
        if (!q.solid) { started = false; continue; }
        var qx = (q.x - this.cam.sx) * s + w * 0.34;
        var qy = h * 0.60 - (q.y - this.cam.sy) * s;
        if (!started) { ctx.moveTo(qx, qy); started = true; }
        else ctx.lineTo(qx, qy);
      }
      ctx.stroke();

      /* crust: a lighter band right under the surface so the dirt reads as ground */
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      ctx.lineWidth = Math.max(6, 14 * s);
      ctx.beginPath();
      started = false;
      for (var m = i0; m <= i1; m++) {
        var r2 = pts[m];
        if (!r2.solid) { started = false; continue; }
        var rx2 = (r2.x - this.cam.sx) * s + w * 0.34;
        var ry2 = h * 0.60 - (r2.y - this.cam.sy) * s + 9 * s;
        if (!started) { ctx.moveTo(rx2, ry2); started = true; }
        else ctx.lineTo(rx2, ry2);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    /* rocks and tufts along the surface for texture */
    ctx.save();
    for (var q2 = i0; q2 < i1; q2 += 5) {
      var rp = pts[q2];
      if (!rp.solid || (q2 % 10 !== 0)) continue;
      var rx3 = (rp.x - this.cam.sx) * s + w * 0.34;
      if (rx3 < -20 || rx3 > w + 20) continue;
      var ry3 = h * 0.60 - (rp.y - this.cam.sy) * s;
      var sz = ((q2 * 37) % 5) + 1;
      ctx.fillStyle = 'rgba(255,255,255,.055)';
      ctx.beginPath();
      ctx.arc(rx3, ry3 + 5 * s + sz, (1.6 + sz * 0.7) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    /* finish flag */
    if (finishX != null) {
      var fx = (finishX - this.cam.sx) * s + w * 0.34;
      if (fx > -60 && fx < w + 60) {
        var g = terrain.sample(finishX);
        var fy = h * 0.60 - (g.y - this.cam.sy) * s;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 60 * s); ctx.stroke();
        var cols = ['#ffb347', '#fff'];
        for (var r = 0; r < 3; r++) {
          for (var c = 0; c < 2; c++) {
            ctx.fillStyle = cols[(r + c) % 2];
            ctx.fillRect(fx + c * 11 * s, fy - 60 * s + r * 9 * s, 11 * s, 9 * s);
          }
        }
      }
    }
  };

  /* ---------------------------------------------------------------- checkpoints */
  Renderer.prototype.drawCheckpoints = function (cps, active) {
    if (!cps || !cps.length || !this.terrain) return;
    var ctx = this.ctx, s = this.scale, w = this.w, h = this.h;
    for (var i = 0; i < cps.length; i++) {
      var x = (cps[i] - this.cam.sx) * s + w * 0.34;
      if (x < -30 || x > w + 30) continue;
      var g = this.terrain.sample(cps[i]);
      if (!g.solid) continue;
      var y = h * 0.60 - (g.y - this.cam.sy) * s;
      var on = i <= active;
      ctx.save();
      ctx.strokeStyle = on ? 'rgba(255,179,71,.85)' : 'rgba(255,255,255,.30)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 92 * s);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = on ? '#ffb347' : 'rgba(255,255,255,.45)';
      ctx.beginPath();
      ctx.moveTo(x, y - 92 * s);
      ctx.lineTo(x + 22 * s, y - 84 * s);
      ctx.lineTo(x, y - 76 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  };

  /* ---------------------------------------------------------------- bike */
  function wheel(ctx, x, y, r, spin, contact) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1a26';
    ctx.fill();
    ctx.lineWidth = Math.max(1.6, r * 0.22);
    ctx.strokeStyle = '#3a3648';
    ctx.stroke();
    /* rim */
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.strokeStyle = 'rgba(255,179,71,.85)';
    ctx.stroke();
    /* spokes */
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = Math.max(0.8, r * 0.07);
    for (var i = 0; i < 4; i++) {
      var a = spin + i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.18, y + Math.sin(a) * r * 0.18);
      ctx.lineTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = '#3a3648';
    ctx.fill();
  }

  /* draw a bike+rider at world coords; opts: {alpha} */
  Renderer.prototype.drawBike = function (bike, opts) {
    opts = opts || {};
    var ctx = this.ctx, s = this.scale;
    var P = this.worldToScreen(bike.pos.x, bike.pos.y);
    var ca = Math.cos(bike.ang), sa = Math.sin(bike.ang);
    var X = function (lx, ly) { return P.x + (lx * ca - ly * sa) * s; };
    var Y = function (lx, ly) { return P.y - (lx * sa + ly * ca) * s; };
    var pt = function (lx, ly) { return [X(lx, ly), Y(lx, ly)]; };

    var wR = this.worldToScreen(bike.wheels[0].x, bike.wheels[0].y);
    var wF = this.worldToScreen(bike.wheels[1].x, bike.wheels[1].y);
    var R = bike.stats.wheelR * s;

    ctx.save();
    ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;

    /* soft ground shadow */
    var g = bike.terrain.sample(bike.pos.x);
    if (g.solid && !opts.alpha) {
      var gp = this.worldToScreen(bike.pos.x, g.y);
      ctx.save();
      ctx.globalAlpha *= 0.30;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(gp.x, gp.y, 24 * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* swingarm */
    ctx.strokeStyle = '#413c58';
    ctx.lineWidth = Math.max(2.2, 4.2 * s);
    ctx.beginPath();
    ctx.moveTo(wR.x, wR.y);
    ctx.lineTo.apply(ctx, pt(-2, -1));
    ctx.stroke();

    /* forks */
    ctx.strokeStyle = '#5a5474';
    ctx.lineWidth = Math.max(1.8, 3.2 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(9, 6));
    ctx.lineTo(wF.x, wF.y);
    ctx.stroke();

    /* engine */
    ctx.fillStyle = '#332e46';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-7, -4)); ctx.lineTo.apply(ctx, pt(5, -5));
    ctx.lineTo.apply(ctx, pt(7, 1)); ctx.lineTo.apply(ctx, pt(0, 4));
    ctx.lineTo.apply(ctx, pt(-6, 3)); ctx.closePath();
    ctx.fill();

    /* tank */
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-9, 4)); ctx.lineTo.apply(ctx, pt(1, 7));
    ctx.lineTo.apply(ctx, pt(8, 5)); ctx.lineTo.apply(ctx, pt(6, 1));
    ctx.lineTo.apply(ctx, pt(-7, 1)); ctx.closePath();
    ctx.fill();

    /* seat */
    ctx.fillStyle = '#2b2739';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-17, 4)); ctx.lineTo.apply(ctx, pt(-8, 5));
    ctx.lineTo.apply(ctx, pt(-8, 1)); ctx.lineTo.apply(ctx, pt(-16, 1));
    ctx.closePath(); ctx.fill();

    /* handlebar */
    ctx.strokeStyle = '#6c6688';
    ctx.lineWidth = Math.max(1.6, 2.6 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(10, 7)); ctx.lineTo.apply(ctx, pt(14, 11));
    ctx.stroke();

    /* ---- rider ---- */
    var lean = bike.lean || 0;
    var hip = [-7 - lean * 3, 9];
    var sho = [1 - lean * 3.5, 17];
    var head = [4.5 - lean * 4, 22];
    var hand = [14, 11];
    var knee = [-1, 2];
    var foot = [-4, -2];

    ctx.strokeStyle = '#1d1a2a';
    ctx.lineWidth = Math.max(3.2, 6.4 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(hip[0], hip[1]));
    ctx.lineTo.apply(ctx, pt(sho[0], sho[1]));
    ctx.stroke();

    ctx.lineWidth = Math.max(2.6, 5 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(hip[0], hip[1]));
    ctx.lineTo.apply(ctx, pt(knee[0], knee[1]));
    ctx.lineTo.apply(ctx, pt(foot[0], foot[1]));
    ctx.stroke();

    ctx.lineWidth = Math.max(2.2, 4 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(sho[0], sho[1]));
    ctx.lineTo.apply(ctx, pt((sho[0] + hand[0]) / 2 + 1, (sho[1] + hand[1]) / 2));
    ctx.lineTo.apply(ctx, pt(hand[0], hand[1]));
    ctx.stroke();

    /* helmet */
    var hx = X(head[0], head[1]), hy = Y(head[0], head[1]);
    ctx.beginPath();
    ctx.arc(hx, hy, 4.8 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#f6f2ea';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx + 1.6 * s, hy + 0.4 * s, 3.1 * s, -0.85, 0.85);
    ctx.fillStyle = '#ffb347';
    ctx.fill();

    /* wheels on top of the frame */
    wheel(ctx, wR.x, wR.y, R, bike.wheels[0].spin, bike.wheels[0].contact);
    wheel(ctx, wF.x, wF.y, R, bike.wheels[1].spin, bike.wheels[1].contact);

    ctx.restore();
  };

  /* ---------------------------------------------------------------- particles */
  Renderer.prototype.spawnDust = function (x, y, vx, n) {
    for (var i = 0; i < n; i++) {
      this.particles.push({
        x: x, y: y,
        vx: -vx * 0.15 + (Math.random() - 0.5) * 60,
        vy: 30 + Math.random() * 90,
        life: 0.5 + Math.random() * 0.5,
        age: 0,
        r: 1.6 + Math.random() * 2.6,
        kind: 'dust'
      });
    }
  };

  Renderer.prototype.spawnBurst = function (x, y, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 260;
      this.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.abs(Math.sin(a)) * sp,
        life: 0.6 + Math.random() * 0.7, age: 0,
        r: 1.4 + Math.random() * 2.4, kind: 'spark'
      });
    }
  };

  Renderer.prototype.stepParticles = function (dt) {
    var out = [];
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy -= 220 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      out.push(p);
    }
    this.particles = out;
  };

  Renderer.prototype.drawParticles = function () {
    var ctx = this.ctx;
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var sp = this.worldToScreen(p.x, p.y);
      var a = 1 - p.age / p.life;
      ctx.globalAlpha = a * (p.kind === 'spark' ? 0.95 : 0.5);
      ctx.fillStyle = p.kind === 'spark' ? '#ffd08a' : 'rgba(210,200,190,.9)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, p.r * this.scale * (1 + p.age), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  /* speed streaks */
  Renderer.prototype.drawSpeed = function (speed, t) {
    if (speed < 700) return;
    var ctx = this.ctx, k = Math.min(1, (speed - 700) / 600);
    ctx.save();
    ctx.globalAlpha = 0.10 * k;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    for (var i = 0; i < 14; i++) {
      var y = ((i * 97 + t * 900 * k) % this.h);
      var x = (i * 173 + t * 1600) % this.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 60 - 120 * k, y);
      ctx.stroke();
    }
    ctx.restore();
  };

  window.DL = window.DL || {};
  window.DL.Renderer = Renderer;
})();
