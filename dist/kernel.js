"use strict";

// Reused by the workbench and the flow inspector. Edits always replace the
// coefficient array so that previous snapshots remain valid.
function kernelEditor(root, p, onEdit, standalone = true) {
  const prefix = standalone ? 'k' : 'nodeK';
  const at = id => root.querySelector('#' + prefix + id);
  const field = (title, id, values, v) => `<label class="kRow"><span>${title}</span>${menu(prefix + id, values, v, title)}</label>`;
  const number = (title, key, max) => `<label>${title}<input aria-label="${title}" type="number" step="any" min="-${max}" max="${max}" id="${prefix + key}" value="${p[key]}"></label>`;
  function render() {
    const n = Math.sqrt(p.weights.length);
    root.innerHTML = `<div class="kForm">
      <div class="kTop"><b>卷积核</b><div class="tabs" aria-label="核尺寸">
        ${[3, 5].map(v => `<button type="button" data-n="${v}" class="${v === n ? 'on' : ''}" aria-pressed="${v === n}">${v} × ${v}</button>`).join('')}
      </div></div>
      ${field('预设', 'Preset', {
      custom: '自定义',
      ...Object.fromEntries(Object.entries(kernelPresets).map(([k, v]) => [k, v[0]]))
    }, 'custom')}
      <div class="kMatrix" style="--n:${n}">${p.weights.map((v, i) => `<input class="kCell" aria-label="核第${1 + Math.floor(i / n)}行第${i % n + 1}列" title="权重 · 第 ${1 + Math.floor(i / n)} 行，第 ${i % n + 1} 列" data-index="${i}" type="number" step="any" min="-99" max="99" value="${v}">`).join('')}</div>
      <div class="kTools"><span id="${prefix}Total"></span><button id="${prefix}Normalize" title="将权重和用作除数">归一化</button><button id="${prefix}Flip">旋转 180°</button><button id="${prefix}Clear">清零</button></div>
      <div class="kNumbers">${number('除数', 'divisor', 9999)}${number('偏置', 'bias', 255)}</div>
      <small class="kInvalid" role="alert" id="${prefix}Error"></small>
      ${field('运算', 'orientation', {
      conv: '卷积 · 翻转核',
      corr: '互相关 · 不翻转'
    }, p.orientation)}
      ${field('边界', 'border', {
      extend: '复制最近像素',
      reflect: '镜像 · 不重复端点',
      zero: '填充 0'
    }, p.border)}
      ${field('通道', 'channel', {
      rgb: 'RGB 分通道',
      gray: '灰度'
    }, p.channel)}
      ${standalone ? '<button id="kTeach" class="btn">' + icon('cap') + (learning ? '收起演算' : '查看滑窗演算') + '</button>' : ''}
    </div>`;
    function sync() {
      const sum = p.weights.reduce((a, b) => a + b, 0);
      at('Total').textContent = 'Σ ' + kNumber(sum);
      at('Normalize').disabled = Math.abs(sum) < .001;
      at('Normalize').title = at('Normalize').disabled ? '权重和过小，无法作为除数' : '将权重和用作除数';
      at('Preset').value = Object.keys(kernelPresets).find(key => {
        const [, values, d, b] = kernelPresets[key];
        return d === p.divisor && b === p.bias && values.join() === p.weights.join();
      }) || 'custom';
      root.querySelectorAll('.kCell').forEach((el, i) => {
        const v = p.weights[i],
          middle = i === Math.floor(p.weights.length / 2);
        el.dataset.tone = v < 0 ? 'neg' : v > 0 ? 'pos' : 'zero';
        el.classList.toggle('center', middle);
      });
    }
    function update(changes) {
      Object.assign(p, changes);
      render();
      onEdit();
    }
    root.querySelectorAll('[data-n]').forEach(el => el.onclick = () => {
      const m = Number(el.dataset.n);
      if (n === m) return;
      const pad = (n - m) / 2;
      update({
        weights: Array.from({
          length: m * m
        }, (_, i) => {
          const x = i % m + pad,
            y = Math.floor(i / m) + pad;
          return x < 0 || y < 0 || x >= n || y >= n ? 0 : p.weights[n * y + x];
        })
      });
    });
    at('Preset').onchange = e => {
      if (e.target.value === 'custom') return root.querySelector('.kCell').focus();
      const {
        weights,
        bias,
        divisor
      } = presetKernel(e.target.value);
      update({
        weights,
        bias,
        divisor
      });
    };
    at('Normalize').onclick = () => update({
      divisor: p.weights.reduce((a, b) => a + b, 0)
    });
    at('Flip').onclick = () => update({
      weights: [...p.weights].reverse()
    });
    at('Clear').onclick = () => update({
      weights: p.weights.map(() => 0),
      divisor: 1,
      bias: 0
    });
    for (const key of ['orientation', 'border', 'channel']) at(key).onchange = e => {
      p[key] = e.target.value;
      onEdit();
    };
    for (const el of root.querySelectorAll('input')) {
      el.onfocus = () => el.select();
      el.onkeydown = e => {
        if (e.key === 'Enter') el.blur();
      };
      el.onchange = () => {
        const value = el.valueAsNumber,
          i = Number(el.dataset.index),
          key = el.id.slice(prefix.length);
        const cell = Number.isInteger(i);
        if (!el.validity.valid || !Number.isFinite(value) || key === 'divisor' && Math.abs(value) < .001) {
          at('Error').textContent = (key === 'divisor' ? '除数的绝对值应在 0.001 到 9999 之间。' : '请输入 ' + el.min + ' 到 ' + el.max + ' 之间的数。') + '已保留原值。';
          el.value = cell ? p.weights[i] : p[key];
          return;
        }
        at('Error').textContent = '';
        if (cell) {
          const next = [...p.weights];
          next[i] = value;
          p.weights = next;
        } else p[key] = value;
        sync();
        onEdit();
      };
    }
    if (standalone) at('Teach').onclick = () => {
      if (!doc.preview) {
        doc.preview = true;
        refresh();
      }
      setLearn(!learning);
      if (mobile()) $('middle').scrollIntoView({
        block: 'start'
      });
    };
    sync();
  }
  render();
}

