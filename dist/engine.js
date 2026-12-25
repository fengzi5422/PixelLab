"use strict";

// The offline worker includes this dependency directly. The hosted worker
// loads the exact same local implementation as the page.
if (typeof importScripts === 'function' && typeof frequency === 'undefined') importScripts('./frequency.js');
if (typeof importScripts === 'function' && typeof vision === 'undefined') importScripts('./vision.js');
if (typeof importScripts === 'function' && typeof graphics === 'undefined') importScripts('./graphics.js');
if (typeof importScripts === 'function' && typeof comparison === 'undefined') importScripts('./compare.js');

// All operations are pure with respect to the input canvas.
const clamp = (x, a = 0, b = 255) => Math.max(a, Math.min(b, x)),
  gray = (r, g, b) => .299 * r + .587 * g + .114 * b,
  Y = (d, i) => Math.round(gray(d[i], d[i + 1], d[i + 2]));
const ctx = c => c.getContext('2d', {
    willReadFrequently: true
  }),
  pixels = c => ctx(c).getImageData(0, 0, c.width, c.height);
function check(w, h) {
  if (!(Number.isInteger(w) && Number.isInteger(h) && w >= 1 && h >= 1 && w <= 8192 && h <= 8192 && w * h <= 16777216)) throw Error('单边最多 8192 px，图片最多 16,777,216 像素，请减小尺寸。');
}

function canvas(w, h) {
  check(w, h);
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function histogram(d) {
  const a = Array.from({
    length: 4
  }, () => new Uint32Array(256));
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) {
    a[0][d[i]]++;
    a[1][d[i + 1]]++;
    a[2][d[i + 2]]++;
    a[3][Y(d, i)]++;
  }
  return a;
}

function otsu(hist) {
  let n = 0,
    total = 0,
    s = 0,
    w = 0,
    best = -1,
    t = 0;
  hist.forEach((v, i) => {
    n += v;
    total += v * i;
  });
  for (let i = 0; i < 256; i++) {
    w += hist[i];
    s += hist[i] * i;
    if (!w) continue;
    if (w === n) break;
    const variance = w * (n - w) * (s / w - (total - s) / (n - w)) ** 2;
    if (variance > best) {
      best = variance;
      t = i;
    }
  }
  return t;
}

function equalMap(h) {
  let n = 0,
    min = 0,
    sum = 0;
  for (let x of h) {
    n += x;
    if (!min && x) min = x;
  }
  return Array.from(h, (v, i) => {
    sum += v;
    return n === min ? i : clamp(Math.round((sum - min) * 255 / (n - min)));
  });
}

function blurPixels(src, d, w, h, p) {
  const r = p.radius,
    sigma = (r + 1) / 2,
    k = [],
    tmp = new Float32Array(w * h);
  let sum = 0;
  for (let j = -r; j <= r; j++) {
    let v = p.method === 'box' ? 1 : Math.exp(-j * j / (2 * sigma * sigma));
    sum += v;
    k.push(v);
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  for (let ch = 0; ch < 3; ch++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let j = -r; j <= r; j++) v += k[j + r] * src[4 * (y * w + clamp(x + j, 0, w - 1)) + ch];
      tmp[y * w + x] = v;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let j = -r; j <= r; j++) v += k[j + r] * tmp[clamp(y + j, 0, h - 1) * w + x];
      d[4 * (y * w + x) + ch] = v;
    }
  }
  return k;
}

function extreme(src, w, h, r, isMax) {
  const tmp = new Uint8Array(w * h),
    out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    let v = src[i];
    for (let j = Math.max(-r, -x); j <= Math.min(r, w - x - 1); j++) v = isMax ? Math.max(v, src[i + j]) : Math.min(v, src[i + j]);
    tmp[i] = v;
  }
  for (let i = 0; i < w * h; i++) {
    let v = tmp[i];
    for (let j = i - r * w; j <= i + r * w; j += w) if (j >= 0 && j < w * h) v = isMax ? Math.max(v, tmp[j]) : Math.min(v, tmp[j]);
    out[i] = v;
  }
  return out;
}

function rect(w, h, p) {
  const x = Math.round((w - 1) * p.x / 100),
    y = Math.round((h - 1) * p.y / 100);
  return [x, y, clamp(Math.round(w * p.width / 100), 1, w - x), clamp(Math.round(h * p.height / 100), 1, h - y)];
}

