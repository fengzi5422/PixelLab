"use strict";

// The workbench and flow editor share one viewer, never the same baseline.
// A pinned branch stores immutable parameters, not a canvas or a thumbnail.
$('abOpen').onclick = () => {
  if (!doc || loading || updating || doc.problem) return;
  try {
    stopPlay();
    openComparison(doc, captureBranch(doc, effective(doc)));
  } catch (e) {
    toast(e.message);
  }
};
function showSelectedBranch() {
  fit = true;
  mode = "result";
  rerender();
  tray();
}

function branchChoices(d, current, editor) {
  const options = [];
  const add = (key, name, branch) => options.push({
    key,
    name,
    branch
  });
  const pinned = editor ? editor.baseline : d.reference;
  if (pinned) add('saved', '已固定的 A', pinned);
  add('original', '原图', captureBranch(d, []));
  if (editor) add('entry', '进入流程前', editor.initial);
  add('active', editor ? '流程最终结果' : '当前结果 · 含预览', current);
  const ops = current.ops;
  const last = ops.at(-1);
  if (last && !last.muted && graphics.has(last.id)) {
    for (const method of graphics.methods) {
      add(method, interpolation[method] + ' · 同参数', captureBranch(d, [...ops.slice(0, -1), {
        ...last,
        method
      }]));
    }
  }
  for (let i = 0; i < ops.length; i++) {
    // Resolve a prefix only when selected. A long history should not
    // allocate and validate every combination at dialog open.
    options.push({
      key: 'step' + i,
      name: '第 ' + (i + 1) + ' 步 · ' + label(ops[i]),
      end: i + 1
    });
  }
  return options;
}

// Compare fields at the same position in each recipe, omitting editor-only
// state and hidden parameters. Names can come from local files.
function compareSteps(branch, other) {
  if (!branch.ops.length) return '<li>原图</li>';
  return branch.ops.map((op, i) => {
    const peer = other.ops[i],
      same = op.id === peer?.id;
    const name = esc(label(op));
    const heading = same && !!op.muted === !!peer.muted ? name : `<mark>${name}</mark>`;
    const fields = op.id === 'kernel' ? [{
      key: 'weights',
      label: '系数'
    }, {
      key: 'divisor',
      label: '除数'
    }, {
      key: 'bias',
      label: '偏置'
    }, {
      key: 'orientation',
      label: '运算',
      opts: {
        conv: '卷积',
        corr: '互相关'
      }
    }, {
      key: 'border',
      label: '边界',
      opts: {
        extend: '复制最近像素',
        reflect: '镜像',
        zero: '补零'
      }
    }, {
      key: 'channel',
      label: '通道',
      opts: {
        gray: '灰度',
        rgb: 'RGB'
      }
    }] : tools[op.id].fields;
    const show = (key, p) => key !== 'edit' && visible(key, p) && !(p.id === 'resize' && key === 'height' && p.lock);
    const params = fields.filter(f => show(f.key, op)).map(f => {
      const k = f.key,
        value = op[k];
      let text = f.opts?.[value] ?? value;
      if (f.type === 'flag') text = value ? '开' : '关';
      if (f.type === 'asset') {
        const file = docs.find(d => d.uid === value) || retainedLayers.get(value);
        text = value === 0 ? '内置冷暖渐变' : file ? file.name + ' · ' + value : '需重新选择图片';
      }
      const detail = esc(f.label + ' ' + text);
      const changed = same && (!show(k, peer) || JSON.stringify(value) !== JSON.stringify(peer[k]));
      return changed ? `<mark>${detail}</mark>` : detail;
    });
    return `<li>${heading}<span>${params.join(' · ')}</span></li>`;
  }).join('');
}

