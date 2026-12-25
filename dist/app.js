"use strict";

const $ = id => document.getElementById(id),
  $$ = sel => Array.from(document.querySelectorAll(sel));
const mobile = () => matchMedia('(max-width:780px)').matches;
const esc = s => String(s).replace(/[&<>"']/g, l => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[l]);
const menu = (id, opts, v, label = id) => '<div class="select"><select id="' + id + '" aria-label="' + label + '">' + Object.entries(opts).map(([k, n]) => '<option value="' + k + '" ' + (k === String(v) ? 'selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' + icon('down') + '</div>';
let docs = [],
  doc = null,
  uid = 0,
  seq = 0,
  worker,
  queue = Promise.resolve(),
  jobs = new Map(),
  learning = false,
  loading = false;
let mode = 'split',
  divide = 48,
  mag = 1,
  fit = true,
  dx = 0,
  dy = 0,
  pt = [.68, .52],
  result = null,
  origId,
  hold = false,
  revision = 0;
let toastId,
  waiting,
  timer,
  updating = false,
  rendering = false,
  queued = false,
  pickId = 0,
  nextTool = null;
// The offline edition embeds the same engine and samples. The hosted
// edition uses relative paths, including when installed under a subpath.
const embeddedAssets = document.getElementById("embeddedAssets");
const offline = embeddedAssets ? JSON.parse(embeddedAssets.textContent) : null;
async function readExample(index) {
  const key = index === 0 ? "lake" : "demo" + (index - 1);
  if (offline) {
    const bytes = Uint8Array.from(atob(offline[key]), ch => ch.charCodeAt(0));
    return new Blob([bytes], {
      type: "image/jpeg"
    });
  }
  const response = await fetch("assets/" + key + ".jpg");
  if (!response.ok) return null;
  return response.blob();
}

function makeWorker() {
  if (!offline) return new Worker("./engine.js");
  const engine = document.getElementById("inline-engine").textContent;
  const url = URL.createObjectURL(new Blob([document.getElementById("inline-frequency").textContent, "\n", document.getElementById("inline-vision").textContent, "\n", document.getElementById("inline-graphics").textContent, "\n", document.getElementById("inline-compare").textContent, "\n", engine], {
    type: "text/javascript"
  }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
if (window.Worker && window.OffscreenCanvas && window.createImageBitmap && (offline || location.protocol !== 'file:')) {
  try {
    worker = makeWorker();
    worker.onmessage = ({
      data: {
        seq,
        val,
        error
      }
    }) => {
      const cb = jobs.get(seq);
      jobs.delete(seq);
      if (cb) error ? cb.reject(Error(error)) : cb.resolve(val);
    };
    worker.onerror = event => {
      event.preventDefault();
      worker?.terminate();
      worker = null;
      const retry = [...jobs.values()];
      jobs.clear();
      for (const {
        request,
        resolve,
        reject
      } of retry) job(request).then(resolve, reject);
    };
  } catch {}
}

function job(j) {
  if (j.kind === 'compare' || j.op?.id === 'blend' || j.ops?.some(p => p.id === 'blend')) j = attachLayers(j);
  if (!worker) {
    const work = queue.then(() => run(j));
    queue = work.catch(() => {});
    return work;
  }
  return new Promise((resolve, reject) => {
    jobs.set(++seq, {
      request: j,
      resolve,
      reject
    });
    try {
      worker.postMessage({
        seq,
        j
      });
    } catch (err) {
      jobs.delete(seq);
      reject(err);
    }
  });
}

function toast(msg) {
  clearTimeout(toastId);
  $('toast').textContent = msg;
  $('toast').hidden = false;
  toastId = setTimeout(() => $('toast').hidden = true, 3200);
}

function bytes(n) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}

function previewRequest(d, rev) {
  return {
    kind: 'preview',
    file: d.file,
    uid: d.uid,
    revision: rev,
    ops: steps(d),
    op: d.preview ? {
      ...d.op
    } : null,
    pt,
    original: origId !== d.uid
  };
}

async function newDoc(file, name, demo = false) {
  const {
    w,
    h,
    thumb
  } = await job({
    kind: 'load',
    file
  });
  return {
    uid: ++uid,
    file,
    name,
    demo,
    w,
    h,
    thumb: URL.createObjectURL(thumb),
    stack: [],
    index: 0,
    op: makeOp('adjust', w, h),
    dirty: false,
    preview: true,
    problem: ''
  };
}

function remove(list) {
  journal.length = future.length = 0;
  for (const d of list) URL.revokeObjectURL(d.thumb);
  retainLayers(list);
  docs = docs.filter(d => !list.includes(d));
  if (!docs.includes(doc)) choose(docs[0] || null);else {
    tray();
    if (doc.op.id === "blend") panel();
  }
}

async function examples() {
  if (loading) return;
  loading = true;
  controls();
  try {
    const names = ['山间湖泊.jpg', '东京暮色.jpg', '海岸线.jpg', '橙色花朵.jpg', '托斯卡纳.jpg'];
    for (let i = 0; i < 5; i++) {
      const file = await readExample(i);
      if (!file) continue;
      const d = await newDoc(file, names[i], true);
      if (!i) Object.assign(d.op, {
        bright: 6,
        contrast: 16,
        sat: 24,
        temp: 5,
        light: -12,
        dark: 10
      });
      docs.push(d);
      if (!doc) choose(d);else tray();
    }
  } catch {
    toast('示例加载失败，可以导入本机图片。');
  } finally {
    loading = false;
    if (!docs.length) choose(null);
    controls();
  }
}

async function addFiles(files) {
  await ready;
  if (loading) return toast('正在载入图片，请稍后再试');
  loading = true;
  controls();
  let n = 0,
    errors = [];
  try {
    for (const file of files) {
      try {
        if (!/^image\/(jpeg|png|webp|bmp|avif)$/i.test(file.type) && !(/\.(jpg|jpeg|png|webp|bmp|avif)$/i.test(file.name) && !file.type)) throw Error('仅支持 PNG、JPG、WebP、BMP、AVIF 静态图片');
        const d = await newDoc(file, file.name || '粘贴图片.png');
        if (!n) docs = docs.filter(x => {
          if (sampleCanLeave(x) && !usesLayer(x.uid)) {
            URL.revokeObjectURL(x.thumb);
            return false;
          }
          return true;
        });
        docs.push(d);
        n++;
        if (n === 1) {
          mode = 'result';
          choose(d);
        } else if (n % 8 === 0) tray();
        if (files.length > 1) $('count').textContent = '已导入 ' + n + ' / ' + files.length;
      } catch (e) {
        errors.push(file.name + ' · ' + (e.name === 'InvalidStateError' ? '无法解码，请检查图片格式或文件是否损坏。' : e.message));
      }
    }
    if (n) tray();
    if (errors.length) dialog('导入结果', '<p>已添加 ' + n + ' 张，跳过 ' + errors.length + ' 张。</p><p>' + errors.map(esc).join('<br>') + '</p>');else if (n) toast('已导入 ' + n + ' 张图片');
  } finally {
    loading = false;
    controls();
  }
}
$('files').onchange = e => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  addFiles(files);
};
$('empty').onclick = $('import').onclick = () => $('files').click();
$('restore').onclick = examples;
window.ondragover = e => {
  if (!document.querySelector('dialog[open]') && e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
    $('drop').hidden = false;
  }
};
window.ondragleave = e => {
  if (!e.relatedTarget) $('drop').hidden = true;
};
window.ondrop = e => {
  e.preventDefault();
  $('drop').hidden = true;
  if (!document.querySelector('dialog[open]')) addFiles(Array.from(e.dataTransfer.files));
};
window.onpaste = e => {
  if (!document.querySelector('dialog[open]') && e.clipboardData.files.length) addFiles(Array.from(e.clipboardData.files));
};
// Keep existing thumbnails alive across edits and append imports in batches.
function tray() {
  $('count').textContent = docs.length;
  const list = $('thumbs');
  const old = new Map($$('.thumb').map(b => [b.dataset.uid, b]));
  const add = $('add') || document.createElement('button');
  if (!add.id) {
    add.id = 'add';
    add.title = '添加图片';
    add.innerHTML = icon('plus');
    add.onclick = $('import').onclick;
    list.append(add);
  }
  for (const d of docs) {
    const k = String(d.uid);
    if (old.delete(k)) continue;
    const b = document.createElement('button');
    b.dataset.uid = k;
    b.className = 'thumb';
    b.setAttribute('aria-label', d.name);
    b.innerHTML = '<img draggable="false" alt="">' + icon('check') + '<small></small>';
    b.firstElementChild.src = d.thumb;
    b.onclick = () => {
      if (doc !== d) choose(d);
    };
    list.insertBefore(b, add);
  }
  for (const b of old.values()) b.remove();
  controls();
  const el = document.querySelector('.thumb.active'),
    sc = $('thumbs');
  if (el && (el.offsetLeft - 3 < sc.scrollLeft || el.offsetLeft + el.clientWidth + 3 > sc.scrollLeft + sc.clientWidth)) sc.scrollLeft = el.offsetLeft - sc.clientWidth / 2 + el.clientWidth / 2;
}

function choose(d, probe = [.68, .52]) {
  stopPlay(true);
  resetPointers();
  doc = d;
  result = null;
  updating = false;
  revision++;
  hold = false;
  nextTool = null;
  $('size').textContent = '';
  $('rgb').textContent = '';
  ctx($('chart')).clearRect(0, 0, 600, 220);
  if (d && d.index) mode = 'result';
  fit = true;
  dx = dy = 0;
  pt = probe;
  $('frame').hidden = true;
  $('empty').hidden = $('restore').hidden = !!d;
  $('meta').style.visibility = d ? 'visible' : 'hidden';
  $('busy').hidden = true;
  $('hint').hidden = true;
  clearTimeout(waiting);
  if (!d) {
    origId = null;
    job({
      kind: 'clear'
    });
    for (const id of ['before', 'output']) $(id).width = $(id).height = 1;
    ctx($('chart')).clearRect(0, 0, 600, 220);
  } else {
    $('filename').textContent = d.name;
    $('bytes').textContent = bytes(d.file.size);
    $('rgb').textContent = '';
  }
  tray();
  rerender();
}
$('tools').innerHTML = groups.map(([label, list]) => '<div class="group"><button class="cat" aria-expanded="true">' + label + icon('down') + '</button>' + list.map(id => '<button class="tool" data-tool="' + id + '" title="' + tools[id].name + '" aria-label="' + tools[id].name + '">' + icon(id) + '<span>' + tools[id].name + '</span></button>').join('') + '</div>').join('');
$$('.cat').forEach(b => b.onclick = () => b.setAttribute('aria-expanded', !b.parentElement.classList.toggle('closed')));
$$('.tool').forEach(b => b.onclick = () => selectTool(b.dataset.tool));
function selectTool(id) {
  if (!doc) return $('files').click();
  if (doc.op.id === id && doc.preview) {
    nextTool = null;
    return;
  }
  if (doc.dirty && pending(doc)) {
    if (doc.problem) return toast('请先修正参数或取消预览。');
    if (updating) {
      nextTool = id;
      return;
    }
    if (!commit(true)) return;
    toast('已自动应用上一步，支持撤销');
  }
  doc.op = makeOp(id, ...size(doc));
  doc.preview = true;
  doc.dirty = false;
  if (learning || vision.has(id) || mode === 'original' || graphics.has(id) || id === 'blend' || id === 'crop') mode = 'result';
  fit = true;
  rerender();
}

function thumbStates() {
  $$('.thumb').forEach((el, i) => {
    const d = docs[i];
    if (!d) return;
    const preview = pending(d),
      active = d === doc;
    const key = [active, d.index, preview].join('/');
    if (el.dataset.state === key) return;
    el.dataset.state = key;
    el.classList.toggle('active', active);
    el.setAttribute('aria-pressed', active);
    const name = d.name + ' · 原图缩略图 · 已应用 ' + d.index + ' 步' + (preview ? ' · 含预览' : '');
    el.title = name;
    el.setAttribute('aria-description', name);
    const badge = el.lastElementChild;
    badge.hidden = !d.index && !preview;
    badge.textContent = preview ? '预览' : d.index + ' 步';
  });
}

function controls() {
  thumbStates();
  for (const tool of $$(".tool")) tool.disabled = loading && !doc;
  for (const id of ['minus', 'plus', 'fit', 'zoom', 'compare', 'hold', 'history']) $(id).disabled = !doc;
  $('academyOpen').disabled = $('spaceOpen').disabled = loading || updating;
  $('flow').disabled = !doc || loading || updating;
  $('manage').disabled = !doc || loading;
  $('export').disabled = !doc || updating || loading || !!doc.problem;
  const valid = doc && !doc.problem && !updating;
  $('abOpen').disabled = !valid;
  $('abOpen').classList.toggle('pinned', !!doc?.reference);
  $('abOpen').title = doc?.reference ? '方案对比 · 已固定 A' : '方案对比';
  $('apply').disabled = !valid || !pending(doc);
  $('batch').disabled = !valid || loading || docs.length < 2 || !effective(doc).length;
  $('undo').disabled = !journal.length;
  $('redo').disabled = !future.length;
  const last = journal.at(-1);
  $('undo').title = last ? '撤销「' + last.name + '」' : '暂无可撤销的操作';
  $('redo').title = future.length ? '重做「' + future.at(-1).name + '」' : '暂无可重做的操作';
  $('reset').disabled = !doc || !pending(doc) && !doc.dirty && !doc.problem;
  $('journal').hidden = !last?.batch;
  if (last?.batch) $('journal').firstElementChild.innerHTML = icon('layers') + esc(last.name) + ' · ' + last.docs.length + ' 张';
  $('editStatus').hidden = !doc;
  $('viewport').setAttribute('aria-busy', !!updating);
  studio.update();
  if (!doc) return;
  const preview = pending(doc);
  $('draftState').className = doc.problem ? 'bad' : updating ? 'pending' : preview ? 'draft' : 'stable';
  $('draftState').textContent = doc.problem ? '预览失败' : updating ? '更新中' : preview ? doc.dirty ? '参数已修改' : '预览中' : '已同步';
  $('draftInfo').textContent = doc.problem ? doc.problem + ' 请调整参数或取消预览。' : preview ? doc.dirty ? '切换工具时自动应用。导出包含本次预览。' : '切换工具时丢弃。导出包含本次预览。' : '当前无待应用效果。切换图片会保留进度。';
  $('viewHistory').innerHTML = '已应用 ' + doc.index + ' 步 ' + icon('chev');
}
$('viewHistory').onclick = () => $('history').click();
$('unbatch').onclick = () => $('undo').click();
function rerender() {
  studio.section(learning && doc?.preview ? 'lesson' : 'params');
  $$('.tool').forEach(b => {
    const on = b.dataset.tool === (doc?.op.id || 'adjust');
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
  });
  const activeTool = document.querySelector('.tool.active');
  if (activeTool && mobile()) {
    const strip = $('tools');
    strip.scrollLeft = activeTool.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft - (strip.clientWidth - activeTool.offsetWidth) / 2;
  }
  panel();
  refresh();
}

function panel() {
  controls();
  $('scroll').scrollTop = 0;
  $('lesson').hidden = true;
  $('params').innerHTML = '';
  $('title').textContent = tools[doc?.op.id || 'adjust'].name;
  if (!doc) return;
  const p = doc.op,
    t = tools[p.id];
  if (p.id === 'kernel') {
    kernelEditor($('params'), p, () => {
      doc.preview = true;
      doc.dirty = true;
      if (mode === 'original') mode = 'result';
      refresh(35);
    });
    return;
  }
  let html = '<h3>参数调节</h3>';
  html += graphicsControls(p);
  for (const f of t.fields) {
    const k = f.key,
      v = p[k];
    if (!visible(k, p)) continue;
    const attrs = 'id="f-' + k + '"',
      label = '<label for="f-' + k + '">' + f.label + '</label>';
    if (f.type === 'range') html += '<div class="range"><div class="row">' + label + '<input type="number" min="' + f.min + '" max="' + f.max + '" ' + attrs + ' value="' + v + '"></div><input aria-label="' + f.label + '" id="s-' + k + '" type="range" min="' + f.min + '" max="' + f.max + '" value="' + v + '"></div>';else html += '<div class="row">' + label + (f.type === 'asset' ? assetMenu('f-' + k, f, p) : f.type === 'flag' ? '<input type="checkbox" ' + attrs + ' ' + (v ? 'checked' : '') + '>' : f.type === 'number' ? '<input type="number" ' + attrs + ' value="' + v + '" min="' + f.min + '" max="' + f.max + '" ' + (k === 'height' && p.lock ? 'disabled' : '') + '>' : menu('f-' + k, f.opts, v, f.label)) + '</div>';
  }
  if (['crop', 'resize', 'perspective', 'threshold'].includes(p.id)) html += '<p id="dimension"></p>';
  if (p.id === 'frequency') html += '<div id="frequencyTools"><button id="freqExample" class="btn">' + icon('frequency') + '新建条纹实验图</button><p>生成一张独立的 128 × 128 图片，用来观察粗、细条纹的频率。</p></div>';
  if (vision.has(p.id)) html += '<div id="cvTools"><button id="cvExample" class="btn">' + icon('image') + '新建几何实验图</button><p>在独立图片上试验圆、斜线、孔洞和相接方块。</p></div>';
  if (t.note) html += '<p>' + t.note + '</p>';
  $('params').innerHTML = html;
  bindGraphics(p);
  if ($('cvExample')) $('cvExample').onclick = visionExample;
  if ($('freqExample')) $('freqExample').onclick = frequencyExample;
  sync();
  for (const el of $$('#params input,#params select')) {
    const k = el.id.slice(2),
      f = t.fields.find(f => f.key === k);
    el[el.type === 'range' ? 'oninput' : 'onchange'] = () => {
      if (el.type === 'number' && (!el.value || !el.validity.valid)) {
        el.value = p[k];
        toast('请输入 ' + el.min + ' 至 ' + el.max + ' 的整数，已保留原值。');
        return;
      }
      p[k] = el.type === 'checkbox' ? el.checked : f.type === 'select' && k !== 'angle' ? el.value : clamp(Math.round(el.value === '' ? p[k] : Number(el.value)), f.min ?? 0, f.max ?? 360);
      if (vision.has(p.id)) vision.pair(p, k);
      if (p.id === 'crop') {
        p.width = Math.min(100 - p.x, p.width);
        p.height = Math.min(100 - p.y, p.height);
        if (['angle', 'flip', 'vertical'].includes(k)) p.edit = false;
        if (p.edit) mode = 'result';
      }
      if (p.id === 'resize' && p.lock) {
        const [w, h] = size(doc);
        p.height = Math.max(1, Math.round(p.width * h / w));
      }
      doc.preview = true;
      doc.dirty = true;
      if (mode === 'original') mode = 'result';
      if (['mode', 'lock', 'method', 'edit', 'mask', 'layer'].includes(k)) {
        panel();
        $('f-' + k)?.focus({
          preventScroll: true
        });
      }
      sync();
      refresh(el.type === 'range' ? p.id === 'frequency' || vision.has(p.id) || graphics.has(p.id) || p.id === 'blend' ? 175 : 45 : 0);
    };
    if (el.type === 'number') el.onkeydown = e => {
      if (e.key === 'Enter') el.blur();
    };
    if (el.type === 'range') el.onchange = () => {
      if (updating) refresh();
    };
  }
}

function sync() {
  const p = doc.op;
  for (const el of $$('#params input,#params select')) {
    const key = el.id.slice(2),
      v = p[key];
    if (el.type === 'checkbox') el.checked = v;else el.value = v;
    if (p.id === 'crop' && ['width', 'height'].includes(key)) el.max = 100 - p[key === 'width' ? 'x' : 'y'];
    if (el.type === 'range') {
      const a = +el.min,
        b = +el.max,
        scale = x => (x - a) * 100 / (b - a || 1) + '%',
        zero = a < 0 ? 0 : a;
      el.style.setProperty('--a', scale(Math.min(zero, v)));
      el.style.setProperty('--z', scale(Math.max(zero, v)));
    }
  }
  if ($('dimension') && p.id !== 'threshold') $('dimension').textContent = '输出尺寸　' + size(doc, effective(doc)).join(' × ') + ' px';
}

function paint(c, d) {
  if (c.width !== d.width) c.width = d.width;
  if (c.height !== d.height) c.height = d.height;
  ctx(c).putImageData(d, 0, 0);
}
// Only the newest request may publish its pixels, chart or lesson.
function refresh(delay = 0) {
  const rev = ++revision;
  spectrumUpdating(doc);
  resetVision(doc);
  $('geoGrid').setAttribute('hidden', '');
  clearTimeout(timer);
  clearTimeout(waiting);
  stopPlay(true);
  nextTool = null;
  queued = false;
  if ($('cvLab').hidden) $('lesson').hidden = true;
  $('point').hidden = $('hint').hidden = $('busy').hidden = true;
  updating = !!doc;
  if (!doc) {
    controls();
    return;
  }
  doc.problem = '';
  try {
    const sizeOut = processedSize(doc, effective(doc));
    if (doc.preview) graphics.requireAssets(doc.op);
    if (doc.preview && doc.op.id === 'frequency' && !pending(doc)) frequency.grid(...sizeOut, doc.op);
  } catch (e) {
    doc.problem = e.message;
    $('spectrum').hidden = true;
    resetVision();
    updating = false;
    controls();
    return;
  }
  controls();
  waiting = setTimeout(() => {
    if (rev === revision) $('busy').hidden = false;
  }, 300);
  timer = setTimeout(() => render(rev), delay);
}

async function render(rev) {
  if (rev !== revision || !doc) return;
  if (rendering) {
    queued = true;
    return;
  }
  rendering = true;
  try {
    const request = previewRequest(doc, rev),
      r = await job(request);
    if (rev !== revision || request.uid !== doc?.uid) return;
    if (r.original) {
      paint($('before'), r.original);
      origId = doc.uid;
    }
    paint($('output'), r.crop || r.data);
    $('frame').hidden = false;
    $('size').textContent = r.data.width + ' × ' + r.data.height + ' px';
    if ($('dimension') && doc.op.id === 'threshold') $('dimension').textContent = r.info.threshold != null ? '当前阈值　' + r.info.threshold : '';
    result = {
      info: r.info,
      hist: r.hist,
      sample: r.sample,
      op: request.op
    };
    updating = false;
    chart();
    view();
    lessonPanel();
  } catch (e) {
    if (rev === revision) {
      $('spectrum').hidden = true;
      resetVision();
      doc.problem = '本次预览未完成。' + e.message;
      toast(doc.problem);
    }
  } finally {
    rendering = false;
    if (rev === revision) {
      clearTimeout(waiting);
      $('busy').hidden = true;
      updating = false;
      controls();
      if (nextTool && !doc.problem) {
        const id = nextTool;
        nextTool = null;
        selectTool(id);
      }
    }
    if (queued) {
      queued = false;
      render(revision);
    }
  }
}

function cropping() {
  return doc?.preview && doc.op.id === 'crop' && doc.op.edit;
}

function chart() {
  if (!result) return;
  const c = $('chart'),
    g = ctx(c),
    w = c.width,
    h = c.height;
  g.clearRect(0, 0, w, h);
  const ch = $('channel').value,
    which = ch === 'RGB' ? [0, 1, 2] : [['R', 'G', 'B', '亮度'].indexOf(ch)];
  const peak = Math.max(...which.map(i => Math.max(...result.hist[i].slice(1, 255))));
  const max = Math.max(1, peak || Math.max(...which.map(i => Math.max(...result.hist[i])))) * 1.12;
  for (const i of which) {
    const bins = result.hist[i],
      color = ['#ff5864', '#1ccc88', '#4383ff', '#6b7999'][i];
    g.beginPath();
    g.moveTo(0, h);
    for (let j = 0; j < 256; j++) {
      const avg = (bins[j] * 2 + (bins[j - 1] ?? bins[j]) + (bins[j + 1] ?? bins[j])) / 4;
      g.lineTo(j * w / 255, h - Math.min(h, avg / max * h));
    }
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = color + '75';
    g.strokeStyle = color + 'db';
    g.lineWidth = 1.8;
    g.fill();
    g.stroke();
  }
}
$('channel').onchange = chart;
function lessonPanel() {
  stopPlay(true);
  if ($('kTeach')) $('kTeach').innerHTML = icon('cap') + (learning ? '收起演算' : '查看滑窗演算');
  const picking = learning && doc && !updating && !doc.problem && result?.op && doc.preview && result.op.id === doc.op.id;
  const course = picking && courses.entries.find(t => t.tool === doc.op.id);
  $('courseLink').hidden = !course;
  if (course) {
    $('courseLink').dataset.course = course.id;
    $('courseLink').innerHTML = icon('book') + '动手实验 · ' + esc(course.title) + icon('chev');
  }
  $('lesson').hidden = !picking;
  $('point').hidden = $('hint').hidden = !picking || cropping() || hold || mode === 'original';
  if (doc?.preview && doc.op.id === 'frequency' && result?.op?.id === 'frequency' && !updating && !doc.problem) {
    spectrumPanel(result, picking);
  }
  if (doc?.preview && result?.info?.cv && doc.op.id === result.op.id && !updating && !doc.problem) visionPanel(result, picking);
  if (!picking) {
    if (learning && doc && !doc.preview && !updating) {
      $('lesson').hidden = false;
      $('lesson').innerHTML = '<h3>' + icon('cap') + '预览已取消</h3><p>点击当前工具或调整参数，即可重新取样。</p>';
    }
    return;
  }
  $('point').style.left = pt[0] * 100 + '%';
  $('point').style.top = pt[1] * 100 + '%';
  if (result.sample?.geometryPoint || result.sample?.blendPoint) return graphicsLesson(result);
  if (result.op.id === 'frequency' || result.info.cv) return;
  if (result.op.id === 'kernel') return kernelLesson(result.op, result.sample);
  if (result.op.id === 'edge' && result.op.method === 'sobel') return lab();
  const keep = $('lesson').querySelector('details')?.open;
  $('lesson').innerHTML = lesson(result.op, result.sample, result.info);
  if (keep) $('lesson').querySelector('details').open = true;
}

function setLearn(on) {
  learning = on;
  for (const id of ['work', 'learn']) {
    let active = id === 'learn' === on;
    $(id).classList.toggle('active', active);
    $(id).setAttribute('aria-pressed', active);
  }
  mode = on || cropping() || !canSplit() ? 'result' : 'split';
  studio.section(on ? 'lesson' : 'params');
  view();
  lessonPanel();
}
$('work').onclick = () => setLearn(false);
$('learn').onclick = () => setLearn(true);
$('collapse').onclick = () => {
  $('collapse').title = document.body.classList.toggle('compact') ? '展开工具箱' : '收起工具箱';
};
$('fold').onclick = () => {
  const folded = $('tray').classList.toggle('folded');
  $('fold').setAttribute('aria-expanded', !folded);
  $('fold').title = folded ? '展开图片列表' : '折叠图片列表';
  if (!folded) tray();
};
const views = {
  split: ['split', '滑动对比'],
  result: ['image', '处理结果'],
  original: ['eye', '原图']
};
function cropBox() {
  const p = doc.op;
  Object.assign($('box').style, {
    left: p.x + '%',
    top: p.y + '%',
    width: p.width + '%',
    height: p.height + '%'
  });
}

function canSplit() {
  const a = $('before'),
    b = $('output');
  return a.width * b.height === a.height * b.width;
}

function view() {
  if (!doc || $('frame').hidden) return;
  if (mode === 'split' && !canSplit()) mode = 'result';
  const crop = cropping() && !hold,
    v = hold ? 'original' : crop ? 'result' : mode;
  const canvas = $(v === 'original' ? 'before' : 'output');
  if ($('compare').dataset.mode !== mode) {
    $('compare').innerHTML = icon(views[mode][0]) + views[mode][1] + icon('down');
    $('compare').dataset.mode = mode;
  }
  $('compare').classList.toggle('active', mode === 'split');
  $('before').hidden = v === 'result';
  $('output').hidden = v === 'original';
  $('slider').hidden = v !== 'split';
  $('ol').hidden = v === 'result' || v === 'split' && divide < 12;
  $('al').hidden = v !== 'split' || divide > 86;
  $('frame').style.setProperty('--split', (v === 'original' ? 100 : divide) + '%');
  $('slider').setAttribute('aria-valuenow', Math.round(divide));
  $('box').hidden = !crop;
  $('frame').classList.toggle('cropping', crop);
  if (crop) cropBox();
  paintGeoGrid(v);
  const w = $('viewport').clientWidth,
    h = $('viewport').clientHeight,
    pad = mobile() ? 24 : Math.min(84, Math.round(.084 * w));
  if (fit) {
    mag = Math.max(.005, Math.min((w - pad) / canvas.width, (h - (mobile() ? 16 : 40)) / canvas.height));
    dx = dy = 0;
  }
  const scale = hold && !canSplit() ? Math.min((w - pad) / canvas.width, (h - 16) / canvas.height) : mag;
  const W = canvas.width * scale,
    H = canvas.height * scale;
  dx = clamp(dx, -Math.max(0, (W - w) / 2), Math.max(0, (W - w) / 2));
  dy = clamp(dy, -Math.max(0, (H - h) / 2), Math.max(0, (H - h) / 2));
  Object.assign($('frame').style, {
    width: W + 'px',
    height: H + 'px',
    transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))',
    cursor: crop || learning ? 'crosshair' : W > w || H > h ? 'grab' : 'default'
  });
  $('zoom').textContent = Math.round(mag * 100) + '%';
  $('point').hidden = $('hint').hidden = !(learning && !fixture && doc.preview && !crop && v !== 'original' && !doc.problem && !updating && result?.op);
}

function relativePoint(e) {
  const r = $('viewport').getBoundingClientRect();
  return {
    x: e.clientX - r.left - r.width / 2,
    y: e.clientY - r.top - r.height / 2
  };
}

function currentView() {
  const c = mode === 'original' ? $('before') : $('output');
  return {
    mag,
    dx,
    dy,
    max: Math.min($('viewport').clientWidth / c.width, $('viewport').clientHeight / c.height) * 4
  };
}

function zoom(target, from = {
  x: 0,
  y: 0
}, to = from, start = currentView()) {
  if (!doc || hold || $('frame').hidden) return;
  fit = false;
  ({
    dx,
    dy,
    mag
  } = anchoredZoom(start, target, from, to));
  view();
}
$('plus').onclick = () => zoom(mag * 1.25);
$('minus').onclick = () => zoom(mag / 1.25);
$('fit').onclick = () => {
  fit = true;
  view();
};
$('zoom').onclick = () => !fit && mag === 1 ? $('fit').click() : zoom(1);
$('focus').onclick = () => {
  const f = document.body.classList.toggle('focus');
  $('focus').innerHTML = icon(f ? 'exit' : 'expand');
  $('focus').title = f ? '退出专注视图' : '专注视图';
  fit = true;
};
new ResizeObserver(view).observe($('viewport'));
$('compare').onclick = () => {
  $('choices').innerHTML = Object.entries(views).filter(([k]) => k !== 'split' || canSplit() && !cropping()).map(([k, [svg, name]]) => '<button data-view="' + k + '" class="' + (k === mode ? 'active' : '') + '">' + icon(svg) + name + '</button>').join('');
  $('choices').hidden = !$('choices').hidden;
};
$('choices').onclick = e => {
  let v = e.target.closest('button')?.dataset.view;
  if (v) {
    mode = v;
    $('choices').hidden = true;
    if (cropping()) {
      doc.op.edit = false;
      sync();
      refresh();
    } else view();
  }
};
document.addEventListener('click', e => {
  if (!e.target.closest('.viewMenu')) $('choices').hidden = true;
});
$('hold').onpointerdown = e => {
  e.currentTarget.setPointerCapture(e.pointerId);
  hold = true;
  view();
};
$('hold').onlostpointercapture = window.onblur = () => {
  hold = false;
  view();
};
$('slider').onkeydown = e => {
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    divide = clamp(divide + (e.key === 'ArrowLeft' ? -2 : 2), 0, 100);
    view();
  }
};
let gesture = null;
const touches = new Map();
let pinch = null;
function resetPointers() {
  gesture = null;
  touches.clear();
  pinch = null;
}

function fingers() {
  const [a, b] = touches.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  };
}
window.addEventListener('blur', resetPointers);
function rel(e) {
  const r = $('frame').getBoundingClientRect();
  return [clamp((e.clientX - r.left) / r.width, 0, .999999), clamp((e.clientY - r.top) / r.height, 0, .999999)];
}
$('frame').onpointerdown = e => {
  if (e.button !== 0 || hold || !doc || doc.problem || updating) return;
  if (e.pointerType === 'touch') {
    if (touches.size >= 2) return;
    touches.set(e.pointerId, relativePoint(e));
  }
  $('frame').setPointerCapture(e.pointerId);
  if (touches.size === 2) {
    if (gesture?.kind === 'crop' && gesture.moved) {
      Object.assign(doc.op, gesture.previous);
      doc.dirty = gesture.dirty;
      cropBox();
      sync();
      controls();
    }
    gesture = null;
    pinch = {
      ...fingers(),
      view: currentView()
    };
    return;
  }
  gesture = {
    pointer: e.pointerId,
    previous: cropping() ? {
      ...doc.op
    } : null,
    dirty: doc.dirty,
    kind: e.target.closest('#slider') ? 'split' : cropping() ? 'crop' : 'pan',
    x: e.clientX,
    y: e.clientY,
    start: rel(e),
    dx,
    dy,
    moved: false
  };
};
$('frame').onpointermove = e => {
  if (!doc) return;
  if (touches.has(e.pointerId)) touches.set(e.pointerId, relativePoint(e));
  if (pinch) {
    if (touches.size === 2 && touches.has(e.pointerId)) {
      const next = fingers();
      zoom(pinch.view.mag * next.distance / pinch.distance, pinch, next, pinch.view);
    }
    return;
  }
  if (gesture && gesture.pointer !== e.pointerId) return;
  const [u, v] = rel(e),
    a = gesture;
  if (!a) {
    if (e.pointerType === 'mouse') {
      const c = $(hold || mode === 'original' || mode === 'split' && u * 100 <= divide ? 'before' : 'output');
      const rgb = ctx(c).getImageData(Math.floor(c.width * u), Math.floor(c.height * v), 1, 1).data;
      $('rgb').textContent = 'RGB ' + Array.from(rgb.slice(0, 3)).join(', ');
    }
    return;
  }
  if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 3) a.moved = true;
  if (a.kind === 'split') {
    divide = u * 100;
    view();
  } else if (a.kind === 'crop' && a.moved) {
    const p = doc.op;
    p.x = Math.min(99, Math.round(Math.min(u, a.start[0]) * 100));
    p.y = Math.min(99, Math.round(Math.min(v, a.start[1]) * 100));
    p.width = clamp(Math.round(Math.abs(u - a.start[0]) * 100), 1, 100 - p.x);
    p.height = clamp(Math.round(Math.abs(v - a.start[1]) * 100), 1, 100 - p.y);
    doc.dirty = true;
    cropBox();
    sync();
    controls();
  } else if (a.moved) {
    dx = a.dx + e.clientX - a.x;
    dy = a.dy + e.clientY - a.y;
    view();
  }
};
$('frame').onpointerleave = () => $('rgb').textContent = '';
$('frame').onpointerup = e => {
  touches.delete(e.pointerId);
  if (pinch) {
    if (!touches.size) pinch = null;
    return;
  }
  if (gesture?.pointer !== e.pointerId) return;
  let a = gesture;
  gesture = null;
  if (!a || !doc) return;
  if (a.kind === 'crop' && a.moved) {
    refresh();
    return;
  }
  if (a.kind === 'pan' && !a.moved && learning && doc.preview && result && !doc.problem && !updating) {
    probeAt(rel(e));
  }
};
async function probeAt(point) {
  pt = point;
  studio.section('lesson');
  if (mode === 'original' || mode === 'split' && pt[0] * 100 < divide) {
    mode = 'result';
    view();
  }
  stopPlay(true);
  const rev = revision,
    id = ++pickId;
  try {
    const s = await job({
      kind: 'pick',
      uid: doc.uid,
      pt,
      revision: rev
    });
    if (rev !== revision || id !== pickId || !learning) return;
    if (s) {
      result.sample = s;
      lessonPanel();
    } else refresh();
  } catch {
    if (rev === revision && id === pickId) toast('取样失败，请重新选点。');
  }
}
$('frame').onpointercancel = $('frame').onlostpointercapture = e => {
  if (gesture?.pointer === e.pointerId) {
    if (gesture.kind === 'crop' && gesture.moved) refresh();
    gesture = null;
  }
  touches.delete(e.pointerId);
  if (!touches.size) pinch = null;
};
$('frame').onkeydown = e => {
  if (!doc || hold || e.target !== $('frame') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['+', '=', '-', '0'].includes(e.key)) {
    e.preventDefault();
    if (e.key === '0') $('fit').click();else zoom(mag * (e.key === '-' ? .8 : 1.25));
    return;
  }
  const dir = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0]
  }[e.key];
  if (!dir) return;
  e.preventDefault();
  if (learning && doc.preview && !cropping() && !doc.problem && !updating && result?.op) {
    const dims = [$('output').width, $('output').height];
    const point = pt.map((v, i) => (clamp(Math.floor(v * dims[i]) + dir[i] * (e.shiftKey ? 10 : 1), 0, dims[i] - 1) + .5) / dims[i]);
    probeAt(point);
  } else {
    dx -= dir[0] * 40;
    dy -= dir[1] * 40;
    view();
  }
};
$('viewport').onwheel = e => {
  if (!mobile() && doc) {
    e.preventDefault();
    zoom(mag * (e.deltaY < 0 ? 1.12 : 1 / 1.12), relativePoint(e));
  }
};
window.onkeydown = e => {
  if (document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === 'Escape' && !$('choices').hidden) {
    $('choices').hidden = true;
    $('compare').focus();
    return;
  }
  if (e.key === 'Escape' && kernelTimer) pauseKernel();
  if (e.key === 'Escape' && document.body.classList.contains('focus')) $('focus').click();
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) $('focus').click();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    $(e.shiftKey ? 'redo' : 'undo').click();
  }
  if (e.code === 'Space' && !e.target.closest('button')) {
    e.preventDefault();
    hold = true;
    view();
  }
};
window.onkeyup = e => {
  if (e.code === 'Space') {
    hold = false;
    view();
  }
};
function dialog(name, html, buttons = '') {
  stopPlay();
  const m = $('modal');
  m.className = '';
  m.innerHTML = '<h2><span id="dialogTitle">' + name + '</span><button class="icon" id="close" title="关闭">' + icon('x') + '</button></h2>' + html + '<div id="error" role="alert"></div>' + (buttons ? '<div class="end">' + buttons + '</div>' : '');
  $('close').onclick = () => m.close();
  m.oncancel = null;
  if ($('cancel')) $('cancel').onclick = () => m.close();
  if (!m.open) m.showModal();else $('close').focus();
}
const okay = (name, cls = 'blue') => '<button id="ok" class="btn ' + cls + '">' + name + '</button>';
const cancel = () => '<button class="btn" id="cancel">取消</button>';
function checklist(list, all = true) {
  return '<label class="row">全选（' + list.length + ' 张）<input type="checkbox" id="all" ' + (all ? 'checked' : '') + '></label><div class="list">' + list.map((d, i) => '<label class="item"><input type="checkbox" class="sel" data-doc="' + i + '" ' + (all ? 'checked' : '') + '><img src="' + d.thumb + '" alt=""><span>' + esc(d.name) + '</span><div class="grow"></div>' + (doc === d ? '当前' : '') + '</label>').join('') + '</div>';
}

