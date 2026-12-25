"use strict";

// View preferences never become part of a recipe. Inspecting a frequency
// does not apply it as a cutoff without an explicit user action.
const freqView = {
  uid: null,
  grid: '',
  channel: 0,
  layer: 'magnitude',
  cell: null,
  step: 0
};
function spectrumUpdating(d) {
  const root = $('spectrum');
  if (!d?.preview || d.op.id !== 'frequency' || d.uid !== freqView.uid) {
    root.hidden = true;
    root.replaceChildren();
    Object.assign(freqView, {
      uid: null,
      grid: '',
      cell: null,
      channel: 0,
      step: 0,
      layer: 'magnitude'
    });
  } else {
    root.inert = true;
    root.setAttribute('aria-busy', 'true');
  }
}

// A known test signal in its own document. The narrow horizontal lines vary
// vertically while the broad vertical bands vary horizontally.
function practiceStripes() {
  const image = canvas(128, 128),
    data = pixels(image);
  for (let y = 0, i = 0; y < 128; y++) for (let x = 0; x < 128; x++, i += 4) {
    const v = Math.round(128 + 60 * Math.cos(2 * Math.PI * x / 32) + 36 * Math.cos(2 * Math.PI * y / 4));
    data.data.set([v, v, v, 255], i);
  }
  ctx(image).putImageData(data, 0, 0);
  return image;
}

async function frequencyExample() {
  const button = $('freqExample'),
    origin = doc;
  if (!button || button.disabled || loading) return;
  button.disabled = true;
  try {
    const image = practiceStripes();
    const d = await newDoc(await encode(image), '频率条纹.png');
    if (doc !== origin || loading || $('modal').open || button !== $('freqExample')) {
      URL.revokeObjectURL(d.thumb);
      return;
    }
    d.op = {
      ...makeOp('frequency'),
      method: 'ideal',
      cutoff: 20
    };
    docs.push(d);
    mode = 'result';
    choose(d);
    if (!learning) setLearn(true);
    if (mobile()) $('middle').scrollIntoView({
      block: 'start'
    });
    toast('粗竖纹每 32 像素重复，细横纹每 4 像素重复。试试切换高通。');
  } catch (e) {
    toast('实验图生成失败。' + e.message);
  } finally {
    button.disabled = false;
  }
}

function freqNumber(value) {
  if (Math.abs(value) < 1e-10) return '0';
  if (Math.abs(value) >= 1e6 || Math.abs(value) < .001) return value.toExponential(4);
  return String(Number(value.toFixed(Math.abs(value) < 1 ? 6 : 4)));
}

function freqBin(spec, cell, p) {
  const i = spec.index[cell];
  const u = frequency.signed(i % spec.w, spec.w);
  const v = frequency.signed(Math.floor(i / spec.w), spec.h);
  const r2 = (u / spec.w) ** 2 + (v / spec.h) ** 2;
  const re = spec.re[cell],
    im = spec.im[cell],
    magnitude = Math.hypot(re, im);
  return {
    u,
    v,
    re,
    im,
    magnitude,
    phase: Math.atan2(im, re),
    radius: Math.sqrt(r2),
    gain: frequency.response(p, r2)
  };
}

// Log amplitude uses a common reference on both sides of the transfer map.
// Phase is undefined at zero amplitude. Suppress round-off there.
function paintSpectra(spec, p, phase) {
  const {
    cols,
    rows
  } = spec;
  const panes = ['freqIn', 'freqMask', 'freqOut'].map(id => {
    const c = $(id);
    c.width = cols;
    c.height = rows;
    return {
      c,
      img: ctx(c).createImageData(cols, rows)
    };
  });
  const bins = Array.from(spec.index, (_, i) => freqBin(spec, i, p));
  let max = 1,
    largestGain = 1;
  for (const b of bins) {
    max = Math.max(max, b.magnitude, b.magnitude * b.gain);
    largestGain = Math.max(largestGain, b.gain);
  }
  const reference = Math.log1p(max);
  const palette = [[6, 14, 36], [15, 44, 100], [28, 94, 201], [29, 181, 213], [132, 238, 224], [255, 252, 207]];
  function heat(d, i, t) {
    const v = clamp(t, 0, 1) * 5,
      k = Math.min(4, Math.floor(v)),
      f = v - k;
    for (let c = 0; c < 3; c++) d[i + c] = palette[k][c] * (1 - f) + palette[k + 1][c] * f;
    d[i + 3] = 255;
  }
  function color(d, i, a, angle) {
    if (!phase || a < max * 1e-12) {
      heat(d, i, phase ? 0 : Math.log1p(a) / reference);
      return;
    }
    for (let k = 0; k < 3; k++) d[i + k] = 134 + 111 * Math.cos(angle - 2 * Math.PI * k / 3);
    d[i + 3] = 255;
  }
  for (let j = 0, i = 0; j < bins.length; j++, i += 4) {
    const b = bins[j];
    color(panes[0].img.data, i, b.magnitude, b.phase);
    heat(panes[1].img.data, i, b.gain / largestGain);
    color(panes[2].img.data, i, b.magnitude * b.gain, b.phase);
  }
  for (const {
    c,
    img
  } of panes) ctx(c).putImageData(img, 0, 0);
  return {
    bins,
    max
  };
}

