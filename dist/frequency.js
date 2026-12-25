"use strict";

// Self-contained, shared by the main thread and the image worker.
// Forward transforms are unnormalized. The inverse divides once per axis.
const frequency = (() => {
  const tau = 2 * Math.PI,
    limit = 4194304;
  const doubles = n => new Float64Array(n);
  const power2 = n => n > 0 && (n & n - 1) === 0;

  // Precompute permutations and roots once per axis, reusing them for each line.
  function radix2(n) {
    const reversed = new Uint32Array(n);
    const cos = doubles(n / 2),
      sin = doubles(n / 2);
    for (let i = 1; i < n; i++) reversed[i] = reversed[i >> 1] >> 1 | (i & 1) * (n >> 1);
    for (let i = 0; i < n >> 1; i++) {
      const angle = -tau * i / n;
      cos[i] = Math.cos(angle);
      sin[i] = Math.sin(angle);
    }
    return (r, s) => {
      for (let a = 0; a < n; a++) {
        const b = reversed[a];
        if (a >= b) continue;
        const re = r[a],
          im = s[a];
        r[a] = r[b];
        s[a] = s[b];
        r[b] = re;
        s[b] = im;
      }
      for (let half = 1; half < n; half *= 2) {
        const stride = 2 * half,
          step = n / stride;
        for (let start = 0; start < n; start += stride) {
          for (let a = start, j = 0; a < start + half; a++, j += step) {
            const b = a + half;
            const re = r[b] * cos[j] - s[b] * sin[j];
            const im = r[b] * sin[j] + s[b] * cos[j];
            r[b] = r[a] - re;
            s[b] = s[a] - im;
            r[a] += re;
            s[a] += im;
          }
        }
      }
    };
  }

  // Common photographic dimensions such as 768 and 1536 use three radix-2
  // subtransforms instead of a larger chirp convolution.
  function triple(n) {
    const m = n / 3,
      fft = radix2(m);
    const r = [doubles(m), doubles(m), doubles(m)],
      s = [doubles(m), doubles(m), doubles(m)];
    const cos = doubles(n),
      sin = doubles(n);
    for (let i = 0; i < n; i++) {
      cos[i] = Math.cos(-tau * i / n);
      sin[i] = Math.sin(-tau * i / n);
    }
    return (real, imag) => {
      for (let t = 0; t < 3; t++) {
        const a = r[t],
          b = s[t];
        for (let i = 0; i < m; i++) {
          a[i] = real[i * 3 + t];
          b[i] = imag[i * 3 + t];
        }
        fft(a, b);
      }
      for (let k = 0; k < n; k++) {
        const i = k % m,
          j = 2 * k % n;
        real[k] = r[0][i] + r[1][i] * cos[k] - s[1][i] * sin[k] + r[2][i] * cos[j] - s[2][i] * sin[j];
        imag[k] = s[0][i] + r[1][i] * sin[k] + s[1][i] * cos[k] + r[2][i] * sin[j] + s[2][i] * cos[j];
      }
    };
  }

  // Bluestein's identity computes the exact N-point DFT at arbitrary lengths.
  // Only the internal convolution has padding. Its samples do not change the
  // image dimensions, the frequency spacing, or the user's boundary policy.
  function chirp(n) {
    let m = 1;
    while (m < 2 * n - 1) m *= 2;
    const fft = radix2(m),
      br = doubles(m),
      bi = doubles(m);
    const cos = doubles(n),
      sin = doubles(n),
      r = doubles(m),
      s = doubles(m);
    for (let k = 0; k < n; k++) {
      const theta = Math.PI * (k * k % (2 * n)) / n;
      br[k] = cos[k] = Math.cos(theta);
      bi[k] = sin[k] = Math.sin(theta);
      if (k) {
        br[m - k] = br[k];
        bi[m - k] = bi[k];
      }
    }
    fft(br, bi);
    return (real, imag) => {
      r.fill(0, n);
      s.fill(0, n);
      for (let k = 0; k < n; k++) {
        r[k] = real[k] * cos[k] + imag[k] * sin[k];
        s[k] = imag[k] * cos[k] - real[k] * sin[k];
      }
      fft(r, s);
      for (let i = 0; i < m; i++) {
        const v = r[i] * br[i] - s[i] * bi[i];
        s[i] = -r[i] * bi[i] - s[i] * br[i];
        r[i] = v;
      }
      fft(r, s);
      for (let k = 0; k < n; k++) {
        real[k] = (r[k] * cos[k] - s[k] * sin[k]) / m;
        imag[k] = (-s[k] * cos[k] - r[k] * sin[k]) / m;
      }
    };
  }
  function axis(length, count, step, offset) {
    const fft = power2(length) ? radix2(length) : length % 3 === 0 && power2(length / 3) ? triple(length) : chirp(length);
    const a = doubles(length),
      b = doubles(length);
    return (r, s, inverse) => {
      const sign = inverse ? -1 : 1,
        scale = inverse ? 1 / length : 1;
      for (let line = 0; line < count; line++) {
        const start = line * offset;
        for (let j = 0, i = start; j < length; j++, i += step) {
          a[j] = r[i];
          b[j] = s[i] * sign;
        }
        fft(a, b);
        for (let j = 0, i = start; j < length; j++, i += step) {
          r[i] = a[j] * scale;
          s[i] = b[j] * sign * scale;
        }
      }
    };
  }
  function fft2(w, h) {
    const horizontal = axis(w, h, 1, w),
      vertical = axis(h, w, w, 1);
    return (r, s, inverse = false) => {
      horizontal(r, s, inverse);
      vertical(r, s, inverse);
    };
  }

  // An optional mirror margin keeps opposite image edges away from the
  // visible region. Round the enlarged grid up to a fast length.
  function expanded(n) {
    if (n === 1) return 1;
    const target = n + 2 * Math.ceil(n / 8);
    let len = 2;
    while (len < target) len *= 2;
    return len * .75 >= target ? len * .75 : len;
  }
  function grid(width, height, p) {
    const mirror = p.border === 'reflect';
    const w = mirror ? expanded(width) : width,
      h = mirror ? expanded(height) : height;
    if (w * h > limit || w > 8192 || h > 8192) throw Error('频域网格 ' + w + ' × ' + h + ' 超限。请先缩小图片' + (mirror ? '或改用周期边界' : '') + '，网格单边最多 8192，总计最多 4,194,304 点。');
    return {
      w,
      h,
      left: w - width >> 1,
      top: h - height >> 1
    };
  }
  function signed(k, n) {
    return k <= n - 1 >> 1 ? k : k - n;
  }
  function sourceIndex(i, n) {
    if (n === 1) return 0;
    const m = 2 * (n - 1),
      v = (i % m + m) % m;
    return Math.min(v, m - v);
  }
  function response(p, distanceSquared) {
    if (p.mode === 'reconstruct') return 1;
    const ratio = distanceSquared / (p.cutoff / 200) ** 2;
    const low = p.method === 'ideal' ? ratio <= 1 + 1e-12 ? 1 : 0 : p.method === 'gauss' ? Math.exp(-.5 * ratio) : 1 / (1 + ratio ** p.order);
    if (p.mode === 'low') return low;
    const high = (1 - low) * p.gain / 100;
    return p.mode === 'boost' ? 1 + high : high;
  }
  function validate(p) {
    const integer = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
    if (!['gray', 'rgb'].includes(p.channel) || !['periodic', 'reflect'].includes(p.border) || !['low', 'high', 'boost', 'reconstruct'].includes(p.mode) || !['gauss', 'ideal', 'butter'].includes(p.method) || !integer(p.cutoff, 1, 100) || !integer(p.order, 1, 8) || !integer(p.gain, 1, 500) || !['bias', 'absolute'].includes(p.display)) throw Error('频域参数无效，请检查滤波器、频率和通道。');
  }

  // Keep DC separate. Large spectra use the strongest input coefficient in
  // each cell. All three panes refer to that same bin, with exact coordinates.
  function spectrumAxis(n) {
    const length = Math.min(193, n),
      center = length >> 1;
    const cell = new Int32Array(n),
      distance = doubles(n);
    for (let i = 0; i < n; i++) {
      const k = signed(i, n);
      cell[i] = center + (n === length ? k : Math.sign(k) * Math.ceil(Math.abs(k) * center / (n >> 1)));
      distance[i] = (k / n) ** 2;
    }
    return {
      length,
      cell,
      distance
    };
  }
  function makeSpectrum(w, h, x, y) {
    const size = x.length * y.length;
    return {
      w,
      h,
      cols: x.length,
      rows: y.length,
      index: new Int32Array(size).fill(-1),
      re: doubles(size),
      im: doubles(size),
      peak: -1,
      energy: 0,
      filtered: 0,
      maxError: 0
    };
  }
  function filter(data, width, height, p, inspect = false) {
    validate(p);
    const {
        w,
        h,
        left,
        top
      } = grid(width, height, p),
      count = w * h;
    const x = spectrumAxis(w),
      y = spectrumAxis(h);
    const r = doubles(count),
      s = doubles(count),
      fft = fft2(w, h);
    const channels = p.channel === 'gray' ? 1 : 3,
      spectra = [];
    const sourceX = Int32Array.from({
      length: w
    }, (_, i) => sourceIndex(i - left, width) * 4);
    const sourceY = Int32Array.from({
      length: h
    }, (_, i) => sourceIndex(i - top, height) * width * 4);
    for (let ch = 0; ch < channels; ch++) {
      for (let v = 0, j = 0; v < h; v++) for (let u = 0; u < w; u++, j++) {
        const i = sourceY[v] + sourceX[u];
        r[j] = channels === 1 ? Math.round(.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]) : data[i + ch];
      }
      s.fill(0);
      fft(r, s);
      const spec = inspect ? makeSpectrum(w, h, x, y) : null;
      let peak = 0;
      for (let v = 0, j = 0; v < h; v++) for (let u = 0; u < w; u++, j++) {
        const gain = response(p, x.distance[u] + y.distance[v]);
        if (spec) {
          const cell = y.cell[v] * x.length + x.cell[u],
            power = r[j] * r[j] + s[j] * s[j];
          spec.energy += power;
          spec.filtered += power * gain * gain;
          if (spec.index[cell] === -1 || power > spec.re[cell] ** 2 + spec.im[cell] ** 2) {
            spec.index[cell] = j;
            spec.re[cell] = r[j];
            spec.im[cell] = s[j];
          }
          if (j && power > peak) {
            peak = power;
            spec.peak = cell;
          }
        }
        r[j] *= gain;
        s[j] *= gain;
      }
      fft(r, s, true);
      for (let v = 0, i = 0; v < height; v++) for (let u = 0; u < width; u++, i += 4) {
        const value = r[(v + top) * w + u + left];
        let output = value;
        if (p.mode === 'high') output = p.display === 'bias' ? value + 128 : Math.abs(value);
        if (spec && p.mode === 'reconstruct') {
          const input = channels === 1 ? Math.round(.299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]) : data[i + ch];
          spec.maxError = Math.max(spec.maxError, Math.abs(input - value));
        }
        const pixel = Math.round(output);
        if (channels === 1) data[i] = data[i + 1] = data[i + 2] = pixel;else data[i + ch] = pixel;
      }
      if (spec) {
        if (peak <= Math.max(1, spec.energy) * 1e-24) spec.peak = -1;
        spectra.push(spec);
      }
    }
    return {
      spectra,
      left,
      top
    };
  }
  return {
    fft2,
    signed,
    grid,
    validate,
    response,
    filter
  };
})();