function checks(list) {
  $('all').onchange = e => $$('.sel').forEach(c => c.checked = e.target.checked);
  $$('.sel').forEach(c => c.onchange = () => {
    $('all').checked = $$('.sel:checked').length === list.length;
    $('all').indeterminate = !$('all').checked && !!$$('.sel:checked').length;
  });
  return () => $$('.sel:checked').map(c => list[Number(c.dataset.doc)]);
}
$('manage').onclick = () => {
  dialog('批量管理', checklist(docs, false), '<button class="btn danger" id="remove">移除所选</button>' + okay('导出所选'));
  const selected = checks(docs);
  $('remove').onclick = () => {
    const chosen = selected();
    if (!chosen.length) return $('error').textContent = '请先选择图片';
    dialog('移除 ' + chosen.length + ' 张图片？', '<p>移除后，所选图片未导出的修改将丢失，整份撤销与重做记录将清空。其他图片的步骤和设备原文件不受影响。</p>', cancel() + okay('确认移除', 'danger'));
    $('ok').onclick = () => {
      $('modal').close();
      remove(chosen);
    };
  };
  $('ok').onclick = () => {
    if (!selected().length) return $('error').textContent = '请先选择图片';
    exportDialog(selected());
  };
};
// STORE-only ZIP with UTF-8 filenames, for already compressed images.
const crcTable = Uint32Array.from({
  length: 256
}, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ i >>> 1 : i >>> 1;
  return i;
});
async function zipFiles(files, stopped = () => false, onProgress = () => {}) {
  let offset = 0,
    centralLength = 0;
  const chunks = [],
    central = [],
    text = new TextEncoder();
  for (const {
    file,
    name
  } of files) {
    if (stopped()) throw Error('已取消');
    if (offset + file.size > 0xf0000000 || files.length > 65535) throw Error('压缩包过大，请分批导出。');
    const fn = text.encode(name);
    if (fn.length > 65535) throw Error('文件名过长，请缩短后导出。');
    let crc = -1;
    // Blob slices keep scratch memory bounded even for incompressible PNGs.
    const block = 256 * 1024;
    for (let pos = 0; pos < file.size; pos += block) {
      if (stopped()) throw Error('已取消');
      const data = new Uint8Array(await file.slice(pos, pos + block).arrayBuffer());
      for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 255] ^ crc >>> 8;
      onProgress(central.length + Math.min(1, (pos + data.length) / file.size));
    }
    if (stopped()) throw Error('已取消');
    crc ^= -1;
    for (const dir of [false, true]) {
      const start = dir ? 46 : 30,
        buf = new Uint8Array(start + fn.length),
        v = new DataView(buf.buffer);
      const s = (i, x) => v.setUint16(i, x, true),
        l = (i, x) => v.setUint32(i, x, true);
      l(0, dir ? 0x02014b50 : 0x04034b50);
      if (dir) {
        s(4, 20);
        l(42, offset);
      }
      const p = dir ? 6 : 4;
      s(p, 20);
      s(p + 2, 2048);
      s(p + 8, 33);
      l(p + 10, crc);
      l(p + 14, file.size);
      l(p + 18, file.size);
      s(p + 22, fn.length);
      buf.set(fn, start);
      if (dir) {
        central.push(buf);
        centralLength += buf.length;
      } else chunks.push(buf, file);
    }
    offset += 30 + fn.length + file.size;
  }
  if (offset + centralLength + 22 > 0xffffffff) throw Error('压缩包过大，请分批导出。');
  const end = new Uint8Array(22),
    v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, centralLength, true);
  v.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], {
    type: 'application/zip'
  });
}
