/* MR IQ TE guide: a computer-drawn brain "phantom" (not a patient).
   Each pixel holds how much of each tissue it contains. The image for a
   given TR / TE is made from textbook 1.5T relaxation times:
     spin echo:     S = PD * (1 - e^(-TR/T1)) * e^(-TE/T2)
     gradient echo: S = PD * sin(a)(1 - E1)/(1 - cos(a)E1) * e^(-TE/T2*)
   plus a fixed noise pattern, so a weaker signal looks grainier, just like
   the console. Values are rounded textbook numbers, for teaching only. */
(function (global) {
  'use strict';

  // T1, T2, T2* in ms at 1.5T; PD relative. Fat T2 is the bright TSE value.
  var TISSUES = {
    air:   { name: 'Air',          color: '#000000', pd: 0,    t1: 1,    t2: 1,    t2s: 1 },
    bone:  { name: 'Bone',         color: '#555555', pd: 0.03, t1: 300,  t2: 1,    t2s: 1 },
    fat:   { name: 'Fat',          color: '#ffd166', pd: 0.90, t1: 260,  t2: 150,  t2s: 35 },
    csf:   { name: 'Fluid (CSF)',  color: '#4fa8e0', pd: 1.00, t1: 4000, t2: 1800, t2s: 400 },
    gm:    { name: 'Gray matter',  color: '#c9a5ff', pd: 0.80, t1: 1100, t2: 95,   t2s: 60 },
    wm:    { name: 'White matter', color: '#e6edf3', pd: 0.69, t1: 650,  t2: 80,   t2s: 55 },
    edema: { name: 'Edema',        color: '#5fd38a', pd: 0.84, t1: 1100, t2: 170,  t2s: 90 },
    bleed: { name: 'Old blood',    color: '#ff6b6b', pd: 0.70, t1: 800,  t2: 30,   t2s: 5 }
  };
  var ORDER = ['air', 'bone', 'fat', 'csf', 'gm', 'wm', 'edema', 'bleed'];

  var MODES = {
    t2: { label: 'Spin echo · long TR', short: 'Long TR', kind: 'se', tr: 4000, min: 10, max: 250, def: 100, presets: [15, 50, 100, 200] },
    t1: { label: 'Spin echo · short TR', short: 'Short TR', kind: 'se', tr: 500, min: 8, max: 100, def: 12, presets: [10, 20, 40, 80] },
    gre: { label: 'Gradient echo (T2*)', short: 'Gradient echo', kind: 'gre', tr: 500, flip: 25, min: 3, max: 40, def: 15, presets: [4, 12, 24, 40] }
  };

  var BLEED = { x: -0.42, y: 0.30, r: 0.014 };

  function inEllipse(x, y, cx, cy, a, b, rotDeg) {
    var dx = x - cx, dy = y - cy;
    if (rotDeg) {
      var t = rotDeg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      var rx = dx * c + dy * s, ry = -dx * s + dy * c; dx = rx; dy = ry;
    }
    return (dx * dx) / (a * a) + (dy * dy) / (b * b) <= 1;
  }

  // Which tissue sits at (x, y), both -1..1, y negative = front of head.
  function classify(x, y) {
    var ex = x / 0.86, ey = y / 0.98;
    var rho = Math.sqrt(ex * ex + ey * ey);
    var th = Math.atan2(ey, ex);
    if (rho > 1.0) return 'air';
    if (rho > 0.94) return 'fat';
    if (rho > 0.87) return 'bone';
    var edge = 0.835 + 0.012 * Math.sin(13 * th + 0.7) + 0.008 * Math.sin(29 * th);
    if (rho > edge) return 'csf';
    // Sulci: thin clefts of fluid reaching into the cortex.
    var sul = Math.sin(17 * th + 1.3 + 0.6 * Math.sin(5 * th));
    var depth = 0.05 + 0.08 * (0.5 + 0.5 * Math.sin(7 * th + 2.1));
    var into = (rho - (edge - depth)) / depth; // 0 at the bottom of the sulcus, 1 at the surface
    if (into > 0 && sul > 0.975 - 0.07 * into) return 'csf';
    // Interhemispheric fissure.
    if (Math.abs(x) < 0.011 && rho > 0.42) return 'csf';
    // Small lesion with edema (right side of the patient = left of image).
    if (inEllipse(x, y, 0.42, -0.30, 0.12, 0.09, -25)) return 'edema';
    // Old microbleed.
    if (inEllipse(x, y, BLEED.x, BLEED.y, BLEED.r, BLEED.r, 0)) return 'bleed';
    // Ventricles.
    if (inEllipse(x, y, -0.085, -0.13, 0.045, 0.19, 14)) return 'csf';
    if (inEllipse(x, y, 0.085, -0.13, 0.045, 0.19, -14)) return 'csf';
    if (inEllipse(x, y, -0.15, 0.27, 0.05, 0.085, -30)) return 'csf';
    if (inEllipse(x, y, 0.15, 0.27, 0.05, 0.085, 30)) return 'csf';
    if (inEllipse(x, y, 0, 0.10, 0.014, 0.075, 0)) return 'csf';
    // Deep gray: caudate heads + thalami.
    if (inEllipse(x, y, -0.165, -0.14, 0.05, 0.085, 10)) return 'gm';
    if (inEllipse(x, y, 0.165, -0.14, 0.05, 0.085, -10)) return 'gm';
    if (inEllipse(x, y, -0.115, 0.11, 0.09, 0.12, 0)) return 'gm';
    if (inEllipse(x, y, 0.115, 0.11, 0.09, 0.12, 0)) return 'gm';
    // Cortex ribbon.
    var cortex = edge - depth - 0.03 + 0.025 * sul;
    if (rho > cortex) return 'gm';
    return 'wm';
  }

  // Seeded random numbers so the noise pattern stays still while sliding.
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Phantom(size) {
    this.size = size;
    var n = size * size, ss = 3, k, t;
    this.frac = {};
    for (k = 0; k < ORDER.length; k++) this.frac[ORDER[k]] = new Float32Array(n);
    this.bleedRate = new Float32Array(n); // extra T2* loss near the bleed (1/s)
    for (var j = 0; j < size; j++) {
      for (var i = 0; i < size; i++) {
        var p = j * size + i;
        for (var sj = 0; sj < ss; sj++) {
          for (var si = 0; si < ss; si++) {
            var x = ((i + (si + 0.5) / ss) / size) * 2 - 1;
            var y = ((j + (sj + 0.5) / ss) / size) * 2 - 1;
            t = classify(x * 1.04, y * 1.04);
            this.frac[t][p] += 1 / (ss * ss);
          }
        }
        var cx = ((i + 0.5) / size) * 2 - 1, cy = ((j + 0.5) / size) * 2 - 1;
        var d = Math.sqrt(Math.pow(cx * 1.04 - BLEED.x, 2) + Math.pow(cy * 1.04 - BLEED.y, 2));
        d = Math.max(d, 0.012);
        this.bleedRate[p] = 400 * Math.pow(0.03 / d, 3);
      }
    }
    var r = rng(20261217);
    this.n1 = new Float32Array(n); this.n2 = new Float32Array(n);
    for (k = 0; k < n; k++) {
      var u = Math.max(r(), 1e-9), v = r();
      var m = Math.sqrt(-2 * Math.log(u));
      this.n1[k] = m * Math.cos(2 * Math.PI * v);
      this.n2[k] = m * Math.sin(2 * Math.PI * v);
    }
  }

  // Signal of one tissue (no noise) for a mode and TE.
  function signal(key, mode, te) {
    var T = TISSUES[key];
    if (!T.pd) return 0;
    if (mode.kind === 'gre') {
      var a = mode.flip * Math.PI / 180, E1 = Math.exp(-mode.tr / T.t1);
      return T.pd * Math.sin(a) * (1 - E1) / (1 - Math.cos(a) * E1) * Math.exp(-te / T.t2s);
    }
    return T.pd * (1 - Math.exp(-mode.tr / T.t1)) * Math.exp(-te / T.t2);
  }

  // Brightest tissue at the shortest TE of this mode: the fixed yardstick
  // for noise, so the noise stays the same and the signal shrinks.
  function refSignal(mode) {
    var best = 0;
    ['fat', 'csf', 'gm', 'wm', 'edema'].forEach(function (k) { best = Math.max(best, signal(k, mode, mode.min)); });
    return best;
  }

  Phantom.prototype.render = function (ctx, modeKey, te, opts) {
    opts = opts || {};
    var mode = MODES[modeKey], size = this.size, n = size * size;
    var sig = {}, k, maxSig = 0;
    for (k = 0; k < ORDER.length; k++) {
      sig[ORDER[k]] = signal(ORDER[k], mode, te);
      if (ORDER[k] !== 'bleed') maxSig = Math.max(maxSig, sig[ORDER[k]]);
    }
    var sigma = 0.018 * refSignal(mode) * (opts.noise == null ? 1 : opts.noise);
    var win = maxSig > 0 ? 1 / (maxSig * 1.02) : 1; // console-style auto window
    var img = ctx.createImageData(size, size), d = img.data;
    var gre = mode.kind === 'gre';
    for (var p = 0; p < n; p++) {
      var s = 0;
      for (k = 0; k < ORDER.length; k++) {
        var f = this.frac[ORDER[k]][p];
        if (f) s += f * sig[ORDER[k]];
      }
      if (gre) s *= Math.exp(-(te / 1000) * this.bleedRate[p]);
      var re = s + sigma * this.n1[p], im = sigma * this.n2[p];
      var v = Math.sqrt(re * re + im * im) * win;
      v = v > 1 ? 255 : Math.round(v * 255);
      var q = p * 4; d[q] = d[q + 1] = d[q + 2] = v; d[q + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };

  // How much brain signal is left compared with the shortest TE (0-100).
  function signalLeft(modeKey, te) {
    var mode = MODES[modeKey];
    var now = signal('gm', mode, te) + signal('wm', mode, te);
    var base = signal('gm', mode, mode.min) + signal('wm', mode, mode.min);
    return Math.round(100 * now / base);
  }

  global.TEPhantom = { Phantom: Phantom, TISSUES: TISSUES, MODES: MODES, signal: signal, signalLeft: signalLeft };
})(window);
