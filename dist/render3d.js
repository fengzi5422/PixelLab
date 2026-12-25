"use strict";

// Raster backends share mesh topology, camera, texture coordinates and
// display modes. The scalar path also provides per-pixel learning traces.
const render3D = (() => {
  const {
    mix,
    limit,
    transpose,
    weights
  } = space3D;
  const passes = {
    lit: '着色',
    normal: '法线',
    uv: 'UV',
    depth: '深度'
  };
  const materials = {
    azure: '海蓝釉',
    coral: '珊瑚橙',
    checker: '棋盘格',
    photo: '当前图片'
  };
  function pattern(name) {
    const width = 512,
      height = 256,
      data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
      const u = x / width,
        v = y / height;
      if (name === 'checker') {
        const dark = ((x >> 5) + (y >> 5)) % 2;
        data.set(dark ? [26, 69, 135, 255] : [248, 242, 224, 255], i);
      } else if (name === 'coral') data.set([250, 108, 65, 255], i);else {
        const angle = 2 * Math.PI * (u + v);
        const k = .5 + .5 * Math.sin(angle);
        const lane = (u * 3 + v + .055 * Math.sin(angle) + 1) % 1;
        if (lane < .016 || lane > .961 && lane < .968) data.set([255, 204, 107, 255], i);else if (lane < .095) data.set([11, 51, 133, 255], i);else data.set([26 + 8 * k, 85 + 116 * k, 228 - 24 * k, 255], i);
      }
    }
    return {
      width,
      height,
      data
    };
  }
  // Composite a photo over the opaque white material before filtering.
  // Otherwise transparent texels can darken neighbouring opaque colours.
  function photoTexture(image) {
    const {
      width,
      height
    } = image;
    const data = new Uint8ClampedArray(image.data);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 255) continue;
      const opacity = data[i + 3] / 255;
      for (let c = i; c < i + 3; c++) data[c] = 255 + (data[c] - 255) * opacity;
      data[i + 3] = 255;
    }
    return {
      width,
      height,
      data
    };
  }
  // Match WebGL GL_LINEAR and CLAMP_TO_EDGE.
  function texel(t, u, v, out) {
    const x = limit(u * t.width - .5, 0, t.width - 1),
      y = limit(v * t.height - .5, 0, t.height - 1);
    const i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j,
      p = 4 * (i + t.width * j);
    const right = i + 1 < t.width ? 4 : 0,
      down = j + 1 < t.height ? t.width * 4 : 0;
    const data = t.data;
    for (let k = 0; k < 3; k++) {
      const m = p + k;
      out[k] = ((1 - a) * ((1 - b) * data[m] + b * data[m + down]) + a * ((1 - b) * data[m + right] + b * data[m + right + down])) / 255;
    }
  }
  function shade(face, q, env, color, trace) {
    const {
      s,
      f,
      texture
    } = env;
    const u = mix(face.uv, 0, q),
      v = mix(face.uv, 1, q);
    const x = mix(face.world, 0, q),
      y = mix(face.world, 1, q),
      z = mix(face.world, 2, q);
    let nx = mix(face.normal, 0, q),
      ny = mix(face.normal, 1, q),
      nz = mix(face.normal, 2, q);
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const L = f.light;
    const d = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    const depth = s.distance - (x * f.V[8] + y * f.V[9] + z * f.V[10]);
    let vx = f.eye[0] - x,
      vy = f.eye[1] - y,
      vz = f.eye[2] - z;
    if (s.projection === 'ortho') {
      vx = f.V[8];
      vy = f.V[9];
      vz = f.V[10];
    }
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
    vx /= vl;
    vy /= vl;
    vz /= vl;
    const hx = vx + L[0],
      hy = vy + L[1],
      hz = vz + L[2];
    const h = Math.max(0, (nx * hx + ny * hy + nz * hz) / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1));
    const spec = d > 0 ? s.gloss * s.power * Math.pow(h, 42) : 0;
    const rim = .22 * (1 - Math.min(1, Math.abs(nx * vx + ny * vy + nz * vz))) ** 3;
    texel(texture, u, v, color);
    if (trace) Object.assign(trace, {
      uv: [u, v],
      normal: [nx, ny, nz],
      base: Array.from(color.slice(0, 3)),
      d,
      spec,
      rim,
      depth
    });
    if (s.pass === 'normal') {
      color[0] = .5 + .5 * nx;
      color[1] = .5 + .5 * ny;
      color[2] = .5 + .5 * nz;
    } else if (s.pass === 'uv') {
      color[0] = u;
      color[1] = v;
      color[2] = .25;
    } else if (s.pass === 'depth') {
      color[0] = color[1] = color[2] = .5 + (s.distance - depth) / 5;
    } else {
      const lum = s.ambient + s.power * d;
      color[0] = color[0] * lum + spec + rim * .35;
      color[1] = color[1] * lum + spec + rim * .7;
      color[2] = color[2] * lum + spec + rim;
    }
    if (s.wire) {
      const edge = Math.min(q[0] * face.altitude[0], q[1] * face.altitude[1], q[2] * face.altitude[2]);
      const t = .82 * limit(1.35 - edge * 1080 / f.w, 0, 1);
      color[0] += t * (.73 - color[0]);
      color[1] += t * (.94 - color[1]);
      color[2] += t * (1 - color[2]);
    }
  }
  function sample(hit, env) {
    if (!hit) return null;
    const color = new Float64Array(4),
      t = {};
    shade(hit.face, hit.q, env, color, t);
    return {
      ...t,
      rgb: Array.from(Uint8ClampedArray.from(color.slice(0, 3), x => 255 * x))
    };
  }
  function raster(scene, env, data, depth) {
    const {
      w,
      h
    } = env.f;
    depth.fill(Infinity);
    data.fill(0);
    const q = new Float64Array(7),
      color = new Float64Array(4);
    for (const face of scene.faces) {
      const {
        a,
        b,
        c
      } = face;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
        x1 = Math.min(w, Math.ceil(Math.max(a[0], b[0], c[0])));
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
        y1 = Math.min(h, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let y = y0; y < y1; y++) for (let x = x0, i = y * w + x; x < x1; x++, i++) {
        if (!weights(face, x + .5, y + .5, q) || q[3] >= depth[i]) continue;
        depth[i] = q[3];
        shade(face, q, env, color);
        data[4 * i] = 255 * color[0];
        data[4 * i + 1] = 255 * color[1];
        data[4 * i + 2] = 255 * color[2];
        data[4 * i + 3] = 255;
      }
    }
  }
  const vertex = `
    attribute vec3 position,normal,edge;
    attribute vec2 coord;
    uniform mat4 M,V,P;
    varying vec3 n,world,line;
    varying vec2 uv;
    varying float depth;
    void main(){
      vec4 p=M*vec4(position,1.0);
      vec4 camera=V*p;
      gl_Position=P*camera;
      depth=-camera.z;
      world=p.xyz;
      n=normalize((M*vec4(normal,0.0)).xyz);
      uv=coord;
      line=edge*gl_Position.w;
    }`;
  const fragment = `
    precision highp float;
    uniform sampler2D imageMap;
    uniform vec3 light,eye;
    uniform float power,ambient,gloss,radius,wire,ortho;
    uniform int mode;
    varying vec3 n,world,line;
    varying vec2 uv;
    varying float depth;
    void main(){
      vec3 N=normalize(n);
      vec3 E=normalize(eye-world*(1.0-ortho));
      vec3 H=E+light;
      float d=max(dot(N,light),0.0);
      float h=max(dot(N,H)/max(.000001,length(H)),0.0);
      float spec=d>0.0?gloss*power*pow(h,42.0):0.0;
      float rim=.22*pow(max(0.0,1.0-abs(dot(N,E))),3.0);
      vec4 tex=texture2D(imageMap,uv);
      vec3 color=tex.rgb*(ambient+power*d)+vec3(spec)+rim*vec3(.35,.7,1.0);
      if(mode==1)color=.5+.5*N;
      if(mode==2)color=vec3(uv,.25);
      if(mode==3)color=vec3(.5+(radius-depth)/5.0);
      if(wire>0.0){
        float e=min(line.x,min(line.y,line.z))*gl_FragCoord.w;
        color=mix(color,vec3(.73,.94,1.0),.82*clamp(1.35-e*wire,0.0,1.0));
      }
      gl_FragColor=vec4(color,1.0);
    }`;
  // Store the original local normals. Using the CPU's transformed normal
  // here would apply the model transform twice in the vertex shader.
  function pack(geo, scene, vertices) {
    const n = scene.faces.length * 33;
    if (!vertices || vertices.length < n) vertices = new Float32Array(n);
    let k = 0;
    for (const face of scene.faces) for (let i = 0; i < 3; i++) {
      vertices.set(geo.points[face.ids[i]], k);
      k += 3;
      vertices.set(geo.faces[face.index].normals[i], k);
      k += 3;
      vertices.set(face.uv[i], k);
      k += 2;
      for (let j = 0; j < 3; j++) vertices[k++] = i === j ? face.altitude[i] : 0;
    }
    return vertices;
  }
  function webgl(c) {
    const gl = c.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      depth: true,
      preserveDrawingBuffer: false
    });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer(),
      tex = gl.createTexture();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 3], ['coord', 2, 6], ['edge', 3, 8]]) {
      const index = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 44, offset * 4);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    const uniforms = {};
    const loc = k => uniforms[k] ?? (uniforms[k] = gl.getUniformLocation(program, k));
    let last = null,
      vertices;
    function draw(geo, scene, {
      s,
      f,
      texture
    }) {
      if (gl.isContextLost()) throw Error('上下文已丢失');
      gl.viewport(0, 0, c.width, c.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (last !== texture) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, texture.width, texture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(texture.data.buffer, texture.data.byteOffset, texture.data.byteLength));
        last = texture;
      }
      for (const key of ['M', 'V', 'P']) gl.uniformMatrix4fv(loc(key), false, transpose(f[key]));
      for (const key of ['light', 'eye']) gl.uniform3fv(loc(key), f[key]);
      for (const key of ['ambient', 'power', 'gloss']) gl.uniform1f(loc(key), s[key]);
      gl.uniform1f(loc('ortho'), s.projection === 'ortho' ? 1 : 0);
      gl.uniform1f(loc('radius'), s.distance);
      gl.uniform1f(loc('wire'), s.wire ? 1080 / f.w : 0);
      gl.uniform1i(loc('mode'), Object.keys(passes).indexOf(s.pass));
      const n = scene.faces.length * 33;
      vertices = pack(geo, scene, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, n), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, n / 11);
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL 绘制失败');
    }
    return {
      draw,
      release() {
        gl.deleteBuffer(buffer);
        gl.deleteTexture(tex);
        gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    };
  }
  return {
    pattern,
    photoTexture,
    passes,
    materials,
    raster,
    sample,
    pack,
    webgl
  };
})();