function comparisonMarkup(flow) {
  const side = key => `<div class="abChoice"><b>${key}</b><div class="select"><select id="branch${key}" aria-label="方案 ${key}"></select>${icon('down')}</div><small id="branch${key}Size"></small></div>`;
  const panel = key => `<div class="abWindow" id="abWindow${key}"><div class="abRaster" data-pane="${key}" tabindex="0" role="group" aria-label="方案 ${key}，点击取样，方向键移动"><canvas id="abImage${key}"></canvas><span class="abCross"></span></div><b class="abTag">${key}</b></div>`;
  return `<h2><span><strong>A/B</strong> ${flow ? '节点对比' : '方案对比'}</span><button class="icon" id="abClose" title="关闭对比">${icon('x')}</button></h2>
    <div class="abChoices">${side('A')}<button class="icon" id="abSwap" title="交换 A 和 B" aria-label="交换 A 和 B">${icon('arrows')}</button>${side('B')}</div>
    <div class="abToolbar">
      <div id="abModes" class="tabs"><button data-ab="pair">并排</button><button data-ab="wipe">滑动</button><button data-ab="heat">差异图</button></div>
      <div id="abZoom"><button id="abMinus" class="icon" aria-label="缩小对比">${icon('minus')}</button><button id="abFit" title="适应窗口">适应</button><button id="abPlus" class="icon" aria-label="放大对比">${icon('plus')}</button></div>
      <span id="abHint">点击取样 · 放大后拖动</span>
    </div>
    <div id="abStage" aria-busy="true">${panel('A')}${panel('B')}<div id="abWait" role="status">正在计算两套方案…</div></div>
    <div id="abWipe" hidden>A<input id="abDivider" type="range" min="0" max="100" value="50" aria-label="A 区域占比">B</div>
    <div id="abRead"><span id="abReadA"></span><span id="abReadB"></span><span id="abDelta"></span></div>
    <div id="abTools"><div class="select"><select id="abChannel" aria-label="误差通道">${Object.entries(comparison.channels).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>${icon('down')}</div>
    <label>差异阈值 <input id="abThreshold" type="range" min="0" max="255" value="0" aria-label="差异阈值"><output id="abThresholdText">0</output></label>
    <div id="abScale" hidden><i></i>亮度 <select id="abGain" aria-label="差异图增益"><option value="1">1×</option><option value="4" selected>4×</option><option value="16">16×</option><option value="64">64×</option></select></div></div>
    <div id="abStats"></div>
    <div id="abNote" role="status"></div>
    <details id="abDetails"><summary>查看步骤与计算方法</summary><div id="abSteps"></div>
    <p>高亮显示同一位置上不同的步骤或参数。点击画面查看同一相对位置的 RGBA 值，用方向键逐像素移动。</p>
    <p>同尺寸时，逐通道取两图的绝对差。一个像素所选通道的最大差严格大于阈值时，记为变化。差异图中黑色表示未超过阈值，蓝、青、橙、白依次增强。亮度倍率只影响差异图。</p>
    <p>MAE 是平均绝对差，RMSE 是均方根误差。PSNR = 20 log₁₀(255 / RMSE)，误差为零时显示 ∞。按画布读回的通道计算，RGBA 中每个通道权重相同。数值衡量差别大小，不能判断画面好坏。</p></details>
    <div class="abEnd"><div class="select"><select id="abSaveType" aria-label="保存内容"><option value="A">方案 A · PNG</option><option value="B">方案 B · PNG</option><option value="heat">差异图 · PNG</option><option value="csv">指标 · CSV</option></select>${icon('down')}</div>
    <button class="btn" id="abSave">${icon('download')}导出</button>
    <button class="btn" id="abUnpin">取消固定</button>
    <div class="grow"></div><button class="btn" id="abPin">将 B 固定为 A</button>
    <button class="btn" id="abUseA">采用 A</button><button class="btn blue" id="abUseB">采用 B</button></div>`;
}

