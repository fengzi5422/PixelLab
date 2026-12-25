"use strict";

// Shared by the worker and the main-thread fallback. Every raster operation
// preserves the original alpha plane. Inspection data is opt-in and never
// goes into a recipe, a flow preview or a downloaded image.
const vision = (() => {
  const ids = ['canny', 'houghLine', 'houghCircle', 'components', 'contours'];
  const has = id => ids.includes(id);
  const TAU = 2 * Math.PI;
  const palette = [[30, 182, 183], [254, 173, 67], [105, 129, 246], [238, 101, 145], [142, 207, 97], [167, 118, 245], [78, 185, 248], [233, 111, 67]];
  const teal = [26, 236, 205],
    amber = [255, 162, 46],
    white = [255, 255, 255],
    dark = [0, 0, 0];
  const labelColor = id => palette[(id - 1) % palette.length];
  function grid(w, h) {
    if (w * h > 4194304) throw Error('视觉分析最多 4,194,304 像素。请先调整尺寸，再运行检测。');
  }
  function validate(p) {
    if (!has(p.id)) throw Error('未知视觉工具。');
    if (p.low > p.high) throw Error('低阈值不能大于高阈值。');
    if (p.minRadius > p.maxRadius) throw Error('最小半径不能大于最大半径。');
  }
  function pair(p, key) {
    for (const [lo, hi] of [['low', 'high'], ['minRadius', 'maxRadius']]) {
      if (p[lo] > p[hi]) {
        if (key === lo) p[hi] = p[lo];
        else if (key === hi) p[lo] = p[hi];
      }
    }
  }
  function put(data, i, color) {
    i *= 4;
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
  }
  function grayPlane(data) {
    const plane = new Uint8Array(data.length / 4);
    for (let i = 0, t = 0; i < plane.length; i++, t += 4) {
      if (data[t + 3]) plane[i] = Math.round(.299 * data[t] + .587 * data[t + 1] + .114 * data[t + 2]);
    }
    return plane;
  }

  // Thumbnails of sparse edges and accumulator peaks use max pooling.
  // The actual detection always works at the full input resolution.
  function frame(key, w, h, values, kind = 'gray', peak = 1) {
    const scale = Math.min(1, 480 / w, 304 / h);
    const width = key === 'lineVotes' ? w : Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0, j = 0; y < height; y++) for (let x = 0; x < width; x++, j++) {
      const x0 = Math.floor(x * w / width),
        y0 = Math.floor(y * h / height);
      let v = values[y0 * w + x0];
      if (kind === 'rgba') {
        const off = 4 * (y0 * w + x0);
        data[4 * j] = values[off];
        data[4 * j + 1] = values[off + 1];
        data[4 * j + 2] = values[off + 2];
        data[4 * j + 3] = values[off + 3];
        continue;
      }
      if (scale < 1 && kind !== 'gray') {
        const endX = Math.floor((x + 1) * w / width),
          endY = Math.floor((y + 1) * h / height);
        for (let b = y0; b < endY; b++) for (let a = x0; a < endX; a++) v = Math.max(v, values[b * w + a]);
      }
      if (kind === 'heat') {
        const z = peak ? Math.sqrt(v / peak) : 0;
        put(data, j, [10 + 245 * z ** 3, 22 + 222 * z, 51 + 201 * Math.sin(z * 2.6)]);
      } else if (kind === 'class') put(data, j, v >= 2 ? teal : v ? amber : [12, 23, 42]);else if (kind === 'edge') put(data, j, v >= 2 ? white : dark);else if (kind === 'binary') put(data, j, v ? white : dark);else if (kind === 'labels') put(data, j, v > 0 ? labelColor(v) : [12, 23, 42]);else if (kind === 'border') put(data, j, v & 1 ? teal : v & 2 ? amber : [12, 23, 42]);else data[4 * j] = data[4 * j + 1] = data[4 * j + 2] = v;
      data[4 * j + 3] = 255;
    }
    return {
      key,
      width,
      height,
      data
    };
  }
  function smooth(gray, w, h, kernel) {
    if (kernel === 'none') return gray;
    const weights = kernel === 'small' ? [1, 2, 1] : kernel === 'wide' ? [1, 6, 15, 20, 15, 6, 1] : [1, 4, 6, 4, 1];
    const r = weights.length >> 1,
      norm = weights.reduce((a, b) => a + b, 0);
    const tmp = new Uint16Array(gray.length),
      out = new Uint8Array(gray.length);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      let sum = 0;
      for (let t = -r; t <= r; t++) sum += weights[t + r] * gray[y * w + Math.min(w - 1, Math.max(0, x + t))];
      tmp[i] = sum;
    }
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      let sum = 0;
      for (let t = -r; t <= r; t++) sum += weights[t + r] * tmp[x + w * Math.min(h - 1, Math.max(0, y + t))];
      out[i] = Math.round(sum / (norm * norm));
    }
    return out;
  }

  // State 1 is weak, 2 is strong, and 3 is weak but connected to a strong
  // seed. Flood the full 8-neighbour chain irrespective of scan order.
  function hysteresis(state, w, h) {
    const queue = new Uint32Array(state.length);
    let head = 0,
      tail = 0,
      weak = 0;
    for (let i = 0; i < state.length; i++) {
      if (state[i] === 2) queue[tail++] = i;else if (state[i] === 1) weak++;
    }
    const strong = tail;
    while (head < tail) {
      const i = queue[head++],
        x = i % w,
        y = Math.floor(i / w);
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) {
        const j = b * w + a;
        if (state[j] === 1) {
          state[j] = 3;
          queue[tail++] = j;
        }
      }
    }
    return {
      strong,
      weak,
      linked: tail - strong,
      edges: tail
    };
  }
  function canny(gray, w, h, p, data, frames) {
    const n = w * h,
      blur = smooth(gray, w, h, p.smooth);
    const gx = new Int16Array(n),
      gy = new Int16Array(n),
      mag = new Float32Array(n);
    const state = new Uint8Array(n);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const a = y ? i - w : i,
        b = y < h - 1 ? i + w : i,
        l = x ? -1 : 0,
        r = x < w - 1 ? 1 : 0;
      const dx = gx[i] = blur[a + r] - blur[a + l] + 2 * (blur[i + r] - blur[i + l]) + blur[b + r] - blur[b + l];
      const dy = gy[i] = blur[b + l] - blur[a + l] + 2 * (blur[b] - blur[a]) + blur[b + r] - blur[a + r];
      mag[i] = Math.sqrt(dx * dx + dy * dy) / 4;
    }
    const thin = frames ? new Float32Array(n) : null;
    let maxima = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const m = mag[i];
      if (!m || !data[i * 4 + 3]) continue;
      const ax = Math.abs(gx[i]),
        ay = Math.abs(gy[i]);
      const dx = ay > 2.41421356237 * ax ? 0 : 1;
      const dy = ax > 2.41421356237 * ay ? 0 : gx[i] * gy[i] < 0 ? -1 : 1;
      const prev = x - dx < 0 || y - dy < 0 || y - dy >= h ? 0 : mag[i - dx - dy * w];
      const next = x + dx >= w || y + dy < 0 || y + dy >= h ? 0 : mag[i + dx + dy * w];
      // A strict comparison on just one side resolves two-pixel plateaus.
      if (m <= prev || m < next) continue;
      maxima++;
      if (thin) thin[i] = m;
      if (m >= p.high) state[i] = 2;else if (m >= p.low) state[i] = 1;
    }
    if (frames) {
      frames.push(frame('smooth', w, h, blur), frame('gradient', w, h, mag, 'max'), frame('thin', w, h, thin, 'max'), frame('dual', w, h, state, 'class'));
    }
    const stats = {
      ...hysteresis(state, w, h),
      maxima
    };
    if (frames) frames.push(frame('linked', w, h, state, 'edge'));
    return {
      blur,
      gx,
      gy,
      mag,
      thin,
      state,
      stats
    };
  }
  function edgeSample(e, i) {
    return {
      blur: e.blur[i],
      gx: e.gx[i],
      gy: e.gy[i],
      mag: e.mag[i],
      thin: e.thin?.[i] || 0,
      state: e.state[i]
    };
  }
  function points(e, budget) {
    const count = Math.min(e.stats.edges, budget);
    const pts = new Uint32Array(count);
    let current = 0,
      j = 0;
    for (let i = 0; i < e.state.length && j < count; i++) {
      if (e.state[i] < 2) continue;
      if (current++ === Math.floor(j * e.stats.edges / count)) pts[j++] = i;
    }
    return pts;
  }
  // Small, bounded, deterministic leaderboards also keep checkerboards and
  // other inputs with millions of regions from producing huge JS objects.
  function rank(list, item, field, limit) {
    if (list.length >= limit && list[list.length - 1][field] >= item[field]) return;
    let i = list.length;
    while (i && list[i - 1][field] < item[field]) i--;
    list.splice(i, 0, item);
    if (list.length > limit) list.pop();
  }
  function lineEnds(w, h, c, s, rho) {
    const ends = [];
    function add(x, y) {
      if (x < -.000001 || y < -.000001 || x > w - 1 + .000001 || y > h - 1 + .000001) return;
      if (!ends.some(q => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 1e-5)) ends.push([x, y]);
    }
    if (Math.abs(s) > 1e-8) {
      add(0, rho / s);
      add(w - 1, (rho - (w - 1) * c) / s);
    }
    if (Math.abs(c) > 1e-8) {
      add(rho / c, 0);
      add((rho - (h - 1) * s) / c, h - 1);
    }
    return ends;
  }
  function lines(e, w, h, p, frames) {
    const pts = points(e, 60000),
      diag = Math.ceil(Math.hypot(w - 1, h - 1)),
      rows = 2 * diag + 1;
    const votes = new Uint32Array(180 * rows);
    const sin = Float64Array.from({
      length: 180
    }, (_, k) => Math.sin(k * Math.PI / 180));
    const cos = Float64Array.from({
      length: 180
    }, (_, k) => Math.cos(k * Math.PI / 180));
    let peak = 0;
    for (const i of pts) {
      const x = i % w,
        y = Math.floor(i / w);
      for (let t = 0; t < 180; t++) {
        const a = (Math.round(x * cos[t] + y * sin[t]) + diag) * 180 + t;
        if (++votes[a] > peak) peak = votes[a];
      }
    }
    const candidates = [],
      items = [];
    for (let k = 0; k < votes.length; k++) {
      if (votes[k] < p.votes) continue;
      const theta = k % 180,
        rho = Math.floor(k / 180) - diag;
      let winner = true;
      for (let a = -2; a <= 2 && winner; a++) for (let b = -2; b <= 2; b++) {
        const t = theta + a;
        const dist = t < 0 || t >= 180 ? -(rho + b) : rho + b;
        if (Math.abs(dist) > diag) continue;
        const j = (dist + diag) * 180 + (t + 180) % 180;
        if (votes[j] > votes[k] || votes[j] === votes[k] && j < k) {
          winner = false;
          break;
        }
      }
      if (winner) rank(candidates, {
        rho,
        theta,
        votes: votes[k]
      }, 'votes', 400);
    }
    for (const line of candidates) {
      const {
        rho,
        theta
      } = line;
      if (items.some(q => {
        const dt = Math.abs(q.theta - theta);
        return dt <= 4 && Math.abs(q.rho - rho) < 5 || dt >= 176 && Math.abs(q.rho + rho) < 5;
      })) continue;
      const ends = lineEnds(w, h, cos[theta], sin[theta], rho);
      if (ends.length < 2) continue;
      const [[x1, y1], [x2, y2]] = ends;
      items.push({
        ...line,
        x1,
        y1,
        x2,
        y2
      });
      if (items.length >= p.limit) break;
    }
    if (frames) frames.push(frame('lineVotes', 180, rows, votes, 'heat', peak));
    return {
      items,
      used: pts.length,
      peak,
      diag
    };
  }

  // Two-sided gradient voting finds centres without a width × height × radius
  // buffer. Verify a radius by looking for aligned edge normals around its arc.
  function support(x, y, r, e, w, h) {
    const n = Math.min(360, Math.max(36, Math.round(TAU * r)));
    let hits = 0;
    for (let k = 0; k < n; k++) {
      const c = Math.cos(TAU * k / n),
        s = Math.sin(TAU * k / n);
      const X = Math.round(x + c * r),
        Y = Math.round(y + s * r);
      let found = false;
      for (let b = Math.max(0, Y - 1); b <= Math.min(h - 1, Y + 1) && !found; b++) for (let a = Math.max(0, X - 1); a <= Math.min(w - 1, X + 1); a++) {
        const i = b * w + a;
        if (e.state[i] >= 2 && Math.abs(c * e.gx[i] + s * e.gy[i]) >= .86 * 4 * e.mag[i]) {
          found = true;
          break;
        }
      }
      if (found) hits++;
    }
    return hits * 100 / n;
  }
  function circles(e, w, h, p, frames) {
    const lo = p.minRadius,
      hi = Math.min(p.maxRadius, Math.floor((Math.min(w, h) - 1) / 2));
    const budget = Math.min(60000, Math.floor(5000000 / Math.max(1, hi - lo + 1)));
    const pts = points(e, hi < lo ? 0 : budget);
    const acc = new Uint32Array(w * h),
      sum = new Uint32Array(w * h);
    for (const i of pts) {
      const x = i % w,
        y = Math.floor(i / w),
        len = 4 * e.mag[i];
      const dx = e.gx[i] / len,
        dy = e.gy[i] / len;
      for (let r = lo; r <= hi; r++) {
        const ax = Math.round(r * dx),
          ay = Math.round(r * dy);
        if (x + ax >= 0 && x + ax < w && y + ay >= 0 && y + ay < h) acc[i + ax + ay * w]++;
        if (x - ax >= 0 && x - ax < w && y - ay >= 0 && y - ay < h) acc[i - ax - ay * w]++;
      }
    }
    // Pool 3×3 votes to tolerate one-pixel quantization of the normal.
    let peak = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1, j = y * w + 1; x < w - 1; x++, j++) {
      const v = sum[j] = acc[j - w - 1] + acc[j - w] + acc[j - w + 1] + acc[j - 1] + acc[j] + acc[j + 1] + acc[j + w - 1] + acc[j + w] + acc[j + w + 1];
      if (v > peak) peak = v;
    }
    if (frames) frames.push(frame('centres', w, h, sum, 'heat', peak));
    const peaks = [],
      candidates = [],
      items = [];
    for (let y = lo; y < h - lo; y++) for (let x = lo; x < w - lo; x++) {
      const i = y * w + x,
        v = sum[i];
      if (v < p.votes) continue;
      let winner = true;
      for (let t = -2; t <= 2 && winner; t++) for (let u = -2; u <= 2; u++) {
        const j = i + t * w + u;
        if (sum[j] > v || sum[j] === v && j < i) {
          winner = false;
          break;
        }
      }
      if (winner) rank(peaks, {
        x,
        y,
        votes: v
      }, 'votes', 96);
    }
    // Accumulate the first radial moments along with the histogram. The
    // rounded Hough peak can fall beside the centre on a flat vote plateau.
    const hist = new Uint32Array(Math.max(4, hi + 4));
    const moments = new Float64Array(hist.length * 5);
    for (const center of peaks) {
      const {
        x,
        y,
        votes
      } = center;
      const max = Math.min(x, y, w - 1 - x, h - 1 - y, hi);
      hist.fill(0);
      moments.fill(0);
      for (const i of pts) {
        const dx = i % w - x,
          dy = Math.floor(i / w) - y;
        const dist = Math.sqrt(dx * dx + dy * dy),
          r = Math.round(dist);
        if (r < lo - 3 || r > max + 3 || !r) continue;
        if (Math.abs(e.gx[i] * dx + e.gy[i] * dy) < .86 * 4 * e.mag[i] * dist) continue;
        hist[r]++;
        const k = r * 5;
        moments[k] += dist;
        moments[k + 1] += dx;
        moments[k + 2] += dy;
        moments[k + 3] += dx / dist;
        moments[k + 4] += dy / dist;
      }
      const radii = [];
      for (let r = lo; r <= max; r++) {
        if (!hist[r] || hist[r] < hist[r - 1] && r > lo || hist[r] <= hist[r + 1] && r < max) continue;
        const hits = hist[r - 1] + hist[r] + hist[r + 1];
        if (hits >= 5) rank(radii, {
          radius: r,
          hits
        }, 'hits', 6);
      }
      for (const {
        radius
      } of radii) {
        // For a nearly complete circle the radial error is approximately
        // dr + dx cos(t) + dy sin(t). Estimate these coefficients from
        // nearby samples, then verify the correction on the full edge map.
        let n = 0,
          d = 0,
          sx = 0,
          sy = 0,
          cs = 0,
          sn = 0;
        for (let r = Math.max(1, radius - 3); r <= radius + 3; r++) {
          const k = r * 5;
          n += hist[r];
          d += moments[k];
          sx += moments[k + 1];
          sy += moments[k + 2];
          cs += moments[k + 3];
          sn += moments[k + 4];
        }
        const mean = d / n,
          rx = x + Math.round(2 * (sx - mean * cs) / n),
          ry = y + Math.round(2 * (sy - mean * sn) / n);
        const rr = Math.min(hi, Math.max(lo, Math.round(mean)));
        let best = {
          x,
          y,
          radius,
          votes,
          coverage: support(x, y, radius, e, w, h)
        };
        if ((x !== rx || y !== ry || radius !== rr) && rr <= Math.min(rx, ry, w - 1 - rx, h - 1 - ry) && Math.abs(rx - x) <= 3 && Math.abs(ry - y) <= 3) {
          const coverage = support(rx, ry, rr, e, w, h);
          if (coverage >= best.coverage) best = {
            x: rx,
            y: ry,
            radius: rr,
            votes,
            coverage
          };
        }
        if (best.coverage >= p.coverage) candidates.push(best);
      }
    }
    candidates.sort((a, b) => b.coverage - a.coverage || b.votes - a.votes);
    for (const c of candidates) {
      if (items.some(b => Math.hypot(c.x - b.x, c.y - b.y) < Math.max(5, .16 * c.radius) && Math.abs(b.radius - c.radius) < Math.max(4, .12 * c.radius))) continue;
      items.push(c);
      if (items.length >= p.limit) break;
    }
    return {
      items,
      used: pts.length,
      peak,
      centres: peaks.length
    };
  }

  // Flood fill uses a reusable queue. A negative label records a rejected
  // component. Labels never propagate through the transparent background.
  function regions(gray, data, w, h, p, frames) {
    const n = w * h,
      mask = new Uint8Array(n),
      labels = new Int32Array(n),
      queue = new Uint32Array(n);
    const eight = p.connect === 'eight';
    let initial = 0,
      count = 0,
      total = 0;
    const items = [];
    for (let i = 0; i < n; i++) mask[i] = data[4 * i + 3] > 0 && gray[i] > p.threshold !== p.invert ? 1 : 0;
    if (frames) frames.push(frame('threshold', w, h, mask, 'binary'));
    for (let seed = 0; seed < n; seed++) {
      if (!mask[seed] || labels[seed]) continue;
      initial++;
      let head = 0,
        tail = 1,
        minX = w,
        minY = h,
        maxX = -1,
        maxY = -1,
        sx = 0,
        sy = 0,
        perimeter = 0;
      const id = count + 1;
      labels[seed] = id;
      queue[0] = seed;
      while (head < tail) {
        const i = queue[head++],
          x = i % w,
          y = Math.floor(i / w);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        sx += x;
        sy += y;
        perimeter += 4;
        for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) {
          const j = b * w + a;
          if (!mask[j] || i === j) continue;
          if (a === x || b === y) perimeter--;else if (!eight) continue;
          if (!labels[j]) {
            labels[j] = id;
            queue[tail++] = j;
          }
        }
      }
      if (tail < p.minArea) {
        for (let i = 0; i < tail; i++) labels[queue[i]] = -1;
        continue;
      }
      count++;
      total += tail;
      if (items.length < 100 || tail > items[99].area) {
        rank(items, {
          id,
          area: tail,
          x: minX,
          y: minY,
          width: maxX - minX + 1,
          height: maxY - minY + 1,
          cx: sx / tail,
          cy: sy / tail,
          perimeter
        }, 'area', 100);
      }
    }
    if (frames) frames.push(frame('labels', w, h, labels, 'labels'));
    return {
      labels,
      items,
      count,
      initial,
      total
    };
  }

  // Directed pixel edges are followed with the foreground on the right.
  // In downwards image coordinates an outer loop has positive signed area.
  // At a diagonal contact the turn rule follows the chosen connectivity.
  function trace(labels, w, h, p, frames) {
    const open = new Uint8Array(labels.length),
      border = new Uint8Array(labels.length);
    const items = [],
      dx = [1, 0, -1, 0],
      dy = [0, 1, 0, -1];
    const turns = p.connect === 'eight' ? [3, 0, 1, 2] : [1, 0, 3, 2];
    let outer = 0,
      holes = 0,
      length = 0;
    for (let i = 0; i < labels.length; i++) {
      if (labels[i] <= 0) continue;
      const x = i % w;
      if (i < w || labels[i - w] <= 0) open[i] |= 1;
      if (x === w - 1 || labels[i + 1] <= 0) open[i] |= 2;
      if (i >= w * (h - 1) || labels[i + w] <= 0) open[i] |= 4;
      if (!x || labels[i - 1] <= 0) open[i] |= 8;
    }
    let path = new Uint32Array(Math.min(4096, 4 * labels.length));
    for (let seed = 0; seed < open.length; seed++) while (open[seed]) {
      const start = 31 - Math.clz32(open[seed] & -open[seed]),
        id = labels[seed];
      let i = seed,
        d = start,
        area2 = 0,
        perimeter = 0;
      let x = seed % w + (d === 1 || d === 2 ? 1 : 0),
        y = Math.floor(seed / w) + (d >= 2 ? 1 : 0);
      const x0 = x,
        y0 = y;
      let minX = x,
        minY = y,
        maxX = x,
        maxY = y;
      while (true) {
        open[i] &= ~(1 << d);
        if (perimeter === path.length) {
          const larger = new Uint32Array(path.length * 2);
          larger.set(path);
          path = larger;
        }
        path[perimeter++] = i;
        area2 += x * dy[d] - y * dx[d];
        x += dx[d];
        y += dy[d];
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        let found = false,
          complete = false;
        for (const turn of turns) {
          const t = (d + turn) % 4;
          const a = x - (t === 1 || t === 2 ? 1 : 0),
            b = y - (t >= 2 ? 1 : 0);
          if (a < 0 || a >= w || b < 0 || b >= h) continue;
          const j = b * w + a;
          if (j === seed && t === start && x === x0 && y === y0) {
            complete = true;
            break;
          }
          if (labels[j] === id && open[j] & 1 << t) {
            i = j;
            d = t;
            found = true;
            break;
          }
        }
        if (complete) break;
        if (!found) throw Error('轮廓未闭合，请检查输入区域。');
      }
      const hole = area2 < 0;
      if (hole) holes++;else outer++;
      if (p.scope === 'outer' && hole || p.scope === 'holes' && !hole) continue;
      for (let j = 0; j < perimeter; j++) border[path[j]] |= hole ? 2 : 1;
      length += perimeter;
      const area = Math.abs(area2) / 2;
      if (items.length < 100 || area > items[99].area) rank(items, {
        id,
        area,
        hole,
        perimeter,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY
      }, 'area', 100);
    }
    if (frames) frames.push(frame('boundary', w, h, border, 'border'));
    return {
      border,
      items,
      outer,
      holes,
      length
    };
  }
  function raster(data, w, h, p, items) {
    const mask = p.output === 'mask';
    if (mask) for (let j = 0; j < w * h; j++) put(data, j, dark);
    const thick = p.stroke - 1;
    function dot(x, y, color) {
      const X = Math.round(x),
        Y = Math.round(y);
      for (let b = Y - (thick >> 1); b <= Y + Math.ceil(thick / 2); b++) for (let a = X - (thick >> 1); a <= X + Math.ceil(thick / 2); a++) if (a >= 0 && a < w && b >= 0 && b < h) put(data, b * w + a, color);
    }
    for (const item of items) {
      if (p.id === 'houghLine') {
        const {
          x1,
          y1,
          x2,
          y2
        } = item;
        const n = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)));
        for (let i = 0; i <= n; i++) dot(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, mask ? white : teal);
      } else {
        const {
          x,
          y,
          radius
        } = item;
        const n = Math.ceil(TAU * radius * 1.5);
        for (let i = 0; i < n; i++) dot(x + radius * Math.cos(TAU * i / n), y + radius * Math.sin(TAU * i / n), mask ? white : amber);
        if (!mask) {
          for (let a = -3; a <= 3; a++) {
            dot(x + a, y, teal);
            dot(x, y + a, teal);
          }
        }
      }
    }
  }
  function describeEdge(e, w) {
    return (x, y) => edgeSample(e, y * w + x);
  }
  function describeRegion(labels, border, w) {
    return (x, y) => ({
      label: labels[y * w + x],
      border: border?.[y * w + x] || 0
    });
  }
  function run(data, w, h, p, inspect = false) {
    validate(p);
    grid(w, h);
    const gray = grayPlane(data),
      frames = inspect ? [] : null;
    if (frames) frames.push(frame('gray', w, h, gray));
    const cv = {
      w,
      h,
      frames,
      stats: {},
      items: []
    };
    let inspectCV;
    if (p.id === 'components' || p.id === 'contours') {
      const {
        labels,
        items,
        count,
        initial,
        total
      } = regions(gray, data, w, h, p, frames);
      cv.stats = {
        count,
        initial,
        total
      };
      if (p.id === 'components') {
        cv.items = items;
        for (let i = 0; i < gray.length; i++) {
          if (p.output === 'labels') put(data, i, labels[i] > 0 ? labelColor(labels[i]) : [12, 23, 42]);else if (p.output === 'mask') put(data, i, labels[i] > 0 ? white : dark);else if (labels[i] > 0) {
            const c = labelColor(labels[i]);
            for (let j = 0; j < 3; j++) data[4 * i + j] = .42 * data[4 * i + j] + .58 * c[j];
          }
        }
        if (inspect) inspectCV = describeRegion(labels, null, w);
      } else {
        const {
          border,
          items,
          outer,
          holes,
          length
        } = trace(labels, w, h, p, frames);
        Object.assign(cv.stats, {
          outer,
          holes,
          length
        });
        cv.items = items;
        for (let i = 0; i < gray.length; i++) {
          if (p.output === 'mask') put(data, i, border[i] ? white : dark);else if (border[i]) put(data, i, border[i] & 1 ? teal : amber);
        }
        if (inspect) inspectCV = describeRegion(labels, border, w);
      }
    } else {
      const e = canny(gray, w, h, p, data, frames);
      cv.stats = e.stats;
      if (p.id === 'canny') {
        for (let i = 0; i < gray.length; i++) {
          const edge = e.state[i] >= 2;
          if (p.output === 'overlay') {
            if (edge) put(data, i, teal);
          } else put(data, i, edge !== (p.output === 'paper') ? white : dark);
        }
      } else {
        const {
          items,
          ...stats
        } = p.id === 'houghLine' ? lines(e, w, h, p, frames) : circles(e, w, h, p, frames);
        cv.items = items;
        Object.assign(cv.stats, stats);
        raster(data, w, h, p, items);
      }
      if (inspect) inspectCV = describeEdge(e, w);
    }
    if (!inspect) return {};
    frames.push(frame('output', w, h, data, 'rgba'));
    return {
      cv,
      inspectCV
    };
  }
  function fixture() {
    const width = 400,
      height = 256,
      data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
      const line = y + .17 * (x - 155);
      const foreground = (x - 72) ** 2 + (y - 72) ** 2 <= 39 ** 2 || (x - 190) ** 2 + (y - 81) ** 2 <= 51 ** 2 || x >= 278 && x < 369 && y >= 33 && y < 134 && !(x >= 300 && x < 347 && y >= 57 && y < 110) || x >= 28 && x < 58 && y >= 174 && y < 204 || x >= 58 && x < 88 && y >= 204 && y < 234 || x >= 155 && x < 376 && line >= 201 && line < 215 || x >= 122 && x < 125 && y >= 197 && y < 200;
      const value = foreground ? 236 : 18;
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value;
      data[i * 4 + 3] = 255;
    }
    return {
      width,
      height,
      data
    };
  }
  return {
    has,
    validate,
    pair,
    grid,
    run,
    fixture,
    hysteresis,
    trace
  };
})();