function dims(w, h, p) {
  if (p.muted) return [w, h];
  if (p.id === 'crop') {
    const [,, cw, ch] = rect(w, h, p);
    return p.angle % 180 ? [ch, cw] : [cw, ch];
  }
  if (p.id === 'perspective') return graphics.size(p, w, h);
  if (p.id === 'resize') return p.mode === 'scale' ? [Math.max(1, Math.round(w * p.scale / 100)), Math.max(1, Math.round(h * p.scale / 100))] : [p.width, p.lock ? Math.max(1, Math.round(h * p.width / w)) : p.height];
  return [w, h];
}
// Sobel and Prewitt share the same stencil. Both the hot loop and the
// inspector evaluate these two kernels. Only the inspector builds a trace.
const sobelX = Object.freeze([-1, 0, 1, -2, 0, 2, -1, 0, 1]);
const sobelY = Object.freeze([-1, -2, -1, 0, 0, 0, 1, 2, 1]);
const prewittX = Object.freeze([-1, 0, 1, -1, 0, 1, -1, 0, 1]);
const prewittY = Object.freeze([-1, -1, -1, 0, 0, 0, 1, 1, 1]);
function edgeResponse(p, tl, tc, tr, ml, mc, mr, bl, bc, br, trace) {
  const kx = p.method === 'sobel' ? sobelX : prewittX;
  const ky = p.method === 'sobel' ? sobelY : prewittY;
  const x = tl * kx[0] + tr * kx[2] + ml * kx[3] + mr * kx[5] + bl * kx[6] + br * kx[8];
  const y = tl * ky[0] + tc * ky[1] + tr * ky[2] + bl * ky[6] + bc * ky[7] + br * ky[8];
  const magnitude = p.method === 'laplace' ? Math.abs(tc + ml + mr + bc - 4 * mc) : Math.sqrt(x * x + y * y);
  const response = magnitude * p.gain / 100;
  const pass = response >= p.threshold;
  let value = pass ? response : 0;
  if (p.invert) value = 255 - value;
  if (trace) Object.assign(trace, {
    x,
    y,
    kx,
    ky,
    magnitude,
    response,
    pass,
    out: Uint8ClampedArray.of(value)[0]
  });
  return value;
}

function edgeTrace(grid, p) {
  if (grid.length !== 9) throw Error('需要 3 × 3 灰度邻域');
  const trace = {};
  edgeResponse(p, ...grid, trace);
  trace.sums = [trace.kx, trace.ky].map(weights => {
    const values = [0];
    grid.forEach((v, i) => values.push(values[i] + weights[i] * v));
    return values;
  });
  return trace;
}