function spectrumPanel(res, showLesson) {
  const root = $('spectrum'),
    p = res.op,
    {
      spectra,
      left,
      top
    } = res.info;
  if (!spectra?.length) return;
  if (spectra.length === 1) freqView.channel = 0;
  const spec = spectra[freqView.channel],
    {
      w,
      h,
      cols,
      rows
    } = spec;
  const dc = (rows >> 1) * cols + (cols >> 1),
    grid = w + 'x' + h;
  if (freqView.uid !== doc.uid || freqView.grid !== grid || freqView.cell === null) freqView.cell = dc;
  freqView.uid = doc.uid;
  freqView.grid = grid;
  root.hidden = false;
  root.inert = false;
  root.setAttribute('aria-busy', 'false');
  const pane = (name, id) => `<div class="freqPane"><b>${name}</b>
    <div class="freqTarget"><canvas id="${id}" tabindex="0" aria-label="${name}，点击选频或使用方向键"></canvas><i></i></div></div>`;
  const enlarged = $('modal').contains(root);
  const channels = spectra.length === 1 ? {
    0: '灰度'
  } : {
    0: '红 R',
    1: '绿 G',
    2: '蓝 B'
  };
  root.innerHTML = `<div class="freqHead">
      <strong>频谱分析</strong><span id="freqDims">${w} × ${h}</span>
      <div class="tabs"><button id="freqMagnitude">幅度</button><button id="freqPhase">相位</button></div>
      ${menu('freqChannel', channels, String(freqView.channel), '查看频谱通道')}
      <button id="freqExpand" title="放大频谱" aria-label="放大频谱" class="icon" ${enlarged ? 'hidden' : ''}>${icon('expand')}</button>
    </div>
    <div class="freqBody">
      ${pane('输入频谱', 'freqIn')}${pane('滤波器 H', 'freqMask')}${pane('输出频谱', 'freqOut')}
      <div class="freqSummary">
        <div class="freqControls"><button id="freqDC">中心</button><button id="freqPeak">最强非零频</button><button id="freqCut">设为截止</button></div>
        <div id="freqRead" aria-live="polite"></div>
      </div>
    </div>
    <div class="freqFoot"><span id="freqLegend"></span><span id="freqEnergy"></span></div>`;
  $('freqExpand').onclick = expandSpectrum;
  $('freqPeak').disabled = spec.peak < 0;
  $('freqChannel').disabled = spectra.length === 1;
  $('freqChannel').onchange = e => {
    freqView.channel = Number(e.target.value);
    spectrumPanel(res, showLesson);
    $('freqChannel').focus({
      preventScroll: true
    });
  };
  const ratio = spec.energy > 0 ? 100 * spec.filtered / spec.energy : NaN;
  $('freqEnergy').textContent = p.mode === 'reconstruct' ? '最大误差 ' + spec.maxError.toExponential(2) : '频谱能量比 ' + (Number.isFinite(ratio) ? freqNumber(ratio) + '%' : '—');
  $('freqEnergy').title = '全部网格点的输出能量 ÷ 输入能量。统计在偏置、裁剪与量化前完成。';
  let rendered;
  function redraw() {
    const phase = freqView.layer === 'phase';
    for (const [id, on] of [['freqMagnitude', !phase], ['freqPhase', phase]]) {
      $(id).classList.toggle('on', on);
      $(id).setAttribute('aria-pressed', on);
    }
    $('freqLegend').textContent = phase ? '相位用色相表示，近零幅值显示为暗色' : '对数幅度 · 亮处更强 · 点击或用方向键选频';
    if (cols < w || rows < h) $('freqLegend').textContent += ' · 分区取输入峰值';
    rendered = paintSpectra(spec, p, phase);
    read();
  }
  // The ideal low-pass includes its boundary. Round upward for this
  // discrete percentage control to avoid losing the selected low-pass bin.
  function nearestCutoff(radius) {
    const percent = radius * 200;
    return clamp(p.method === 'ideal' ? Math.ceil(percent - 1e-12) : Math.round(percent), 1, 100);
  }
  function select(cell) {
    freqView.cell = cell;
    read();
  }
  function read() {
    const index = freqView.cell,
      x = index % cols,
      y = Math.floor(index / cols);
    const bin = rendered.bins[index];
    const {
      u,
      v,
      radius,
      gain,
      magnitude,
      phase
    } = bin;
    for (const marker of $$('#spectrum .freqTarget i')) {
      marker.style.left = (x + .5) * 100 / cols + '%';
      marker.style.top = (y + .5) * 100 / rows + '%';
    }
    const angle = magnitude < rendered.max * 1e-12 ? '未定义' : freqNumber(phase * 180 / Math.PI) + '°';
    const freq = freqNumber(radius);
    $('freqRead').innerHTML = `<div><b>${index === dc ? '直流分量' : '频点 (' + u + ', ' + v + ')'}</b><span>${freq} 周期/像素</span></div>
      <div><span>相位 ${angle}</span><b>H = ${freqNumber(gain)}</b></div>
      <div><span>幅值</span><b id="freqValue">${freqNumber(magnitude)} → ${freqNumber(magnitude * gain)}</b></div>`;
    const cutoff = nearestCutoff(radius);
    if ($('modal').contains(root)) drawFrequencyWaves(spec, bin, rendered.max, left, top);
    $('freqCut').disabled = p.mode === 'reconstruct' || radius === 0 || radius > .5;
    $('freqCut').title = $('freqCut').disabled ? '请选择半径大于零且不超过 0.5 的频点，并启用滤波' : '将截止频率设为 ' + Math.max(1, cutoff) + '%';
    if (showLesson) frequencyLesson(p, res.sample, spec, bin, left, top);
  }
  $('freqDC').onclick = () => select(dc);
  $('freqPeak').onclick = () => select(spec.peak);
  $('freqMagnitude').onclick = () => {
    freqView.layer = 'magnitude';
    redraw();
  };
  $('freqPhase').onclick = () => {
    freqView.layer = 'phase';
    redraw();
  };
  $('freqCut').onclick = () => {
    if (updating || doc?.uid !== freqView.uid || !$('f-cutoff')) return;
    const el = $('f-cutoff');
    if ($('modal').contains(root)) $('close').click();
    el.value = nearestCutoff(rendered.bins[freqView.cell].radius);
    el.dispatchEvent(new Event('change', {
      bubbles: true
    }));
  };
  for (const c of $$('#spectrum canvas')) {
    c.onclick = e => {
      const r = c.getBoundingClientRect();
      const x = clamp(Math.floor((e.clientX - r.left) * cols / r.width), 0, cols - 1);
      const y = clamp(Math.floor((e.clientY - r.top) * rows / r.height), 0, rows - 1);
      select(y * cols + x);
    };
    c.onkeydown = e => {
      const key = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0]
      }[e.key];
      if (!key) return;
      e.preventDefault();
      const x = clamp(freqView.cell % cols + key[0], 0, cols - 1);
      const y = clamp(Math.floor(freqView.cell / cols) + key[1], 0, rows - 1);
      select(y * cols + x);
    };
  }
  redraw();
}

