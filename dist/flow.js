"use strict";

const flowKey = 'pixellab.flows.v1';
const cloneNodes = ops => ops.map(p => p.id === 'kernel' ? {
  ...p,
  weights: [...p.weights]
} : {
  ...p
});
const nodeNum = i => String(i + 1).padStart(2, '0');
function flowMarkup() {
  const toolsByGroup = groups.map(([title, ids]) => `<optgroup label="${title}">${ids.map(id => `<option value="${id}">${tools[id].name}</option>`).join('')}</optgroup>`).join('');
  return `<div id="flowBar">
    <div class="select"><select aria-label="载入流程模板" id="flowPick"></select>${icon('down')}</div>
    <button id="flowDelete" class="btn danger" hidden>删除模板</button>
    <input type="text" id="flowName" maxlength="48" placeholder="为流程命名" aria-label="流程名称">
    <button class="btn" id="flowSave">保存到本机</button>
    <div class="grow"></div>
    <button class="btn" id="flowCompare" title="对比两个节点">A/B 对比</button>
    <button class="btn" id="flowImport">${icon('upload')}导入 JSON</button>
    <input type="file" id="flowFile" accept=".json,application/json" hidden>
    <button class="btn" id="flowExport">${icon('download')}导出 JSON</button>
  </div>
  <div id="flowGrid">
    <section id="flowRail" aria-label="处理节点">
      <div class="flowHeading"><b id="nodeCount"></b><span class="grow"></span>
        <button class="icon" id="flowUndo" title="撤销流程编辑">${icon('undo')}</button>
        <button class="icon" id="flowRedo" title="重做流程编辑">${icon('redo')}</button>
        <button id="flowClear">清空</button></div>
      <div id="flowList"></div>
      <div class="select" id="flowAddWrap"><select id="flowAdd" aria-label="添加节点">
        <option value="" disabled selected>＋ 添加节点</option>${toolsByGroup}</select>${icon('down')}</div>
    </section>
    <section id="flowStage" aria-label="流程预览">
      <div class="tabs" id="flowViews">
        <button data-stage="original" id="flowOriginal">原图</button>
        <button data-stage="step" id="flowStep">当前节点</button>
        <button data-stage="final" id="flowFinal">最终结果</button>
      </div>
      <div id="flowSurface"><canvas id="flowCanvas" hidden></canvas>
        <span id="flowBusy" role="status">正在计算…</span></div>
      <div id="flowCaption"><span id="flowSource"></span><b id="flowSize"></b></div>
      <div id="flowTargets" hidden><div class="flowHeading"><b>应用范围</b><span class="grow"></span>
        <button id="targetOnly">仅当前图</button><button class="btn" id="targetDone">完成</button></div>
        <p>从原图执行，替换勾选图片的现有步骤和预览。可整批撤销。</p>
        ${checklist(docs, false)}
      </div>
    </section>
    <section id="flowDetail" aria-label="节点参数"><div id="flowNodeHead"></div>
      <div id="flowParams"></div>
    </section>
  </div>
  <div id="flowNote" role="status"></div>`;
}