// Kernel weights are in the order entered by the user. Mathematical
// convolution reverses both axes. Cross-correlation uses them as displayed.
const kernelPresets = {
  soft: ['高斯平滑', [1, 2, 1, 2, 4, 2, 1, 2, 1], 16, 0],
  mean: ['均值模糊', Array(9).fill(1), 9, 0],
  sharpen: ['轮廓锐化', [0, -1, 0, -1, 5, -1, 0, -1, 0], 1, 0],
  relief: ['斜向浮雕', [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 128],
  ridge: ['拉普拉斯', [0, -1, 0, -1, 4, -1, 0, -1, 0], 1, 0],
  wide: ['高斯平滑 5×5', [1, 4, 6, 4, 1].flatMap(y => [1, 4, 6, 4, 1].map(x => x * y)), 256, 0],
  identity: ['恒等映射', [0, 0, 0, 0, 1, 0, 0, 0, 0], 1, 0]
};
function presetKernel(name = 'soft') {
  const [, weights, divisor, bias] = kernelPresets[name];
  return {
    id: 'kernel',
    weights: [...weights],
    divisor,
    bias,
    orientation: 'conv',
    border: 'extend',
    channel: 'rgb'
  };
}

function kernelPlan(p) {
  const valid = (v, max) => Number.isFinite(v) && Math.abs(v) <= max;
  if (!Array.isArray(p.weights) || ![9, 25].includes(p.weights.length) || !Array.from(p.weights).every(v => valid(v, 99)) || !valid(p.divisor, 9999) || Math.abs(p.divisor) < .001 || !valid(p.bias, 255) || !['conv', 'corr'].includes(p.orientation) || !['zero', 'extend', 'reflect'].includes(p.border) || !['rgb', 'gray'].includes(p.channel)) throw Error('卷积核参数无效，请检查系数、除数和边界选项。');
  return {
    n: Math.sqrt(p.weights.length),
    coeff: p.orientation === 'conv' ? [...p.weights].reverse() : [...p.weights],
    divisor: p.divisor,
    bias: p.bias,
    gray: p.channel === 'gray',
    border: p.border
  };
}

// Reflect around the first and last pixel centers; do not repeat the end pixel.
function kernelIndex(i, length, mode) {
  if (i >= 0 && i < length) return i;
  if (mode === 'zero') return -1;
  if (mode === 'extend' || length === 1) return i < 0 ? 0 : length - 1;
  const period = 2 * (length - 1);
  const folded = (i % period + period) % period;
  return Math.min(folded, period - folded);
}

function kernelOffsets(length, n, border, stride) {
  const r = n >> 1,
    a = new Int32Array(length + 2 * r);
  for (let i = 0; i < a.length; i++) a[i] = kernelIndex(i - r, length, border) * stride;
  return a;
}

// Use the same accumulation and clamp order for the pixel inspector and the
// raster. No large padded copy, and no allocations per pixel in the main loop.
function kernelAt(plan, data, cols, rows, x, y, out, offset, trace) {
  let red = 0,
    green = 0,
    blue = 0,
    i = 0;
  const {
    n,
    coeff,
    gray,
    divisor,
    bias
  } = plan;
  for (let v = 0; v < n; v++) {
    const row = rows[y + v];
    for (let u = 0; u < n; u++, i++) {
      const col = cols[x + u],
        k = coeff[i];
      if (!trace && k === 0) continue;
      const outside = row < 0 || col < 0,
        src = row + col;
      const r = outside ? 0 : gray ? Y(data, src) : data[src];
      const g = outside ? 0 : gray ? r : data[src + 1],
        b = outside ? 0 : gray ? r : data[src + 2];
      red += r * k;
      green += g * k;
      blue += b * k;
      if (trace) trace.push({
        rgb: [r, g, b],
        sum: [red, green, blue]
      });
    }
  }
  out[offset] = red / divisor + bias;
  out[offset + 1] = green / divisor + bias;
  out[offset + 2] = blue / divisor + bias;
}

function convolve(data, w, h, p) {
  const plan = kernelPlan(p),
    src = data.slice();
  const cols = kernelOffsets(w, plan.n, plan.border, 4);
  const rows = kernelOffsets(h, plan.n, plan.border, w * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) kernelAt(plan, src, cols, rows, x, y, data, i, null);
  return data;
}

// A small patch around the selected pixel is all the UI needs to play an
// exact sliding window without reprocessing or transferring the full image.
function kernelPatch(base, output, point, p) {
  const w = base.width,
    h = base.height,
    plan = kernelPlan(p),
    r = plan.n >> 1;
  const cols = Math.min(7, w),
    rows = Math.min(5, h);
  const left = clamp(point.x - (cols >> 1), 0, w - cols),
    top = clamp(point.y - (rows >> 1), 0, h - rows);
  const x0 = Math.max(0, left - r),
    y0 = Math.max(0, top - r);
  const width = Math.min(w, left + cols + r) - x0,
    height = Math.min(h, top + rows + r) - y0;
  const data = ctx(base).getImageData(x0, y0, width, height).data;
  const pixels = [];
  for (let y = top - r; y < top + rows + r; y++) for (let x = left - r; x < left + cols + r; x++) {
    const a = kernelIndex(x, w, p.border),
      b = kernelIndex(y, h, p.border);
    const i = ((b - y0) * width + a - x0) * 4;
    pixels.push(a < 0 || b < 0 ? [0, 0, 0, 0] : Array.from(data.subarray(i, i + 4)));
  }
  const target = ctx(output).getImageData(left, top, cols, rows).data;
  return {
    pixels: new Uint8ClampedArray(pixels.flat()),
    target,
    cols,
    rows,
    left,
    top,
    position: (point.y - top) * cols + point.x - left
  };
}

function kernelTrace(patch, p, position) {
  const plan = kernelPlan(p),
    {
      cols,
      rows,
      pixels
    } = patch,
    width = cols + plan.n - 1;
  const xs = Int32Array.from({
    length: width
  }, (_, i) => 4 * i);
  const ys = Int32Array.from({
    length: rows + plan.n - 1
  }, (_, i) => 4 * width * i);
  const out = new Uint8ClampedArray(3),
    trace = [];
  kernelAt(plan, pixels, xs, ys, position % cols, Math.floor(position / cols), out, 0, trace);
  return {
    out,
    trace,
    plan
  };
}

function transform(input, p, inspect = false) {
  if (p.muted || p.id === 'adjust' && !(p.bright || p.contrast || p.sat || p.temp || p.light || p.dark)) return {
    c: input,
    info: {}
  };
  const {
      id
    } = p,
    w = input.width,
    h = input.height,
    info = {},
    c = canvas(...dims(w, h, p)),
    g = ctx(c);
  if (graphics.has(id)) {
    const map = graphics.plan(p, w, h, c.width, c.height);
    if (inspect) info.geometry = map;
    if (map.method === 'smooth') {
      const [a, b, tx, d, e, ty] = map.forward;
      if (id === 'affine') g.setTransform(a, d, b, e, tx, ty);else g.imageSmoothingQuality = 'high';
      g.drawImage(input, 0, 0, id === 'affine' ? w : c.width, id === 'affine' ? h : c.height);
    } else {
      const out = g.createImageData(c.width, c.height);
      graphics.warp(pixels(input).data, out.data, map);
      g.putImageData(out, 0, 0);
    }
    return {
      c,
      info
    };
  }
  if (id === 'crop') {
    const [x, y, rw, rh] = info.region = rect(w, h, p);
    g.translate(c.width / 2, c.height / 2);
    g.rotate(p.angle * Math.PI / 180);
    g.scale(p.flip ? -1 : 1, p.vertical ? -1 : 1);
    g.drawImage(input, x, y, rw, rh, -rw / 2, -rh / 2, rw, rh);
    return {
      c,
      info
    };
  }
  const img = pixels(input),
    d = img.data;
  if (vision.has(id)) {
    Object.assign(info, vision.run(d, w, h, p, inspect));
  } else if (id === 'frequency') {
    Object.assign(info, frequency.filter(d, w, h, p, inspect));
  } else if (id === 'kernel') {
    convolve(d, w, h, p);
  } else if (id === 'adjust') {
    const m = 1 + p.contrast / 100,
      s = m * (1 + p.sat / 100),
      t = p.temp * .65;
    for (let i = 0; i < d.length; i += 4) {
      const y = gray(d[i], d[i + 1], d[i + 2]),
        v = (y - 128) * m + 128 + p.bright * 1.4 + p.light * (y / 255) ** 2 + p.dark * (1 - y / 255) ** 2;
      d[i] = v + s * (d[i] - y) + t;
      d[i + 1] = v + s * (d[i + 1] - y);
      d[i + 2] = v + s * (d[i + 2] - y) - t;
    }
  } else if (id === 'color') {
    // Reuse channel scalars in the inner loop instead of allocating an RGB
    // array for every pixel. Preserve the original clamp and rounding order.
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i],
        a = d[i + 1],
        b = d[i + 2];
      let red, green, blue;
      if (p.method === 'gray') red = green = blue = Y(d, i);else if (p.method === 'invert') {
        red = 255 - r;
        green = 255 - a;
        blue = 255 - b;
      } else if (p.method === 'sepia') {
        red = .393 * r + .769 * a + .189 * b;
        green = .349 * r + .686 * a + .168 * b;
        blue = .272 * r + .534 * a + .131 * b;
      } else {
        red = b;
        green = a;
        blue = r;
      }
      d[i] += (clamp(red) - r) * p.amount / 100;
      d[i + 1] += (clamp(green) - a) * p.amount / 100;
      d[i + 2] += (clamp(blue) - b) * p.amount / 100;
    }
  } else if (id === 'equal') {
    const maps = info.maps = histogram(d).map(equalMap);
    for (let i = 0; i < d.length; i += 4) {
      const y = Y(d, i),
        delta = maps[3][y] - y;
      for (let j = 0; j < 3; j++) d[i + j] += (p.mode === 'light' ? delta : maps[j][d[i + j]] - d[i + j]) * p.amount / 100;
    }
  } else if (id === 'threshold') {
    const t = info.threshold = p.method === 'otsu' ? otsu(histogram(d)[3]) : p.threshold;
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Y(d, i) > t !== p.invert ? 255 : 0;
  } else if (id === 'blur') info.k = blurPixels(d.slice(), d, w, h, p);else if (id === 'morph') {
    let a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = Y(d, i * 4) > p.threshold ? 255 : 0;
    const first = p.method === 'dilate' || p.method === 'close';
    a = extreme(a, w, h, p.radius, first);
    if (['open', 'close'].includes(p.method)) a = extreme(a, w, h, p.radius, !first);
    for (let i = 0; i < a.length; i++) d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = a[i];
  } else if (id === 'sharp') {
    const a = d.slice(),
      k = p.amount / 100;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = 4 * (x + y * w);
      for (let i = j; i < j + 3; i++) d[i] += k * (4 * a[i] - a[x ? i - 4 : i] - a[x < w - 1 ? i + 4 : i] - a[y ? i - w * 4 : i] - a[y < h - 1 ? i + w * 4 : i]);
    }
  } else if (id === 'edge' || id === 'emboss') {
    const a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = Y(d, i * 4);
    const theta = p.angle * Math.PI / 180,
      ldx = Math.cos(theta),
      ldy = Math.sin(theta);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x,
        t = y ? i - w : i,
        b = y < h - 1 ? i + w : i,
        l = x ? -1 : 0,
        r = x < w - 1 ? 1 : 0;
      const v = id === 'emboss' ? 128 + (ldx * (a[i + l] - a[i + r]) + ldy * (a[t] - a[b])) * p.depth / 100 : edgeResponse(p, a[t + l], a[t], a[t + r], a[i + l], a[i], a[i + r], a[b + l], a[b], a[b + r]);
      d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = v;
    }
  }
  g.putImageData(img, 0, 0);
  return {
    c,
    info
  };
}