function frequencyLesson(p, sample, spec, bin, left, top) {
  const {
      u,
      v,
      re,
      im,
      magnitude,
      gain,
      radius
    } = bin,
    {
      w,
      h
    } = spec;
  const {
      src,
      dst
    } = sample,
    fmt = freqNumber;
  const x = dst.x + left,
    y = dst.y + top;
  const term = gain * (re * Math.cos(2 * Math.PI * (u * x / w + v * y / h)) - im * Math.sin(2 * Math.PI * (u * x / w + v * y / h))) / (w * h);
  const inPixel = p.channel === 'gray' ? src.grid[4] : src.rgb[freqView.channel];
  const outPixel = dst.rgb[freqView.channel];
  const cutoff = p.cutoff / 200;
  const low = {
    ideal: 'D ≤ D₀ 时 L = 1，否则为 0',
    gauss: 'L = exp(−D² / (2D₀²))',
    butter: 'L = 1 / (1 + (D / D₀)²ⁿ)，n = ' + p.order
  }[p.method];
  const factor = {
    low: 'H = L',
    high: 'H = ' + fmt(p.gain / 100) + ' × (1 − L)',
    boost: 'H = 1 + ' + fmt(p.gain / 100) + ' × (1 − L)',
    reconstruct: 'H = 1'
  }[p.mode];
  const interpretation = p.mode === 'reconstruct' ? '所有分量原样通过。可对照左侧的最大误差。' : p.mode === 'high' ? p.display === 'bias' ? '结果加 128，中灰代表零响应。' : '输出取绝对值，正负变化都显示为亮线。' : p.mode === 'boost' ? '保留原图，并加上增益调整后的高频细节。' : '中心附近为低频，保留它们可减弱细碎纹理。';
  const lessons = [`<p>把图像分解为不同方向和周期的波。中心是直流，除以网格点数就是均值。点击频谱选点。</p>
    <div class="freqMath">F(${u}, ${v}) = ${fmt(re)} ${im < 0 ? '−' : '+'} ${fmt(Math.abs(im))}i<br>|F| = ${fmt(magnitude)}${radius === 0 ? '<br>网格均值 ' + fmt(re / (w * h)) : '<br>波长约 ' + fmt(1 / radius) + ' 像素'}</div>`, `<p>${interpretation}</p><div class="freqMath">${p.mode === 'reconstruct' ? '' : 'D = ' + fmt(radius) + '，D₀ = ' + fmt(cutoff) + '<br>' + low + '<br>'}${factor}<br>|G| = |F| × H = ${fmt(magnitude * gain)}</div>`, `<p>逆变换把每个频点的波叠加起来。点画布切换像素。下方只列出所选频点的一项实部贡献。</p>
    <div class="freqMath">θ = 2π(ux/W + vy/H)<br>Re(G eⁱᶿ) / WH = ${fmt(term)}<br>像素 (${dst.x}, ${dst.y})　${inPixel} → ${outPixel}</div>
    <p>${left || top ? '扩边坐标 (' + x + ', ' + y + ')，逆变换后裁回原图。' : ''}${interpretation}</p>`];
  const root = $('lesson');
  root.innerHTML = `<h3>${icon('cap')}傅里叶实验</h3><div class="tabs" id="freqSteps">
    ${['正变换', '滤波', '逆变换'].map((label, i) => `<button data-part="${i}" class="${freqView.step === i ? 'on' : ''}" aria-pressed="${freqView.step === i}">${label}</button>`).join('')}
    </div>${lessons[freqView.step]}`;
  for (const b of $$('#freqSteps button')) b.onclick = () => {
    freqView.step = Number(b.dataset.part);
    frequencyLesson(p, sample, spec, bin, left, top);
    $$('#freqSteps button')[freqView.step].focus({
      preventScroll: true
    });
  };
}

