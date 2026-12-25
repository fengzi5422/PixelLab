"use strict";

// A layer uses the chosen original file, even if the corresponding document
// is edited or removed. Never persist these references or image bytes.
const retainedLayers = new Map();
const dependencyIds = p => p?.id === 'blend' ? [p.layer, p.mask === 'image' ? p.matte : 0].filter(n => n > 0) : [];
function usesLayer(id, list = docs) {
  return list.some(d => [d.op, ...d.stack, ...(d.reference?.ops || [])].some(p => dependencyIds(p).includes(id)));
}

function retainLayers(removed) {
  const remain = docs.filter(d => !removed.includes(d));
  for (const d of removed) if (usesLayer(d.uid, remain)) retainedLayers.set(d.uid, {
    file: d.file,
    name: d.name
  });
  for (const id of retainedLayers.keys()) if (!usesLayer(id, remain)) retainedLayers.delete(id);
}

function attachLayers(j) {
  const assets = {};
  for (const p of [...(j.ops || []), ...(j.second || []), j.op]) {
    for (const id of dependencyIds(p)) assets[id] = (docs.find(d => d.uid === id) || retainedLayers.get(id))?.file;
  }
  return {
    ...j,
    assets
  };
}

function assetMenu(id, f, p) {
  const options = {
    '0': f.key === 'layer' ? '内置冷暖渐变' : '请选择蒙版图'
  };
  const key = p[f.key];
  if (key < 0) options['-1'] = '需重新选择图片';
  for (const d of docs) options[d.uid] = esc(d.name) + ' · ' + d.uid;
  if (key > 0 && retainedLayers.has(key)) options[key] = esc(retainedLayers.get(key).name) + ' · 已引用';
  return menu(id, options, key, f.label);
}
let gridOn = false;
const geoFmt = (x, n = 3) => Number(x.toFixed(n));
function graphicsControls(p) {
  if (!graphics.has(p.id)) return '';
  const corners = p.id === 'perspective' ? '<button class="btn blue" id="pickCorners">' + icon('perspective') + '在图上选取四角</button><button class="btn" id="geoExample">新建校正练习图</button>' : '';
  return `<div id="geoTools">${corners}<button class="btn" id="gridToggle" aria-pressed="${gridOn}">${icon('kernel')}显示坐标网格</button></div>`;
}

function bindGraphics(p) {
  if (!graphics.has(p.id)) return;
  $('gridToggle').onclick = () => {
    gridOn = !gridOn;
    $('gridToggle').setAttribute('aria-pressed', gridOn);
    if (!doc.preview) {
      doc.preview = true;
      refresh();
    } else {
      mode = 'result';
      view();
    }
  };
  if (p.id !== 'perspective') return;
  $('pickCorners').onclick = () => cornerDialog(doc, steps(doc), p, next => {
    Object.assign(p, next);
    doc.dirty = doc.preview = true;
    mode = 'result';
    fit = true;
    sync();
    refresh();
  });
  $('geoExample').onclick = geometryExample;
  const rows = graphics.keys.map(k => $('f-' + k).closest('.row'));
  const more = document.createElement('details');
  more.className = 'geoNumbers';
  more.innerHTML = '<summary>精调四角坐标</summary>';
  rows[0].before(more);
  more.append(...rows);
}

function gridPath(fn, n = 8) {
  const segment = (a, b) => 'M' + a.join(' ') + 'L' + b.join(' ');
  let d = '';
  for (let i = 0; i <= n; i++) {
    d += segment(fn(i / n, 0), fn(i / n, 1)) + segment(fn(0, i / n), fn(1, i / n));
  }
  return d;
}

