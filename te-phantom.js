/* MR IQ TE guide: a simulated brain image (not a patient).
   Anatomy: MNI ICBM152 average brain (see brain-slice.js for its notice).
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

  // Brain anatomy comes from brain-slice.js (window.MRIQ_BRAIN): tissue
  // fractions from the MNI ICBM152 template, an average of 152 adults.
  // A made-up edema patch and a tiny old bleed are painted on top.
  var LESION = { x: 52, y: 82, r: 12 };   // patient's right frontal white matter
  var BLEED = { x: 134, y: 150, r: 1.6 }; // patient's left posterior white matter

  function decode(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function Phantom(scale) {
    var B = global.MRIQ_BRAIN, sw = B.w, sh = B.h, raw = decode(B.data);
    scale = scale || 2;
    var w = Math.round(sw * scale), h = Math.round(sh * scale), n = w * h, k;
    this.w = w; this.h = h;
    this.frac = {};
    for (k = 0; k < ORDER.length; k++) this.frac[ORDER[k]] = new Float32Array(n);
    this.bleedRate = new Float32Array(n);
    var chans = B.channels;
    for (var j = 0; j < h; j++) {
      var fy = Math.min(Math.max((j + 0.5) / scale - 0.5, 0), sh - 1.001), y0 = Math.floor(fy), ty = fy - y0;
      for (var i = 0; i < w; i++) {
        var fx = Math.min(Math.max((i + 0.5) / scale - 0.5, 0), sw - 1.001), x0 = Math.floor(fx), tx = fx - x0;
        var p = j * w + i, sum = 0;
        for (var c = 0; c < chans.length; c++) {
          var o = c * sw * sh + y0 * sw + x0;
          var v = ((raw[o] * (1 - tx) + raw[o + 1] * tx) * (1 - ty) + (raw[o + sw] * (1 - tx) + raw[o + sw + 1] * tx) * ty) / 255;
          this.frac[chans[c]][p] = v; sum += v;
        }
        this.frac.air[p] = Math.max(0, 1 - sum);
        // Edema: an irregular soft patch that takes over brain tissue.
        var lx = fx - LESION.x, ly = fy - LESION.y, ang = Math.atan2(ly, lx);
        var lr = LESION.r * (1 + 0.22 * Math.sin(3 * ang + 0.8) + 0.12 * Math.sin(5 * ang + 2));
        var m = 1 / (1 + Math.exp((Math.sqrt(lx * lx + ly * ly) - lr) / 1.6));
        if (m > 0.01) {
          var take = m * 0.9, t = take * (this.frac.wm[p] + this.frac.gm[p]);
          this.frac.wm[p] *= 1 - take; this.frac.gm[p] *= 1 - take; this.frac.edema[p] = t;
        }
        // Old microbleed, plus how fast it dephases nearby tissue on gradient echo.
        var bx = fx - BLEED.x, by = fy - BLEED.y, d = Math.sqrt(bx * bx + by * by);
        var bm = 1 / (1 + Math.exp((d - BLEED.r) / 0.5));
        if (bm > 0.01) {
          var keep = 1 - bm;
          this.frac.wm[p] *= keep; this.frac.gm[p] *= keep; this.frac.csf[p] *= keep; this.frac.bleed[p] = bm;
        }
        this.bleedRate[p] = 400 * Math.pow(3 / Math.max(d, 1.2), 3);
      }
    }
    var r = rng(20261217);
    this.n1 = new Float32Array(n); this.n2 = new Float32Array(n);
    for (k = 0; k < n; k++) {
      var u = Math.max(r(), 1e-9), vv = r(), mm = Math.sqrt(-2 * Math.log(u));
      this.n1[k] = mm * Math.cos(2 * Math.PI * vv);
      this.n2[k] = mm * Math.sin(2 * Math.PI * vv);
    }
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
    var mode = MODES[modeKey], n = this.w * this.h;
    var sig = {}, k, maxSig = 0;
    for (k = 0; k < ORDER.length; k++) {
      sig[ORDER[k]] = signal(ORDER[k], mode, te);
      if (ORDER[k] !== 'bleed') maxSig = Math.max(maxSig, sig[ORDER[k]]);
    }
    var sigma = 0.018 * refSignal(mode) * (opts.noise == null ? 1 : opts.noise);
    var win = maxSig > 0 ? 1 / (maxSig * 1.02) : 1; // console-style auto window
    var img = ctx.createImageData(this.w, this.h), d = img.data;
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