// Each editor owns a private copy of the workbench stack. The only operation
// that can change documents is the explicit apply action at the end.
$('flow').onclick = () => {
  if (!doc || loading || updating || $('modal').open) return;
  const source = doc,
    original = effective(doc);
  let ops = cloneNodes(original),
    selected = ops.length - 1,
    viewMode = 'final';
  let dragging = -1,
    timer,
    serial = 0,
    rendering = false,
    queued = false,
    valid = false;
  const presets = flowTemplates(),
    back = [],
    forward = [];
  let local = [],
    storeReady = true;
  const modal = $('modal');
  dialog(icon('flow') + '流程编排', flowMarkup(), `<button class="btn" id="flowScope" aria-expanded="false"></button><span id="flowPolicy">从原图重新执行，替换所选图片的步骤和预览，可撤销。</span>
    <div class="grow"></div>${cancel()}<button class="btn blue" id="flowApply">应用流程</button>`);
  modal.className = 'flowModal';
  const surface = $('flowCanvas'),
    live = () => modal.open && $('flowCanvas') === surface;
  const active = () => ops[selected];
  const labelName = () => $('flowName').value.trim() || '未命名流程';
  const recipe = () => createFlow(labelName(), ops);
  const targets = checks(docs);
  const note = s => $('flowNote').textContent = s;
  const issue = s => $('error').textContent = s;
  $('flowSource').textContent = source.name;
  $('flowSource').title = source.name;
  const locations = $$('.sel');
  const forecasts = locations.map(el => {
    const item = el.closest('.item'),
      label = item.querySelector('span');
    label.title = label.textContent;
    const hint = document.createElement('small');
    label.append(hint);
    return hint;
  });
  function forecast() {
    const list = ops.map(operation);
    docs.forEach((d, i) => {
      const row = planFor(d, list, true),
        hint = forecasts[i];
      const dims = d.w + ' × ' + d.h + ' → ';
      hint.textContent = dims + (row.error ? row.error.includes("最多") ? "尺寸超限" : "请检查" : footprint(row));
      hint.classList.toggle('failure', !!row.error);
      hint.title = row.error || hint.textContent;
    });
  }
  function onlyCurrent() {
    locations.forEach((el, i) => el.checked = docs[i] === source);
    locations[0].onchange();
  }
  onlyCurrent();
  // The dialog is shared. A queued "close" event can otherwise arrive after
  // a new editor has opened and erase its canvas. Release synchronously.
  function closeFlow() {
    if (!live()) return;
    clearTimeout(timer);
    serial++;
    queued = false;
    surface.width = surface.height = 1;
    modal.oncancel = null;
    modal.close();
    modal.replaceChildren();
  }
  $('cancel').onclick = $('close').onclick = closeFlow;
  modal.oncancel = e => {
    e.preventDefault();
    closeFlow();
  };
  function snapshotFlow() {
    return {
      ops: cloneNodes(ops),
      selected,
      name: $('flowName').value
    };
  }
  let previous = snapshotFlow();
  let lastSlider;
  function checkpoint(slider = null) {
    if (!slider || slider !== lastSlider) back.push(previous);
    lastSlider = slider;
    if (back.length > 60) back.shift();
    forward.length = 0;
    previous = snapshotFlow();
    syncUndo();
  }
  function syncUndo() {
    $('flowUndo').disabled = !back.length;
    $('flowRedo').disabled = !forward.length;
  }
  function undoEdit(from, to) {
    if (!from.length) return;
    to.push(snapshotFlow());
    const saved = from.pop();
    ops = saved.ops;
    selected = saved.selected;
    $('flowName').value = saved.name;
    previous = snapshotFlow();
    $('flowPick').value = '';
    $('flowDelete').hidden = true;
    update();
  }
  $('flowUndo').onclick = () => undoEdit(back, forward);
  $('flowRedo').onclick = () => undoEdit(forward, back);
  $('flowName').oninput = () => {
    previous.name = $('flowName').value;
    note('');
    validate();
  };

  // Validate all chosen targets synchronously. Async previews are serialized
  // and coalesced so an earlier image cannot overwrite a more recent result.
  function validate() {
    const list = targets();
    $('flowScope').textContent = list.length === 1 && list[0] === source ? '范围 · 当前图' : '范围 · ' + list.length + ' 张';
    $('flowApply').textContent = list.length > 1 ? '应用到 ' + list.length + ' 张' : '应用流程';
    $('flowApply').disabled = true;
    const open = !$('flowTargets').hidden;
    if (open) forecast();
    try {
      issue('');
      if (!ops.length) return;
      if (ops.length > flowLimit) throw Error('最多支持 ' + flowLimit + ' 个流程节点，请先移除多余的步骤。');
      const plans = flowPlans(list, recipe());
      const problem = plans.find(row => row.error);
      if (problem) throw Error(problem.d.name + ' · ' + problem.error);
      $('flowApply').disabled = open || !valid;
    } catch (e) {
      issue(e.message);
    }
  }
  $('flowTargets').onchange = validate;
  function setTargets(on) {
    $('flowTargets').hidden = !on;
    $('flowScope').setAttribute('aria-expanded', on);
    validate();
    if (on) {
      $('targetDone').focus();
      $('flowTargets').scrollIntoView({
        block: 'nearest'
      });
    } else $('flowScope').focus({
      preventScroll: true
    });
  }
  $('flowScope').onclick = () => setTargets($('flowTargets').hidden);
  $('targetOnly').onclick = () => {
    onlyCurrent();
    validate();
  };
  $('targetDone').onclick = () => setTargets(false);
  // The reference image is always the document that opened this editor.
  const displayed = () => viewMode === 'original' ? [] : viewMode === 'step' ? ops.slice(0, selected + 1) : ops;
  function schedule(delay = 0) {
    serial++;
    clearTimeout(timer);
    queued = false;
    valid = false;
    $('flowStep').disabled = !ops.length;
    for (const b of $$('#flowViews button')) {
      b.classList.toggle('on', b.dataset.stage === viewMode);
      b.setAttribute('aria-pressed', b.dataset.stage === viewMode);
    }
    $('flowCanvas').setAttribute('aria-busy', 'true');
    $('flowBusy').hidden = false;
    $('flowBusy').textContent = '正在计算…';
    $('flowSize').textContent = '';
    validate();
    timer = setTimeout(preview, delay);
  }
  async function preview() {
    if (!live()) return;
    if (rendering) {
      queued = true;
      return;
    }
    const id = serial;
    rendering = true;
    try {
      const nodes = displayed().map(operation);
      if (nodes.length > flowLimit) throw Error('最多可预览 ' + flowLimit + ' 个节点。');
      processedSize(source, nodes);
      const result = await job({
        kind: 'flow',
        uid: source.uid,
        file: source.file,
        ops: nodes
      });
      if (!live() || serial !== id) return;
      paint(surface, result.data);
      surface.style.setProperty('--flow-ratio', result.width / result.height);
      surface.classList.toggle('pixelPreview', Math.max(result.width, result.height) < 150);
      surface.hidden = false;
      $('flowBusy').hidden = true;
      $('flowSize').textContent = (viewMode === 'step' ? '节点 ' + nodeNum(selected) + ' · ' : '') + result.width + ' × ' + result.height + ' px';
      valid = true;
      validate();
    } catch (e) {
      if (!live() || serial !== id) return;
      surface.hidden = true;
      $('flowBusy').textContent = '预览失败';
      issue(e.message);
    } finally {
      rendering = false;
      if (live() && serial === id) surface.setAttribute('aria-busy', 'false');
      if (queued && live()) {
        queued = false;
        preview();
      }
    }
  }
  for (const b of $$('#flowViews button')) b.onclick = () => {
    viewMode = b.dataset.stage;
    schedule();
  };
  function drawList(reveal = false) {
    $('nodeCount').textContent = '处理节点 · ' + ops.length;
    $('flowClear').disabled = !ops.length;
    $('flowAdd').disabled = ops.length >= flowLimit;
    $('flowExport').disabled = $('flowSave').disabled = !ops.length || ops.length > flowLimit;
    $('flowSave').disabled ||= !storeReady;
    const rail = $('flowList');
    let wh = [source.w, source.h];
    const sizeLabel = () => wh.join(' × ');
    const start = `<div class="flowPort">${icon('image')} 原图 <small>${sizeLabel()}</small></div>`;
    const items = ops.map((p, i) => {
      wh = dims(...wh, p);
      let invalid = false;
      try {
        check(...wh);
        graphics.validate(p);
        graphics.requireAssets(p);
        if (vision.has(p.id) && !p.muted) vision.grid(...wh);
        if (p.id === 'frequency' && !p.muted) frequency.grid(...wh, p);
      } catch {
        invalid = true;
      }
      return `<button draggable="true" data-node="${i}" aria-pressed="${i === selected}" class="flowNode ${p.muted ? 'off' : ''} ${invalid ? 'invalid' : ''}">
        <span class="nodeOrder">${nodeNum(i)}</span>${icon(p.id)}
        <span class="nodeText"><b>${esc(label(p))}</b><small>${invalid ? '请检查 · ' : ''}${sizeLabel()}</small></span>
        <span class="nodeGrip" aria-hidden="true">⠿</span></button>`;
    }).join('');
    rail.innerHTML = start + items + `<div class="flowPort">${icon('download')} 输出 <small>${sizeLabel()}</small></div>`;
    if (reveal) {
      const el = rail.querySelector('[aria-pressed=true]');
      if (el) el.scrollIntoView({
        block: 'nearest',
        inline: 'nearest'
      });
    }
  }
  function update(changed = false) {
    note('');
    if (changed) checkpoint();
    if (!ops.length || viewMode === 'original' && changed) viewMode = 'final';
    drawList(true);
    inspector();
    syncUndo();
    schedule();
  }
  function edit(slider = null) {
    note('');
    checkpoint(slider);
    drawList();
    if (viewMode === 'original') viewMode = 'final';
    schedule(95);
  }
  function move(from, to) {
    if (from < 0 || to < 0 || from >= ops.length || to >= ops.length || from === to) return;
    ops.splice(to, 0, ops.splice(from, 1)[0]);
    selected = to;
    update(true);
  }
  const rail = $('flowList');
  rail.onclick = e => {
    const b = e.target.closest('[data-node]');
    if (!b) return;
    selected = +b.dataset.node;
    previous.selected = selected;
    viewMode = 'step';
    update();
  };
  rail.ondragstart = e => {
    const b = e.target.closest('[data-node]');
    if (!b) return;
    dragging = +b.dataset.node;
    e.dataTransfer.setData('text/plain', String(dragging));
    e.dataTransfer.effectAllowed = 'move';
  };
  rail.ondragover = e => {
    const b = e.target.closest('[data-node]');
    if (!b || dragging < 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    for (const n of rail.children) n.classList.toggle('dropHere', b === n);
  };
  rail.ondragend = () => {
    dragging = -1;
    for (const n of rail.children) n.classList.remove('dropHere');
  };
  rail.ondrop = e => {
    e.preventDefault();
    const b = e.target.closest('[data-node]');
    if (b) move(dragging, +b.dataset.node);
    rail.ondragend();
  };
  $('flowAdd').onchange = e => {
    const id = e.target.value;
    e.target.value = '';
    if (!Object.hasOwn(tools, id) || ops.length >= flowLimit) return;
    let wh;
    try {
      wh = processedSize(source, ops);
    } catch {
      wh = [source.w, source.h];
    }
    const next = {
      ...operation(makeOp(id, ...wh))
    };
    ops.push(next);
    selected = ops.length - 1;
    viewMode = 'final';
    update(true);
  };
  $('flowClear').onclick = () => {
    ops = [];
    selected = -1;
    update(true);
  };
  function inspector() {
    const head = $('flowNodeHead'),
      root = $('flowParams'),
      p = active();
    $('flowDetail').scrollTop = 0;
    root.replaceChildren();
    if (!p) {
      head.innerHTML = '<b>从模板开始</b><p>选一个常用流程，或点击“添加节点”选择工具。点击节点可查看该步结果。</p>' + presets.map((flow, i) => `<button class="flowExample" data-preset="${i}"><b>${flow.name}</b><small>${flow.operations.map(p => tools[p.id].name).join(' → ')}</small></button>`).join('');
      for (const b of head.querySelectorAll('[data-preset]')) b.onclick = () => loadRecipe(presets[+b.dataset.preset], 'p' + b.dataset.preset);
      return;
    }
    head.innerHTML = `<div class="flowHeading">${icon(p.id)}<b>${tools[p.id].name}</b><span class="grow"></span>
      <label><input id="flowEnabled" type="checkbox" ${p.muted ? '' : 'checked'}> 启用</label></div>
      <div id="flowButtons"><button id="nodeUp" ${selected === 0 ? 'disabled' : ''}>上移</button>
      <button id="nodeDown" ${selected === ops.length - 1 ? 'disabled' : ''}>下移</button>
      <button id="nodeCopy" ${ops.length >= flowLimit ? 'disabled' : ''}>复制</button>
      <button id="nodeRemove" class="danger">移除</button></div>`;
    $('nodeUp').onclick = () => move(selected, selected - 1);
    $('nodeDown').onclick = () => move(selected, selected + 1);
    $('nodeRemove').onclick = () => {
      ops.splice(selected, 1);
      selected = Math.min(ops.length - 1, selected);
      update(true);
    };
    $('nodeCopy').onclick = () => {
      ops.splice(selected + 1, 0, cloneNodes([p])[0]);
      selected++;
      update(true);
    };
    $('flowEnabled').onchange = e => {
      if (e.target.checked) delete p.muted;else p.muted = true;
      update(true);
    };
    if (p.id === 'perspective') root.innerHTML = '<button class="btn" id="flowCorners">在图上选取四角</button>';
    if ($('flowCorners')) $('flowCorners').onclick = () => cornerDialog(source, ops.slice(0, selected), p, next => {
      Object.assign(p, next);
      update(true);
    });
    if (p.id === 'kernel') {
      kernelEditor(root, p, edit, false);
      return;
    }
    const fields = tools[p.id].fields.filter(f => f.key !== 'edit' && visible(f.key, p));
    const id = k => 'node-' + k;
    function syncFields() {
      for (const f of fields) {
        const k = f.key,
          el = $(id(k));
        if (f.type === 'flag') {
          el.checked = p[k];
          continue;
        }
        el.value = p[k];
        if (k === 'height' && p.id === 'resize' && p.lock) {
          const before = size(source, ops.slice(0, selected));
          el.value = dims(...before, {
            ...p,
            muted: false
          })[1];
          el.disabled = true;
        }
        if (f.type !== 'range') continue;
        const slider = $('slide-' + k);
        if (p.id === 'crop' && ['width', 'height'].includes(k)) slider.max = el.max = 100 - p[k === 'width' ? 'x' : 'y'];
        slider.value = p[k];
        const pct = x => (x - f.min) * 100 / Math.max(1, Number(slider.max) - f.min) + '%';
        slider.style.setProperty('--a', pct(Math.min(p[k], Math.max(f.min, 0))));
        slider.style.setProperty('--z', pct(Math.max(p[k], Math.max(f.min, 0))));
      }
    }
    for (const f of fields) {
      const k = f.key;
      const attrs = `id="${id(k)}" data-field="${k}"`;
      const control = f.type === 'asset' ? assetMenu(id(k), f, p) : f.type === 'select' ? menu(id(k), f.opts, p[k], f.label) : f.type === 'flag' ? `<input ${attrs} type="checkbox">` : `<input ${attrs} type="number" min="${f.min}" max="${f.max}" step="1">`;
      const row = `<div class="row"><label for="${id(k)}">${f.label}</label>${control}</div>`;
      root.insertAdjacentHTML('beforeend', f.type === 'range' ? `<div class="range">${row}<input type="range" id="slide-${k}" min="${f.min}" max="${f.max}" aria-label="${f.label}滑块"></div>` : row);
      const change = e => {
        const el = e.target;
        if (el.type === 'number' && (!el.validity.valid || !el.value)) {
          syncFields();
          note('请输入 ' + el.min + ' 到 ' + el.max + ' 的整数，已保留原值。');
          return;
        }
        if (p.id === 'resize' && k === 'lock' && !el.checked) p.height = clamp(Number($(id('height')).value), 1, 8192);
        p[k] = f.type === 'flag' ? el.checked : typeof f.v === 'number' ? Number(el.value) : el.value;
        if (vision.has(p.id)) vision.pair(p, k);
        if (p.id === 'crop') {
          p.width = Math.min(100 - p.x, p.width);
          p.height = Math.min(100 - p.y, p.height);
        }
        if (['mode', 'method', 'lock', 'mask', 'layer'].includes(k)) {
          inspector();
          $(id(k))?.focus({
            preventScroll: true
          });
        } else syncFields();
        edit(el.type === 'range' ? el : null);
      };
      $(id(k)).onchange = change;
      $(id(k)).onkeydown = e => {
        if (e.key === 'Enter' && e.target.type === 'number') e.target.blur();
      };
      if (f.type === 'range') {
        $('slide-' + k).oninput = change;
        $('slide-' + k).onchange = () => {
          lastSlider = null;
        };
      }
    }
    syncFields();
    const help = p.id === 'crop' ? '按输入图百分比裁剪，再翻转和旋转。' : tools[p.id].note;
    if (help) root.insertAdjacentHTML('beforeend', `<p class="dim">${help}</p>`);
  }

  // Template persistence is optional, and independent of image state.
  function choices(value = '') {
    const group = (title, items, prefix) => items.length ? `<optgroup label="${title}">${items.map((t, i) => `<option value="${prefix + i}">${esc(t.name)}</option>`).join('')}</optgroup>` : '';
    $('flowPick').innerHTML = '<option value="">载入流程模板…</option>' + group('内置模板', presets, 'p') + group('本机模板', local, 's');
    $('flowPick').value = value;
    $('flowDelete').hidden = !value.startsWith('s');
    $('flowDelete').textContent = '删除模板';
  }
  function loadRecipe(item, key = '') {
    ops = cloneNodes(item.operations);
    selected = 0;
    viewMode = 'final';
    $('flowName').value = item.name;
    choices(key);
    update(true);
    note('已载入「' + item.name + '」，可撤销此次编辑。');
  }
  $('flowPick').onchange = e => {
    const key = e.target.value;
    if (!key) {
      choices();
      return;
    }
    loadRecipe((key[0] === 'p' ? presets : local)[Number(key.slice(1))], key);
  };
  let storageValue;
  function persist(list) {
    if (localStorage.getItem(flowKey) !== storageValue) throw Error('其他页面已更新模板，请重新打开流程编排。');
    const json = JSON.stringify(list);
    localStorage.setItem(flowKey, json);
    local = list;
    storageValue = json;
  }
  $('flowSave').onclick = () => {
    try {
      if (!$('flowName').value.trim()) throw Error('请先填写流程名称。');
      const item = portableFlow(recipe());
      if (local.some(x => x.name === item.name)) throw Error('本机已有同名模板，请换一个名称另存。');
      persist([...local, item]);
      choices('s' + (local.length - 1));
      note('已保存至本机浏览器，仅包含节点和参数。');
    } catch (e) {
      note(e.message + ' 也可导出 JSON。');
    }
  };
  $('flowDelete').onclick = e => {
    const key = $('flowPick').value;
    if (!key.startsWith('s')) return;
    if (e.currentTarget.textContent !== '确认删除') {
      e.currentTarget.textContent = '确认删除';
      note('再次点击将删除本机模板「' + local[Number(key.slice(1))].name + '」。');
      return;
    }
    try {
      persist(local.filter((item, i) => i !== Number(key.slice(1))));
      choices();
      note('已删除本机模板，画面上的流程仍可编辑。');
    } catch (e) {
      note(e.message);
    }
  };
  $('flowExport').onclick = () => {
    try {
      const item = portableFlow(recipe());
      const asFile = space => new Blob([JSON.stringify(item, null, space)], {
        type: 'application/json'
      });
      let file = asFile(2);
      if (file.size > flowBytes) file = asFile(0);
      if (file.size > flowBytes) throw Error('模板超过 64 KiB，请减少节点后再导出。');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = item.name.replace(/[^\p{L}\p{N}_ -]/gu, '_') + '.pixellab.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      note('已生成流程 JSON，仅包含名称、节点和参数。');
    } catch (e) {
      note(e.message);
    }
  };
  $('flowImport').onclick = () => $('flowFile').click();
  $('flowFile').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const revision = serial;
    try {
      if (file.size > flowBytes) throw Error('流程文件超过 64 KiB。');
      const data = decodeFlow(await file.text());
      if (!live()) return;
      if (revision !== serial) throw Error('读取期间流程发生了变化，请重新导入。');
      loadRecipe(data);
    } catch (e) {
      if (live()) note(e.message);
    }
  };
  let baseline = null;
  $('flowCompare').onclick = () => {
    if (!live()) return;
    try {
      const branch = captureBranch(source, ops);
      openComparison(source, branch, {
        initial: captureBranch(source, original),
        baseline,
        pin(value) {
          baseline = value;
          $('flowCompare').classList.toggle('pinned', !!value);
        },
        adopt(value) {
          ops = cloneNodes(value.ops);
          selected = ops.length - 1;
          viewMode = 'final';
          choices();
          update(true);
          note('已将所选方案载入流程，可撤销。');
        }
      });
    } catch (e) {
      issue(e.message);
    }
  };
  $('flowApply').onclick = () => {
    if (!live() || !valid || !$('flowTargets').hidden) return;
    try {
      const list = targets();
      installFlow(list, recipe());
      closeFlow();
      if (list.includes(source)) {
        fit = true;
        mode = 'result';
        rerender();
      }
      tray();
      toast('已应用流程 · ' + list.length + ' 张，可撤销');
    } catch (e) {
      issue(e.message);
    }
  };
  try {
    storageValue = localStorage.getItem(flowKey);
    local = JSON.parse(storageValue || '[]').map(portableFlow);
  } catch {
    storeReady = false;
  }
  choices();
  update();
  if (!storeReady) note('本机存储不可用或模板损坏，请使用 JSON 导入导出。');
};
