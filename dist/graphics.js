"use strict";

// Pixel edges are at integer coordinates in the matrices. Integer sample
// indices refer to pixel centres. Both inspection and rendering use this code.
const graphics = (() => {
  const has = id => ['affine', 'resize', 'perspective'].includes(id);
  const methods = ['nearest', 'linear', 'cubic'];
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const mult = (a, b) => a.map((_, j) => {
    const i = Math.floor(j / 3) * 3,
      k = j % 3;
    return a[i] * b[k] + a[i + 1] * b[k + 3] + a[i + 2] * b[k + 6];
  });
  const translate = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
  const scale = (x, y) => [x, 0, 0, 0, y, 0, 0, 0, 1];
  function inverse(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const cof = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
    const det = a * cof[0] + b * cof[3] + c * cof[6];
    if (!Number.isFinite(det) || Math.abs(det) < 1e-15) throw Error('无法求逆，请重新设置四角。');
    return cof.map(z => z / det);
  }
  function project(m, x, y) {
    const z = m[6] * x + (m[7] * y + m[8]);
    return [(m[0] * x + (m[1] * y + m[2])) / z, (m[3] * x + (m[4] * y + m[5])) / z];
  }
  const keys = ['x0', 'y0', 'x1', 'y1', 'x2', 'y2', 'x3', 'y3'];
  const full = [0, 0, 1000, 0, 1000, 1000, 0, 1000];
  const coords = p => keys.map(k => p[k]);
  const quad = (p, w = 1000, h = 1000) => [0, 1, 2, 3].map(i => [p['x' + i] * w / 1000, p['y' + i] * h / 1000]);
  function validate(p) {
    if (p.id === 'perspective') {
      if (coords(p).some(x => !Number.isInteger(x) || x < 0 || x > 1000)) throw Error('角点坐标应在 0 至 1000 之间。');
      const v = quad(p);
      for (let i = 0; i < 4; i++) {
        const [[x, y], [u, t], [a, b]] = [v[i], v[(i + 1) % 4], v[(i + 2) % 4]];
        if ((u - x) * (b - y) - (t - y) * (a - x) < 100) throw Error('请从左上角顺时针选取四角，避免交叉、过近或共线。');
      }
    }
  }
  function size(p, w, h) {
    if (p.mode === 'same') return [w, h];
    if (p.mode === 'px') return [p.width, p.height];
    const v = quad(p, w, h);
    const len = (i, j) => Math.hypot(v[i][0] - v[j][0], v[i][1] - v[j][1]);
    return [Math.max(1, Math.round((len(0, 1) + len(2, 3)) / 2)), Math.max(1, Math.round((len(1, 2) + len(3, 0)) / 2))];
  }
  // Unit square to a clockwise convex quadrilateral. Compose with the
  // output scale to obtain the backward map, avoiding holes in the result.
  function rectify(p, w, h, ow, oh) {
    validate(p);
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad(p, w, h);
    const a = x1 - x2,
      b = x3 - x2,
      c = x0 - x1 + x2 - x3,
      d = y1 - y2,
      e = y3 - y2,
      f = y0 - y1 + y2 - y3;
    const den = a * e - b * d,
      g = (c * e - b * f) / den,
      k = (a * f - c * d) / den;
    return mult([x1 - x0 + x1 * g, x3 - x0 + x3 * k, x0, y1 - y0 + y1 * g, y3 - y0 + y3 * k, y0, g, k, 1], scale(1 / ow, 1 / oh));
  }
  function affine(p, w, h) {
    const rad = p.angle * Math.PI / 180,
      c = Math.cos(rad),
      s = Math.sin(rad),
      z = p.scale / 100;
    const r = [c, -s, 0, s, c, 0, 0, 0, 1],
      k = [1, p.skew / 100, 0, 0, 1, 0, 0, 0, 1];
    const ax = w * (p.ax ?? 50) / 100,
      ay = h * (p.ay ?? 50) / 100;
    const rs = p.order === 'rotateFirst' ? mult(k, r) : mult(r, k);
    return mult(translate(ax + w * p.tx / 100, ay + h * p.ty / 100), mult(rs, mult(scale(z, z), translate(-ax, -ay))));
  }
  function plan(p, w, h, ow, oh) {
    let forward, inv;
    if (p.id === 'perspective') {
      inv = rectify(p, w, h, ow, oh);
      forward = inverse(inv);
    } else {
      forward = p.id === 'affine' ? affine(p, w, h) : scale(ow / w, oh / h);
      inv = inverse(forward);
    }
    return {
      w,
      h,
      ow,
      oh,
      inv,
      forward,
      method: p.method ?? 'smooth',
      border: p.id === 'affine' ? p.border || 'clear' : 'clamp'
    };
  }
  function border(i, n, mode) {
    if (i >= 0 && i < n) return i;
    if (mode === 'clear') return -1;
    if (n === 1) return 0;
    if (mode === 'clamp') return i < 0 ? 0 : n - 1;
    const period = 2 * n - 2,
      r = (i % period + period) % period;
    return r < n ? r : period - r;
  }
  function axis(t, n, mode, count, ids, weights) {
    const i = Math.floor(t),
      f = t - i;
    if (count === 1) {
      ids[0] = border(Math.floor(t + .5), n, mode);
      weights[0] = 1;
      return;
    }
    if (count === 2) {
      weights[0] = 1 - f;
      weights[1] = f;
    } else {
      // Catmull-Rom (Keys, a = -1/2).
      const u = f * f,
        v = u * f;
      weights[0] = -.5 * f + u - .5 * v;
      weights[1] = 1 - 2.5 * u + 1.5 * v;
      weights[2] = .5 * f + 2 * u - 1.5 * v;
      weights[3] = -.5 * u + .5 * v;
    }
    for (let j = 0; j < count; j++) ids[j] = border(i + j - (count === 4 ? 1 : 0), n, mode);
  }
  function sampler(src, map, method) {
    const {
      w,
      h,
      border: mode
    } = map;
    const count = method === 'nearest' ? 1 : method === 'linear' ? 2 : 4;
    const xs = new Int32Array(4),
      ys = new Int32Array(4),
      wx = new Float64Array(4),
      wy = new Float64Array(4);
    return (x, y, d, k, trace) => {
      axis(x, w, mode, count, xs, wx);
      axis(y, h, mode, count, ys, wy);
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
        const u = xs[i],
          v = ys[j],
          weight = wx[i] * wy[j];
        const inside = u >= 0 && v >= 0;
        if (trace || inside && weight) {
          const data = typeof src === 'function' && inside ? src(u, v) : src;
          const t = typeof src === 'function' ? 0 : 4 * (v * w + u);
          const alpha = inside ? data[t + 3] : 0,
            wa = weight * alpha;
          if (wa) {
            a += wa;
            r += wa * data[t];
            g += wa * data[t + 1];
            b += wa * data[t + 2];
          }
          if (trace) trace.push({
            x: u,
            y: v,
            weight,
            rgba: inside ? Array.from(data.slice(t, t + 4)) : [0, 0, 0, 0]
          });
        }
      }
      // Interpolate premultiplied channels so transparent pixels cannot
      // introduce a coloured fringe. Uint8ClampedArray rounds at the end.
      d[k + 3] = a;
      d[k] = d[k + 3] ? r / a : 0;
      d[k + 1] = d[k + 3] ? g / a : 0;
      d[k + 2] = d[k + 3] ? b / a : 0;
    };
  }
  function warp(src, d, map) {
    const {
      ow,
      oh,
      inv: m
    } = map;
    const at = sampler(src, map, map.method);
    for (let y = 0, k = 0; y < oh; y++) {
      const a = m[1] * (y + .5) + m[2],
        b = m[4] * (y + .5) + m[5],
        c = m[7] * (y + .5) + m[8];
      for (let x = 0; x < ow; x++, k += 4) {
        const z = (x + .5) * m[6] + c;
        at(((x + .5) * m[0] + a) / z - .5, ((x + .5) * m[3] + b) / z - .5, d, k);
      }
    }
    return d;
  }
  function inspect(src, map, x, y) {
    const [u, v] = project(map.inv, x + .5, y + .5);
    const rows = methods.map(method => {
      const out = new Uint8ClampedArray(4),
        trace = [];
      sampler(src, map, method)(u - .5, v - .5, out, 0, trace);
      return {
        method,
        rgba: [...out],
        trace
      };
    });
    return {
      x: u - .5,
      y: v - .5,
      rows
    };
  }
  // Source-over compositing in the canvas's encoded RGB colour space.
  // The chosen blend function only affects the portion where both layers exist.
  function blendAt(bottom, top, matte, w, h, p, x, y, out, k, detail) {
    const i = 4 * (y * w + x),
      u = (x + .5) / w,
      v = (y + .5) / h;
    const ab = bottom[i + 3] / 255,
      at = top ? top[i + 3] / 255 : 1;
    let mask = 1;
    if (p.mask === 'fade') mask = u;
    if (p.mask === 'radial') {
      const dist = Math.hypot(u - p.mx / 100, v - p.my / 100) * 100;
      mask = p.feather ? clamp((p.radius - dist) / p.feather, 0, 1) : Number(dist <= p.radius);
    }
    if (p.mask === 'luma') mask = (.299 * bottom[i] + .587 * bottom[i + 1] + .114 * bottom[i + 2]) / 255;
    if (p.mask === 'image') mask = (.299 * matte[i] + .587 * matte[i + 1] + .114 * matte[i + 2]) * matte[i + 3] / 65025;
    if (p.invert && p.mask !== 'none') mask = 1 - mask;
    const a = at * (p.opacity / 100) * mask,
      ao = a + ab * (1 - a);
    const rgb = detail ? [] : null;
    for (let ch = 0; ch < 3; ch++) {
      const b = bottom[i + ch] / 255;
      const f = top ? top[i + ch] / 255 : (ch === 0 ? 40 + 205 * u : ch === 1 ? 110 + 55 * v : 240 - 164 * u) / 255;
      const value = p.mix === 'multiply' ? f * b : p.mix === 'screen' ? 1 - (1 - f) * (1 - b) : p.mix === 'difference' ? Math.abs(f - b) : f;
      const co = a * ((1 - ab) * f + ab * value) + ab * (1 - a) * b;
      out[k + ch] = ao ? 255 * co / ao : 0;
      if (detail) rgb.push(Math.round(f * 255));
    }
    out[k + 3] = ao * 255;
    if (detail) return {
      base: Array.from(bottom.slice(i, i + 4)),
      layer: [...rgb, Math.round(255 * at)],
      mask,
      a,
      ao
    };
  }
  function composite(bottom, top, matte, w, h, p, out) {
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) blendAt(bottom, top, matte, w, h, p, x, y, out, i, false);
    return out;
  }
  function requireAssets(p) {
    if (p.id !== 'blend' || p.muted) return;
    if (p.layer < 0) throw Error('请重新选择叠加图。');
    if (p.mask === 'image' && !(p.matte > 0)) throw Error('请先选择蒙版图。');
  }
  return {
    requireAssets,
    has,
    methods,
    keys,
    full,
    coords,
    quad,
    rectify,
    validate,
    size,
    mult,
    project,
    plan,
    warp,
    inspect,
    blendAt,
    composite
  };
})();
