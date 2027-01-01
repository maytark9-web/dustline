/* DUSTLINE — palettes, track composer, level list (no DOM) */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DL = root.DL || {};
  Object.assign(root.DL, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PALETTES = {
    dusk: {
      skyTop: '#1a1233', skyMid: '#5b2a53', skyBot: '#ff8a4c',
      sun: '#ffd7a0', sunGlow: 'rgba(255,150,80,0.35)',
      ridge: ['#7a3f4e', '#4d2a3d', '#2a1a2b'],
      ground: '#08070d', groundTop: '#1b1727', groundEdge: '#ffb347', groundGlow: 'rgba(255,179,71,0.20)',
      haze: 'rgba(255,138,76,0.10)', stars: 0, rain: 0
    },
    dawn: {
      skyTop: '#12182f', skyMid: '#4a4a72', skyBot: '#ffb38a',
      sun: '#fff0c9', sunGlow: 'rgba(255,200,150,0.30)',
      ridge: ['#6d5a72', '#463a55', '#241f2e'],
      ground: '#08080e', groundTop: '#191826', groundEdge: '#ffd08a', groundGlow: 'rgba(255,208,138,0.18)',
      haze: 'rgba(255,179,138,0.10)', stars: 0, rain: 0
    },
    night: {
      skyTop: '#05060f', skyMid: '#0d1430', skyBot: '#22335c',
      sun: '#dfe9ff', sunGlow: 'rgba(160,190,255,0.22)',
      ridge: ['#1e2b4a', '#141d33', '#0b1020'],
      ground: '#04060b', groundTop: '#131a2b', groundEdge: '#7fd4ff', groundGlow: 'rgba(127,212,255,0.18)',
      haze: 'rgba(120,160,255,0.08)', stars: 1, rain: 0
    },
    canyon: {
      skyTop: '#241019', skyMid: '#6b2434', skyBot: '#ff9a5a',
      sun: '#ffcf9b', sunGlow: 'rgba(255,120,70,0.32)',
      ridge: ['#7c3a3a', '#4d2326', '#281216'],
      ground: '#0a0506', groundTop: '#1d1218', groundEdge: '#ff8f5a', groundGlow: 'rgba(255,143,90,0.18)',
      haze: 'rgba(255,120,80,0.12)', stars: 0, rain: 0
    },
    storm: {
      skyTop: '#0b1116', skyMid: '#1d2a33', skyBot: '#556a72',
      sun: '#cfe3e6', sunGlow: 'rgba(190,220,225,0.18)',
      ridge: ['#2c3d44', '#1c2a30', '#0f171b'],
      ground: '#05080a', groundTop: '#141d21', groundEdge: '#9ee6d8', groundGlow: 'rgba(158,230,216,0.16)',
      haze: 'rgba(160,200,205,0.10)', stars: 0, rain: 1
    }
  };

  function rnd(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ------------------------------------------------------------------
     Track composer. Every jump is sized so the physics can clear it,
     every slope stays under ~26 degrees.
     ------------------------------------------------------------------ */
  function makeTrack(seed, diff, seq) {
    var r = rnd(seed);
    var ops = [{ t: 'flat', len: 480 }];
    var y = 0;

    function push(op) { ops.push(op); if (op.t !== 'gap') y += 0; }

    for (var i = 0; i < seq.length; i++) {
      var f = seq[i];
      var len, h, rise;
      switch (f) {
        case 'flat':
          ops.push({ t: 'flat', len: 240 + r() * 260 });
          break;
        case 'roll':
          ops.push({ t: 'hill', len: 520 + r() * 420, h: 50 + r() * (40 + 45 * diff) });
          break;
        case 'dip':
          ops.push({ t: 'dip', len: 440 + r() * 300, h: 55 + r() * (45 + 60 * diff) });
          break;
        case 'whoops':
          ops.push({ t: 'whoops', len: 720 + r() * 320, n: 3 + Math.floor(r() * 2), h: 7 + r() * (3 + 4 * diff) });
          break;
        case 'jump':
          ops.push({ t: 'ramp', len: 300 + r() * 70, h: 56 + r() * (18 + 24 * diff) });
          ops.push({ t: 'gap', len: 130 + r() * (60 + 90 * diff) });
          ops.push({ t: 'flat', len: 240 + r() * 180 });
          break;
        case 'double':
          ops.push({ t: 'ramp', len: 300 + r() * 60, h: 54 + r() * (14 + 20 * diff) });
          ops.push({ t: 'gap', len: 120 + r() * (50 + 60 * diff) });
          ops.push({ t: 'flat', len: 150 + r() * 90 });
          ops.push({ t: 'ramp', len: 290 + r() * 60, h: 56 + r() * (16 + 22 * diff) });
          ops.push({ t: 'gap', len: 140 + r() * (60 + 80 * diff) });
          ops.push({ t: 'flat', len: 260 + r() * 160 });
          break;
        case 'table':
          len = 340 + r() * 80;
          h = 52 + r() * (16 + 20 * diff);
          ops.push({ t: 'ramp', len: len, h: h });
          ops.push({ t: 'flat', len: 90 + r() * 70 });
          ops.push({ t: 'slope', len: 150, rise: -h });
          ops.push({ t: 'flat', len: 240 + r() * 140 });
          break;
        case 'up':
          len = 560 + r() * 300;
          rise = len * (0.26 + 0.10 * diff);
          ops.push({ t: 'slope', len: len, rise: rise });
          ops.push({ t: 'flat', len: 200 + r() * 160 });
          break;
        case 'down':
          len = 560 + r() * 340;
          rise = -len * (0.24 + 0.12 * diff);
          ops.push({ t: 'slope', len: len, rise: rise });
          ops.push({ t: 'flat', len: 220 + r() * 180 });
          break;
        case 'ledge':
          ops.push({ t: 'slope', len: 200, rise: 70 + r() * (30 + 40 * diff) });
          ops.push({ t: 'flat', len: 140 + r() * 120 });
          ops.push({ t: 'slope', len: 170, rise: -(70 + r() * 40) });
          ops.push({ t: 'flat', len: 200 + r() * 140 });
          break;
        case 'wave':
          ops.push({ t: 'wave', len: 760 + r() * 300, h: 16 + r() * (6 + 10 * diff), n: 2 + Math.floor(r() * 2) });
          break;
        default:
          ops.push({ t: 'flat', len: 300 });
      }
    }
    ops.push({ t: 'flat', len: 620 });
    return ops;
  }

  var LEVELS = [
    {
      id: 1, name: 'FIRST DUST', sub: 'أول تراب', palette: 'dusk', seed: 1011, diff: 0.0,
      seq: ['roll', 'flat', 'jump', 'flat', 'roll', 'whoops', 'flat', 'jump', 'roll', 'flat',
        'dip', 'jump', 'flat', 'roll', 'whoops', 'flat', 'jump', 'roll', 'flat']
    },
    {
      id: 2, name: 'RIDGE LINE', sub: 'خط الحافة', palette: 'dawn', seed: 2027, diff: 0.15,
      seq: ['up', 'flat', 'dip', 'jump', 'roll', 'whoops', 'flat', 'table', 'flat', 'jump',
        'down', 'roll', 'double', 'flat', 'wave', 'jump', 'roll', 'flat']
    },
    {
      id: 3, name: 'GAP START', sub: 'بداية الفتحات', palette: 'dusk', seed: 3077, diff: 0.25,
      seq: ['flat', 'jump', 'flat', 'jump', 'roll', 'double', 'flat', 'whoops', 'jump', 'flat',
        'table', 'flat', 'jump', 'roll', 'dip', 'jump', 'flat', 'whoops', 'flat']
    },
    {
      id: 4, name: 'THE STEPS', sub: 'السلالم', palette: 'canyon', seed: 4111, diff: 0.3,
      seq: ['up', 'ledge', 'ledge', 'flat', 'dip', 'jump', 'flat', 'roll', 'table', 'flat',
        'whoops', 'up', 'jump', 'flat', 'down', 'double', 'flat', 'roll', 'flat']
    },
    {
      id: 5, name: 'NIGHT RUN', sub: 'مشوار الليل', palette: 'night', seed: 5023, diff: 0.35,
      seq: ['whoops', 'flat', 'jump', 'roll', 'double', 'flat', 'up', 'dip', 'jump', 'flat',
        'wave', 'jump', 'down', 'whoops', 'flat', 'table', 'jump', 'roll', 'flat']
    },
    {
      id: 6, name: 'CANYON DROP', sub: 'نزلة الوادي', palette: 'canyon', seed: 6011, diff: 0.4,
      seq: ['roll', 'up', 'down', 'flat', 'dip', 'jump', 'flat', 'roll', 'double', 'flat',
        'table', 'down', 'jump', 'up', 'flat', 'whoops', 'jump', 'roll', 'flat']
    },
    {
      id: 7, name: 'DOUBLE UP', sub: 'دبل', palette: 'dusk', seed: 7013, diff: 0.45,
      seq: ['flat', 'jump', 'double', 'flat', 'roll', 'double', 'flat', 'whoops', 'jump',
        'flat', 'table', 'jump', 'double', 'flat', 'roll', 'jump', 'flat', 'wave', 'flat']
    },
    {
      id: 8, name: 'ROCK GARDEN', sub: 'حديقة الصخر', palette: 'storm', seed: 8017, diff: 0.5,
      seq: ['wave', 'flat', 'whoops', 'jump', 'flat', 'wave', 'roll', 'dip', 'jump', 'flat',
        'whoops', 'double', 'flat', 'roll', 'jump', 'up', 'flat', 'whoops', 'flat']
    },
    {
      id: 9, name: 'LONG WAY', sub: 'الطريق الطويل', palette: 'dawn', seed: 9029, diff: 0.55,
      seq: ['down', 'flat', 'roll', 'jump', 'up', 'dip', 'flat', 'whoops', 'jump', 'roll',
        'double', 'flat', 'table', 'jump', 'flat', 'wave', 'jump', 'roll', 'flat', 'dip', 'jump', 'flat']
    },
    {
      id: 10, name: 'STORM RIDGE', sub: 'حافة العاصفة', palette: 'storm', seed: 10037, diff: 0.6,
      seq: ['jump', 'flat', 'up', 'flat', 'dip', 'jump', 'whoops', 'flat', 'double', 'jump',
        'roll', 'table', 'flat', 'down', 'jump', 'wave', 'flat', 'whoops', 'jump', 'flat']
    },
    {
      id: 11, name: 'THE WALL', sub: 'الحيطة', palette: 'canyon', seed: 11041, diff: 0.65,
      seq: ['up', 'up', 'flat', 'down', 'flat', 'whoops', 'jump', 'flat', 'ledge', 'double',
        'flat', 'roll', 'jump', 'up', 'down', 'jump', 'flat', 'whoops', 'flat']
    },
    {
      id: 12, name: 'LAST LIGHT', sub: 'آخر النور', palette: 'night', seed: 12043, diff: 0.75,
      seq: ['jump', 'flat', 'whoops', 'double', 'up', 'flat', 'dip', 'jump', 'roll', 'table',
        'flat', 'jump', 'double', 'down', 'whoops', 'jump', 'wave', 'roll', 'jump', 'flat', 'up', 'flat']
    }
  ];

  for (var i = 0; i < LEVELS.length; i++) {
    var L = LEVELS[i];
    L.ops = makeTrack(L.seed, L.diff, L.seq);
  }

  /* endless: procedural, gets harder the further you go */
  function endlessOps(seed) {
    var r = rnd(seed || 3);
    var ops = [{ t: 'flat', len: 520 }];
    var diff = 0.2;
    for (var i = 0; i < 90; i++) {
      diff = Math.min(0.9, 0.2 + i * 0.02);
      var kind = ['roll', 'jump', 'whoops', 'dip', 'jump', 'up', 'down', 'double'][Math.floor(r() * 8)];
      var len, h, rise;
      if (kind === 'roll') ops.push({ t: 'hill', len: 480 + r() * 400, h: 50 + r() * (40 + 50 * diff) });
      else if (kind === 'whoops') ops.push({ t: 'whoops', len: 720 + r() * 300, n: 3 + Math.floor(r() * 2), h: 7 + r() * (3 + 4 * diff) });
      else if (kind === 'dip') ops.push({ t: 'dip', len: 420 + r() * 280, h: 55 + r() * (45 + 60 * diff) });
      else if (kind === 'up') { len = 560 + r() * 260; ops.push({ t: 'slope', len: len, rise: len * (0.24 + 0.10 * diff) }); }
      else if (kind === 'down') { len = 560 + r() * 280; ops.push({ t: 'slope', len: len, rise: -len * (0.24 + 0.10 * diff) }); }
      else if (kind === 'double') {
        ops.push({ t: 'ramp', len: 300, h: 54 + r() * (16 + 20 * diff) });
        ops.push({ t: 'gap', len: 130 + r() * (60 + 70 * diff) });
        ops.push({ t: 'flat', len: 160 + r() * 80 });
        ops.push({ t: 'ramp', len: 300, h: 56 + r() * (16 + 20 * diff) });
        ops.push({ t: 'gap', len: 140 + r() * (60 + 80 * diff) });
      } else {
        ops.push({ t: 'ramp', len: 300 + r() * 60, h: 56 + r() * (18 + 24 * diff) });
        ops.push({ t: 'gap', len: 130 + r() * (60 + 90 * diff) });
      }
      ops.push({ t: 'flat', len: 200 + r() * 220 });
    }
    return ops;
  }

  return { PALETTES: PALETTES, LEVELS: LEVELS, endlessOps: endlessOps, makeTrack: makeTrack };
});