function openComparison(d, current, editor = null) {
  const modal = document.createElement('dialog');
  modal.className = 'abModal';
  modal.setAttribute('aria-label', editor ? '节点对比' : '方案对比');
  modal.innerHTML = comparisonMarkup(!!editor);
  document.body.append(modal);
  const stage = $('abStage'),
    panes = Array.from(modal.querySelectorAll('.abRaster'));
  const left = $('branchA'),
    right = $('branchB'),
    waiter = $('abWait');
  const canvasA = $('abImageA'),
    canvasB = $('abImageB');
  const choices = branchChoices(d, current, editor);
  const heat = document.createElement('canvas'),
    curtain = document.createElement('canvas');
  heat.id = 'abHeat';
  curtain.id = 'abCurtain';
  const separator = document.createElement('i');
  separator.id = 'abLine';
  const modeButtons = Array.from(modal.querySelectorAll('[data-ab]'));
  panes[0].prepend(heat, curtain, separator);
  const toolbar = Array.from(modal.querySelectorAll('#abModes button,#abZoom button,.abEnd button,#abTools input,#abTools select,#abSaveType,#abDivider'));
  const get = sel => {
    const choice = choices.find(a => a.key === sel.value);
    if (!choice.branch) choice.branch = captureBranch(d, current.ops.slice(0, choice.end));
    return choice.branch;
  };
  const pinned = () => editor ? editor.baseline : d.reference;
  function menuOptions(a, b) {
    for (const el of [left, right]) {
      el.replaceChildren(...choices.map(choice => new Option(choice.name, choice.key)));
    }
    left.value = a;
    right.value = b;
    $('abUnpin').hidden = !pinned();
  }
  menuOptions(pinned() ? 'saved' : editor ? 'entry' : 'original', 'active');
  let shown = null,
    mode = 'pair',
    zoom = 1,
    x = .5,
    y = .5,
    u = .5,
    v = .5,
    serial = 0,
    pending = false,
    active = false,
    heatFrame,
    heatPixels;
  const live = () => modal.open && modal.isConnected;
  const read = () => ({
    key: $('abChannel').value,
    cut: Number($('abThreshold').value),
    gain: Number($('abGain').value)
  });
  const observer = new ResizeObserver(layout);
  observer.observe(stage);
  function close() {
    serial++;
    cancelAnimationFrame(heatFrame);
    heatPixels = null;
    observer.disconnect();
    modal.close();
    modal.remove();
    for (const c of [canvasA, canvasB, heat, curtain]) c.width = c.height = 1;
    shown = null;
  }
  $('abClose').onclick = close;
  modal.oncancel = e => {
    e.preventDefault();
    close();
  };
  function pin(branch) {
    if (editor) editor.pin(branch);else {
      d.reference = branch;
      controls();
    }
  }
  $('abPin').onclick = () => {
    const branch = get(right);
    pin(branch);
    close();
    toast(editor ? '已固定流程基准，继续编辑后再对比。' : '已固定为 A。调整参数后，再点 A/B 比较。');
  };
  $('abUnpin').onclick = () => {
    pin(null);
    close();
    toast('已取消固定，图片保持不变。');
  };
  function adopt(sel) {
    const branch = get(sel);
    close();
    if (editor) {
      editor.adopt(branch);
      return;
    }
    if (applyBranch(d, branch)) {
      showSelectedBranch();
      toast('已采用该方案，可撤销。');
    }
  }
  $('abUseA').onclick = () => adopt(left);
  $('abUseB').onclick = () => adopt(right);
  $('abSwap').onclick = () => {
    const a = left.value;
    left.value = right.value;
    right.value = a;
    schedule();
  };
  left.onchange = right.onchange = schedule;
  function schedule() {
    serial++;
    pending = true;
    shown = null;
    cancelAnimationFrame(heatFrame);
    heatPixels = null;
    // Drop superseded bitmaps before replaying the next pair.
    for (const c of [canvasA, canvasB, heat, curtain]) c.width = c.height = 1;
    toolbar.forEach(b => b.disabled = true);
    stage.setAttribute('aria-busy', 'true');
    waiter.hidden = false;
    waiter.textContent = '正在计算两套方案…';
    $('abNote').textContent = '';
    $('abStats').replaceChildren();
    $('abRead').hidden = true;
    $('abTools').hidden = true;
    $('abWipe').hidden = true;
    const a = get(left),
      b = get(right);
    $('abSteps').innerHTML = `<div><b>方案 A</b><ol>${compareSteps(a, b)}</ol></div><div><b>方案 B</b><ol>${compareSteps(b, a)}</ol></div>`;
    $('branchASize').textContent = a.width + ' × ' + a.height;
    $('branchBSize').textContent = b.width + ' × ' + b.height;
    load();
  }
  async function load() {
    if (active || !live()) return;
    active = true;
    while (pending && live()) {
      pending = false;
      const version = serial;
      try {
        const pair = await job({
          kind: 'compare',
          uid: d.uid,
          file: d.file,
          ops: get(left).ops,
          second: get(right).ops
        });
        if (!live() || serial !== version) continue;
        shown = pair;
        paint(canvasA, pair.a.image);
        paint(canvasB, pair.b.image);
        const exact = pair.policy === 'exact';
        waiter.hidden = true;
        $('abTools').hidden = !exact;
        $('abRead').hidden = false;
        toolbar.forEach(b => b.disabled = false);
        for (const opt of $('abSaveType').options) if (['csv', 'heat'].includes(opt.value)) opt.disabled = !exact;
        if ($('abSaveType').selectedOptions[0].disabled) $('abSaveType').value = 'A';
        modeButtons[1].disabled = pair.policy === 'size';
        modeButtons[2].disabled = !exact;
        if (pair.policy === 'size' || !exact && mode === 'heat') mode = 'pair';
        $('abNote').textContent = pair.policy === 'size' ? '两图尺寸不同，按相对位置联动。未做拉伸或逐像素计算。' : pair.policy === 'large' ? '单图超过 4,194,304 像素。可对照缩略图并导出原尺寸，请先缩小两套结果再计算误差。' : editor ? '采用方案只更新流程草稿。关闭流程后，临时基准随之清除。' : '固定后可继续调参。采用方案将替换本图的处理步骤，可撤销。';
        stage.setAttribute('aria-busy', 'false');
        display();
      } catch (e) {
        if (!live() || serial !== version) continue;
        stage.setAttribute('aria-busy', 'false');
        waiter.hidden = false;
        waiter.textContent = '预览失败 · ' + e.message;
        shown = null;
      }
    }
    active = false;
  }
  function display() {
    if (!shown) return;
    stage.dataset.mode = mode;
    modeButtons.forEach(b => b.setAttribute('aria-pressed', mode === b.dataset.ab));
    $('abWipe').hidden = mode !== 'wipe';
    $('abScale').hidden = mode !== 'heat';
    $('abWindowB').hidden = mode !== 'pair';
    canvasA.hidden = mode !== 'pair';
    curtain.hidden = mode !== 'wipe';
    heat.hidden = mode !== 'heat';
    separator.hidden = mode !== 'wipe';
    $('abWindowA').querySelector('b').textContent = mode === 'heat' ? 'Δ 差异' : mode === 'pair' ? 'A' : 'A  |  B';
    layout();
    metrics();
    samplePoint();
  }
  modeButtons.forEach(b => b.onclick = () => {
    mode = b.dataset.ab;
    display();
  });
  function layout() {
    if (!shown || !live()) return;
    const centerWindow = (z, scale) => scale <= 1 ? .5 : clamp(z, .5 / scale, 1 - .5 / scale);
    for (const [i, pane] of panes.entries()) {
      const host = pane.parentElement;
      if (host.hidden) continue;
      const {
        width,
        height
      } = i ? shown.b : shown.a;
      const factor = zoom * Math.min(host.clientWidth / width, host.clientHeight / height);
      const w = width * factor,
        h = height * factor;
      const cx = centerWindow(x, w / host.clientWidth),
        cy = centerWindow(y, h / host.clientHeight);
      Object.assign(pane.style, {
        width: w + 'px',
        height: h + 'px',
        left: host.clientWidth / 2 - cx * w + 'px',
        top: host.clientHeight / 2 - cy * h + 'px'
      });
      pane.classList.toggle('pixelated', factor > 2);
    }
    $('abMinus').disabled = zoom === 1;
    $('abPlus').disabled = zoom >= 16;
    $('abFit').textContent = zoom === 1 ? '适应' : zoom + '×';
    if (mode === 'wipe') drawWipe();
  }
  function drawWipe() {
    if (!shown) return;
    const ratio = +$('abDivider').value / 100;
    if (curtain.width !== canvasA.width || curtain.height !== canvasA.height) {
      curtain.width = canvasA.width;
      curtain.height = canvasA.height;
    }
    const g = ctx(curtain),
      width = curtain.width,
      h = curtain.height,
      cut = Math.round(width * ratio);
    g.clearRect(0, 0, width, h);
    if (cut) g.drawImage(canvasA, 0, 0, cut, h, 0, 0, cut, h);
    if (width > cut) g.drawImage(canvasB, cut, 0, width - cut, h, cut, 0, width - cut, h);
    separator.style.left = ratio * 100 + '%';
  }
  $('abDivider').oninput = drawWipe;
  $('abFit').onclick = () => {
    zoom = 1;
    x = y = .5;
    layout();
  };
  $('abPlus').onclick = () => {
    zoom = Math.min(16, zoom * 2);
    x = u;
    y = v;
    layout();
  };
  $('abMinus').onclick = () => {
    zoom = Math.max(1, zoom / 2);
    layout();
  };
  function samplePoint() {
    if (!shown) return;
    const values = [shown.a, shown.b].map(({
      image,
      large
    }, i) => {
      const X = clamp(Math.floor(u * image.width), 0, image.width - 1),
        Y = clamp(Math.floor(v * image.height), 0, image.height - 1);
      const k = 4 * (X + Y * image.width),
        rgba = Array.from(image.data.slice(k, k + 4));
      const cross = panes[i].querySelector('.abCross');
      cross.style.left = 100 * (X + .5) / image.width + '%';
      cross.style.top = 100 * (Y + .5) / image.height + '%';
      const key = i ? 'B' : 'A';
      $('abRead' + key).textContent = `${key} ${large ? '缩略图 ' : ''}(${X}, ${Y})　${rgba.join(' ')}`;
      return rgba;
    });
    $('abDelta').textContent = shown.metrics ? '|Δ|　' + values[0].map((n, i) => Math.abs(n - values[1][i])).join(' ') : '';
  }
  for (const pane of panes) {
    let drag = null;
    pane.onpointerdown = e => {
      if (!shown || drag) return;
      pane.setPointerCapture(e.pointerId);
      drag = {
        id: e.pointerId,
        X: e.clientX,
        Y: e.clientY,
        x,
        y,
        moved: false
      };
    };
    pane.onpointermove = e => {
      if (!shown || drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.X,
        dy = e.clientY - drag.Y;
      if (Math.hypot(dx, dy) < 4 && !drag.moved) return;
      drag.moved = true;
      if (mode === 'wipe' && zoom === 1) {
        const box = pane.getBoundingClientRect();
        $('abDivider').value = clamp(Math.round(100 * (e.clientX - box.left) / box.width), 0, 100);
        drawWipe();
      } else if (zoom > 1) {
        x = clamp(drag.x - dx / pane.offsetWidth, 0, 1);
        y = clamp(drag.y - dy / pane.offsetHeight, 0, 1);
        layout();
      }
    };
    pane.onpointerup = e => {
      if (!drag?.moved && shown) {
        const box = pane.getBoundingClientRect();
        u = clamp((e.clientX - box.left) / box.width, 0, 1);
        v = clamp((e.clientY - box.top) / box.height, 0, 1);
        samplePoint();
      }
      drag = null;
    };
    pane.onlostpointercapture = () => drag = null;
    pane.onkeydown = e => {
      const offset = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1]
      }[e.key];
      if (!offset || !shown) return;
      e.preventDefault();
      const {
        width,
        height
      } = (pane === panes[0] ? shown.a : shown.b).image;
      u = (clamp(Math.min(width - 1, Math.floor(u * width)) + offset[0], 0, width - 1) + .5) / width;
      v = (clamp(Math.min(height - 1, Math.floor(v * height)) + offset[1], 0, height - 1) + .5) / height;
      if (zoom > 1) {
        x = u;
        y = v;
        layout();
      }
      samplePoint();
    };
  }
  function drawHeat() {
    if (!shown?.metrics) return;
    const {
      key,
      cut,
      gain
    } = read();
    const {
      a,
      b
    } = shown;
    if (heat.width !== a.width || heat.height !== a.height) {
      heat.width = a.width;
      heat.height = a.height;
    }
    const g = ctx(heat);
    if (!heatPixels) heatPixels = g.createImageData(a.width, a.height);
    comparison.heat(a.image.data, b.image.data, key, cut, gain, heatPixels.data);
    g.putImageData(heatPixels, 0, 0);
  }
  function metrics() {
    const container = $('abStats');
    if (!shown?.metrics) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    const {
        key,
        cut
      } = read(),
      m = comparison.stats(shown.metrics, key, cut);
    $('abThresholdText').textContent = cut;
    const db = m.psnr === Infinity ? '∞' : m.psnr.toFixed(2) + ' dB';
    const parts = [['变化像素', m.changed.toLocaleString() + ' · ' + geoFmt(m.percent, 3) + '%'], ['平均绝对差', geoFmt(m.mae, 4)], ['均方根误差', geoFmt(m.rmse, 4)], ['最大差', m.peak], ['PSNR', db]];
    container.innerHTML = parts.map(([label, value]) => `<div><small>${label}</small><strong>${value}</strong></div>`).join('');
    if (mode === 'heat') {
      cancelAnimationFrame(heatFrame);
      heatFrame = requestAnimationFrame(drawHeat);
    }
  }
  $('abThreshold').oninput = $('abChannel').onchange = $('abGain').onchange = metrics;
  let saving = false;
  $('abSave').onclick = async () => {
    if (!shown || saving) return;
    const version = serial,
      type = $('abSaveType').value;
    saving = true;
    $('abSave').disabled = true;
    try {
      let file;
      if (type === 'csv') {
        const {
            key,
            cut
          } = read(),
          m = comparison.stats(shown.metrics, key, cut);
        const header = ['宽度', '高度', '通道', '阈值', '总像素', '变化像素', '变化率 (%)', '最大差', 'MAE', 'MSE', 'RMSE', 'PSNR (dB)'];
        const values = [shown.a.width, shown.a.height, key.toUpperCase(), cut, m.pixels, m.changed, m.percent, m.peak, m.mae, m.mse, m.rmse, m.psnr];
        file = new Blob(['\uFEFF', header.join(','), '\r\n', values.join(',')], {
          type: 'text/csv;charset=utf-8'
        });
      } else if (type === 'heat') {
        drawHeat();
        file = await encode(heat);
      } else {
        const branch = get(type === 'A' ? left : right);
        file = (await job({
          kind: 'export',
          uid: d.uid,
          file: d.file,
          ops: branch.ops,
          type: 'image/png',
          quality: 1
        })).file;
      }
      if (!live() || serial !== version) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = 'PixelLab-' + {
        heat: 'difference.png',
        csv: 'metrics.csv',
        A: 'A.png',
        B: 'B.png'
      }[type];
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      $('abNote').textContent = '已生成 ' + a.download + '，编辑步骤保持不变。';
    } catch (e) {
      if (live() && serial === version) $('abNote').textContent = e.message;
    } finally {
      saving = false;
      if (live() && shown) $('abSave').disabled = false;
    }
  };
  modal.showModal();
  schedule();
}
