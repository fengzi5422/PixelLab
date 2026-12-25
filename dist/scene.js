"use strict";

// Row-major matrices, column vectors, right-handed world. WebGL receives
// transposed storage, not a different transform. UV (0,0) is top left.
const space3D = (() => {
  const rad = Math.PI / 180;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
  const unit = a => {
    const l = Math.hypot(...a) || 1;
    return a.map(x => x / l);
  };
  const limit = (x, min, max) => Math.max(min, Math.min(max, x));
  function point(m, v) {
    const [x, y, z, w = 1] = v;
    return [0, 4, 8, 12].map(i => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3] * w);
  }
  const transpose = m => m.map((_, i) => m[i % 4 * 4 + (i >> 2)]);
  function mul(a, b) {
    const columns = transpose(b);
    return transpose([0, 4, 8, 12].flatMap(i => point(a, columns.slice(i, i + 4))));
  }
  function orbit(azimuth, elevation, r = 1) {
    const a = azimuth * rad,
      b = elevation * rad;
    return [r * Math.sin(a) * Math.cos(b), r * Math.sin(b), r * Math.cos(a) * Math.cos(b)];
  }
  function model(s) {
    const [x, y, z] = [s.rx, s.ry, s.rz].map(v => v * rad);
    const c = Math.cos,
      t = Math.sin;
    const X = [1, 0, 0, 0, 0, c(x), -t(x), 0, 0, t(x), c(x), 0, 0, 0, 0, 1];
    const Y = [c(y), 0, t(y), 0, 0, 1, 0, 0, -t(y), 0, c(y), 0, 0, 0, 0, 1];
    const Z = [c(z), -t(z), 0, 0, t(z), c(z), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const k = s.scale;
    const T = [k, 0, 0, s.tx, 0, k, 0, s.ty, 0, 0, k, s.tz, 0, 0, 0, 1];
    return mul(T, mul(Z, mul(Y, X)));
  }
  function view(eye) {
    const z = unit(eye),
      x = unit(cross([0, 1, 0], z)),
      y = cross(z, x);
    return [...x, -dot(x, eye), ...y, -dot(y, eye), ...z, -dot(z, eye), 0, 0, 0, 1];
  }
  const near = .2,
    far = 30;
  function projection(s, aspect) {
    const d = far - near;
    if (s.projection === 'ortho') {
      const f = 2 / s.span;
      return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -2 / d, -(far + near) / d, 0, 0, 0, 1];
    }
    const f = 1 / Math.tan(s.fov * rad / 2);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / d, -2 * far * near / d, 0, 0, -1, 0];
  }
  function frame(s, w, h) {
    const eye = orbit(s.yaw, s.pitch, s.distance),
      M = model(s),
      V = view(eye),
      P = projection(s, w / h);
    const VP = mul(P, V);
    return {
      M,
      V,
      P,
      VP,
      MVP: mul(VP, M),
      eye,
      light: orbit(s.lightYaw, s.lightPitch),
      w,
      h
    };
  }
  function screen(clip, f) {
    const [x, y, z, w] = clip;
    return [(x / w + 1) * f.w / 2, (1 - y / w) * f.h / 2, (z / w + 1) / 2, w];
  }
  function trace(v, f) {
    const world = point(f.M, v),
      camera = point(f.V, world),
      clip = point(f.P, camera);
    const ndc = clip.slice(0, 3).map(t => t / clip[3]);
    return {
      local: v,
      world,
      camera,
      clip,
      ndc,
      pixel: screen(clip, f),
      inside: clip[3] > 0 && ndc.every(t => Math.abs(t) <= 1)
    };
  }
  function defaults() {
    return {
      shape: 'torus',
      rx: -23,
      ry: -8,
      rz: 18,
      scale: 1,
      tx: 0,
      ty: 0,
      tz: 0,
      yaw: 27,
      pitch: 18,
      distance: 7,
      projection: 'perspective',
      fov: 36,
      span: 4.55,
      lightYaw: -25,
      lightPitch: 46,
      ambient: .25,
      power: .87,
      gloss: .55,
      material: 'azure',
      pass: 'lit',
      wire: false,
      grid: true,
      transparent: false,
      software: false,
      vertex: 0,
      edits: {}
    };
  }

  // Adjacent triangles share positions, including at the UV seam. A cube
  // keeps independent face normals so that edits preserve its hard edges.
  const shapes = {
    torus: '圆环',
    cube: '立方体',
    sphere: '球体',
    pyramid: '四棱锥',
    triangle: '三角形'
  };
  function mesh(s) {
    let points = [];
    const normals = [],
      faces = [];
    const smooth = ['sphere', 'torus'].includes(s.shape);
    const add = (ids, uv) => faces.push({
      ids,
      uv
    });
    const tri = (a, b, c) => add([a, b, c], [[0, 1], [1, 1], [.5, 0]]);
    function quad(a, b, c, d) {
      add([a, b, c], [[0, 1], [1, 1], [1, 0]]);
      add([a, c, d], [[0, 1], [1, 0], [0, 0]]);
    }
    if (s.shape === 'cube') {
      points = [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]];
      quad(0, 1, 2, 3);
      quad(5, 4, 7, 6);
      quad(1, 5, 6, 2);
      quad(4, 0, 3, 7);
      quad(3, 2, 6, 7);
      quad(4, 5, 1, 0);
    } else if (s.shape === 'triangle') {
      points = [[-1.45, -1, 0], [1.45, -1, 0], [0, 1.42, 0]];
      tri(0, 1, 2);
    } else if (s.shape === 'pyramid') {
      points = [[-1.15, -.9, 1.15], [1.15, -.9, 1.15], [1.15, -.9, -1.15], [-1.15, -.9, -1.15], [0, 1.4, 0]];
      for (let i = 0; i < 4; i++) tri(i, (i + 1) % 4, 4);
      quad(3, 2, 1, 0);
    } else {
      const ball = s.shape === 'sphere',
        cols = 48,
        rows = 24;
      // Two poles are each represented by one vertex. Rings wrap without
      // duplicating positions, while each triangle supplies its own UVs.
      const id = (i, j) => ball ? j === 0 ? 0 : j === rows ? 1 + (rows - 1) * cols : 1 + (j - 1) * cols + i % cols : j % rows * cols + i % cols;
      const uv = (i, j) => [i / cols, 1 - j / rows];
      for (let j = 0; j < rows + (ball ? 1 : 0); j++) {
        for (let i = 0; i < cols; i++) {
          const a = 2 * Math.PI * i / cols - (ball ? Math.PI : 0),
            b = ball ? Math.PI * (j / rows - .5) : 2 * Math.PI * j / rows;
          const c = Math.cos,
            t = Math.sin,
            r = 1.09 + .48 * c(b);
          const n = ball ? [c(b) * t(a), t(b), c(b) * c(a)] : [c(b) * c(a), c(b) * t(a), t(b)];
          if (points[id(i, j)]) continue;
          points.push(ball ? n.map(x => 1.43 * x) : [r * c(a), r * t(a), .48 * t(b)]);
          normals.push(n);
        }
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = id(i, j),
          b = id(i + 1, j),
          c = id(i + 1, j + 1),
          d = id(i, j + 1);
        if (a !== b) add([a, b, c], [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1)]);
        if (c !== d) add([a, c, d], [uv(i, j), uv(i + 1, j + 1), uv(i, j + 1)]);
      }
    }
    const base = points;
    if (!smooth) points = base.map((p, i) => p.map((v, k) => v + (s.edits[i]?.[k] || 0)));
    for (const face of faces) {
      const [a, b, c] = face.ids.map(i => points[i]);
      if (smooth) face.normals = face.ids.map(i => normals[i]);else {
        const n = unit(cross(sub(b, a), sub(c, a)));
        face.normals = [n, n, n];
      }
    }
    return {
      points,
      base,
      faces,
      smooth
    };
  }

  // The controls keep every vertex in front of the near plane. Clip at
  // viewport edges by bounding raster work and at z outside [0,1].
  function project(geometry, f) {
    const world = geometry.points.map(p => point(f.M, p).slice(0, 3));
    const pixels = world.map(v => screen(point(f.VP, v), f));
    const faces = geometry.faces.map(({
      ids,
      uv,
      normals
    }, index) => {
      const [a, b, c] = ids.map(i => pixels[i]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-7) return null;
      const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const altitude = [dist(b, c), dist(c, a), dist(a, b)].map(edge => Math.abs(area) / edge);
      const normal = normals.map(n => unit(point(f.M, [...n, 0]).slice(0, 3)));
      return {
        a,
        b,
        c,
        area,
        altitude,
        ids,
        index,
        uv,
        normal,
        world: ids.map(i => world[i])
      };
    }).filter(Boolean);
    return {
      pixels,
      faces
    };
  }

  // Screen barycentrics interpolate depth linearly. Other attributes use
  // normalized weights lambda_i / clip.w_i for perspective correctness.
  function weights(face, x, y, out) {
    const {
      a,
      b,
      c,
      area
    } = face;
    const l = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / area;
    if (l < -1e-8) return false;
    const m = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / area;
    const n = 1 - l - m;
    if (m < -1e-8 || n < -1e-8) return false;
    out[0] = l;
    out[1] = m;
    out[2] = n;
    out[3] = a[2] * l + b[2] * m + c[2] * n;
    const u = l / a[3],
      v = m / b[3],
      w = n / c[3],
      d = u + v + w;
    out[4] = u / d;
    out[5] = v / d;
    out[6] = w / d;
    return out[3] >= 0 && out[3] <= 1;
  }
  const mix = (a, j, q) => a[0][j] * q[4] + a[1][j] * q[5] + a[2][j] * q[6];
  function pick(scene, x, y) {
    const tmp = new Float64Array(7);
    let hit = null;
    for (const face of scene.faces) {
      if (!weights(face, x, y, tmp) || hit && tmp[3] >= hit.q[3]) continue;
      hit = {
        face,
        q: Array.from(tmp)
      };
    }
    return hit;
  }
  return {
    defaults,
    shapes,
    mesh,
    point,
    transpose,
    mul,
    orbit,
    model,
    view,
    projection,
    trace,
    screen,
    frame,
    project,
    weights,
    mix,
    pick,
    unit,
    sub,
    dot,
    cross,
    limit,
    near,
    far
  };
})();
