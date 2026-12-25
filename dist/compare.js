"use strict";

// All comparisons use original output coordinates. Never resample one
// branch to fit the other and then present the result as an error metric.
const comparison = (() => {
  const limit = 4194304;
  const channels = {
    rgba: 'RGBA',
    rgb: 'RGB',
    r: '红色 R',
    g: '绿色 G',
    b: '蓝色 B',
    a: '透明度 A'
  };
  function policy(a, b) {
    if (a.width !== b.width || a.height !== b.height) return 'size';
    if (a.width * a.height > limit) return 'large';
    return 'exact';
  }
  function measure(a, b) {
    if (policy(a, b) !== 'exact') return null;
    const plane = () => ({
      sum: 0,
      square: 0,
      hist: new Uint32Array(256)
    });
    const r = plane(),
      g = plane(),
      bl = plane(),
      alpha = plane(),
      rgba = plane(),
      rgb = plane();
    const x = a.data,
      y = b.data;
    for (let i = 0; i < x.length; i += 4) {
      const dr = Math.abs(x[i] - y[i]),
        dg = Math.abs(x[i + 1] - y[i + 1]),
        db = Math.abs(x[i + 2] - y[i + 2]),
        da = Math.abs(x[i + 3] - y[i + 3]);
      r.sum += dr;
      g.sum += dg;
      bl.sum += db;
      alpha.sum += da;
      r.square += dr * dr;
      g.square += dg * dg;
      bl.square += db * db;
      alpha.square += da * da;
      r.hist[dr]++;
      g.hist[dg]++;
      bl.hist[db]++;
      alpha.hist[da]++;
      const peak = Math.max(dr, dg, db);
      rgb.hist[peak]++;
      rgba.hist[Math.max(peak, da)]++;
    }
    rgb.sum = r.sum + g.sum + bl.sum;
    rgb.square = r.square + g.square + bl.square;
    rgba.sum = rgb.sum + alpha.sum;
    rgba.square = rgb.square + alpha.square;
    return {
      pixels: a.width * a.height,
      rgba,
      rgb,
      r,
      g,
      b: bl,
      a: alpha
    };
  }
  function stats(raw, key, cut) {
    if (!raw || !Object.hasOwn(channels, key) || !Number.isInteger(cut) || cut < 0 || cut > 255) throw Error('对比通道或阈值无效。');
    const {
        sum,
        square,
        hist
      } = raw[key],
      n = raw.pixels * key.length;
    let changed = 0,
      peak = 0;
    for (let k = 0; k < 256; k++) if (hist[k]) {
      if (k > cut) changed += hist[k];
      peak = k;
    }
    const mse = square / n;
    return {
      pixels: raw.pixels,
      changed,
      percent: 100 * changed / raw.pixels,
      peak,
      mae: sum / n,
      mse,
      rmse: Math.sqrt(mse),
      psnr: mse ? 10 * Math.log10(65025 / mse) : Infinity
    };
  }
  // Match the five stops in the legend. A lookup keeps gain changes
  // inexpensive even at the upper limit for full-resolution comparison.
  const ramp = new Uint8ClampedArray(256 * 3);
  const stops = [[0, 0, 0], [16, 52, 176], [40, 197, 255], [252, 146, 52], [255, 255, 255]];
  for (let i = 0; i < 256; i++) {
    const position = i * 4 / 255,
      k = Math.min(3, Math.floor(position)),
      t = position - k;
    for (let j = 0; j < 3; j++) ramp[i * 3 + j] = (1 - t) * stops[k][j] + t * stops[k + 1][j];
  }
  function heat(a, b, key, cut, gain, out) {
    const ch = 'rgba'.indexOf(key);
    for (let i = 0; i < a.length; i += 4) {
      let v = 0;
      for (let k = 0; k < key.length; k++) v = Math.max(v, Math.abs(a[i + ch + k] - b[i + ch + k]));
      const j = v > cut ? 3 * Math.min(255, v * gain) : 0;
      out[i] = ramp[j];
      out[i + 1] = ramp[j + 1];
      out[i + 2] = ramp[j + 2];
      out[i + 3] = 255;
    }
    return out;
  }
  return {
    limit,
    channels,
    policy,
    measure,
    stats,
    heat
  };
})();