function paintGeoGrid(viewMode) {
  const root = $('geoGrid'),
    map = result?.info.geometry;
  root.toggleAttribute('hidden', true);
  if (!map || !gridOn || !doc.preview || doc.problem || updating || viewMode === 'original') return;
  const path = gridPath((u, v) => doc.op.id === 'perspective' ? [u * map.ow, v * map.oh] : graphics.project(map.forward, u * map.w, v * map.h));
  root.setAttribute('viewBox', '0 0 ' + map.ow + ' ' + map.oh);
  root.innerHTML = `<path d="${path}" stroke="#0a1b3f" stroke-width="2.5" opacity=".45"/><path d="${path}" stroke="#72f3fd"/>`;
  root.removeAttribute('hidden');
}

function graphicsLesson(r) {
  const {
      geometryPoint: q,
      blendPoint: b,
      dst
    } = r.sample,
    p = r.op;
  let html = `<h3>${icon('cap')}${tools[p.id].name} · 像素取样</h3>`;
  if (b) {
    const name = tools.blend.fields.find(f => f.key === 'mix').opts[p.mix];
    const eq = {
      normal: 'B = 上层',
      multiply: 'B = 底色 × 上层',
      screen: 'B = 1 − (1 − 底色)(1 − 上层)',
      difference: 'B = |底色 − 上层|'
    }[p.mix];
    html += `<pre id="blendRead">底图 [${b.base.join(', ')}]\n上层 [${b.layer.join(', ')}]\n蒙版 ${geoFmt(b.mask)} · 不透明度 ${p.opacity}%\n有效 α = ${geoFmt(b.a)}　输出 α = ${geoFmt(b.ao)}\n输出 [${[...dst.rgb, dst.alpha].join(', ')}]</pre><p>${name}模式下，${eq}。通道归一到 0 至 1。上层透明度乘以蒙版和不透明度得到有效 α。</p><details><summary>合成公式</summary><p>底图透明度为 β，输出透明度为 α + β(1 − α)。预乘颜色为 α[(1 − β)上层 + βB] + β(1 − α)底色，除以输出透明度还原颜色。完全透明时输出零。</p></details>`;
  } else {
    const m = r.info.geometry,
      active = q.rows.find(row => row.method === m.method);
    const matrix = a => [0, 3, 6].map(i => a.slice(i, i + 3).map(x => geoFmt(x, 6)).join('   ')).join('\n');
    const why = p.id === 'perspective' ? '通过四对角点建立单应矩阵。先用逆矩阵映回输入图，横纵坐标再除以第三个分量。' : p.id === 'affine' ? '绕中心缩放，' + (p.order === 'rotateFirst' ? '旋转后再错切' : '错切后再旋转') + '，最后平移。改变顺序会改变矩阵乘积。' : '先把输出像素中心映回输入图。横坐标为 (x′ + 0.5) × 输入宽 / 输出宽 − 0.5。';
    html += `<pre id="geoRead">输出 (${dst.x}, ${dst.y}) → 输入\n(${geoFmt(q.x)}, ${geoFmt(q.y)})\n实测 RGBA [${[...dst.rgb, dst.alpha].join(', ')}]</pre><p>${why}</p>
    <div class="geoRows">${q.rows.map(a => `<div class="${a === active ? 'chosen' : ''}"><span>${interpolation[a.method]}</span><code>${a.rgba.join(' ')}</code></div>`).join('')}</div>
    <details id="geoMath"><summary>变换矩阵与插值权重</summary><p>输入 → 输出　H</p><pre>${matrix(m.forward)}</pre><p>输出 → 输入　H⁻¹</p><pre>${matrix(m.inv)}</pre><p>矩阵以左上角边界为原点。像素编号先加 0.5，映射后减 0.5。三种方法分别取 1、4、16 个点，先对预乘色与透明度加权，再还原颜色。</p>${active ? `<p>当前权重和 ${geoFmt(active.trace.reduce((s, t) => s + t.weight, 0))}</p><div class="geoWeights">${active.trace.map(t => `<div><code>${t.x < 0 || t.y < 0 ? '图外' : '(' + t.x + ', ' + t.y + ')'}</code><code>${geoFmt(t.weight, 5)}</code></div>`).join('')}</div>` : '<p>浏览器平滑由设备实现，表中展示三种算法的参考值。</p>'}</details>`;
  }
  const open = $('lesson').querySelector('details')?.open;
  $('lesson').innerHTML = html;
  if (open) $('lesson').querySelector('details').open = true;
}

