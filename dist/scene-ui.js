"use strict";

const openSceneLab = (() => {
  const a = space3D,
    r = render3D,
    W = 1080,
    H = 720;
  const num = (x, n = 2) => String(+x.toFixed(n));
  const vec = (p, n = 2) => '(' + p.map(v => num(v, n)).join(', ') + ')';
  const tabs = (key, items) => Object.entries(items).map(([k, v]) => `<button data-${key}="${k}" aria-pressed="false">${v}</button>`).join('');
  const flag = (k, label) => `<label class="sFlag"><input type="checkbox" id="s-${k}">${label}</label>`;
  const slider = (key, title, lo, hi, step = 1, unit = '') => `<label class="sRange" id="sLine-${key}"><span>${title}</span><input type="range" id="s-${key}" min="${lo}" max="${hi}" step="${step}" data-unit="${unit}" aria-label="${title}"><output id="sVal-${key}"></output></label>`;
  const xyz = (prefix, name, lo, hi, step, unit) => ['x', 'y', 'z'].map(k => slider(prefix + k, name + ' ' + k.toUpperCase(), lo, hi, step, unit)).join('');
  const select = (key, label, opts) => `<div class="sMenu"><label for="s-${key}">${label}</label>${menu('s-' + key, opts, Object.keys(opts)[0], label)}</div>`;
  const stages = ['模型', '观察', '投影', '光栅化', '着色'];
  function layout() {
    return `<h2><span>${icon('emboss')} 三维图形学实验室</span><button class="icon" id="sClose" title="关闭三维实验室">${icon('x')}</button></h2>
      <div id="sBody">
       <div id="sColumn">
        <div id="sStudio">
          <div id="sMode"><div class="sTabs">${tabs('pass', r.passes)}</div><span class="grow"></span><button id="sSpin" aria-pressed="false">自动旋转</button></div>
          <div id="sBox"><canvas id="sView" width="1080" height="720" aria-label="三维模型"></canvas><canvas id="sGuide" width="1080" height="720" tabindex="0" role="group" aria-label="拖动环绕相机，点击选点，方向键旋转相机"></canvas></div>
          <div id="sBar"><span id="sBackend"></span><span id="sCount"></span><span class="grow"></span><span>拖动环绕 · 点击取样</span></div>
        </div>
        <div id="sLesson">
          <div class="sSteps">${stages.map((v, i) => `<button data-stage3d="${i}"><i>${i + 1}</i>${v}</button>`).join('')}</div>
          <div id="sReading"></div>
        </div>
       </div>
       <div id="sPanel">
        <div class="sTabs">${tabs('panel', {
      model: '模型',
      camera: '相机',
      surface: '光照材质',
      point: '顶点'
    })}</div>
        <div id="sParams">
          ${select('shape', '几何体', a.shapes)}
          <div data-page="model">
            <div class="sSection">模型变换 <button id="sZero">归零</button></div>
            ${xyz('r', '旋转', -180, 180, 1, '°')}
            ${slider('scale', '整体缩放', .45, 1.4, .01, '×')}
            ${xyz('t', '平移', -.6, .6, .01, '')}
            <p>先绕 X、Y、Z 轴依次旋转，再等比缩放和平移。切到“顶点”可编辑多面体的形状。</p>
          </div>
          <div data-page="camera" hidden>
            ${select('projection', '投影', {
      perspective: '透视投影',
      ortho: '正交投影'
    })}
            ${slider('yaw', '方位角', -180, 180, 1, '°')}
            ${slider('pitch', '俯仰角', -80, 80, 1, '°')}
            ${slider('distance', '相机距离', 5.5, 14, .1)}
            ${slider('fov', '垂直视角', 24, 85, 1, '°')}
            ${slider('span', '视野高度', 3, 9, .05)}
            <p id="sProjectionNote"></p>
            <button class="btn" id="sFront">正面观察</button>
          </div>
          <div data-page="surface" hidden>
            ${select('material', '纹理', r.materials)}
            <div id="sSwatch"><canvas id="sMap" width="144" height="78"></canvas><span id="sSource"></span></div>
            <div class="sSection">平行光</div>
            ${slider('lightYaw', '光源方位', -180, 180, 1, '°')}
            ${slider('lightPitch', '光源仰角', -90, 90, 1, '°')}
            ${slider('power', '光源强度', 0, 1.6, .01)}
            ${slider('ambient', '环境光', 0, 1, .01)}
            ${slider('gloss', '高光强度', 0, 1.2, .01)}
            <p>在“着色”视图移动光源。观察亮部如何跟随表面朝向和视线变化。</p>
          </div>
          <div data-page="point" hidden>
            <div class="sSection">选中顶点 <button id="sClearPoints">还原顶点</button></div>
            <div class="sIndex"><button class="icon" id="sPrev" aria-label="上一个顶点">−</button>
            <input type="number" aria-label="顶点编号" min="0" id="sVertex"><span id="sMax"></span><button class="icon" id="sNext" aria-label="下一个顶点">+</button></div>
            <p id="sPosition"></p>
            <div id="sEdit">${xyz('v', '偏移', -.6, .6, .01, '')}</div>
            <p id="sEditNote"></p>
          </div>
          <div id="sOptions">
            ${flag('wire', '三角网格')}${flag('grid', '地面参考线')}${flag('transparent', '透明背景')}${flag('software', '软件渲染')}
          </div>
        </div>
       </div>
      </div>
      <div id="sEnd"><button id="sReset" class="btn">重置场景</button><span role="status" id="sStatus"></span><span class="grow"></span><button class="btn" id="sExport">${icon('download')}导出 PNG</button><button id="sSend" class="btn blue">加入工作台</button></div>`;
  }
  function floor(g, f, s) {
    const w = f.w,
      h = f.h;
    g.clearRect(0, 0, w, h);
    if (s.transparent) return;
    const gradient = g.createRadialGradient(w * .52, h * .4, 0, w * .5, h * .4, w * .73);
    gradient.addColorStop(0, '#253e60');
    gradient.addColorStop(.68, '#112239');
    gradient.addColorStop(1, '#0b1527');
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, h);
    if (!s.grid) return;
    // Intersect each grid segment with the near plane before dividing by w.
    const spot = (x, z) => a.point(f.VP, [x, -1.85, z]);
    function line(p, q) {
      const near = k => k[2] + k[3];
      if (near(p) < 0 && near(q) < 0) return;
      const cut = (v, b) => v.map((x, i) => x + (b[i] - x) * near(v) / (near(v) - near(b)));
      if (near(p) < 0) p = cut(p, q);
      if (near(q) < 0) q = cut(q, p);
      const u = a.screen(p, f),
        v = a.screen(q, f);
      g.moveTo(u[0], u[1]);
      g.lineTo(v[0], v[1]);
    }
    const fade = g.createRadialGradient(w * .5, h * .65, 0, w * .5, h * .65, w * .58);
    fade.addColorStop(0, '#7cacf05c');
    fade.addColorStop(1, '#5183ce04');
    g.strokeStyle = fade;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = -24; i <= 24; i++) {
      line(spot(i / 2, -12), spot(i / 2, 12));
      line(spot(-12, i / 2), spot(12, i / 2));
    }
    g.stroke();
  }
  function compass(g, f) {
    g.save();
    g.translate(77, H - 75);
    g.lineWidth = 3;
    g.font = 'bold 18px system-ui';
    g.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const x = f.V[i],
        y = -f.V[4 + i];
      g.strokeStyle = g.fillStyle = ['#ff9295', '#63edc9', '#76baff'][i];
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(x * 37, y * 37);
      g.stroke();
      if (Math.hypot(x, y) > .2) g.fillText('XYZ'[i], x * 53, y * 53 + 6);
    }
    g.restore();
  }
  function matrix(m) {
    return `<div class="sMatrix">${m.map(x => `<span>${num(x, 2)}</span>`).join('')}</div>`;
  }
  const detail = (title, math, explain, values = '') => `<div><b>${title}</b><code>${math}</code><p>${explain}</p></div>${values}`;
  function lesson(stage, s, f, t, hit, sample, xy) {
    const id = 'V' + s.vertex;
    if (stage === 0) return detail(id + ' · 局部 → 世界', `M × ${vec([...t.local, 1])} → ${vec(t.world)}`, '点的齐次分量为 1，平移会改变位置。法线的齐次分量为 0，等比缩放后重新归一化。', matrix(f.M));
    if (stage === 1) return detail(id + ' · 世界 → 相机', `V × ${vec(t.world)} → ${vec(t.camera)}`, `相机位于 ${vec(f.eye)}，看向原点。相机前方沿局部 −Z 轴，顶点沿观察方向的深度为 ${num(-t.camera[2])}。`, matrix(f.V));
    if (stage === 2) return detail(id + ' · 裁剪 → 屏幕', `裁剪 ${vec(t.clip)} ÷ w → ${vec(t.ndc)}`, `${s.projection === 'ortho' ? '正交投影的 w 恒为 1。' : '透视投影的 w 是相机轴向深度，远处物体显得更小。'}屏幕 ${vec(t.pixel.slice(0, 2), 1)} px，原点在左上。${t.inside ? '' : '该点在视口外。'}`, matrix(f.P));
    if (!hit) return detail('当前像素没有覆盖三角形', `屏幕 ${vec(xy, 0)} px`, '点击模型表面，查看覆盖该像素的三角形及其纹理与光照。');
    const {
      face,
      q
    } = hit;
    if (stage === 3) return detail(`三角形 #${face.index} · ${face.ids.map(i => 'V' + i).join(' / ')}`, `屏幕权重 ${vec(q.slice(0, 3), 3)} → 透视修正 ${vec(q.slice(4), 3)}`, `每个权重除以对应顶点的 w，再归一化。插值得到 UV ${vec(sample.uv, 3)}。深度测试保留最靠近相机的片元，深度值 ${num(q[3], 5)}。`);
    const passText = {
      lit: `环境光 ${num(s.ambient)} + 漫反射 ${num(s.power)} × ${num(sample.d, 3)}，高光 ${num(sample.spec, 3)}，轮廓光 ${num(sample.rim, 3)}。颜色按通道限幅。`,
      normal: `世界空间法线 ${vec(sample.normal)} 的分量从 [−1, 1] 映射到 [0, 1]。`,
      uv: '红色表示 U，绿色表示 V，蓝色固定为 0.25。纹理原点在左上角。',
      depth: `轴向深度 ${num(sample.depth)}。灰度 = 0.5 + (相机距离 − 轴向深度) / 5，近处更亮。`
    };
    return detail(`像素 ${vec(xy, 0)} · ${r.passes[s.pass]}`, `UV ${vec(sample.uv, 3)} · 计算 RGB ${vec(sample.rgb, 0)}`, passText[s.pass] + (s.wire ? ' 已叠加网格。' : ''));
  }

  // Retain only scene settings between visits. Each opening gets a new
  // snapshot of the current workbench texture and its own drawing buffers.
  let retained;
  function open(seed) {
    if (loading || updating || document.querySelector('dialog[open]')) return;
    stopPlay();
    const modal = document.createElement('dialog');
    modal.className = 'sModal';
    modal.setAttribute('aria-label', '三维图形学实验室');
    modal.innerHTML = layout();
    document.body.append(modal);
    const source = doc && !doc.problem ? doc : null;
    let s = seed || retained || a.defaults(),
      stage = 0,
      page = 'model';
    let geo = a.mesh(s),
      env,
      scene,
      hit,
      xy,
      anchor;
    let spin = false,
      drag = null,
      raf = 0,
      prev = 0,
      busy = false,
      photo = null,
      reading = false;
    const view = $('sView'),
      overlay = $('sGuide'),
      g = view.getContext('2d'),
      guide = overlay.getContext('2d');
    const glSurface = document.createElement('canvas'),
      sw = document.createElement('canvas');
    glSurface.width = W;
    glSurface.height = H;
    const cpu = sw.getContext('2d');
    const textures = {},
      ranges = Array.from(modal.querySelectorAll('input[type=range]')),
      checks = Array.from(modal.querySelectorAll('input[type=checkbox]'));
    let gpu = null,
      image,
      depth;
    const live = () => modal.isConnected && modal.open;
    const status = message => $('sStatus').textContent = message;
    try {
      gpu = r.webgl(glSurface);
    } catch (e) {
      view.dataset.gpuError = e.message;
      gpu = null;
    }
    glSurface.addEventListener('webglcontextlost', e => {
      if (!live()) return;
      e.preventDefault();
      gpu = null;
      refresh();
      request();
    });
    const center = () => {
      anchor = null;
      xy = null;
    };
    function refresh() {
      $('s-shape').value = s.shape;
      $('s-projection').value = s.projection;
      $('s-material').value = s.material;
      $('s-material').querySelector('[value="photo"]').disabled = !source;
      for (const el of checks) el.checked = s[el.id.slice(2)];
      $('s-software').disabled = !gpu;
      $('s-grid').disabled = s.transparent;
      if (!gpu) $('s-software').checked = true;
      for (const el of ranges) {
        const k = el.id.slice(2);
        const val = k.startsWith('v') ? s.edits[s.vertex]?.['xyz'.indexOf(k[1])] || 0 : s[k];
        el.value = val;
        $('sVal-' + k).value = num(val) + el.dataset.unit;
      }
      $('sVertex').max = geo.points.length - 1;
      $('sVertex').value = s.vertex;
      $('sMax').textContent = '/ ' + (geo.points.length - 1);
      $('sPosition').textContent = '局部坐标 ' + vec(geo.points[s.vertex], 3);
      $('sEdit').hidden = geo.smooth;
      $('sClearPoints').hidden = geo.smooth;
      $('sEditNote').textContent = geo.smooth ? '曲面由参数生成，可逐点观察。切换到立方体、四棱锥或三角形可编辑顶点。' : '点选画面中的顶点，调整偏移。相邻三角形共用同一个顶点。虚线标记表示选中的点受到遮挡。';
      $('sLine-fov').hidden = s.projection === 'ortho';
      $('sLine-span').hidden = s.projection !== 'ortho';
      $('sProjectionNote').textContent = s.projection === 'ortho' ? '改变相机距离不会改变物体的投影尺寸。调整视野高度可改变画面范围。' : '减小相机距离或垂直视角，物体在画面中变大。尝试切换到正交投影。';
      $('sSpin').textContent = spin ? '暂停旋转' : '自动旋转';
      for (const p of modal.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== page;
      for (const [key, val] of [['panel', page], ['stage3d', stage], ['pass', s.pass]]) {
        for (const b of modal.querySelectorAll('[data-' + key + ']')) b.setAttribute('aria-pressed', String(b.dataset[key] === String(val)));
      }
      $('sSpin').setAttribute('aria-pressed', String(spin));
      $('sExport').disabled = $('sSend').disabled = busy || reading && s.material === 'photo';
      $('sCount').textContent = geo.points.length + ' 顶点 · ' + geo.faces.length + ' 三角形';
    }
    function texture() {
      if (s.material === 'photo' && photo) return photo;
      const name = s.material === 'photo' ? 'azure' : s.material;
      return textures[name] ?? (textures[name] = r.pattern(name));
    }
    function swatch() {
      const tex = texture(),
        c = document.createElement('canvas');
      c.width = tex.width;
      c.height = tex.height;
      const sourceData = c.getContext('2d');
      sourceData.putImageData(new ImageData(tex.data, tex.width, tex.height), 0, 0);
      const map = $('sMap').getContext('2d');
      map.fillStyle = 'white';
      map.fillRect(0, 0, 144, 78);
      map.drawImage(c, 0, 0, 144, 78);
      c.width = 1;
      $('sSource').textContent = s.material === 'photo' ? photo ? source.name + ' · ' + photo.width + ' × ' + photo.height : '读取当前结果…' : r.materials[s.material] + ' · 程序纹理';
    }
    async function material() {
      if (s.material === 'photo' && !source) s.material = 'azure';
      if (s.material === 'photo' && !photo && !reading) {
        reading = true;
        status('正在读取当前图片…');
        swatch();
        refresh();
        try {
          const frame = await job({
            kind: 'flow',
            file: source.file,
            uid: source.uid,
            ops: effective(source)
          });
          if (!live()) return;
          photo = r.photoTexture(frame.data);
          status('');
        } catch (e) {
          if (!live()) return;
          if (s.material === 'photo') s.material = 'azure';
          status('无法加载纹理 · ' + e.message);
        } finally {
          reading = false;
        }
      }
      if (!live()) return;
      swatch();
      refresh();
      request();
    }
    function setShape() {
      s.vertex = 0;
      s.edits = {};
      geo = a.mesh(s);
      center();
      refresh();
      request();
    }
    $('s-shape').onchange = e => {
      s.shape = e.target.value;
      setShape();
    };
    $('s-projection').onchange = e => {
      s.projection = e.target.value;
      stage = 2;
      refresh();
      request();
    };
    $('s-material').onchange = e => {
      s.material = e.target.value;
      s.pass = 'lit';
      stage = 4;
      material();
    };
    for (const el of ranges) el.oninput = () => {
      const k = el.id.slice(2),
        v = +el.value;
      if (k.startsWith('v')) {
        const offsets = s.edits[s.vertex] ?? (s.edits[s.vertex] = [0, 0, 0]);
        offsets['xyz'.indexOf(k[1])] = v;
        geo = a.mesh(s);
      } else {
        if (k === 'ry') spin = false;
        s[k] = v;
      }
      if (page === 'surface') {
        stage = 4;
        s.pass = 'lit';
      }
      refresh();
      request();
    };
    for (const el of checks) el.onchange = () => {
      s[el.id.slice(2)] = el.checked;
      refresh();
      request();
    };
    function vertex(index) {
      s.vertex = a.limit(Math.round(index), 0, geo.points.length - 1);
      refresh();
      request();
    }
    $('sPrev').onclick = () => vertex((s.vertex - 1 + geo.points.length) % geo.points.length);
    $('sNext').onclick = () => vertex((s.vertex + 1) % geo.points.length);
    $('sVertex').onchange = e => vertex(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : s.vertex);
    $('sClearPoints').onclick = () => {
      s.edits = {};
      geo = a.mesh(s);
      refresh();
      request();
    };
    $('sFront').onclick = () => {
      s.yaw = s.pitch = 0;
      refresh();
      request();
    };
    $('sZero').onclick = () => {
      spin = false;
      s.scale = 1;
      s.rx = s.ry = s.rz = s.tx = s.ty = s.tz = 0;
      refresh();
      request();
    };
    $('sReset').onclick = () => {
      spin = false;
      s = a.defaults();
      page = 'model';
      stage = 0;
      status('');
      setShape();
      swatch();
    };
    for (const b of modal.querySelectorAll('[data-stage3d]')) b.onclick = () => {
      stage = +b.dataset.stage3d;
      refresh();
      request();
    };
    for (const b of modal.querySelectorAll('[data-pass]')) b.onclick = () => {
      s.pass = b.dataset.pass;
      stage = 4;
      refresh();
      request();
    };
    for (const b of modal.querySelectorAll('[data-panel]')) b.onclick = () => {
      page = b.dataset.panel;
      stage = {
        model: 0,
        camera: 1,
        surface: 4,
        point: 0
      }[page];
      refresh();
      request();
    };
    $('sSpin').onclick = () => {
      spin = !spin;
      prev = 0;
      refresh();
      request();
    };
    function probe() {
      const {
        f
      } = env;
      const t = a.trace(geo.points[s.vertex], f);
      guide.clearRect(0, 0, W, H);
      compass(guide, f);
      let at = anchor;
      // With no explicit sample yet, choose the pixel halfway across a
      // central visible scanline. This also works when a torus has a hole.
      if (!at) {
        for (const v of [.5, .4, .6, .3, .7, .2, .8]) {
          for (const u of [.5, .7, .3, .6, .4, .8, .2]) {
            const x = Math.floor(u * W),
              y = Math.floor(v * H);
            if (a.pick(scene, x + .5, y + .5)) {
              at = [x, y];
              break;
            }
          }
          if (at) break;
        }
      }
      xy = at || [W / 2, H / 2];
      hit = a.pick(scene, xy[0] + .5, xy[1] + .5);
      const sample = r.sample(hit, env);
      const dot = (x, y, size, selected = false) => {
        guide.beginPath();
        guide.arc(x, y, size, 0, Math.PI * 2);
        guide.fillStyle = selected ? '#ffc95c' : '#e2f3ff';
        guide.strokeStyle = '#101e34';
        guide.lineWidth = 2.5;
        guide.fill();
        guide.stroke();
      };
      if (stage < 3) {
        if (page === 'point' && !geo.smooth) for (const p of scene.pixels) dot(p[0], p[1], 7);
        if (t.inside) {
          const [x, y, z] = t.pixel;
          const top = a.pick(scene, x, y);
          const occluded = top && top.q[3] < z - 1e-5;
          guide.save();
          if (occluded) guide.setLineDash([4, 4]);
          guide.beginPath();
          guide.arc(x, y, 14, 0, Math.PI * 2);
          guide.strokeStyle = '#fff';
          guide.lineWidth = 2;
          guide.stroke();
          guide.restore();
          dot(x, y, 7, true);
          guide.font = 'bold 19px system-ui';
          const label = 'V' + s.vertex;
          const lx = a.limit(x + 20, 5, W - guide.measureText(label).width - 12),
            ly = a.limit(y - 16, 24, H - 8);
          guide.strokeStyle = '#0d2038';
          guide.lineWidth = 4;
          guide.strokeText(label, lx, ly);
          guide.fillStyle = '#ffdb83';
          guide.fillText(label, lx, ly);
        }
      } else {
        if (stage === 3 && hit) {
          const {
            a: p,
            b: q,
            c: t
          } = hit.face;
          guide.beginPath();
          guide.moveTo(p[0], p[1]);
          guide.lineTo(q[0], q[1]);
          guide.lineTo(t[0], t[1]);
          guide.closePath();
          guide.fillStyle = '#fab53538';
          guide.fill();
          guide.strokeStyle = '#ffdc82';
          guide.lineWidth = 2.5;
          guide.stroke();
        }
        dot(xy[0], xy[1], 6, true);
      }
      $('sReading').innerHTML = lesson(stage, s, f, t, hit, sample, xy);
    }
    function draw(full = false) {
      const software = () => {
        const down = !full && (spin || drag);
        const w = down ? W / 2 : W,
          h = down ? H / 2 : H;
        const work = down ? {
          ...env,
          f: a.frame(s, w, h)
        } : env;
        if (!image || image.width !== w) {
          sw.width = w;
          sw.height = h;
          image = cpu.createImageData(w, h);
          depth = new Float64Array(w * h);
        }
        r.raster(down ? a.project(geo, work.f) : scene, work, image.data, depth);
        cpu.putImageData(image, 0, 0);
        g.drawImage(sw, 0, 0, W, H);
        $('sBackend').textContent = gpu ? '软件渲染' : '软件渲染 · WebGL 不可用';
      };
      const f = a.frame(s, W, H);
      env = {
        s,
        f,
        texture: texture()
      };
      scene = a.project(geo, f);
      floor(g, f, s);
      if (gpu && !s.software) {
        try {
          gpu.draw(geo, scene, env);
          g.drawImage(glSurface, 0, 0);
          $('sBackend').textContent = 'WebGL';
        } catch (e) {
          view.dataset.gpuError = e.message;
          gpu.release();
          gpu = null;
          refresh();
          software();
        }
      } else software();
      probe();
      view.dataset.rendered = s.pass;
      view.setAttribute('aria-busy', 'false');
    }
    function request() {
      if (raf || !live()) return;
      view.setAttribute('aria-busy', 'true');
      raf = requestAnimationFrame(time => {
        raf = 0;
        if (!live()) return;
        if (spin) {
          if (prev) s.ry = (s.ry + 540 + Math.min(time - prev, 120) * .026) % 360 - 180;
          prev = time;
          $('s-ry').value = s.ry;
          $('sVal-ry').value = Math.round(s.ry) + '°';
        }
        draw();
        if (spin) request();
      });
    }
    function turn(yaw, pitch) {
      s.yaw = Math.round((yaw % 360 + 540) % 360 - 180);
      s.pitch = a.limit(Math.round(pitch), -80, 80);
      refresh();
      request();
    }
    overlay.onpointerdown = e => {
      if (drag || busy) return;
      overlay.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        yaw: s.yaw,
        pitch: s.pitch,
        moved: false
      };
    };
    overlay.onpointermove = e => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      const k = 210 / overlay.clientWidth;
      turn(drag.yaw - dx * k, drag.pitch + dy * k);
    };
    overlay.onpointerup = e => {
      if (!drag || drag.id !== e.pointerId) return;
      const click = !drag.moved;
      drag = null;
      if (click && scene) {
        const box = overlay.getBoundingClientRect();
        const x = a.limit(Math.floor((e.clientX - box.left) * W / box.width), 0, W - 1);
        const y = a.limit(Math.floor((e.clientY - box.top) * H / box.height), 0, H - 1);
        if (page === 'point' && stage < 3) {
          let best = Infinity,
            index = s.vertex;
          scene.pixels.forEach((p, i) => {
            const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
            if (d < best) {
              best = d;
              index = i;
            }
          });
          vertex(index);
        } else {
          anchor = [x, y];
          if (stage < 3) stage = 3;
          refresh();
        }
      }
      request();
    };
    overlay.onlostpointercapture = () => {
      if (drag) {
        drag = null;
        request();
      }
    };
    overlay.onkeydown = e => {
      const dir = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, 1],
        ArrowDown: [0, -1]
      }[e.key];
      if (!dir) return;
      e.preventDefault();
      const k = e.shiftKey ? 15 : 3;
      turn(s.yaw + k * dir[0], s.pitch + k * dir[1]);
    };
    function close() {
      if (!live()) return;
      cancelAnimationFrame(raf);
      if (!seed) retained = s;
      modal.close();
      modal.remove();
      gpu?.release();
      for (const c of [glSurface, view, overlay, sw]) c.width = c.height = 1;
    }
    $('sClose').onclick = close;
    modal.oncancel = e => {
      e.preventDefault();
      close();
    };
    async function output(send) {
      if (busy || reading && s.material === 'photo') return;
      busy = true;
      spin = false;
      drag = null;
      refresh();
      status('正在生成图片…');
      try {
        draw(true);
        const name = '三维实验-' + a.shapes[s.shape] + '-' + r.passes[s.pass] + '.png';
        const file = await encode(view);
        if (!live()) return;
        if (send) {
          const d = await newDoc(file, name);
          if (!live()) {
            URL.revokeObjectURL(d.thumb);
            return;
          }
          close();
          docs.push(d);
          mode = 'result';
          choose(d);
          toast('已添加渲染图，原图及步骤已保留。');
        } else {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(file);
          link.download = name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 30000);
          status('已生成 PNG · 1080 × 720');
        }
      } catch (e) {
        if (live()) status('生成失败 · ' + e.message);
      } finally {
        busy = false;
        if (live()) refresh();
      }
    }
    $('sExport').onclick = () => output(false);
    $('sSend').onclick = () => output(true);
    modal.showModal();
    material();
    request();
  }
  $('spaceOpen').onclick = () => open();
  return open;
})();
