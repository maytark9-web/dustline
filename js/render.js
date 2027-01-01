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

    /* parallax ridges */
    for (var L = 0; L < 3; L++) {
      var layer = this.ridges[L];
      var par = 0.10 + L * 0.13;
      var baseY = h * (0.60 + L * 0.055);
      var ox = -(this.cam.sx * par * this.scale) % (w * 1.2);
      ctx.beginPath();
      ctx.moveTo(-40, h);
      var n = layer.pts.length;
      for (var j = 0; j <= n; j++) {
        var px = -40 + (j / n) * (w + 120);
        var idx = j % n;
        var py = baseY + layer.pts[idx] * (this.scale * 0.9);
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
      ctx.restore();
    }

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

  /* draw a bike+rider at world coords; opts: {alpha, crashed} */
  Renderer.prototype.drawBike = function (bike, opts) {
    opts = opts || {};
    var ctx = this.ctx, s = this.scale;
    var P = this.worldToScreen(bike.pos.x, bike.pos.y);
    var ca = Math.cos(bike.ang), sa = Math.sin(bike.ang);
    var upx = -sa, upy = ca, fx = ca, fy = sa;
    var X = function (lx, ly) { return P.x + (lx * ca - ly * sa) * s; };
    var Y = function (lx, ly) { return P.y - (lx * sa + ly * ca) * s; };

    var wR = this.worldToScreen(bike.wheels[0].x, bike.wheels[0].y);
    var wF = this.worldToScreen(bike.wheels[1].x, bike.wheels[1].y);
    var R = bike.stats.wheelR * s;

    ctx.save();
    ctx.globalAlpha = opts.alpha == null ? 1 : opts.alpha;

    /* shadow on the ground */
    var g = bike.terrain.sample(bike.pos.x);
    if (g.solid) {
      var gp = this.worldToScreen(bike.pos.x, g.y);
      ctx.save();
      ctx.globalAlpha *= 0.28;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(gp.x, gp.y, 26 * s, 4.4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    /* rear swingarm + frame */
    var pt = function (lx, ly) { return [X(lx, ly), Y(lx, ly)]; };
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3b3750';
    ctx.lineWidth = Math.max(2.4, 5 * s);
    ctx.beginPath();
    ctx.moveTo(wR.x, wR.y);
    ctx.lineTo.apply(ctx, pt(-4, -4));
    ctx.lineTo.apply(ctx, pt(8, 6));
    ctx.lineTo(wF.x, wF.y);
    ctx.stroke();

    /* forks */
    ctx.strokeStyle = '#4b465c';
    ctx.lineWidth = Math.max(1.4, 2.6 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(8, 6));
    ctx.lineTo(wF.x, wF.y);
    ctx.stroke();

    /* engine block */
    ctx.fillStyle = '#2b2739';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-8, -8)); ctx.lineTo.apply(ctx, pt(6, -9)); ctx.lineTo.apply(ctx, pt(9, -2));
    ctx.lineTo.apply(ctx, pt(2, 3)); ctx.lineTo.apply(ctx, pt(-7, 2)); ctx.closePath();
    ctx.fill();

    /* tank */
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-14, 4)); ctx.lineTo.apply(ctx, pt(-2, 7)); ctx.lineTo.apply(ctx, pt(9, 4));
    ctx.lineTo.apply(ctx, pt(7, -1)); ctx.lineTo.apply(ctx, pt(-6, -1)); ctx.closePath();
    ctx.fill();

    /* seat */
    ctx.fillStyle = '#2b2739';
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(-18, 4)); ctx.lineTo.apply(ctx, pt(-9, 5));
    ctx.lineTo.apply(ctx, pt(-9, 1)); ctx.lineTo.apply(ctx, pt(-17, 1));
    ctx.closePath(); ctx.fill();

    /* handlebar */
    ctx.strokeStyle = '#4a4560';
    ctx.lineWidth = Math.max(1.4, 2.4 * s);
    ctx.beginPath();
    ctx.moveTo.apply(ctx, pt(10, 8)); ctx.lineTo.apply(ctx, pt(14, 13));
    ctx.stroke();

    /* ---- rider ---- */
    var lean = bike.lean || 0;
    var hip = { x: -6 - lean * 3, y: 10 };
    var sho = { x: 0 - lean * 4, y: 19 };
    var head = { x: 2 - lean * 4.5, y: 25 };
    var hand = { x: 13, y: 13 };
    var foot = { x: -3, y: 1 };

    ctx.strokeStyle = '#232032';
    ctx.lineWidth = Math.max(2.6, 5.4 * s);
    ctx.beginPath();
    ctx.moveTo(X(hip.x, hip.y), Y(hip.x, hip.y));
    ctx.lineTo(X(sho.x, sho.y), Y(sho.x, sho.y));
    ctx.stroke();

    /* leg */
    ctx.lineWidth = Math.max(2.2, 4.6 * s);
    ctx.beginPath();
    ctx.moveTo(X(hip.x, hip.y), Y(hip.x, hip.y));
    ctx.lineTo(X(hip.x - 2, hip.y - 6), Y(hip.x - 2, hip.y - 6));
    ctx.lineTo(X(foot.x, foot.y), Y(foot.x, foot.y));
    ctx.stroke();

    /* arm */
    ctx.lineWidth = Math.max(1.8, 3.6 * s);
    ctx.beginPath();
    ctx.moveTo(X(sho.x, sho.y), Y(sho.x, sho.y));
    ctx.lineTo(X(hand.x - 3, hand.y + 1), Y(hand.x - 3, hand.y + 1));
    ctx.lineTo(X(hand.x, hand.y), Y(hand.x, hand.y));
    ctx.stroke();

    /* helmet */
    ctx.beginPath();
    ctx.arc(X(head.x, head.y), 5.2 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#f6f2ea';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(head.x + 2.4, head.y + 0.4), 3.2 * s, -0.9, 0.9);
    ctx.fillStyle = '#ffb347';
    ctx.fill();

    /* wheels last so they sit over the frame */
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