function sample(c, x, y) {
  const w = c.width,
    h = c.height,
    a = clamp(Math.floor(x * w), 0, w - 1),
    b = clamp(Math.floor(y * h), 0, h - 1);
  const x0 = Math.max(0, a - 1),
    y0 = Math.max(0, b - 1);
  const d = ctx(c).getImageData(x0, y0, Math.min(w - 1, a + 1) - x0 + 1, Math.min(h - 1, b + 1) - y0 + 1);
  const grid = [],
    red = [];
  let rgb, alpha;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const off = ((clamp(b + j, 0, h - 1) - y0) * d.width + clamp(a + i, 0, w - 1) - x0) * 4;
    grid.push(Y(d.data, off));
    red.push(d.data[off]);
    if (!i && !j) {
      rgb = Array.from(d.data.slice(off, off + 3));
      alpha = d.data[off + 3];
    }
  }
  return {
    x: a,
    y: b,
    w,
    h,
    grid,
    red,
    rgb,
    alpha
  };
}
let cache = {};
// Only canvases owned by this serialized compute queue can be released here.
function releasePreview(all = false) {
  if (cache.result && cache.result !== cache.base && cache.result !== cache.orig) cache.result.width = 1;
  cache.result = null;
  cache.info = {};
  if (all) {
    if (cache.base && cache.base !== cache.orig) cache.base.width = 1;
    if (cache.orig) cache.orig.width = 1;
    cache = {};
  }
}