function kNumber(v) {
  return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6)));
}
let kernelTimer = null;
function pauseKernel(hide = false) {
  clearInterval(kernelTimer);
  kernelTimer = null;
  if ($('kPlay')) $('kPlay').textContent = '播放';
  if (hide) $('convLab').hidden = true;
}

function kernelLesson(p, sampleData) {
  const patch = sampleData.patch,
    lab = $('convLab'),
    {
      cols,
      rows,
      left,
      top
    } = patch;
  let position = patch.position,
    term = 0,
    channel = 0,
    action = 'scan';
  const gray = p.channel === 'gray',
    n = Math.sqrt(p.weights.length),
    radius = n >> 1;
  const boardWidth = cols + n - 1,
    boardHeight = rows + n - 1;
  $('lesson').innerHTML = '<h3>' + icon('cap') + '卷积实验</h3><p>点击图像定位，在滑窗中逐点查看输出。' + (p.orientation === 'conv' ? '卷积先将核旋转 180°，下方展示翻转后的权重。' : '互相关直接使用面板中的权重。') + '除以除数后再加偏置，写入 0 到 255 的整数。</p>';
  lab.hidden = false;
  lab.innerHTML = `<div class="kHead"><strong>滑窗演算</strong>
    <span id="kAt"></span>
    <div class="tabs"><button id="kScan" class="on">移窗</button><button id="kDot">逐格乘加</button></div>
    ${menu('kRead', gray ? {
    0: '灰度'
  } : {
    0: '红 R',
    1: '绿 G',
    2: '蓝 B'
  }, '0', '演算通道')}
    </div>
    <div class="kBody"><div><div class="kCaption">输入邻域 · 点击移窗</div>
    <div class="kPatch" style="--ac:${boardWidth};--ar:${boardHeight}" id="kPatch"></div></div>
    <div><div class="kCaption">实际权重</div>
    <div class="kWeights" id="kWeights" style="--ac:${n}"></div></div>
    <div class="kReadout"><div id="kOps" aria-live="off"></div><div id="kFinal"></div>
    <div class="kTransport"><button id="kPrev" aria-label="上一步演算">‹</button><button id="kPlay">播放</button>
    <button id="kNext" aria-label="下一步演算">›</button><button id="kHome">重播</button></div></div></div>`;
  const total = () => action === 'scan' ? cols * rows : n * n;
  function render() {
    const {
      trace,
      plan,
      out
    } = kernelTrace(patch, p, position);
    const x = position % cols,
      y = Math.floor(position / cols);
    const pixelX = left + x,
      pixelY = top + y;
    pt = [(pixelX + .5) / sampleData.dst.w, (pixelY + .5) / sampleData.dst.h];
    $('point').style.left = pt[0] * 100 + '%';
    $('point').style.top = pt[1] * 100 + '%';
    $('kAt').textContent = '(' + pixelX + ', ' + pixelY + ')';
    for (const [id, value] of [['kScan', 'scan'], ['kDot', 'dot']]) {
      $(id).classList.toggle('on', action === value);
      $(id).setAttribute('aria-pressed', action === value);
    }
    let cells = '';
    for (let j = 0; j < boardHeight; j++) for (let i = 0; i < boardWidth; i++) {
      const inBox = i >= x && i < x + n && j >= y && j < y + n;
      const hot = action === 'dot' && inBox && (j - y) * n + i - x === term;
      const source = 4 * (j * boardWidth + i),
        value = gray ? Y(patch.pixels, source) : patch.pixels[source + channel];
      const inside = i >= radius && i < cols + radius && j >= radius && j < rows + radius;
      const pos = (j - radius) * cols + i - radius;
      cells += `<button class="${hot ? 'hot' : inBox ? 'inBox' : ''}" style="--shade:${value}" ${inside ? 'data-pos="' + pos + '"' : 'disabled'} title="${value}">${value}</button>`;
    }
    $('kPatch').innerHTML = cells;
    $('kWeights').innerHTML = plan.coeff.map((v, i) => `<button data-term="${i}" title="${v}" class="${action === 'dot' && term === i ? 'hot' : ''}">${kNumber(v)}</button>`).join('');
    const sum = trace.at(-1).sum[channel],
      row = trace[term],
      k = plan.coeff[term],
      input = row.rgb[channel];
    const index = action === 'scan' ? position : term;
    $('kOps').innerHTML = action === 'dot' ? `<b>乘加 ${term + 1} / ${n * n}</b> · ${input} × (${kNumber(k)}) = ${kNumber(input * k)}<br>累计 ${kNumber(row.sum[channel])}` : `<b>窗口 ${position + 1} / ${cols * rows}</b><br>加权和 ${kNumber(sum)}`;
    const actual = patch.target[position * 4 + channel],
      pred = out[channel];
    $('kFinal').innerHTML = `<span>${kNumber(sum)} ÷ ${kNumber(p.divisor)} ${p.bias < 0 ? '−' : '+'} ${kNumber(Math.abs(p.bias))}</span>
      <b>最终值 ${pred}${actual !== pred ? ' · 透明合成后 ' + actual : ''}</b>`;
    $('kPrev').disabled = index <= 0;
    $('kNext').disabled = index >= total() - 1;
    $('kPlay').disabled = total() === 1;
    $('kPlay').textContent = kernelTimer ? '暂停' : '播放';
  }
  function step(by) {
    if (action === 'scan') position = clamp(position + by, 0, total() - 1);else term = clamp(term + by, 0, total() - 1);
    if ((action === 'scan' ? position : term) === total() - 1) pauseKernel();
    render();
  }
  function start(reset) {
    pauseKernel();
    if (reset || (action === 'scan' ? position : term) === total() - 1) {
      if (action === 'scan') position = 0;else term = 0;
    }
    if (total() > 1) kernelTimer = setInterval(() => step(1), action === 'scan' ? 440 : 610);
    render();
  }
  $('kPatch').onclick = e => {
    const b = e.target.closest('[data-pos]');
    if (!b) return;
    pauseKernel();
    position = Number(b.dataset.pos);
    term = 0;
    render();
  };
  $('kWeights').onclick = e => {
    const b = e.target.closest('[data-term]');
    if (!b) return;
    pauseKernel();
    action = 'dot';
    term = Number(b.dataset.term);
    render();
  };
  $('kRead').onchange = e => {
    pauseKernel();
    channel = +e.target.value;
    render();
  };
  $('kPrev').onclick = () => {
    pauseKernel();
    step(-1);
  };
  $('kNext').onclick = () => {
    pauseKernel();
    step(1);
  };
  $('kPlay').onclick = () => kernelTimer ? pauseKernel() : start(false);
  $('kHome').onclick = () => start(true);
  $('kScan').onclick = () => {
    pauseKernel();
    action = 'scan';
    render();
  };
  $('kDot').onclick = () => {
    pauseKernel();
    action = 'dot';
    term = 0;
    render();
  };
  render();
}