// A phase-correct real contribution of the selected complex coefficient.
// Both 128 x 96 patches share one contrast factor, including for high boost.
function drawFrequencyWaves(spec, bin, maximum, left, top) {
  const {
    u,
    v,
    magnitude,
    phase,
    gain
  } = bin;
  const present = magnitude >= maximum * 1e-12;
  const contrast = present ? 115 / Math.max(1, gain) : 0;
  for (const [id, factor] of [['waveBefore', 1], ['waveAfter', gain]]) {
    const c = $(id),
      g = ctx(c),
      data = g.createImageData(c.width, c.height);
    for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
      const angle = 2 * Math.PI * (u * (x + left) / spec.w + v * (y + top) / spec.h) + phase;
      const value = 128 + contrast * factor * Math.cos(angle);
      data.data[i] = data.data[i + 1] = data.data[i + 2] = value;
      data.data[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
  }
  const period = bin.radius === 0 ? '直流没有条纹' : '波长 ' + freqNumber(1 / bin.radius) + ' 像素';
  const effect = !present ? '这个频点的输入幅值接近零，两个色块都显示为中灰。' : gain === 0 ? '该频点被完全去除，右侧变成中灰。' : gain === 1 ? '该频点原样保留。' : '滤波后幅值是原来的 ' + freqNumber(gain) + ' 倍。';
  $('waveText').textContent = period + '。' + effect;
}

function expandSpectrum() {
  const root = $('spectrum'),
    m = $('modal');
  if (m.open || root.hidden || updating) return;
  dialog('放大频谱', `<div id="freqZoom"></div>
    <section class="waveCard"><div><h3>单个频点的空间分量</h3>
      <p id="waveText" role="status"></p>
      <small>从图像左上角取 128 × 96 个采样点，超出边界时周期延拓。两幅波形按同一比例增强对比度，中灰代表零。它们仅用于演示，不写入成图。</small>
    </div><div>输入分量<canvas id="waveBefore" width="128" height="96"></canvas></div>
    <div>输出分量<canvas id="waveAfter" width="128" height="96"></canvas></div></section>`);
  m.className = 'spectrumModal';
  $('freqZoom').append(root);
  function close() {
    if (!m.contains(root)) return;
    $('middle').insertBefore(root, $('convLab'));
    $('freqExpand').hidden = false;
    m.oncancel = null;
    m.close();
    m.replaceChildren();
    $('freqExpand').focus({
      preventScroll: true
    });
  }
  $('close').onclick = close;
  m.oncancel = e => {
    e.preventDefault();
    close();
  };
  spectrumPanel(result, learning);
  $('freqIn').focus({
    preventScroll: true
  });
}