function pick([x, y]) {
  const {
      base,
      result,
      op: p,
      info
    } = cache,
    dst = sample(result, x, y);
  x = (dst.x + .5) / dst.w;
  y = (dst.y + .5) / dst.h;
  let u = x,
    v = y;
  if (p.id === 'crop') {
    const [a, b, w, h] = info.region,
      t = -p.angle * Math.PI / 180,
      s = Math.sin(t),
      c = Math.cos(t);
    u = (a + w * ((p.flip ? -1 : 1) * ((x - .5) * c - (y - .5) * s) + .5)) / base.width;
    v = (b + h * ((p.vertical ? -1 : 1) * ((x - .5) * s + (y - .5) * c) + .5)) / base.height;
  }
  let geometryPoint;
  if (info.geometry) {
    const memo = new Map();
    const read = (a, b) => {
      const n = b * base.width + a;
      if (!memo.has(n)) memo.set(n, ctx(base).getImageData(a, b, 1, 1).data);
      return memo.get(n);
    };
    geometryPoint = graphics.inspect(read, info.geometry, dst.x, dst.y);
    u = (geometryPoint.x + .5) / base.width;
    v = (geometryPoint.y + .5) / base.height;
  }
  return {
    geometryPoint,
    blendPoint: info.inspectBlend?.(dst.x, dst.y),
    visionPoint: info.inspectCV?.(dst.x, dst.y),
    patch: p.id === 'kernel' ? kernelPatch(base, result, dst, p) : null,
    src: sample(base, u, v),
    dst,
    outside: u < 0 || v < 0 || u >= 1 || v >= 1
  };
}

