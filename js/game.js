/* DUSTLINE — game: state, input, HUD, screens, ghost, editor, audio */
(function () {
  'use strict';
  var DL = window.DL;
  var $ = function (id) { return document.getElementById(id); };
  var STEP = 1 / 120;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function fmt(t) {
    if (t == null) return '--';
    return (Math.round(t * 100) / 100).toFixed(2);
  }
  function show(el) { if (el) el.classList.remove('hidden'); }
  function hide(el) { if (el) el.classList.add('hidden'); }

  /* ---------------------------------------------------------------- save */
  var KEY = 'dustline.v1';
  var Save = {
    data: {
      medals: {}, best: {}, ghost: {}, coins: 0, bike: 0, lastLevel: 1,
      sound: true, ghostOn: true, haptics: true, endlessBest: 0, custom: []
    },
    load: function () {
      try {
        var raw = localStorage.getItem(KEY);
        if (raw) Object.assign(this.data, JSON.parse(raw));
      } catch (e) { }
    },
    save: function () {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { }
    }
  };
  Save.load();

  /* ---------------------------------------------------------------- bikes */
  var BIKES = [
    { name: 'RIDGE 125', sub: 'متوازنة', cost: 0, stats: {} },
    { name: 'DUNE 250', sub: 'سرعة أعلى', cost: 1200, stats: { engineTorque: 68000, maxSpeed: 1420, inertia: 320 } },
    { name: 'TRAIL 90', sub: 'أخف توازن', cost: 1800, stats: { inertia: 240, leanAir: 1250, grip: 1.3, engineTorque: 52000 } },
    { name: 'ROCKET 450', sub: 'تسارع وحشي', cost: 2800, stats: { engineTorque: 82000, maxSpeed: 1600, inertia: 370, grip: 1.15 } }
  ];
  function bikeStats() {
    var b = BIKES[Save.data.bike] || BIKES[0];
    return Object.assign({}, b.stats);
  }

  /* ---------------------------------------------------------------- audio */
  var Sfx = {
    ctx: null, master: null, oscA: null, oscB: null, filt: null, gain: null, on: true,
    init: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);

        this.filt = this.ctx.createBiquadFilter();
        this.filt.type = 'lowpass';
        this.filt.frequency.value = 900;
        this.gain = this.ctx.createGain();
        this.gain.gain.value = 0;
        this.oscA = this.ctx.createOscillator();
        this.oscA.type = 'sawtooth';
        this.oscA.frequency.value = 60;
        this.oscB = this.ctx.createOscillator();
        this.oscB.type = 'square';
        this.oscB.frequency.value = 30;
        this.oscA.connect(this.filt);
        this.oscB.connect(this.filt);
        this.filt.connect(this.gain);
        this.gain.connect(this.master);
        this.oscA.start();
        this.oscB.start();
      } catch (e) { this.ctx = null; }
    },
    resume: function () { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    engine: function (speed, throttle, grounded) {
      if (!this.ctx || !this.on) { if (this.gain) this.gain.gain.value = 0; return; }
      var f = 52 + Math.abs(speed) * 0.085 + throttle * 26;
      var t = this.ctx.currentTime;
      this.oscA.frequency.setTargetAtTime(f, t, 0.05);
      this.oscB.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      this.filt.frequency.setTargetAtTime(500 + Math.abs(speed) * 1.1, t, 0.08);
      var g = this.on ? (0.018 + throttle * 0.05) * (grounded ? 1 : 0.65) : 0;
      this.gain.gain.setTargetAtTime(g, t, 0.06);
    },
    burst: function (dur, freq, type, vol, sweep) {
      if (!this.ctx || !this.on) return;
      var c = this.ctx, t = c.currentTime;
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (sweep) o.frequency.exponentialRampToValueAtTime(Math.max(30, sweep), t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise: function (dur, vol) {
      if (!this.ctx || !this.on) return;
      var c = this.ctx, t = c.currentTime;
      var len = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource();
      src.buffer = buf;
      var g = c.createGain();
      g.gain.value = vol || 0.15;
      var f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1400;
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t);
    },
    land: function (k) { this.noise(0.18, 0.10 * k); this.burst(0.12, 90, 'sine', 0.10, 50); },
    crash: function () { this.noise(0.4, 0.22); this.burst(0.5, 220, 'sawtooth', 0.12, 60); },
    chime: function (n) { this.burst(0.16, 660, 'triangle', 0.07); if (n) setTimeout(function () { Sfx.burst(0.22, 880, 'triangle', 0.06); }, 90); },
    click: function () { this.burst(0.05, 520, 'square', 0.04, 320); }
  };
  Sfx.on = !!Save.data.sound;

  /* ---------------------------------------------------------------- state */
  var G = {
    state: 'home',
    mode: 'career',
    levelIndex: 0,
    level: null,
    terrain: null,
    bike: null,
    time: 0,
    running: false,
    falls: 0,
    coins: 0,
    tricks: [],
    trickScore: 0,
    finishX: 0,
    checkpoints: [],
    cpIndex: -1,
    respawnT: 0,
    startX: 0,
    distance: 0,
    ghostRec: [],
    ghostPlay: null,
    ghostT: 0,
    slowmo: 1,
    acc: 0,
    lastLanding: 0,
    custom: null
  };

  var renderer = new DL.Renderer($('cv'));

  /* ---------------------------------------------------------------- levels */
  function targetsFor(level) {
    var len = level.ops.reduce(function (a, o) { return a + o.len; }, 0);
    var par = 4.5 + len / 880;
    return { gold: par, silver: par * 1.22, bronze: par * 1.55, length: len };
  }

  function buildCheckpoints(terrain, finishX) {
    var cps = [];
    var next = 1100;
    for (var x = 400; x < finishX - 300; x += 30) {
      if (x < next) continue;
      var g = terrain.sample(x);
      if (!g.solid) continue;
      var ok = true;
      for (var d = -120; d <= 160; d += 40) {
        var gg = terrain.sample(x + d);
        if (!gg.solid || Math.abs(gg.ny) < 0.975) { ok = false; break; }
      }
      if (!ok) continue;
      cps.push(x);
      next = x + 1300;
    }
    return cps;
  }

  function loadTrack(ops, opts) {
    var terrain = DL.buildTerrain(ops);
    G.terrain = terrain;
    G.finishX = terrain.maxX - 420;
    G.checkpoints = buildCheckpoints(terrain, G.finishX);
    G.startX = 90;
    G.bike = new DL.Bike(terrain, bikeStats());
    G.bike.spawnOn(G.startX);
    G.cpIndex = -1;
    G.time = 0;
    G.falls = 0;
    G.coins = 0;
    G.tricks = [];
    G.trickScore = 0;
    G.respawnT = 0;
    G.distance = 0;
    G.ghostRec = [];
    G.ghostT = 0;
    G.ghostPlay = (opts && opts.ghost) || null;
    renderer.setLevel(DL.PALETTES[opts.palette] || DL.PALETTES.dusk, opts.seed || 11);
    drawTicks();
  }

  /* ---------------------------------------------------------------- ghost */
  function ghostFrame() {
    return [Math.round(G.time * 100) / 100, Math.round(G.bike.pos.x), Math.round(G.bike.pos.y),
      Math.round(G.bike.ang * 100) / 100];
  }

  /* ---------------------------------------------------------------- ride */
  function startLevel(index, mode, customOps) {
    G.mode = mode || 'career';
    G.levelIndex = index;
    var level;
    if (mode === 'custom') {
      level = { id: 'c', name: 'CUSTOM TRACK', sub: 'مسارك', palette: 'dusk', ops: customOps };
      G.custom = level;
    } else if (mode === 'endless') {
      level = { id: 'e', name: 'ENDLESS', sub: 'ما بيخلصش', palette: 'storm', ops: DL.endlessOps(Date.now() % 99991) };
      G.custom = level;
    } else {
      level = DL.LEVELS[index];
    }
    G.level = level;
    var key = String(level.id);
    var ghost = (Save.data.ghostOn && Save.data.ghost[key]) ? Save.data.ghost[key] : null;
    loadTrack(level.ops, { palette: level.palette, seed: (index + 3) * 977, ghost: ghost });

    G.state = 'ride';
    hide($('screenHome')); hide($('screenResults')); hide($('screenPause'));
    show($('hud'));
    $('hudLevel').textContent = level.name;
    $('hudBest').textContent = mode === 'endless'
      ? Math.round(Save.data.endlessBest || 0) + ' m best'
      : (Save.data.best[key] ? fmt(Save.data.best[key]) : '--');
    document.querySelector('.hud-prog').style.display = (mode === 'endless') ? 'none' : '';
    $('hudCoins').textContent = '0';
    var t = targetsFor(level);
    G.targets = t;
    G.state = 'ride';
    G.running = true;
    G.acc = 0;
    Sfx.init(); Sfx.resume();
    hide($('toast'));
  }

  function endRun(reason) {
    G.running = false;
    G.state = 'results';
    hide($('hud'));
    show($('screenResults'));

    var key = String(G.level.id);
    var finished = reason === 'finish';
    var t = G.time;
    var medal = 0;
    if (finished && G.mode === 'career') {
      if (t <= G.targets.gold) medal = 3;
      else if (t <= G.targets.silver) medal = 2;
      else if (t <= G.targets.bronze) medal = 1;
    }
    var prevBest = Save.data.best[key];
    var isBest = finished && (!prevBest || t < prevBest);

    if (finished) {
      if (isBest) {
        Save.data.best[key] = t;
        Save.data.ghost[key] = G.ghostRec.slice(0, 1400);
      }
      if (G.mode === 'career' && medal > (Save.data.medals[key] || 0)) Save.data.medals[key] = medal;
      var earned = Math.round(G.distance * 0.03) + G.trickScore + (medal === 3 ? 160 : medal === 2 ? 100 : medal === 1 ? 50 : 0);
      G.coins = earned;
      Save.data.coins += earned;
      if (G.mode === 'career' && G.levelIndex + 2 > Save.data.lastLevel) {
        Save.data.lastLevel = Math.min(DL.LEVELS.length, G.levelIndex + 2);
      }
      if (G.mode === 'endless' && G.distance > Save.data.endlessBest) Save.data.endlessBest = Math.round(G.distance);
      Save.save();
    }

    $('resMedal').textContent = finished ? ['', '★☆☆', '★★☆', '★★★'][medal] : '☠';
    $('resTitle').textContent = finished ? (isBest ? 'NEW BEST' : 'FINISHED') : (G.mode === 'endless' ? 'RUN OVER' : 'CRASHED');
    $('resTime').textContent = finished ? fmt(t) : fmt(t);
    $('resBest').textContent = Save.data.best[key] ? fmt(Save.data.best[key]) : '--';
    $('resFalls').textContent = G.falls;
    $('resCoins').textContent = finished ? '+' + G.coins : '0';
    $('resTricks').textContent = G.tricks.length
      ? G.tricks.slice(-6).join('  ·  ') : (finished ? '' : 'fall count: ' + G.falls);
    $('btnNextLevel').classList.toggle('hidden', !(finished && G.mode === 'career' && index1(G.levelIndex) + 1 < DL.LEVELS.length));
    $('homeCoins').textContent = Save.data.coins;
    Sfx.engine(0, 0, false);
  }

  function index1(i) { return typeof i === 'number' ? i : 0; }

  /* ---------------------------------------------------------------- physics tick */
  function tick(dt) {
    var b = G.bike;
    if (!b) return;
    b.throttle = Input.gas ? 1 : 0;
    b.brake = Input.brake ? 1 : 0;
    b.lean = (Input.leanBack ? 1 : 0) + (Input.leanFwd ? -1 : 0);
    b.step(dt);

    if (G.state === 'ride' && G.running) {
      G.time += dt;
      G.distance = Math.max(G.distance, b.pos.x - G.startX);
      if (G.ghostRec.length < 1600 && Math.floor(G.time * 15) > G.ghostRec.length) {
        G.ghostRec.push(ghostFrame());
      }
    }

    /* dust from the rear wheel */
    if (b.rearContact && b.throttle > 0 && Math.random() < 0.55) {
      renderer.spawnDust(b.wheels[0].x, b.wheels[0].y - 6, b.vel.x, 1);
    }

    /* landing */
    if (b.landedThisStep) {
      var air = b.landedThisStep;
      var k = clamp(air / 0.8, 0.25, 1);
      renderer.cam.shake = Math.max(renderer.cam.shake, 5 * k);
      renderer.spawnDust(b.wheels[0].x, b.wheels[0].y - 4, b.vel.x, Math.round(6 * k));
      Sfx.land(k);
      if (air > 0.55) {
        popup('AIR ' + air.toFixed(1) + 's', 'big air');
        G.trickScore += Math.round(air * 22);
      }
      if (b.trick && b.trick.name) {
        popup(b.trick.name, 'flip');
        G.trickScore += 120;
        G.tricks.push(b.trick.name);
        Sfx.chime(true);
        vibrate(40);
      }
    }

    /* checkpoints */
    while (G.cpIndex + 1 < G.checkpoints.length && b.pos.x > G.checkpoints[G.cpIndex + 1]) {
      G.cpIndex++;
      popup('CHECKPOINT', 'respawn point saved');
      Sfx.chime(false);
      vibrate(18);
      drawTicks();
    }

    /* crash */
    if (b.crashed && G.respawnT <= 0) {
      G.respawnT = 0.85;
      G.falls++;
      G.trickScore = Math.max(0, G.trickScore - 40);
      renderer.cam.shake = 14;
      renderer.spawnBurst(b.pos.x, b.pos.y, 22);
      Sfx.crash();
      vibrate([30, 40, 30]);
    }

    /* stuck in a hole: never let the player sit there */
    if (G.state === 'ride' && G.running && !b.crashed) {
      if ((Input.gas || Input.brake) && b.grounded && Math.abs(b.vel.x) < 12 && Math.abs(b.vel.y) < 12) G.stuckT = (G.stuckT || 0) + dt;
      else G.stuckT = 0;
      if (G.stuckT > 2.4) {
        G.stuckT = 0;
        G.falls++;
        var sx = G.cpIndex >= 0 ? G.checkpoints[G.cpIndex] : G.startX;
        b.spawnOn(sx);
        b.ang = 0;
        popup('BACK TO CHECKPOINT', 'stuck');
      }
    }

    if (G.respawnT > 0) {
      G.respawnT -= dt;
      if (G.respawnT <= 0) {
        var x = G.cpIndex >= 0 ? G.checkpoints[G.cpIndex] : G.startX;
        b.spawnOn(x);
        b.ang = 0;
      }
    }

    /* finish */
    if (G.running && b.pos.x >= G.finishX) {
      G.running = false;
      Sfx.chime(true);
      endRun('finish');
    }

    /* endless: crash ends the run */
    if (G.mode === 'endless' && G.falls >= 1 && G.respawnT <= 0 && G.state === 'ride') {
      endRun('crash');
    }
  }

  /* ---------------------------------------------------------------- camera */
  function updateCamera(dt) {
    var b = G.bike;
    if (!b) return;
    var c = renderer.cam;
    var look = clamp(b.vel.x * 0.16, -40, 105);
    var tx = b.pos.x + look;
    var ty = b.pos.y + 6;
    if (b.pos.y < (G.terrain ? G.terrain.minY : 0) - 100) ty = b.pos.y + 20;
    var k = 1 - Math.pow(0.0008, dt);
    c.x += (tx - c.x) * k;
    c.y += (ty - c.y) * k;
    c.sx = c.x;
    c.sy = c.y;
    if (c.shake > 0.05) {
      c.sx += (Math.random() - 0.5) * c.shake;
      c.sy += (Math.random() - 0.5) * c.shake;
      c.shake *= Math.pow(0.02, dt);
    }
  }

  /* ---------------------------------------------------------------- popups */
  var popTimer = [];
  function popup(text, sub) {
    var el = document.createElement('div');
    el.className = 'pop';
    el.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
    $('popups').appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1100);
  }

  function vibrate(p) {
    if (!Save.data.haptics) return;
    if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { } }
  }

  /* ---------------------------------------------------------------- input */
  var Input = { gas: false, brake: false, leanBack: false, leanFwd: false };

  function bindPad(id, prop) {
    var el = $(id);
    if (!el) return;
    var down = function (e) {
      e.preventDefault();
      Input[prop] = true;
      el.classList.add('on');
      if (el.setPointerCapture && e.pointerId != null) {
        try { el.setPointerCapture(e.pointerId); } catch (err) { }
      }
    };
    var up = function (e) {
      if (e) e.preventDefault();
      Input[prop] = false;
      el.classList.remove('on');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function bindKeys() {
    var map = {
      ArrowRight: 'gas', KeyD: 'gas', ArrowUp: 'gas', KeyW: 'gas',
      ArrowLeft: 'brake', KeyA: 'brake', KeyS: 'brake',
      KeyZ: 'leanBack', KeyQ: 'leanBack',
      KeyX: 'leanFwd', KeyE: 'leanFwd'
    };
    window.addEventListener('keydown', function (e) {
      if (map[e.code]) { Input[map[e.code]] = true; e.preventDefault(); }
      if (e.code === 'Escape' && G.state === 'ride') togglePause();
      if (e.code === 'KeyR' && G.state === 'ride') restartLevel();
    });
    window.addEventListener('keyup', function (e) {
      if (map[e.code]) { Input[map[e.code]] = false; e.preventDefault(); }
    });
  }

  /* ---------------------------------------------------------------- HUD */
  function drawTicks() {
    var box = $('progTicks');
    if (!box || !G.terrain) return;
    box.innerHTML = '';
    var lo = 0, hi = G.checkpoints.length;
    if (hi > 10) { lo = Math.max(0, G.cpIndex - 2); hi = Math.min(hi, lo + 7); }
    for (var i = lo; i < hi; i++) {
      var t = (G.checkpoints[i] - G.startX) / (G.finishX - G.startX);
      var el = document.createElement('i');
      el.style.left = (t * 100).toFixed(1) + '%';
      if (i <= G.cpIndex) el.style.background = 'var(--amber)';
      box.appendChild(el);
    }
  }

  function updateHud() {
    var b = G.bike;
    if (!b) return;
    $('hudTime').textContent = fmt(G.time);
    $('hudSpeed').textContent = Math.round(b.kmh());
    $('hudCoins').textContent = G.mode === 'endless' ? (Math.round(G.distance / 10) + ' m') : G.trickScore;
    var t = clamp((b.pos.x - G.startX) / (G.finishX - G.startX), 0, 1);
    $('progFill').style.width = (t * 100).toFixed(1) + '%';
    $('progBike').style.left = (t * 100).toFixed(1) + '%';
  }

  /* ---------------------------------------------------------------- render */
  var last = performance.now();
  var frames = 0;

  function render(dt, now) {
    try { renderInner(dt, now); } catch (e) {
      (window.__errors = window.__errors || []).push(String(e && e.message || e));
      if (window.__errors.length < 6) console.error(e);
    }
  }

  function renderInner(dt, now) {
    var ctx = renderer.ctx;
    ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
    var t = now / 1000;
    renderer.drawSky(t);

    if (G.terrain && (G.state === 'ride' || G.state === 'results' || G.state === 'paused')) {
      renderer.drawTerrain(G.terrain, G.finishX);
      renderer.drawCheckpoints && renderer.drawCheckpoints(G.checkpoints, G.cpIndex);
      /* ghost */
      if (G.ghostPlay && G.state === 'ride') {
        drawGhost();
      }
      if (G.bike) renderer.drawBike(G.bike, { alpha: 1 });
      renderer.drawParticles();
      renderer.drawSpeed(G.bike ? Math.abs(G.bike.vel.x) : 0, t);
    } else {
      renderer.drawParticles();
    }
  }

  function drawGhost() {
    var framesArr = G.ghostPlay;
    if (!framesArr || !framesArr.length) return;
    var tt = G.time;
    var i = 0;
    while (i < framesArr.length - 1 && framesArr[i + 1][0] <= tt) i++;
    var f = framesArr[i];
    if (Math.abs(f[0] - tt) > 3) return;
    var g = { pos: { x: f[1], y: f[2] }, ang: f[3], wheels: [{ x: f[1] - 21, y: f[2] - 11, spin: 0 }, { x: f[1] + 21, y: f[2] - 11, spin: 0 }], stats: G.bike.stats, terrain: G.terrain, lean: 0 };
    renderer.drawBike(g, { alpha: 0.22 });
  }

  /* ---------------------------------------------------------------- loop */
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    frames++;

    if (G.state === 'ride') {
      G.acc += dt;
      var guard = 0;
      while (G.acc >= STEP && guard++ < 12) {
        tick(STEP);
        G.acc -= STEP;
        if (G.state !== 'ride') break;
      }
      updateCamera(dt);
      updateHud();
      var b = G.bike;
      Sfx.engine(b ? b.kmh() : 0, b ? b.throttle : 0, b ? b.grounded : false);
      renderer.stepParticles(dt);
    } else {
      renderer.stepParticles(dt);
      updateCameraIdle(dt);
      Sfx.engine(0, 0, false);
    }
    render(dt, now);
    if (G.state === 'home' && editorVisible) drawEditor();
  }

  function updateCameraIdle(dt) {
    if (G.state === 'home' && !G.bike) {
      renderer.cam.x += 26 * dt;
      renderer.cam.sx = renderer.cam.x;
      renderer.cam.sy = renderer.cam.y;
    }
  }

  /* ---------------------------------------------------------------- screens */
  function setTab(name) {
    ['career', 'endless', 'editor', 'garage'].forEach(function (n) {
      var p = $('panel' + n.charAt(0).toUpperCase() + n.slice(1));
      if (p) p.classList.toggle('hidden', n !== name);
    });
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === name);
    }
    editorVisible = name === 'editor';
    if (editorVisible) sizeEditor();
  }

  function refreshLevelCard() {
    var idx = clamp(G.levelIndex || 0, 0, DL.LEVELS.length - 1);
    G.levelIndex = idx;
    var L = DL.LEVELS[idx];
    var key = String(L.id);
    var t = targetsFor(L);
    $('lvLabel').textContent = 'LEVEL ' + String(L.id).padStart(2, '0');
    $('lvName').textContent = L.name;
    $('lvSub').textContent = L.sub;
    var m = Save.data.medals[key] || 0;
    $('lvMedal').textContent = ['○○○', '★○○', '★★○', '★★★'][m];
    $('lvBest').textContent = Save.data.best[key] ? fmt(Save.data.best[key]) : '--';
    $('lvGold').textContent = fmt(t.gold);
    $('lvSilver').textContent = fmt(t.silver);
    $('endlessBest').textContent = Math.round(Save.data.endlessBest || 0) + ' m';
    $('homeCoins').textContent = Save.data.coins;
  }

  function refreshGarage() {
    var list = $('garageList');
    list.innerHTML = '';
    BIKES.forEach(function (b, i) {
      var owned = i === 0 || Save.data.unlocked && Save.data.unlocked[i];
      if (i === 0) owned = true;
      var card = document.createElement('div');
      card.className = 'bike-card' + (Save.data.bike === i ? ' selected' : '');
      var st = Object.assign({}, DL.BIKE_DEFAULTS, b.stats);
      var pct = function (v, max) { return clamp(v / max * 100, 8, 100); };
      card.innerHTML =
        '<h3>' + b.name + '</h3><p class="b-sub">' + b.sub + '</p>' +
        '<div class="stat"><span>POWER</span><i><b style="width:' + pct(st.engineTorque, 90000) + '%"></b></i></div>' +
        '<div class="stat"><span>TOP</span><i><b style="width:' + pct(st.maxSpeed, 1700) + '%"></b></i></div>' +
        '<div class="stat"><span>GRIP</span><i><b style="width:' + pct(st.grip, 1.4) + '%"></b></i></div>' +
        '<div class="stat"><span>AGILE</span><i><b style="width:' + pct(420 - st.inertia, 200) + '%"></b></i></div>';
      var btn = document.createElement('button');
      if (Save.data.bike === i) { btn.textContent = 'IN USE'; btn.disabled = true; }
      else if (owned) { btn.textContent = 'SELECT'; }
      else { btn.textContent = b.cost + ' COINS'; btn.className = 'buy'; }
      btn.addEventListener('click', function () {
        if (Save.data.bike === i) return;
        if (owned) { Save.data.bike = i; Save.save(); Sfx.click(); refreshGarage(); }
        else if (Save.data.coins >= b.cost) {
          Save.data.coins -= b.cost;
          Save.data.unlocked = Save.data.unlocked || {};
          Save.data.unlocked[i] = true;
          Save.data.bike = i;
          Save.save(); Sfx.chime(true); refreshGarage(); refreshLevelCard();
        } else {
          toast('Need ' + (b.cost - Save.data.coins) + ' more coins');
        }
      });
      card.appendChild(btn);
      list.appendChild(card);
    });
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    show(el);
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { hide(el); }, 1800);
  }

  function togglePause() {
    if (G.state === 'ride') {
      G.state = 'paused';
      show($('screenPause'));
    } else if (G.state === 'paused') {
      G.state = 'ride';
      hide($('screenPause'));
      last = performance.now();
    }
  }

  function restartLevel() {
    hide($('screenResults')); hide($('screenPause'));
    if (G.mode === 'custom') startLevel(0, 'custom', G.level.ops);
    else if (G.mode === 'endless') startLevel(0, 'endless');
    else startLevel(G.levelIndex, 'career');
  }

  function goHome() {
    G.state = 'home';
    hide($('hud')); hide($('screenResults')); hide($('screenPause'));
    show($('screenHome'));
    G.bike = null;
    refreshLevelCard();
    refreshGarage();
  }

  /* ---------------------------------------------------------------- editor */
  var editorVisible = false;
  var edPoints = [];
  var edDrawing = false;

  function sizeEditor() {
    var c = $('edCanvas');
    if (!c) return;
    var r = c.getBoundingClientRect();
    c.width = Math.max(200, Math.round(r.width * Math.min(2, window.devicePixelRatio || 1)));
    c.height = Math.max(120, Math.round(r.height * Math.min(2, window.devicePixelRatio || 1)));
  }

  function drawEditor() {
    var c = $('edCanvas');
    if (!c) return;
    var ctx = c.getContext('2d');
    var w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    for (var i = 1; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo(0, h * i / 8); ctx.lineTo(w, h * i / 8); ctx.stroke();
    }
    if (!edPoints.length) {
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.font = '600 ' + Math.round(h * 0.06) + 'px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('draw the ground here', w / 2, h / 2);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(0, h);
    edPoints.forEach(function (p, i) {
      if (i === 0) ctx.lineTo(p.x * w, p.y * h); else ctx.lineTo(p.x * w, p.y * h);
    });
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,179,71,.10)';
    ctx.fill();
    ctx.beginPath();
    edPoints.forEach(function (p, i) {
      if (i === 0) ctx.moveTo(p.x * w, p.y * h); else ctx.lineTo(p.x * w, p.y * h);
    });
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = Math.max(2, h * 0.012);
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function edBind() {
    var c = $('edCanvas');
    if (!c) return;
    var pos = function (e) {
      var r = c.getBoundingClientRect();
      return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0.15, 0.95) };
    };
    c.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      edDrawing = true;
      edPoints = [pos(e)];
      try { c.setPointerCapture(e.pointerId); } catch (err) { }
    });
    c.addEventListener('pointermove', function (e) {
      if (!edDrawing) return;
      e.preventDefault();
      var p = pos(e);
      var lastP = edPoints[edPoints.length - 1];
      if (!lastP || Math.abs(p.x - lastP.x) > 0.008) edPoints.push(p);
    });
    var stop = function () { edDrawing = false; };
    c.addEventListener('pointerup', stop);
    c.addEventListener('pointercancel', stop);
  }

  function editorOps() {
    if (edPoints.length < 3) return null;
    var ops = [{ t: 'flat', len: 520 }];
    var pts = edPoints.slice().sort(function (a, b) { return a.x - b.x; });
    var totalLen = 9000;
    for (var i = 1; i < pts.length; i++) {
      var dx = (pts[i].x - pts[i - 1].x) * totalLen;
      if (dx < 4) continue;
      var y1 = (0.86 - pts[i - 1].y) * 620;
      var y2 = (0.86 - pts[i].y) * 620;
      ops.push({ t: 'slope', len: Math.max(4, dx), rise: y2 - y1 });
    }
    ops.push({ t: 'flat', len: 700 });
    return ops;
  }

  /* ---------------------------------------------------------------- wire up */
  function wire() {
    bindPad('btnGas', 'gas');
    bindPad('btnBrake', 'brake');
    bindPad('btnLeanBack', 'leanBack');
    bindPad('btnLeanFwd', 'leanFwd');
    bindKeys();

    $('btnRide').addEventListener('click', function () {
      Sfx.init(); Sfx.click(); goFullscreen();
      startLevel(G.levelIndex, 'career');
    });
    $('btnEndless').addEventListener('click', function () {
      Sfx.init(); Sfx.click(); goFullscreen();
      startLevel(0, 'endless');
    });
    $('btnPrev').addEventListener('click', function () {
      G.levelIndex = (G.levelIndex - 1 + DL.LEVELS.length) % DL.LEVELS.length;
      refreshLevelCard(); Sfx.click();
    });
    $('btnNext').addEventListener('click', function () {
      G.levelIndex = (G.levelIndex + 1) % DL.LEVELS.length;
      refreshLevelCard(); Sfx.click();
    });
    $('btnPause').addEventListener('click', function () { Sfx.click(); togglePause(); });
    $('btnResume').addEventListener('click', function () { Sfx.click(); togglePause(); });
    $('btnRestart').addEventListener('click', function () { Sfx.click(); restartLevel(); });
    $('btnQuit').addEventListener('click', function () { Sfx.click(); goHome(); });
    $('btnRetry').addEventListener('click', function () { Sfx.click(); restartLevel(); });
    $('btnMenu').addEventListener('click', function () { Sfx.click(); goHome(); });
    $('btnNextLevel').addEventListener('click', function () {
      var next = Math.min(DL.LEVELS.length - 1, G.levelIndex + 1);
      Sfx.click();
      startLevel(next, 'career');
    });
    $('btnSound').addEventListener('click', function () {
      Save.data.sound = !Save.data.sound;
      Sfx.on = Save.data.sound;
      Save.save();
      $('btnSound').classList.toggle('off', !Save.data.sound);
      $('chkSound').checked = Save.data.sound;
      if (Save.data.sound) { Sfx.init(); Sfx.click(); }
    });
    $('btnWhy').addEventListener('click', function () { Sfx.click(); show($('screenWhy')); });
    $('btnWhyClose').addEventListener('click', function () { Sfx.click(); hide($('screenWhy')); });
    $('chkGhost').addEventListener('change', function (e) {
      Save.data.ghostOn = e.target.checked; Save.save();
    });
    $('chkSound').addEventListener('change', function (e) {
      Save.data.sound = e.target.checked; Sfx.on = e.target.checked; Save.save();
      $('btnSound').classList.toggle('off', !Save.data.sound);
    });
    $('chkHaptics').addEventListener('change', function (e) {
      Save.data.haptics = e.target.checked; Save.save();
    });

    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          Sfx.click();
          var n = tab.getAttribute('data-tab');
          setTab(n);
          if (n === 'garage') refreshGarage();
        });
      })(tabs[i]);
    }

    $('edTest').addEventListener('click', function () {
      var ops = editorOps();
      if (!ops) { toast('Draw a track first'); return; }
      Sfx.init(); Sfx.click(); goFullscreen();
      startLevel(0, 'custom', ops);
    });
    $('edSave').addEventListener('click', function () {
      var ops = editorOps();
      if (!ops) { toast('Draw a track first'); return; }
      Save.data.custom = Save.data.custom || [];
      Save.data.custom.push({ name: 'MY TRACK ' + (Save.data.custom.length + 1), ops: ops });
      Save.data.custom = Save.data.custom.slice(-8);
      Save.save();
      toast('Track saved');
    });
    $('edClear').addEventListener('click', function () { edPoints = []; Sfx.click(); });
    $('edCode').addEventListener('click', function () {
      var ops = editorOps();
      if (!ops) { toast('Draw a track first'); return; }
      var code = btoa(JSON.stringify(ops));
      var url = location.origin + location.pathname + '#t=' + encodeURIComponent(code);
      if (navigator.share) { try { navigator.share({ url: url }); } catch (e) { } }
      if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () { });
      toast('Track link copied');
    });

    $('chkGhost').checked = Save.data.ghostOn;
    $('chkSound').checked = Save.data.sound;
    $('chkHaptics').checked = Save.data.haptics;
    $('btnSound').classList.toggle('off', !Save.data.sound);
  }

  function goFullscreen() {
    var el = document.documentElement;
    if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(function () { });
    }
    if (screen.orientation && screen.orientation.lock) {
      try { screen.orientation.lock('landscape').catch(function () { }); } catch (e) { }
    }
  }

  /* ---------------------------------------------------------------- boot */
  function boot() {
    wire();
    edBind();
    setTab('career');
    refreshLevelCard();
    refreshGarage();
    renderer.setLevel(DL.PALETTES.dusk, 5);
    renderer.cam.x = 0;
    G.levelIndex = clamp(Save.data.lastLevel - 1, 0, DL.LEVELS.length - 1);
    refreshLevelCard();

    window.addEventListener('resize', function () {
      renderer.resize();
      sizeEditor();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G.state === 'ride') togglePause();
    });

    /* custom track from a share link */
    var m = /#t=([^&]+)/.exec(location.hash || '');
    if (m) {
      try {
        var ops = JSON.parse(atob(decodeURIComponent(m[1])));
        if (ops && ops.length) {
          setTimeout(function () { startLevel(0, 'custom', ops); }, 300);
        }
      } catch (e) { }
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    }
    requestAnimationFrame(loop);
  }

  /* debug hook for testing */
  window.DLGAME = {
    G: G, Save: Save, startLevel: startLevel, restart: restartLevel, tick: tick,
    press: function (k, v) { Input[k] = !!v; },
    input: Input,
    renderer: renderer,
    errors: function () { return window.__errors || []; },
    info: function () {
      var b = G.bike;
      return {
        state: G.state, time: +G.time.toFixed(2), x: b ? +b.pos.x.toFixed(1) : null,
        y: b ? +b.pos.y.toFixed(1) : null, kmh: b ? +b.kmh().toFixed(0) : null,
        ang: b ? +(b.ang * 180 / Math.PI).toFixed(0) : null,
        grounded: b ? b.grounded : null, crashed: b ? b.crashed : null,
        falls: G.falls, cp: G.cpIndex, cps: G.checkpoints.length,
        finishX: G.finishX, coins: G.coins, tricks: G.tricks.slice()
      };
    }
  };

  boot();
})();