// Nested dialog allows a private draft in either the workbench or the
// flow editor. The source is the input to the selected step, not the result.
async function cornerDialog(d, ops, p, accept) {
  const dlg = document.createElement('dialog'),
    draft = {
      ...p
    };
  dlg.className = 'cornerModal';
  dlg.setAttribute('aria-label', '选取透视四角');
  dlg.innerHTML = `<h2>选取透视四角<button class="icon" id="cornerClose" title="关闭选点">${icon('x')}</button></h2>
  <p>将四个角点拖到纸张边缘。选中角点后可用方向键微调，按住 Shift 加快。</p>
  <div id="cornerStage"><div><b>输入图 · 顺时针选点</b><div class="cornerFit"><div id="cornerBox"><canvas id="cornerSrc"></canvas><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"></svg>${['左上', '右上', '右下', '左下'].map((name, i) => `<button aria-label="${name}角点" data-corner="${i}">${i + 1}</button>`).join('')}</div></div></div>
  <div><b>校正预览</b><div class="cornerFit"><canvas id="cornerDst"></canvas></div></div></div>
  <div id="cornerState" role="status">正在读取输入图…</div>
  <div class="end"><button class="btn" id="cornerFull">选择全图</button><button class="btn" id="cornerUndo">还原选点</button><div class="grow"></div><button class="btn" id="cornerCancel">取消</button><button class="btn blue" disabled id="cornerOK">使用四角</button></div>`;
  document.body.append(dlg);
  const box = $('cornerBox'),
    out = $('cornerDst'),
    message = $('cornerState'),
    ok = $('cornerOK');
  const handles = Array.from(box.querySelectorAll('button'));
  let observer;
  function close() {
    observer?.disconnect();
    dlg.close();
    dlg.remove();
  }
  dlg.oncancel = e => {
    e.preventDefault();
    close();
  };
  $('cornerClose').onclick = $('cornerCancel').onclick = close;
  dlg.showModal();
  try {
    const [w, h] = processedSize(d, ops);
    const res = await job({
      kind: 'flow',
      uid: d.uid,
      file: d.file,
      ops
    });
    if (!dlg.open) return;
    const src = res.data;
    paint($('cornerSrc'), src);
    function layout() {
      const host = box.parentElement,
        s = Math.min((host.clientWidth - 44) / w, (host.clientHeight - 44) / h);
      box.style.width = Math.max(1, w * s) + 'px';
      box.style.height = Math.max(1, h * s) + 'px';
    }
    observer = new ResizeObserver(layout);
    observer.observe(box.parentElement);
    layout();
    function draw() {
      ok.disabled = true;
      const v = graphics.quad(draft),
        polygon = v.map(x => x.join(',')).join(' ');
      handles.forEach((b, i) => {
        b.style.left = v[i][0] / 10 + '%';
        b.style.top = v[i][1] / 10 + '%';
        b.title = v[i].join(', ') + ' ‰';
      });
      const svg = box.querySelector('svg');
      svg.innerHTML = `<polygon points="${polygon}" stroke="#ff675b" fill="#f6655c33"/>`;
      try {
        graphics.validate(draft);
        const [ow, oh] = graphics.size(draft, w, h);
        check(ow, oh);
        const inv = graphics.rectify(draft, 1000, 1000, 1, 1);
        const lines = gridPath((x, y) => graphics.project(inv, x, y), 4);
        svg.innerHTML = `<polygon points="${polygon}" stroke="#fff" fill="#1f88ff25"/><path d="${lines}" stroke="#5dfff6" fill="none"/>`;
        const ratio = Math.min(1, 500 / ow, 420 / oh);
        out.width = Math.max(1, Math.round(ow * ratio));
        out.height = Math.max(1, Math.round(oh * ratio));
        const img = ctx(out).createImageData(out.width, out.height);
        graphics.warp(src.data, img.data, graphics.plan(draft, src.width, src.height, out.width, out.height));
        ctx(out).putImageData(img, 0, 0);
        out.hidden = false;
        message.textContent = `输出 ${ow} × ${oh} px　·　预览按比例缩小`;
        ok.disabled = false;
      } catch (e) {
        out.hidden = true;
        message.textContent = e.message;
      }
    }
    handles.forEach((b, i) => {
      const k = 'x' + i,
        l = 'y' + i;
      b.onpointerdown = e => {
        b.focus();
        b.setPointerCapture(e.pointerId);
      };
      b.onpointermove = e => {
        if (!b.hasPointerCapture(e.pointerId)) return;
        const rect = box.getBoundingClientRect();
        draft[k] = clamp(Math.round((e.clientX - rect.left) * 1000 / rect.width), 0, 1000);
        draft[l] = clamp(Math.round((e.clientY - rect.top) * 1000 / rect.height), 0, 1000);
        draw();
      };
      b.onkeydown = e => {
        const shift = e.shiftKey ? 10 : 1;
        const move = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1]
        }[e.key];
        if (!move) return;
        e.preventDefault();
        draft[k] = clamp(draft[k] + shift * move[0], 0, 1000);
        draft[l] = clamp(draft[l] + shift * move[1], 0, 1000);
        draw();
      };
    });
    $('cornerFull').onclick = () => {
      graphics.keys.forEach((k, i) => draft[k] = graphics.full[i]);
      draw();
    };
    $('cornerUndo').onclick = () => {
      Object.assign(draft, p);
      draw();
    };
    ok.onclick = () => {
      close();
      accept(draft);
    };
    draw();
  } catch (e) {
    if (dlg.open) message.textContent = e.message;
  }
}