async function decode(file) {
  let b;
  if (typeof createImageBitmap !== 'undefined') b = await createImageBitmap(file);else {
    b = new Image();
    b.src = URL.createObjectURL(file);
    try {
      await b.decode();
    } finally {
      URL.revokeObjectURL(b.src);
    }
  }
  try {
    const c = canvas(b.width, b.height);
    ctx(c).drawImage(b, 0, 0);
    return c;
  } finally {
    b.close?.();
  }
}

async function encode(c, type = 'image/png', quality = .92) {
  const source = c;
  if (type === 'image/jpeg') {
    const f = canvas(c.width, c.height),
      g = ctx(f);
    g.fillStyle = 'white';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(c, 0, 0);
    c = f;
  }
  try {
    const file = await (c.convertToBlob ? c.convertToBlob({
      type,
      quality
    }) : new Promise(res => c.toBlob(res, type, quality)));
    if (!file || file.type !== type) throw Error('浏览器不支持该格式，请改用 PNG。');
    return file;
  } finally {
    if (c !== source) c.width = 1;
  }
}

// Rasterize just the two external planes required by this step. Files
// are original, immutable Blobs from this tab. No recursive document rendering.
async function layerPlane(id, assets, w, h, fit) {
  if (!id) return null;
  const file = assets?.[id];
  if (!file) throw Error('请重新选择叠加图或蒙版图。');
  const source = await decode(file);
  let a = w,
    b = h;
  if (fit !== 'stretch') {
    const s = (fit === 'cover' ? Math.max : Math.min)(w / source.width, h / source.height);
    a = source.width * s;
    b = source.height * s;
  }
  const t = canvas(w, h);
  ctx(t).drawImage(source, (w - a) / 2, (h - b) / 2, a, b);
  const data = pixels(t).data;
  source.width = t.width = 1;
  return data;
}

async function executeStep(input, p, assets, inspect = false) {
  if (p.id !== 'blend' || p.muted) return transform(input, p, inspect);
  graphics.requireAssets(p);
  const w = input.width,
    h = input.height;
  const top = await layerPlane(p.layer, assets, w, h, p.fit);
  const matte = p.mask === 'image' ? await layerPlane(p.matte, assets, w, h, 'stretch') : null;
  const bottom = pixels(input).data,
    c = canvas(w, h),
    out = ctx(c).createImageData(w, h);
  graphics.composite(bottom, top, matte, w, h, p, out.data);
  ctx(c).putImageData(out, 0, 0);
  const info = {};
  if (inspect) info.inspectBlend = (x, y) => graphics.blendAt(bottom, top, matte, w, h, p, x, y, new Uint8ClampedArray(4), 0, true);
  return {
    c,
    info
  };
}

async function replay(input, ops, assets) {
  let source = input;
  for (const step of ops) {
    const prev = source;
    source = (await executeStep(prev, step, assets)).c;
    if (source !== prev && prev !== cache.orig) prev.width = 1;
  }
  return source;
}

// Compare two isolated replays. Keep a bounded display copy for large
// canvases without invalidating the worker's live workbench selection.
async function compareBranches(j) {
  async function render(ops) {
    const original = j.uid === cache.uid && cache.orig ? cache.orig : await decode(j.file);
    const c = await replay(original, ops, j.assets);
    const {
        width,
        height
      } = c,
      large = width * height > comparison.limit;
    let display = c;
    if (large) {
      const s = 1280 / Math.max(width, height);
      display = canvas(Math.max(1, Math.round(width * s)), Math.max(1, Math.round(height * s)));
      ctx(display).drawImage(c, 0, 0, display.width, display.height);
    }
    const image = pixels(display);
    if (c !== cache.orig) c.width = 1;
    if (display !== c) display.width = 1;
    return {
      width,
      height,
      image,
      large
    };
  }
  const a = await render(j.ops),
    b = await render(j.second);
  const policy = comparison.policy(a, b);
  return {
    a,
    b,
    policy,
    metrics: policy === 'exact' ? comparison.measure(a.image, b.image) : null
  };
}

async function run(j) {
  const {
    uid,
    file,
    ops,
    op,
    pt,
    kind
  } = j;
  if (kind === 'compare') return compareBranches(j);
  if (kind === 'load') {
    const c = await decode(file),
      w = c.width,
      h = c.height,
      r = Math.min(1, 210 / Math.max(w, h)),
      t = canvas(Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r)));
    ctx(t).drawImage(c, 0, 0, t.width, t.height);
    c.width = 1;
    try {
      return {
        w,
        h,
        thumb: await encode(t)
      };
    } finally {
      t.width = 1;
    }
  }
  if (kind === 'clear') {
    releasePreview(true);
    return {};
  }
  if (kind === 'pick') return uid === cache.uid && j.revision === cache.revision && cache.result ? pick(pt) : null;
  // Flow previews replay at full resolution. Downsample only the display
  // copy, leaving the workbench cache and its sampling coordinates intact.
  if (kind === 'flow') {
    let source = uid === cache.uid && cache.orig ? cache.orig : await decode(file);
    source = await replay(source, ops, j.assets);
    const {
      width,
      height
    } = source;
    const scale = Math.min(1, 1280 / Math.max(width, height));
    if (scale < 1) {
      const target = canvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      ctx(target).drawImage(source, 0, 0, target.width, target.height);
      if (source !== cache.orig) source.width = 1;
      source = target;
    }
    try {
      return {
        data: pixels(source),
        width,
        height
      };
    } finally {
      if (source !== cache.orig) source.width = 1;
    }
  }
  // Export replays the validated plan in order. Keep at most one active
  // preview cache and evict it when exporting a different document.
  if (kind === 'export') {
    if (uid !== cache.uid) releasePreview(true);
    let source = cache.orig || (await decode(file));
    try {
      source = await replay(source, ops, j.assets);
      return {
        file: await encode(source, j.type, j.quality),
        width: source.width,
        height: source.height
      };
    } finally {
      if (source !== cache.orig) source.width = 1;
    }
  }
  if (cache.uid !== uid) {
    releasePreview(true);
    cache = {
      uid,
      orig: await decode(file)
    };
  }
  releasePreview();
  const key = JSON.stringify(ops);
  if (cache.key !== key) {
    let base = cache.orig;
    if (cache.base && cache.base !== cache.orig) cache.base.width = 1;
    cache.base = null;
    cache.key = null;
    base = await replay(base, ops, j.assets);
    Object.assign(cache, {
      key,
      base
    });
  }
  const {
    c,
    info
  } = op ? await executeStep(cache.base, op, j.assets, true) : {
    c: cache.base,
    info: {}
  };
  Object.assign(cache, {
    result: c,
    op: op || {},
    info: info.cv ? {
      inspectCV: info.inspectCV
    } : op?.id === "frequency" ? {} : info,
    revision: j.revision
  });
  const data = pixels(c),
    val = {
      data,
      info: info.inspectBlend ? {} : info.cv ? {
        cv: info.cv
      } : info,
      hist: histogram(data.data),
      sample: pick(pt)
    };
  if (j.original) val.original = pixels(cache.orig);
  if (op?.id === 'crop' && op.edit) val.crop = pixels(cache.base);
  return val;
}
if (typeof document === 'undefined' && typeof self !== 'undefined') {
  let queue = Promise.resolve();
  self.onmessage = ({
    data: {
      seq,
      j
    }
  }) => {
    queue = queue.then(async () => {
      try {
        const val = await run(j);
        const transfers = [val?.data, val?.original, val?.crop, val?.a?.image, val?.b?.image].filter(Boolean).map(x => x.data.buffer);
        for (const spec of val?.info?.spectra || []) transfers.push(spec.re.buffer, spec.im.buffer, spec.index.buffer);
        for (const f of val?.info?.cv?.frames || []) transfers.push(f.data.buffer);
        self.postMessage({
          seq,
          val
        }, transfers);
      } catch (e) {
        self.postMessage({
          seq,
          error: e.message || '处理失败'
        });
      }
    });
  };
}