// Known straight edges and equal spacing give the learner a reference for
// visual verification after rectification.
function practiceSheet() {
  const sheet = canvas(420, 300),
    g = ctx(sheet);
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, 420, 300);
  g.fillStyle = '#174378';
  g.fillRect(18, 16, 384, 46);
  g.fillStyle = 'white';
  g.font = 'bold 21px sans-serif';
  g.fillText('PixelLab   /   04', 34, 46);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 10; x++) {
    g.fillStyle = (x + y) % 2 ? '#2667ae' : '#d6e8fd';
    g.fillRect(30 + x * 36, 80 + y * 36, 36, 36);
  }
  g.strokeStyle = '#fb7542';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(210, 170, 68, 0, Math.PI * 2);
  g.stroke();
  const p = {
    ...makeOp('perspective', 540, 400),
    mode: 'px',
    width: 420,
    height: 300
  };
  const image = canvas(540, 400),
    buf = pixels(image);
  const map = graphics.plan(p, 540, 400, 420, 300);
  graphics.warp(pixels(sheet).data, buf.data, {
    w: 420,
    h: 300,
    ow: 540,
    oh: 400,
    inv: map.forward,
    border: 'clear',
    method: 'linear'
  });
  ctx(image).putImageData(buf, 0, 0);
  ctx(image).globalCompositeOperation = 'destination-over';
  ctx(image).fillStyle = '#283951';
  ctx(image).fillRect(0, 0, 540, 400);
  return {
    image,
    p
  };
}

async function geometryExample() {
  const origin = doc,
    button = $('geoExample');
  if (!button || button.disabled || loading) return;
  button.disabled = true;
  try {
    const {
      image,
      p
    } = practiceSheet();
    const d = await newDoc(await encode(image), '透视练习图.png');
    if (origin !== doc || loading || $('modal').open || button !== $('geoExample')) {
      URL.revokeObjectURL(d.thumb);
      return;
    }
    d.op = p;
    docs.push(d);
    mode = 'result';
    choose(d);
    if (!learning) setLearn(true);
    if (mobile()) $('middle').scrollIntoView({
      block: 'start'
    });
    toast('四角已对齐。打开选点窗口，移动一角观察方格和圆。');
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
}
