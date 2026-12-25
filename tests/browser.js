"use strict";

// Use only generated local fixtures. Never submit user files, credentials or analytics.
// This runs against the actual editor in a same-origin frame, including its Worker.
const log = document.getElementById('log');
const statusEl = document.getElementById('status');
const frame = document.getElementById('client');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ok = (cond, msg) => {
  if (!cond) throw Error(msg);
};
const done = msg => {
  const li = document.createElement('li');
  li.textContent = msg;
  log.append(li);
};
async function until(predicate, name) {
  const end = Date.now() + 12000;
  while (!predicate()) {
    if (Date.now() > end) throw Error('等待超时 · ' + name);
    await wait(30);
  }
}

function synthetic(w, h, grayRow, alpha = 255) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    p = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = grayRow[i % w] ?? grayRow[0];
    p.data.set([v, v, v, alpha], 4 * i);
  }
  g.putImageData(p, 0, 0);
  return new Promise(resolve => c.toBlob(resolve));
}

async function decoded(blob) {
  const b = await createImageBitmap(blob),
    c = canvas(b.width, b.height);
  ctx(c).drawImage(b, 0, 0);
  b.close();
  return pixels(c);
}

async function verifyZip(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer()),
    v = new DataView(bytes.buffer);
  const files = [],
    td = new TextDecoder();
  let i = 0;
  while (v.getUint32(i, true) === 0x04034b50) {
    const n = v.getUint16(i + 26, true),
      size = v.getUint32(i + 18, true);
    const name = td.decode(bytes.slice(i + 30, i + 30 + n));
    const img = await decoded(blob.slice(i + 30 + n, i + 30 + n + size, 'image/png'));
    files.push([name, img.width, img.height]);
    i += 30 + n + size;
  }
  ok(v.getUint32(i, true) === 0x02014b50 && v.getUint16(bytes.length - 12, true) === files.length, 'ZIP 目录不一致');
  return files;
}

async function suite() {
  const violations = [];
  const offlineTest = new URLSearchParams(location.search).has('offline');
  const version = offlineTest ? (await (await fetch('../VERSION')).text()).trim() : '';
  let appURL = '../dist/';
  // Load the offline artifact as a self-contained Blob. This keeps the
  // fixture in the same origin and exercises it without a base directory.
  if (offlineTest) {
    const suffix = new URLSearchParams(location.search).get('offline') === 'raw' ? '.txt' : '.html';
    const response = await fetch('../out/PixelLab-' + version + '-offline' + suffix);
    if (!response.ok) throw Error('请先运行 python3 scripts/release.py');
    const bytes = await response.arrayBuffer();
    const end = new TextDecoder().decode(bytes.slice(-40)).trim();
    ok(end.endsWith('</html>'), '站点改写了离线包，请在不修改 HTML 的本机静态服务下测试');
    appURL = URL.createObjectURL(new Blob([bytes], {
      type: 'text/html'
    }));
  }
  await new Promise(resolve => {
    frame.onload = resolve;
    frame.src = appURL;
  });
  if (offlineTest) URL.revokeObjectURL(appURL);
  const w = frame.contentWindow,
    d = w.document;
  d.addEventListener('securitypolicyviolation', e => {
    const detail = [e.blockedURI, e.effectiveDirective, e.sourceFile?.split('/').pop(), e.lineNumber, e.columnNumber, e.target?.nodeName].join(' ');
    violations.push(detail);
    done('策略拦截 · ' + detail);
  });
  w.addEventListener('error', e => violations.push(e.message));
  w.addEventListener('unhandledrejection', e => violations.push(String(e.reason)));
  const el = id => d.getElementById(id),
    all = q => Array.from(d.querySelectorAll(q));
  const click = id => {
    const node = el(id);
    ok(node && !node.disabled, '按钮不可用 ' + id);
    node.click();
  };
  const change = (id, value) => {
    el(id).value = String(value);
    el(id).dispatchEvent(new w.Event('change', {
      bubbles: true
    }));
  };
  const ready = () => until(() => el('viewport').getAttribute('aria-busy') === 'false' && !el('frame').hidden, '预览');
  const tool = async id => {
    d.querySelector('[data-tool="' + id + '"]').click();
    await ready();
  };
  const image = async i => {
    all('.thumb')[i].click();
    await ready();
  };
  const text = id => el(id)?.textContent || '';
  const importFiles = files => {
    const dt = new w.DataTransfer();
    files.forEach(f => dt.items.add(f));
    el('files').files = dt.files;
    el('files').dispatchEvent(new w.Event('change'));
  };
  // Observe the would-be download without creating files on the user's device.
  const downloads = [];
  w.HTMLAnchorElement.prototype.click = function () {
    ok(this.protocol === 'blob:', '非本地下载');
    downloads.push({
      name: this.download,
      blob: fetch(this.href).then(r => r.blob())
    });
  };
  await until(() => all('.thumb').length === 5 && !el('export').disabled, '首屏 5 图');
  await ready();
  ok(text('size') === '1536 × 1024 px', '示例尺寸');
  done('首屏、同源资源和五张示例图');
  const local = new File([await synthetic(3, 3, [10, 10, 50])], 'edge.png', {
    type: 'image/png'
  });
  const small = new File([await synthetic(12, 8, [40, 120, 235])], 'edge.png', {
    type: 'image/png'
  });
  const alpha = new File([await synthetic(9, 6, [30], 0)], '透明.png', {
    type: 'image/png'
  });
  const wide = new File([await synthetic(5000, 4, [80])], '长图.png', {
    type: 'image/png'
  });
  importFiles([small, local, alpha, wide, new File(['broken'], '坏图.png', {
    type: 'image/png'
  })]);
  await until(() => el('modal').open, '导入结果');
  ok(all('.thumb').length === 4 && text('modal').includes('坏图.png'), '混合导入');
  click('close');
  await ready();
  done('A01 · 混合导入，同时保留两张同名图');
  await tool('resize');
  ok(text('size') === '9 × 6 px', '缩放尺寸');
  await tool('sharp');
  ok(text('viewHistory').includes('0 步'), '丢弃默认值');
  await tool('adjust');
  change('f-bright', 12);
  await image(1);
  click('learn');
  await image(0);
  ok(+el('f-bright').value === 12, '独立草稿');
  click('work');
  await tool('color');
  ok(text('viewHistory').includes('1 步'), '自动应用');
  click('reset');
  await ready();
  click('undo');
  await ready();
  ok(text('viewHistory').includes('0 步') && !el('redo').disabled, '撤销');
  click('redo');
  await ready();
  click('undo');
  await ready();
  done('A02–05 · 默认预览、切图、切模式、自动应用与撤销重做');
  await image(1);
  await tool('color');
  click('apply');
  await ready();
  await image(0);
  await tool('resize');
  click('batch');
  ok(text('targets').includes('1 步 → 2 步'), '追加保留');
  click('replace');
  ok(text('explain').includes('替换'), '替换提示');
  click('ok');
  await image(1);
  ok(text('size') === '2 × 2 px', '批量结果');
  await tool('sharp');
  change('f-amount', 72);
  await ready();
  click('unbatch');
  ok(text('dialogTitle').includes('预览'), '撤销冲突提示');
  click('cancel');
  ok(+el('f-amount').value === 72, '取消保留');
  click('unbatch');
  click('ok');
  await ready();
  ok(text('size') === '3 × 3 px' && text('viewHistory').includes('1 步'), '整批撤销');
  click('redo');
  await ready();
  click('undo');
  await ready();
  done('A06–09 · 追加、替换、目标冲突、整批恢复');
  await image(0);
  change('f-scale', 200);
  await ready();
  click('batch');
  ok(el('ok').disabled && text('error').includes('长图'), '超限应阻止整批');
  click('all');
  ok(el('ok').disabled, '空选择');
  click('cancel');
  change('f-scale', 75);
  await ready();
  done('A10 · 超限目标定位与空选择');
  click('manage');
  all('.sel')[0].click();
  all('.sel')[1].click();
  click('ok');
  ok(text('manifest').includes('edge_PixelLab_2.png'), '同名去重');
  click('ok');
  await until(() => downloads.length === 1, '导出 ZIP');
  const zipped = await verifyZip(await downloads[0].blob);
  ok(JSON.stringify(zipped) === JSON.stringify([['edge_PixelLab.png', 9, 6], ['edge_PixelLab_2.png', 3, 3]]), 'ZIP 尺寸 ' + JSON.stringify(zipped));
  await ready();
  ok(text('draftState').includes('参数已修改'), '导出应保留草稿');
  done('A11–12 · 导出所选，读取 ZIP 目录、文件名和成图尺寸');
  await image(2);
  for (const format of ['png', 'jpeg', 'webp']) {
    const n = downloads.length;
    click('export');
    change('format', format);
    click('ok');
    await until(() => downloads.length > n || text('error'), '编码 ' + format);
    if (format === 'webp' && text('error')) {
      click('close');
      continue;
    }
    const img = await decoded(await downloads[n].blob);
    ok(format === 'jpeg' ? img.data[0] > 250 && img.data[3] === 255 : img.data[3] === 0, '透明度 ' + format);
    await ready();
  }
  const count = downloads.length;
  click('export');
  change('scope', 'all');
  click('ok');
  click('cancel');
  await ready();
  ok(downloads.length === count, '取消后不能下载');
  done('A13–14 · PNG 与 WebP 透明度、JPEG 白底、取消后无下载');
  for (const width of [360, 390, 810, 1024, 1440]) {
    frame.width = width;
    await wait(70);
    click('export');
    change('scope', 'all');
    await wait(30);
    ok(d.documentElement.scrollWidth <= width + 1, '页面溢出 ' + width);
    ok(el('modal').scrollWidth <= el('modal').clientWidth + 1, '弹窗溢出 ' + width);
    click('cancel');
  }
  frame.width = 1080;
  for (let i = 0; i < 16; i++) all('.thumb')[i % 3].click();
  await ready();
  ok(text('filename') === 'edge.png' && text('size') === '9 × 6 px', '快速切图');
  done('A15–16 · 五档宽度布局和连续切图');
  await image(1);
  click('learn');
  for (const {
    dataset: {
      tool: id
    }
  } of all('.tool')) {
    await tool(id);
    ok(!el('lesson').hidden && text('lesson').length > 30, '未显示原理 ' + id);
  }
  done('二十一个工具均能加载教学面板');
  await tool('kernel');
  ok(!el('convLab').hidden, '卷积演算未出现');
  d.querySelector('.kPatch [data-pos="4"]').click();
  ok(text('kAt') === '(1, 1)' && text('kFinal').includes('最终值 20'), '卷积中心值 ' + text('kFinal'));
  click('kDot');
  click('kNext');
  ok(text('kOps').includes('累计 30'), '逐格乘积');
  change('kRead', 2);
  click('kPrev');
  click('kHome');
  await until(() => text('kOps').includes('2 / 9'), '卷积播放');
  click('kPlay');
  await wait(660);
  ok(text('kOps').includes('2 / 9'), '卷积暂停');
  click('kScan');
  click('kNext');
  ok(text('kFinal').includes('最终值 40'), '移动窗口');
  const beforeK = downloads.length;
  click('export');
  change('format', 'png');
  click('ok');
  await until(() => downloads.length > beforeK, '卷积导出');
  const kPNG = await decoded(await downloads[beforeK].blob);
  ok(kPNG.data[16] === 20 && kPNG.data[20] === 40, '卷积导出像素');
  await ready();
  change('kPreset', 'wide');
  await ready();
  ok(all('.kCell').length === 25 && all('#kWeights button').length === 25, '5×5 卷积核');
  change('kdivisor', 0);
  ok(el('kdivisor').value === '256' && text('kError').includes('保留'), '非法除数');
  for (const width of [360, 810, 1080]) {
    frame.width = width;
    await wait(100);
    ok(d.documentElement.scrollWidth <= width + 1 && el('convLab').scrollWidth <= el('convLab').clientWidth + 1, '卷积面板溢出 ' + width);
  }
  click('kClear');
  await ready();
  ok(el('kNormalize').disabled, '零和归一化');
  const centerK = all('.kCell')[12];
  centerK.value = '2';
  centerK.dispatchEvent(new w.Event('change'));
  click('kNormalize');
  await ready();
  ok(+el('kdivisor').value === 2, '自定义归一化');
  click('reset');
  await ready();
  done('K04–06 · 滑窗、逐格乘加、暂停、自定义核、尺寸、非法输入和 PNG 像素');
  await tool('edge');
  const rect = el('frame').getBoundingClientRect();
  const center = {
    clientX: rect.x + rect.width / 2,
    clientY: rect.y + rect.height / 2,
    pointerId: 1,
    bubbles: true
  };
  // The center is sampled using a real frame coordinate, without mutating editor state.
  const saved = el('frame').setPointerCapture;
  el('frame').setPointerCapture = () => {};
  for (const name of ['pointerdown', 'pointerup']) el('frame').dispatchEvent(new w.PointerEvent(name, center));
  el('frame').setPointerCapture = saved;
  await until(() => text('stageLabel').includes('(1, 1)'), '取样点');
  ok(text('finalCalc').includes('最终灰度 192'), '取样读数 ' + text('finalCalc'));
  click('fixed');
  click('nextLab');
  ok(text('formula').includes('= -10'), '首乘积');
  for (let i = 1; i < 9; i++) click('nextLab');
  ok(text('formula').includes('160'), '累计');
  click('prevLab');
  ok(text('formula').includes('110'), '回退');
  click('gy');
  ok(text('steps').startsWith('0'), '切方向');
  click('replayLab');
  await until(() => text('steps') === '1 / 9', '重播');
  click('playLab');
  await wait(700);
  ok(text('steps') === '1 / 9', '暂停');
  d.querySelector('[data-t="192"]').click();
  ok(text('finalCalc').includes('最终灰度 192'), '等于阈值');
  d.querySelector('[data-t="193"]').click();
  ok(text('finalCalc').includes('最终灰度 0'), '低于阈值');
  click('work');
  ok(+el('f-threshold').value === 30, '样例阈值污染');
  done('B04–07 · 取样、累加、回退、暂停与标准样例隔离');
  const n = downloads.length;
  click('export');
  click('ok');
  await until(() => downloads.length > n, '边缘导出');
  const edge = await decoded(await downloads[n].blob);
  ok(edge.data[16] === 192, '教学与导出不一致');
  done('B08 · 画面、教学读数、解码后的 PNG 中心灰度一致');
  await ready();
  const flowReady = () => until(() => el('flowCanvas')?.getAttribute('aria-busy') === 'false', '流程预览');
  const nodeAt = i => all('[data-node]')[i];
  const flowPixel = () => el('flowCanvas').getContext('2d').getImageData(1, 1, 1, 1).data[0];
  const sendJSON = async json => {
    const dt = new w.DataTransfer();
    dt.items.add(new w.File([json], 'test.json', {
      type: 'application/json'
    }));
    el('flowFile').files = dt.files;
    el('flowFile').dispatchEvent(new w.Event('change'));
  };
  click('flow');
  await flowReady();
  ok(flowPixel() === 192, '继承步骤与当前预览');
  click('flowClear');
  await flowReady();
  ok(el('flowApply').disabled && all('.flowExample').length === 4, '空流程');
  for (const tool of all('.tool')) {
    change('flowAdd', tool.dataset.tool);
    ok(el('flowParams').children.length > 0, '流程缺少参数 ' + tool.dataset.tool);
    click('nodeRemove');
  }
  change('flowPick', 'p0');
  await flowReady();
  ok(all('[data-node]').length === 3, '模板加载');
  const dragNode = (from, to) => {
    const transfer = new w.DataTransfer();
    const event = (type, el) => el.dispatchEvent(new w.DragEvent(type, {
      bubbles: true,
      cancelable: true,
      dataTransfer: transfer
    }));
    event('dragstart', nodeAt(from));
    event('dragover', nodeAt(to));
    event('drop', nodeAt(to));
  };
  dragNode(0, 2);
  ok(nodeAt(2).textContent.includes('灰度'), '拖动排序');
  click('flowUndo');
  nodeAt(1).click();
  await flowReady();
  ok(flowPixel() === 20 && all('#flowParams .kCell').length === 9, '中间步骤读数 ' + flowPixel());
  change('nodeKPreset', 'wide');
  await flowReady();
  ok(all('#flowParams .kCell').length === 25, '节点矩阵');
  for (const width of [360, 390, 600, 810, 1024, 1440]) {
    frame.width = width;
    await wait(90);
    const blocks = [d.documentElement, el('modal'), el('flowBar'), el('flowDetail'), el('flowGrid'), el('flowStage')];
    for (const block of blocks) ok(block.scrollWidth <= block.clientWidth + 1, '流程溢出 ' + width + ' ' + block.id + ' ' + block.scrollWidth + ' / ' + block.clientWidth);
  }
  frame.width = 1080;
  change('nodeKPreset', 'soft');
  click('nodeCopy');
  click('nodeUp');
  ok(all('[data-node]').length === 4 && nodeAt(1).getAttribute('aria-pressed') === 'true', '节点复制上移');
  click('nodeDown');
  click('nodeRemove');
  click('flowUndo');
  click('flowRedo');
  ok(all('[data-node]').length === 3, '节点移除和历史');
  click('flowOriginal');
  await flowReady();
  ok(flowPixel() === 10, '原图预览');
  click('cancel');
  await ready();
  ok(text('viewHistory').includes('1 步') && el('f-threshold').value === '30', '放弃流程应还原原草稿');
  done('F05 · 21 工具、四个模板、原图与节点预览、复制排序、撤销和六档宽度');
  click('flow');
  click('flowClear');
  change('flowAdd', 'kernel');
  change('flowAdd', 'color');
  change('node-method', 'invert');
  await flowReady();
  ok(flowPixel() === 235, '高斯再反色 ' + flowPixel());
  click('flowEnabled');
  await flowReady();
  ok(flowPixel() === 20, '停用节点预览');
  change('flowAdd', 'threshold');
  for (const n of [2, 5, 30, 100, 40, 10, 20, 19]) change('node-threshold', n);
  await flowReady();
  ok(flowPixel() === 255, '快速改参只显示最新结果');
  const testName = '自测-' + Date.now();
  el('flowName').value = testName;
  el('flowName').dispatchEvent(new w.Event('input'));
  const oldTemplate = downloads.length;
  click('flowExport');
  const json = await (await downloads[oldTemplate].blob).text(),
    recipe = JSON.parse(json);
  ok(recipe.name === testName && recipe.operations[1].muted && recipe.operations[2].threshold === 19 && !json.includes('edge.png'), '模板导出');
  const localOK = !el('flowSave').disabled;
  if (localOK) {
    click('flowSave');
    ok(text('flowNote').includes('已保存'), '本地存储写入');
  }
  click('cancel');
  click('flow');
  if (localOK) {
    const opt = all('#flowPick option').find(el => el.textContent === testName);
    ok(opt, '未找到已保存模板');
    change('flowPick', opt.value);
    ok(nodeAt(1).textContent.includes('已停用'), '停用状态丢失');
    click('flowDelete');
    click('flowDelete');
    ok(!all('#flowPick option').some(el => el.textContent === testName), '删除自测模板失败');
  }
  click('flowClear');
  await sendJSON(json);
  await until(() => all('[data-node]').length === 3, '导入 JSON');
  await flowReady();
  ok(flowPixel() === 255, '导入像素');
  await sendJSON('{"version":999}');
  await until(() => text('flowNote').includes('仅支持'), '拒绝非法模板');
  ok(all('[data-node]').length === 3 && flowPixel() === 255, '错误文件污染');
  done('F06 · 连续调参、停用效果、JSON 往返、拒绝无效导入' + (localOK ? '、本机模板保存与删除' : '、存储不可用降级'));
  change('flowAdd', 'resize');
  change('node-scale', 200);
  frame.width = 360;
  await wait(80);
  click('flowScope');
  click('all');
  ok(el('flowTargets').scrollWidth <= el('flowTargets').clientWidth + 1, '目标列表溢出');
  ok(text('flowTargets').includes('12 × 8 → 24 × 16') && text('flowTargets').includes('尺寸超限'), '目标尺寸预检');
  frame.width = 1080;
  ok(text('error').includes('长图') && el('flowApply').disabled, '流程超限批量阻止');
  click('all');
  ok(el('flowApply').disabled && text('error').includes('至少'), '空范围');
  all('.sel')[0].click();
  all('.sel')[1].click();
  click('targetDone');
  await flowReady();
  ok(text('flowSize').includes('6 × 6'), '放大预览尺寸');
  click('nodeRemove');
  await flowReady();
  click('flowApply');
  await ready();
  ok(text('viewHistory').includes('3 步'), '流程替换步骤');
  const fileIndex = downloads.length;
  click('export');
  change('format', 'png');
  click('ok');
  await until(() => downloads.length > fileIndex, '流程 PNG 导出');
  const flowImage = await decoded(await downloads[fileIndex].blob);
  ok(flowImage.data[16] === 255 && flowImage.data[12] === 0, '流程 PNG 与串行计算不符');
  await ready();
  await image(0);
  ok(text('viewHistory').includes('3 步') && text('size') === '12 × 8 px', '第二张应用结果');
  click('unbatch');
  await ready();
  ok(text('size') === '9 × 6 px', '批量撤销保留缩放草稿');
  await image(1);
  ok(el('f-threshold').value === '30', '恢复编辑草稿');
  click('redo');
  await ready();
  click('flow');
  await flowReady();
  ok(nodeAt(1).textContent.includes('已停用') && flowPixel() === 255, '已应用流程重新打开 ' + nodeAt(1).textContent + ' · ' + flowPixel() + ' · ' + el('flowCanvas').width + ' × ' + el('flowCanvas').height + ' · ' + el('node-threshold').value + ' · ' + text('flowSize'));
  click('cancel');
  click('undo');
  await ready();
  done('F07 · 目标预检、批量替换、PNG 像素、草稿恢复、重做与重新打开');
  click('flow');
  change('flowPick', 'p2');
  change('node-mode', 'px');
  change('node-width', 6);
  ok(+el('node-height').value === 6, '锁定高度');
  click('flowEnabled');
  click('flowFinal');
  await flowReady();
  ok(text('flowSize').includes('3 × 3'), '停用几何变换');
  click('flowEnabled');
  click('flowFinal');
  await flowReady();
  ok(text('flowSize').includes('6 × 6'), '启用几何变换');
  change('flowPick', 'p1');
  await flowReady();
  ok(!el('flowApply').disabled, '黑白文稿');
  change('flowPick', 'p3');
  await flowReady();
  ok(!el('flowApply').disabled, '暖色胶片');
  click('cancel');
  for (let i = 0; i < 4; i++) {
    click('flow');
    click('cancel');
  }
  click('flow');
  await flowReady();
  ok(el('flowCanvas').width === 3 && flowPixel() === 192, '快速重开时保留画布');
  click('cancel');
  done('F08 · 内置模板、停用几何变换、宽高锁定、重复打开与关闭');
  // Exercise the actual deployment (external script or embedded Blob).
  const worker = w.makeWorker();
  try {
    let seq = 0;
    for (const [w, h, row, t, inv, value] of [[1, 1, [10], 30, false, 0], [3, 3, [10, 10, 10], 30, false, 0], [3, 3, [10, 10, 50], 30, false, 192], [3, 3, [10, 10, 50], 192, false, 192], [3, 3, [10, 10, 50], 193, false, 0], [3, 3, [10, 10, 50], 30, true, 63], [3, 3, [0, 0, 255], 30, false, 255]]) {
      const j = {
        kind: 'preview',
        uid: ++seq,
        file: await synthetic(w, h, row),
        ops: [],
        op: {
          ...makeOp('edge'),
          threshold: t,
          invert: inv
        },
        pt: [.5, .5]
      };
      const message = new Promise((resolve, reject) => {
        worker.onmessage = e => e.data.error ? reject(Error(e.data.error)) : resolve(e.data.val);
        worker.onerror = e => reject(Error(e.message));
      });
      worker.postMessage({
        seq,
        j
      });
      const [off, main] = await Promise.all([message, run(j)]);
      ok(main.sample.dst.rgb[0] === value && main.data.data.every((v, i) => v === off.data.data[i]), '线程结果不同 ' + seq);
    }
    for (const [width, height, channel, mode, border] of [[1, 1, 'gray', 'high', 'periodic'], [17, 11, 'rgb', 'boost', 'periodic'], [19, 7, 'gray', 'low', 'reflect']]) {
      const j = {
        kind: 'preview',
        uid: ++seq,
        file: await synthetic(width, height, [20, 50, 210]),
        ops: [],
        op: {
          ...makeOp('frequency'),
          channel,
          mode,
          border,
          method: 'butter'
        },
        pt: [.5, .5],
        revision: seq
      };
      const task = new Promise((resolve, reject) => {
        worker.onmessage = e => e.data.error ? reject(Error(e.data.error)) : resolve(e.data.val);
        worker.onerror = e => reject(Error(e.message));
      });
      worker.postMessage({
        seq,
        j
      });
      const [main, off] = await Promise.all([run(j), task]);
      ok(main.data.data.every((v, i) => v === off.data.data[i]), '频域像素线程差异');
      const a = main.info.spectra,
        b = off.info.spectra;
      ok(a.length === b.length && a.every((s, k) => s.index.every((idx, i) => idx === b[k].index[i] && Math.abs(s.re[i] - b[k].re[i]) < 1e-7 && Math.abs(s.im[i] - b[k].im[i]) < 1e-7)), '频谱线程差异');
    }
    done('S09 · 主线程与 Worker 的频域像素和复数频谱一致');
    const f = vision.fixture(),
      c = canvas(f.width, f.height);
    ctx(c).putImageData(new ImageData(f.data, f.width, f.height), 0, 0);
    const file = await encode(c);
    function workerJob(j) {
      return new Promise((resolve, reject) => {
        worker.onmessage = e => e.data.error ? reject(Error(e.data.error)) : resolve(e.data.val);
        worker.onerror = e => reject(Error(e.message));
        worker.postMessage({
          seq,
          j
        });
      });
    }
    for (const id of ['canny', 'houghLine', 'houghCircle', 'components', 'contours']) {
      const j = {
        kind: 'preview',
        uid: ++seq,
        file,
        ops: [],
        op: makeOp(id),
        pt: [.5, .5],
        revision: seq
      };
      const [main, off] = await Promise.all([run(j), workerJob(j)]);
      const a = main.info.cv,
        b = off.info.cv;
      ok(main.data.data.every((v, i) => v === off.data.data[i]), '视觉像素线程差异 ' + id);
      ok(JSON.stringify([a.stats, a.items]) === JSON.stringify([b.stats, b.items]), '测量线程差异 ' + id);
      ok(a.frames.length === b.frames.length && a.frames.every((f, i) => f.key === b.frames[i].key && f.data.length === b.frames[i].data.length && f.data.every((v, k) => v === b.frames[i].data[k])), '步骤线程差异 ' + id);
      const pickJob = {
        kind: 'pick',
        uid: j.uid,
        revision: seq,
        pt: [299.5 / 400, 84.5 / 256]
      };
      const [left, right] = await Promise.all([run(pickJob), workerJob(pickJob)]);
      ok(!!left.visionPoint && JSON.stringify(left.visionPoint) === JSON.stringify(right.visionPoint), '跨线程像素取样 ' + id);
      if (id === 'contours') ok(right.visionPoint.border === 2, '孔洞边界取样');
      const stale = await workerJob({
        ...pickJob,
        revision: seq - 1
      });
      ok(stale === null, '过期取样应丢弃');
    }
    done('V09 · 五种算法主线程与 Worker 的输出、中间图、测量和重新取样一致');
    for (const op of [{
      ...makeOp('resize', 400, 256),
      method: 'cubic'
    }, {
      ...makeOp('affine'),
      ax: 28,
      skew: 40,
      order: 'rotateFirst'
    }, makeOp('perspective', 400, 256), {
      ...makeOp('blend'),
      layer: 42,
      mask: 'radial',
      mix: 'multiply'
    }]) {
      const j = {
        kind: 'preview',
        uid: ++seq,
        file,
        ops: [],
        op,
        pt: [.45, .63],
        revision: seq,
        assets: {
          42: await synthetic(40, 30, [120, 204, 30])
        }
      };
      const [main, off] = await Promise.all([run(j), workerJob(j)]);
      ok(main.data.data.every((v, i) => v === off.data.data[i]), '图形学线程输出 ' + op.id);
      ok(JSON.stringify(main.sample) === JSON.stringify(off.sample), '图形学线程取样 ' + op.id);
    }
    done('G09 · 变换与图层融合在 Worker 和主线程的像素及取样一致');
    const live = {
      kind: 'preview',
      uid: ++seq,
      file,
      ops: [],
      op: makeOp('components'),
      pt: [.5, .5],
      revision: seq
    };
    await workerJob(live);
    const pairJob = {
      kind: 'compare',
      uid: live.uid,
      file,
      ops: [],
      second: [{
        ...makeOp('blend'),
        layer: 7,
        opacity: 100
      }],
      assets: {
        7: await synthetic(20, 20, [80])
      }
    };
    const [pairMain, pairWorker] = await Promise.all([run(pairJob), workerJob(pairJob)]);
    ok(pairWorker.policy === 'exact' && pairWorker.a.image.data[0] === 18 && pairWorker.b.image.data[0] === 80, 'B 独立图层');
    for (const key of ['a', 'b']) ok(pairMain[key].image.data.every((v, i) => v === pairWorker[key].image.data[i]), '对比图跨线程差异');
    ok(JSON.stringify(pairMain.metrics) === JSON.stringify(pairWorker.metrics), '图像指标跨线程差异');
    const pick = await workerJob({
      kind: 'pick',
      uid: live.uid,
      revision: live.revision,
      pt: [.3, .3]
    });
    ok(pick?.visionPoint, '对比覆盖了工作台取样缓存');
    const up = {
      ...makeOp('resize', 400, 256),
      mode: 'px',
      lock: false,
      width: 2100,
      height: 2000,
      method: 'smooth'
    };
    const bigJob = {
      kind: 'compare',
      uid: live.uid,
      file,
      ops: [up],
      second: [up]
    };
    const big = await workerJob(bigJob);
    ok(big.policy === 'large' && !big.metrics && big.a.width === 2100 && big.b.height === 2000 && big.a.image.width === 1280, '大图未切换到预览模式');
    const full = await workerJob({
      ...bigJob,
      kind: 'export',
      type: 'image/png',
      quality: 1
    });
    const actual = await createImageBitmap(full.file);
    ok(actual.width === 2100 && actual.height === 2000, '大图导出误用缩略图');
    actual.close();
    if (new URLSearchParams(location.search).has('stress')) {
      const start20 = performance.now();
      const stress20 = await workerJob({
        kind: 'export',
        uid: 81001,
        file: await synthetic(2, 2, [42, 42]),
        ops: [{
          ...up,
          width: 4096,
          height: 4096
        }, {
          ...makeOp('color'),
          method: 'invert'
        }],
        type: 'image/png',
        quality: 1
      });
      const full20 = await createImageBitmap(stress20.file);
      const patch20 = canvas(1, 1);
      ctx(patch20).drawImage(full20, 4095, 4095, 1, 1, 0, 0, 1, 1);
      ok(full20.width === 4096 && full20.height === 4096 && pixels(patch20).data[0] === 213, '像素上限的 PNG 尾像素');
      full20.close();
      const elapsed20 = performance.now() - start20;
      let rejected20 = false;
      try {
        await workerJob({
          kind: 'export',
          uid: 81002,
          file,
          ops: [{
            ...up,
            width: 4097,
            height: 4096
          }],
          type: 'image/png',
          quality: 1
        });
      } catch (e) {
        rejected20 = e.message.includes('16,777,216');
      }
      ok(rejected20, '像素超限拦截');
      const next20 = await workerJob({
        kind: 'export',
        uid: 81003,
        file,
        ops: [],
        type: 'image/png',
        quality: 1
      });
      ok(next20.width === 400 && next20.height === 256, '超限后恢复');
      done('R05 · 4096² 放大反色 PNG 回读 ' + Math.round(elapsed20) + ' ms、超限及恢复');
    }
    done('D05 · Worker 对比和主线程指标一致，保留原取样缓存与独立图层');
  } finally {
    worker.terminate();
  }
  done('B01–03 · 六组样例和 1 × 1 边界在 Worker 与主线程逐字节一致');
  await ready();
  const batchImage = await synthetic(640, 480, [40, 100, 175]);
  const ten = Array.from({
    length: 10
  }, (_, i) => new File([batchImage], '多图测试_' + i + '_' + '很长的文件名'.repeat(10) + '.png', {
    type: 'image/png'
  }));
  importFiles(ten);
  await until(() => all('.thumb').length === 14 && !el('manage').disabled, '十张图导入');
  await ready();
  await tool('resize');
  frame.width = 360;
  await wait(80);
  click('batch');
  ok(el('modal').scrollWidth <= el('modal').clientWidth + 1, '长文件名导致弹窗溢出');
  click('all');
  for (const target of all('.target').slice(-9)) target.click();
  click('ok');
  click('manage');
  for (const box of all('.sel').slice(-10)) box.click();
  click('ok');
  const oldCount = downloads.length;
  click('ok');
  await until(() => downloads.length > oldCount, '十张图片批处理');
  const tenResults = await verifyZip(await downloads[oldCount].blob);
  ok(tenResults.length === 10 && tenResults.every(([, w, h]) => w === 480 && h === 360), '十图导出尺寸');
  frame.width = 1080;
  done('十张 640 × 480 逐图缩至 480 × 360，长文件名与批量 ZIP 验证');
  await ready();
  click('unbatch');
  await ready();
  click('manage');
  click('all');
  click('remove');
  click('ok');
  ok(all('.thumb').length === 0 && el('undo').disabled && el('export').disabled, '清空会话');
  click('spaceOpen');
  await until(() => el('sView')?.getAttribute('aria-busy') === 'false', '无图片时打开三维实验室');
  ok(el('s-material').querySelector('[value="photo"]').disabled && !el('sSend').disabled, '无图片时的材质选择');
  click('sClose');
  click('restore');
  await until(() => all('.thumb').length === 5 && !el('export').disabled, '恢复示例');
  done('清空列表后恢复示例，撤销栈已清空');
  await ready();
  await tool('frequency');
  ok(!el('spectrum').hidden && text('freqDims') === '1536 × 1024', '真实照片全尺寸频域预览');
  click('freqExample');
  await until(() => all('.thumb').length === 6 && text('filename') === '频率条纹.png', '独立条纹图');
  await ready();
  const readPixel = (x, y) => el('output').getContext('2d').getImageData(x, y, 1, 1).data[0];
  ok(text('freqDims') === '128 × 128' && text('freqRead').includes('直流分量'), '频谱中心定位');
  ok(readPixel(0, 0) === 188 && readPixel(0, 2) === 188 && readPixel(16, 0) === 68, '低通未保留粗条纹');
  click('freqPeak');
  ok(/频点 \(-?4, 0\)/.test(text('freqRead')), '主峰坐标 ' + text('freqRead'));
  click('freqExpand');
  ok(el('modal').open && text('waveText').includes('波长 32 像素'), '放大频谱波长');
  const wave = (id, x, y) => el(id).getContext('2d').getImageData(x, y, 1, 1).data[0];
  ok(wave('waveBefore', 0, 0) === wave('waveAfter', 0, 0) && wave('waveAfter', 16, 0) < 32, '主峰条纹分量');
  click('freqCut');
  await ready();
  ok(!el('modal').open && +el('f-cutoff').value === 7 && text('freqRead').includes('H = 1'), '截止频率不得误删所选低通频点');
  change('f-cutoff', 20);
  await ready();
  click('freqPhase');
  ok(el('freqPhase').getAttribute('aria-pressed') === 'true' && readPixel(0, 0) === 188, '相位切换影响成图');
  click('freqMagnitude');
  click('freqDC');
  el('freqIn').dispatchEvent(new w.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    bubbles: true
  }));
  ok(text('freqRead').includes('(1, 0)'), '键盘选频');
  const mapRect = el('freqMask').getBoundingClientRect();
  el('freqMask').dispatchEvent(new w.MouseEvent('click', {
    clientX: mapRect.x + mapRect.width * .5 + 1,
    clientY: mapRect.y + mapRect.height * .75 + 1,
    bubbles: true
  }));
  ok(!el('freqCut').disabled && text('freqRead').includes('H = 0'), '掩膜读数');
  click('freqExpand');
  ok(wave('waveAfter', 0, 0) === 128 && wave('waveAfter', 0, 5) === 128, '频率被截断应显示中灰');
  frame.width = 360;
  await wait(110);
  ok(el('modal').scrollWidth <= el('modal').clientWidth + 1, '小屏放大频谱溢出');
  el('modal').dispatchEvent(new w.Event('cancel', {
    cancelable: true
  }));
  ok(!el('modal').open && el('middle').contains(el('spectrum')) && !el('freqExpand').hidden, '退出放大视图');
  frame.width = 1080;
  click('freqCut');
  await ready();
  ok(+el('f-cutoff').value >= 48 && +el('f-cutoff').value <= 53, '按频点设截止频率');
  change('f-cutoff', 20);
  await ready();
  for (const width of [360, 390, 810, 1024, 1440]) {
    frame.width = width;
    await wait(100);
    for (const block of [d.documentElement, el('spectrum'), el('scroll')]) ok(block.scrollWidth <= block.clientWidth + 1, '频谱布局溢出 ' + width + ' ' + block.id + ' ' + block.scrollWidth + '/' + block.clientWidth);
    ok(el('viewport').getBoundingClientRect().height > 65, '画布高度不足 ' + width);
  }
  frame.width = 1080;
  done('S06 · 实际照片与双频条纹、幅度与相位、键盘和点击选频、五档宽度');
  change('f-mode', 'high');
  await ready();
  ok(readPixel(0, 0) === 164 && readPixel(16, 0) === 164 && readPixel(0, 2) === 92, '高通未提取细条纹');
  change('f-display', 'absolute');
  await ready();
  ok(readPixel(0, 0) === 36 && readPixel(0, 2) === 36, '绝对值显示');
  all('#freqSteps button')[1].click();
  ok(text('lesson').includes('|G|'), '频域滤波讲解');
  all('#freqSteps button')[2].click();
  ok(text('lesson').includes('实部贡献'), '频点贡献讲解');
  const pngIndex = downloads.length;
  click('export');
  change('format', 'png');
  click('ok');
  await until(() => downloads.length > pngIndex, '高通导出');
  const highPNG = await decoded(await downloads[pngIndex].blob);
  ok(highPNG.width === 128 && highPNG.data[0] === 36 && highPNG.data[128 * 4] === 0, '高通实际导出像素');
  await ready();
  change('f-mode', 'reconstruct');
  await ready();
  ok(!el('f-method') && text('freqEnergy').includes('最大误差') && readPixel(0, 0) === 224, '原样重建');
  change('f-channel', 'rgb');
  await ready();
  change('freqChannel', 2);
  ok(el('freqChannel').value === '2' && readPixel(0, 0) === 224, 'RGB 旁路');
  change('f-border', 'reflect');
  await ready();
  ok(text('freqDims') === '192 × 192' && text('size') === '128 × 128 px', '扩边后裁回');
  change('f-mode', 'boost');
  await ready();
  change('f-method', 'butter');
  await ready();
  change('f-order', 4);
  change('f-gain', 150);
  await ready();
  ok(el('freqChannel').value === '2' && readPixel(0, 0) > 224, '高频增强');
  done('S07 · 高通亮度、绝对值、PNG 像素、逆变换、镜像边界、RGB 与高频增强');
  click('flow');
  await flowReady();
  ok(nodeAt(0).textContent.includes('频域') && +el('node-order').value === 4, '流程继承频域参数');
  change('node-mode', 'low');
  change('node-method', 'ideal');
  change('node-border', 'periodic');
  change('node-cutoff', 20);
  await flowReady();
  ok(el('flowCanvas').getContext('2d').getImageData(0, 0, 1, 1).data[0] === 188, '流程频域预览');
  click('flowScope');
  all('.sel')[0].click();
  click('targetDone');
  click('flowApply');
  await ready();
  ok(el('spectrum').hidden && readPixel(0, 0) === 188 && text('viewHistory').includes('1 步'), '批量提交频域节点');
  click('unbatch');
  await ready();
  ok(!el('spectrum').hidden && el('f-mode').value === 'boost' && +el('f-gain').value === 150, '整批撤销恢复频域草稿');
  click('reset');
  await ready();
  ok(el('spectrum').hidden, '取消预览残留频谱');
  done('S08 · 频域节点参数、预览、批量替换、整批撤销和清理');
  await tool('canny');
  click('cvExample');
  await until(() => all('.thumb').length === 7 && text('filename') === '几何实验图.png', '独立几何实验图');
  await ready();
  ok(!el('cvLab').hidden && text('cvCount') === '1131 个边缘点' && text('cvExtra').includes('744 / 1570') && all('#cvSteps button').length === 7, 'Canny 步骤 ' + text('cvCount'));
  ok(text('cvSample').includes('Gx'), '点读梯度');
  all('#cvSteps button')[4].click();
  ok(text('cvStageName') === '双阈值' && text('cvDesc').includes('140'), '双阈值讲解');
  click('cvNext');
  ok(text('cvStageName') === '边缘连接', '下一步');
  click('cvPrev');
  click('close');
  change('f-high', 75);
  change('f-low', 81);
  ok(+el('f-high').value === 81 && +el('s-high').value === 81, '双阈值同步');
  change('f-high', 30);
  await ready();
  ok(+el('f-low').value === 30, '高阈值联动');
  click('reset');
  await ready();
  ok(el('cvLab').hidden, '取消须清理视觉分析');
  await tool('houghLine');
  ok(text('cvCount') === '8 条直线', '直线数量');
  all('#cvSteps button')[6].click();
  ok(text('cvDesc').includes('ρ') && el('cvLarge').width === 180, '直线参数空间');
  all('[data-cv-row]')[0].click();
  ok(text('cvStageName').includes('第 1 项') && text('modal').includes('239'), '直线定位');
  click('close');
  done('V10 · 几何实验、Canny 中间图和阈值联动、直线投票与定位');
  await tool('houghCircle');
  ok(text('cvCount') === '2 个圆' && readPixel(72, 72) === 26, '圆心叠加');
  click('work');
  ok(!el('cvSteps') && el('lesson').hidden && !el('cvLab').hidden, '工作模式精简摘要');
  click('learn');
  for (const width of [360, 390, 810, 1024, 1440]) {
    frame.width = width;
    await wait(95);
    for (const block of [d.documentElement, el('cvLab'), el('scroll')]) ok(block.scrollWidth <= block.clientWidth + 1, '视觉布局溢出 ' + width + ' ' + block.id);
    ok(el('viewport').getBoundingClientRect().height > 65, '画布高度不足 ' + width);
    click('cvOpen');
    ok(el('modal').scrollWidth <= el('modal').clientWidth + 1, '分析窗口溢出 ' + width);
    ok(all('[data-cv-row]').length === 2, '测量行数');
    click('close');
  }
  frame.width = 1080;
  click('cvOpen');
  all('[data-cv-row]')[0].click();
  const csvIndex = downloads.length;
  click('cvCsv');
  const csv = await (await downloads[csvIndex].blob).text();
  ok(csv.includes('72,72,39,100') && csv.includes('190,81,51,100') && csv.split('\r\n').length === 3, '圆检测 CSV');
  click('close');
  const expected = el('output').getContext('2d').getImageData(0, 0, 400, 256).data;
  const outIndex = downloads.length;
  click('export');
  change('format', 'png');
  click('ok');
  await until(() => downloads.length > outIndex, '圆检测导出');
  const exported = await decoded(await downloads[outIndex].blob);
  ok(exported.width === 400 && exported.height === 256 && expected.every((v, i) => v === exported.data[i]), '圆检测 PNG 与预览不符');
  await ready();
  change('f-maxRadius', 45);
  await ready();
  ok(text('cvCount') === '1 个圆' && readPixel(72, 72) === 26 && readPixel(190, 81) === 236, '缩小半径范围后不应将方块检测为圆');
  change('f-minRadius', 130);
  await ready();
  ok(+el('f-maxRadius').value === 130 && text('cvCount') === '0 个圆', '半径联动');
  click('cvOpen');
  ok(el('cvCsv').disabled && text('modal').includes('未找到圆'), '空检测提示');
  click('close');
  click('reset');
  await ready();
  done('V11 · 圆检测、五档宽度、工作和学习、CSV、PNG 全像素和空结果');
  await tool('components');
  ok(text('cvCount') === '5 个区域' && text('cvSample').includes('灰度'), '八连通');
  change('f-connect', 'four');
  await ready();
  ok(text('cvCount') === '6 个区域', '四连通');
  change('f-minArea', 1);
  await ready();
  ok(text('cvCount') === '7 个区域', '保留小方块');
  click('reset');
  await ready();
  await tool('contours');
  ok(text('cvCount') === '6 条轮廓', '轮廓数量');
  change('f-scope', 'holes');
  change('f-output', 'mask');
  await ready();
  ok(text('cvCount') === '1 条轮廓' && readPixel(299, 84) === 255 && readPixel(278, 84) === 0, '孔洞范围');
  click('cvOpen');
  ok(text('modal').includes('2491') && text('modal').includes('200'), '孔洞测量');
  click('close');
  done('V12 · 邻接方式、面积、孔洞轮廓范围与测量');
  click('flow');
  await flowReady();
  ok(el('node-scope').value === 'holes' && el('node-output').value === 'mask', '继承轮廓节点');
  change('flowAdd', 'houghCircle');
  change('node-maxRadius', 6);
  ok(+el('node-minRadius').value === 6 && +el('slide-minRadius').value === 6, '流程半径同步');
  click('nodeRemove');
  await flowReady();
  ok(el('flowCanvas').getContext('2d').getImageData(299, 84, 1, 1).data[0] === 255, '节点预览');
  click('flowScope');
  all('.sel')[5].click();
  click('targetDone');
  click('flowApply');
  await ready();
  ok(el('cvLab').hidden && text('viewHistory').includes('1 步') && readPixel(299, 84) === 255, '视觉节点批量应用');
  click('unbatch');
  await ready();
  ok(!el('cvLab').hidden && el('f-scope').value === 'holes', '批量撤销恢复视觉草稿');
  await image(5);
  ok(text('filename') === '频率条纹.png' && text('title') === 'Canny 边缘' && text('cvCount') === '0 个边缘点', '切回条纹图的独立 Canny 草稿');
  await image(1);
  ok(el('cvLab').hidden, '未编辑图片残留分析');
  await image(6);
  ok(text('cvCount') === '1 条轮廓', '切回草稿');
  click('reset');
  await ready();
  done('V13 · 视觉流程联动、节点预览、批量应用、撤销与切图');
  await tool('perspective');
  click('geoExample');
  await until(() => text('filename') === '透视练习图.png', '透视练习图');
  await ready();
  ok(text('size') === '420 × 300 px' && text('geoRead').includes('实测') && all('.geoRows div').length === 3, '校正与取样');
  click('gridToggle');
  ok(!el('geoGrid').hasAttribute('hidden') && all('#geoGrid path').length === 2, '网格');
  click('pickCorners');
  await until(() => el('cornerOK') && !el('cornerOK').disabled, '读取当前步骤输入');
  for (const width of [360, 390, 810, 1024, 1440]) {
    frame.width = width;
    await wait(85);
    for (const root of [d.documentElement, d.querySelector('.cornerModal')]) ok(root.scrollWidth <= root.clientWidth + 1, '选点溢出 ' + width);
  }
  frame.width = 1080;
  click('cornerFull');
  const corner = all('[data-corner]')[0];
  corner.dispatchEvent(new w.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    shiftKey: true
  }));
  click('cornerCancel');
  ok(+el('f-x0').value === 110, '选点取消不应修改草稿');
  click('pickCorners');
  await until(() => el('cornerOK') && !el('cornerOK').disabled, '第二次选点');
  click('cornerFull');
  all('[data-corner]')[0].dispatchEvent(new w.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    shiftKey: true
  }));
  click('cornerOK');
  await ready();
  ok(+el('f-x0').value === 10 && +el('f-y0').value === 0, '方向键选角');
  change('f-mode', 'auto');
  await ready();
  ok(text('size') === '537 × 400 px', '自动尺寸 ' + text('size'));
  change('f-x0', 1000);
  await ready();
  ok(el('apply').disabled && el('export').disabled && text('draftInfo').includes('顺时针'), '拒绝无效四角');
  change('f-x0', 0);
  await ready();
  ok(text('size') === '540 × 400 px', '恢复输入尺寸');
  click('flow');
  await flowReady();
  change('flowAdd', 'perspective');
  await flowReady();
  click('flowCorners');
  await until(() => el('cornerOK') && !el('cornerOK').disabled, '流程选角');
  click('cornerFull');
  click('cornerOK');
  await flowReady();
  ok(+el('node-x0').value === 0 && text('flowSize').includes('540 × 400'), '流程选角与预览');
  click('cancel');
  click('reset');
  await ready();
  done('G06 · 透视练习、网格、键盘选角和取消、参数拦截、节点预览及五档宽度');
  await tool('affine');
  change('f-angle', 28);
  change('f-skew', 42);
  change('f-method', 'cubic');
  await ready();
  ok(all('.geoWeights div').length === 16 && text('geoMath').includes('权重和 1'), '三次插值权重');
  const firstMath = text('geoMath');
  change('f-order', 'rotateFirst');
  await ready();
  ok(firstMath !== text('geoMath'), '顺序应改变矩阵');
  const gfxExport = async () => {
    const n = downloads.length;
    const original = el('output'),
      raw = original.getContext('2d').getImageData(0, 0, original.width, original.height).data;
    click('export');
    change('format', 'png');
    click('ok');
    await until(() => downloads.length > n, '图形学导出');
    const out = await decoded(await downloads[n].blob);
    ok(out.width === original.width && out.height === original.height && raw.every((v, i) => v === out.data[i]), 'PNG 与预览像素不同');
    await ready();
  };
  change('f-border', 'reflect');
  await ready();
  await gfxExport();
  click('gridToggle');
  click('reset');
  await ready();
  await tool('resize');
  for (const [method, n] of [['nearest', 1], ['linear', 4], ['cubic', 16]]) {
    change('f-method', method);
    await ready();
    ok(all('.geoWeights div').length === n, '权重数量 ' + method);
  }
  click('reset');
  await ready();
  done('G07 · 仿射矩阵顺序、三种重采样、透明边界与 PNG 像素');
  await tool('blend');
  const optionId = (key, name) => all('#' + key + ' option').find(o => o.textContent.includes(name)).value;
  const ref = optionId('f-layer', '几何实验图');
  change('f-layer', ref);
  change('f-fit', 'stretch');
  change('f-opacity', 100);
  await ready();
  ok(readPixel(0, 0) === 18 && text('blendRead').includes('有效 α'), '图层应引用原图');
  change('f-mask', 'image');
  await ready();
  ok(el('export').disabled && text('draftInfo').includes('蒙版图'), '缺失蒙版不可导出');
  change('f-matte', optionId('f-matte', '频率条纹'));
  await ready();
  ok(Math.abs(readPixel(0, 0) - 20) <= 2, '灰度蒙版像素 ' + readPixel(0, 0));
  await gfxExport();
  click('flow');
  await flowReady();
  const pos = downloads.length;
  click('flowExport');
  const template = await (await downloads[pos].blob).text();
  const layerOp = JSON.parse(template).operations.at(-1);
  ok(layerOp.layer === -1 && layerOp.matte === -1 && !template.includes('几何实验图'), '素材随流程泄漏');
  click('flowClear');
  await flowReady();
  await sendJSON(template);
  await until(() => !!el('node-matte'), '融合导入');
  await flowReady();
  ok(el('flowApply').disabled && +el('node-layer').value === -1, '导入后不应自动重绑');
  change('node-layer', ref);
  change('node-matte', optionId('node-matte', '频率条纹'));
  await flowReady();
  ok(!el('flowApply').disabled, '手工绑定图片');
  click('flowScope');
  all('.sel')[6].click();
  click('targetDone');
  click('flowApply');
  await ready();
  ok(text('viewHistory').includes('1 步') && Math.abs(readPixel(0, 0) - 20) <= 2, '批量应用融合');
  click('unbatch');
  await ready();
  ok(el('f-mask').value === 'image' && el('f-layer').value === ref, '撤销恢复叠加素材');
  click('reset');
  await ready();
  done('G08 · 原图叠加、亮度蒙版、PNG、模板重新绑定与批量撤销');
  const abReady = async () => {
    await until(() => el('abStage')?.getAttribute('aria-busy') === 'false', '两套方案');
    ok(el('abWait').hidden, '加载对比 ' + text('abWait'));
  };
  const abPixel = (id, x = 0, y = 0) => el(id).getContext('2d').getImageData(x, y, 1, 1).data[0];
  const abInput = (id, value) => {
    el(id).value = value;
    el(id).dispatchEvent(new w.Event('input'));
  };
  const abExport = async (type, name) => {
    const n = downloads.length;
    change('abSaveType', type);
    click('abSave');
    await until(() => downloads.length > n && !el('abSave').disabled, '导出 ' + name);
    ok(downloads[n].name === 'PixelLab-' + name, '文件名错误');
    return downloads[n].blob;
  };
  await image(6);
  await tool('color');
  change('f-method', 'invert');
  await ready();
  ok(readPixel(0, 0) === 237, '反色基准');
  click('abOpen');
  await abReady();
  ok(el('branchA').value === 'original' && el('branchB').value === 'active' && abPixel('abImageA') === 18 && abPixel('abImageB') === 237, '原图与实时草稿');
  const abMode = m => d.querySelector('[data-ab="' + m + '"]');
  abMode('heat').click();
  change('abChannel', 'a');
  ok(text('abStats').includes('∞'), '同透明度无误差');
  change('abChannel', 'rgb');
  abInput('abThreshold', 219);
  ok(text('abStats').includes('0 · 0%'), '等于阈值未排除 ' + text('abStats'));
  abInput('abThreshold', 218);
  const row = (await (await abExport('csv', 'metrics.csv')).text()).split('\n')[1].split(',');
  ok(row.slice(0, 6).join() === '400,256,RGB,218,102400,77847' && +row[7] === 219, '导出的变化像素数 ' + row);
  const diff = await decoded(await abExport('heat', 'difference.png'));
  ok(diff.width === 400 && diff.height === 256 && diff.data[0] === 255 && diff.data[4 * (72 + 72 * 400)] === 0, '导出差异图与真实阈值');
  abMode('wipe').click();
  abInput('abDivider', 25);
  ok(abPixel('abCurtain', 99) === 18 && abPixel('abCurtain', 100) === 237, '滑动分界');
  click('abPlus');
  all('.abRaster')[0].dispatchEvent(new w.KeyboardEvent('keydown', {
    key: 'ArrowRight'
  }));
  ok(text('abReadA').includes('(201, 128)') && text('abReadB').includes('(201, 128)') && text('abFit') === '2×', '联动取样');
  click('abFit');
  click('abPin');
  ok(!el('abStage') && el('abOpen').classList.contains('pinned'), '固定 B');
  done('D06 · 反色、透明通道、阈值、CSV、差异 PNG、滑动与联动取样');
  change('f-amount', 50);
  await ready();
  click('abOpen');
  await abReady();
  ok(el('branchA').value === 'saved' && abPixel('abImageA') === 237 && abPixel('abImageB') === 128, '固定后继续调参');
  change('branchA', 'original');
  change('branchA', 'saved');
  await abReady();
  click('abSwap');
  await abReady();
  ok(abPixel('abImageA') === 128 && abPixel('abImageB') === 237, '快速切换与交换');
  const inversion = await decoded(await abExport('B', 'B.png'));
  ok(inversion.data[0] === 237, 'B 导出');
  click('abUseB');
  await ready();
  ok(readPixel(0, 0) === 237 && text('viewHistory').includes('1 步'), '采用方案');
  click('undo');
  await ready();
  ok(readPixel(0, 0) === 128 && +el('f-amount').value === 50, '撤销找回草稿');
  click('redo');
  await ready();
  ok(readPixel(0, 0) === 237 && el('reset').disabled, '重做后已提交，不能重置预览');
  click('undo');
  await ready();
  click('reset');
  await ready();
  await image(7);
  ok(!el('abOpen').classList.contains('pinned'), '切图不带入对比');
  await image(6);
  click('abOpen');
  await abReady();
  click('abUnpin');
  ok(!el('abOpen').classList.contains('pinned') && readPixel(0, 0) === 18, '取消固定');
  done('D07 · 方案固定、交换、导出、采用、撤销、重做与多图隔离');
  await image(7);
  await tool('resize');
  change('f-scale', 125);
  await ready();
  click('abOpen');
  await abReady();
  ok(abMode('heat').disabled && abMode('wipe').disabled && el('abStats').hidden && text('branchBSize') === '675 × 500', '尺寸不同禁用误差计算');
  change('branchA', 'nearest');
  change('branchB', 'cubic');
  await abReady();
  ok(text('abSteps').includes('双三次') && text('abSteps').includes('最近邻') && all('#abSteps mark').length === 2, '对比步骤高亮不同参数');
  ok(!abMode('heat').disabled && text('abStats').includes('dB') && text('branchASize') === text('branchBSize'), '同参数插值');
  for (const width of [360, 390, 810, 1024, 1440]) {
    frame.width = width;
    await wait(85);
    for (const root of [d.documentElement, d.querySelector('.abModal')]) ok(root.scrollWidth <= root.clientWidth + 1, '方案对比溢出 ' + width);
    ok(el('abWindowA').clientHeight >= 100 && el('abWindowB').clientHeight >= 100, '图片区域高度 ' + width);
  }
  click('abClose');
  click('reset');
  await ready();
  done('D08 · 异尺寸保护、同参插值与五档对比窗口');
  click('flow');
  await flowReady();
  change('flowAdd', 'color');
  change('node-method', 'invert');
  change('flowAdd', 'blur');
  await flowReady();
  click('flowCompare');
  await abReady();
  ok(el('branchA').value === 'entry', '流程起点');
  change('branchA', 'step0');
  await abReady();
  click('abUseA');
  await flowReady();
  ok(all('[data-node]').length === 1, '采用中间节点');
  click('flowUndo');
  await flowReady();
  ok(all('[data-node]').length === 2, '流程撤销恢复两步');
  click('flowCompare');
  await abReady();
  click('abPin');
  click('cancel');
  await ready();
  ok(!el('abOpen').classList.contains('pinned') && el('output').width === 540, '取消流程不修改工作台');
  done('D09 · 流程内节点比较、采用与本地撤销，临时基准不影响工作台');
  // Only the pinned plan now refers to the source. Removing its thumbnail
  // should not reinterpret the reference or silently drop it from exports.
  await tool('blend');
  change('f-layer', ref);
  change('f-fit', 'stretch');
  change('f-opacity', 100);
  await ready();
  click('abOpen');
  await abReady();
  ok(abPixel('abImageB') === 18, 'B 依赖原始图层');
  click('abPin');
  click('reset');
  await ready();
  await tool('adjust');
  click('manage');
  all('.sel')[6].click();
  click('remove');
  click('ok');
  ok(all('.thumb').length === 7, '移除测试图层缩略图');
  click('abOpen');
  click('abClose');
  click('abOpen');
  await abReady();
  ok(el('branchA').value === 'saved' && abPixel('abImageA') === 18 && text('abSteps').includes('几何实验图'), '固定图层失效或关闭后旧结果覆盖');
  const held = await decoded(await abExport('A', 'A.png'));
  ok(held.width === 540 && held.height === 400 && held.data[0] === 18, '移除引用图后的导出');
  click('abUseA');
  await ready();
  ok(readPixel(0, 0) === 18, '采用已移除的图层');
  done('D10 · 双侧图层依赖、快速关闭重开、移除素材后保留基准及原尺寸输出');
  // The WebGL pipeline is optional, but must not silently fall back if
  // shader compilation, buffer upload or drawing itself failed.
  const ready3D = async () => {
    await until(() => el('sView')?.getAttribute('aria-busy') === 'false', '三维绘制');
    ok(!el('sView').dataset.gpuError, 'WebGL 错误 ' + el('sView').dataset.gpuError);
  };
  const press3D = async (key, value) => {
    const option = d.querySelector('[data-' + key + '="' + value + '"]');
    ok(option, '找不到三维视图 ' + value);
    option.click();
    await ready3D();
  };
  const read3D = (x = 540, y = 360) => Array.from(el('sView').getContext('2d').getImageData(x, y, 1, 1).data);
  const closeTo3D = (pixel, other, tolerance) => pixel.every((v, i) => Math.abs(v - other[i]) <= tolerance);
  const source3D = text('filename'),
    n3D = all('.thumb').length;
  click('spaceOpen');
  await ready3D();
  const firstBackend = text('sBackend');
  ok(text('sCount').includes('2304') && all('.sMatrix span').length === 16, '圆环网格和矩阵');
  ok(el('sView').width === 1080 && el('sView').height === 720, '三维尺寸');
  for (const width of [360, 390, 480, 600, 810, 1024, 1440]) {
    frame.width = width;
    await wait(70);
    for (const box of [d.documentElement, d.querySelector('header'), d.querySelector('.sModal'), el('sPanel')]) {
      ok(box.scrollWidth <= box.clientWidth + 1, '三维布局溢出 ' + width + ' ' + box.tagName + ' ' + box.id + ' ' + box.scrollWidth + '/' + box.clientWidth);
    }
    const gauge = el('sGuide').getBoundingClientRect();
    ok(gauge.height >= 190 && Math.abs(gauge.width / gauge.height - 1.5) < .01, '三维视图尺寸 ' + width);
  }
  await press3D('stage3d', 1);
  ok(text('sReading').includes('相机位于'), '观察矩阵');
  await press3D('stage3d', 2);
  ok(text('sReading').includes('裁剪'), '投影矩阵');
  await press3D('stage3d', 3);
  ok(text('sReading').includes('透视修正'), '光栅化权重');
  await press3D('stage3d', 4);
  ok(text('sReading').includes('计算 RGB'), '片元估算');
  done('T08 · ' + firstBackend + '、七档宽度、五阶段教学读数');
  change('s-shape', 'cube');
  click('sZero');
  await press3D('panel', 'camera');
  click('sFront');
  change('s-projection', 'ortho');
  await ready3D();
  ok(el('sLine-fov').hidden && !el('sLine-span').hidden, '正交投影参数');
  const projected = text('sReading').match(/屏幕 \(([^)]*)\)/)?.[1];
  abInput('s-distance', 11);
  await ready3D();
  ok(projected && text('sReading').includes('屏幕 (' + projected + ')'), '正交投影不随相机距离缩放');
  change('s-projection', 'perspective');
  abInput('s-distance', 7);
  el('sGuide').dispatchEvent(new w.KeyboardEvent('keydown', {
    key: 'ArrowRight',
    shiftKey: true
  }));
  await ready3D();
  ok(+el('s-yaw').value === 15, '相机方向键');
  click('sFront');
  await press3D('panel', 'point');
  change('sVertex', 2);
  abInput('s-vx', -.5);
  await ready3D();
  ok(text('sPosition').includes('(0.5, 1, 1)') && text('sReading').includes('V2'), '共享顶点修改');
  click('sNext');
  click('sPrev');
  await ready3D();
  ok(+el('s-vx').value === -.5, '切换顶点后恢复偏移');
  click('sClearPoints');
  await ready3D();
  ok(+el('s-vx').value === 0, '顶点还原');
  done('T09 · 相机角度、正交尺寸、顶点编辑与还原');
  click('s-transparent');
  await ready3D();
  ok(el('s-grid').disabled && read3D(0, 0)[3] === 0, '透明背景');
  for (const [pass, target] of [['normal', [128, 128, 255, 255]], ['uv', [128, 128, 64, 255]], ['depth', [179, 179, 179, 255]]]) {
    await press3D('pass', pass);
    ok(closeTo3D(read3D(), target, 2), pass + ' 通道 ' + read3D());
    if (!el('s-software').disabled) {
      const fast = read3D(518, 338);
      click('s-software');
      await ready3D();
      ok(closeTo3D(fast, read3D(518, 338), 2), '跨后端 ' + pass);
      click('s-software');
      await ready3D();
    }
  }
  if (!el('s-software').checked) click('s-software');
  click('s-wire');
  await ready3D();
  ok(read3D()[2] > 190, '可见面三角网格');
  click('s-wire');
  await press3D('panel', 'surface');
  change('s-material', 'coral');
  abInput('s-ambient', 1);
  abInput('s-power', 0);
  await ready3D();
  ok(closeTo3D(read3D(), [250, 108, 65, 255], 1), '关闭光源后应保留材质本色');
  abInput('s-ambient', 0);
  await ready3D();
  ok(closeTo3D(read3D(), [0, 0, 0, 255], 1), '关闭光源及环境光');
  done('T10 · 法线、UV、深度、三角网格、光照及软件后端像素');
  abInput('s-ambient', 1);
  change('s-material', 'photo');
  await until(() => text('sSource').includes(source3D) && !el('sSend').disabled, '工作台纹理');
  await ready3D();
  ok(text('sSource').includes('540 × 400'), '照片尺寸');
  // Centre maps to (200,128), inside the radius-51 disk about (190,81).
  // Sixty pixels to the right on the projected cube is dark background.
  ok(Math.abs(read3D()[0] - readPixel(270, 200)) <= 1 && read3D()[0] === 236 && read3D(600, 360)[0] === 18, '已处理纹理像素 ' + read3D());
  const start3D = downloads.length;
  click('sExport');
  await until(() => downloads.length > start3D && !el('sExport').disabled, '三维 PNG');
  const png3D = await decoded(await downloads[start3D].blob);
  ok(png3D.width === 1080 && png3D.height === 720 && png3D.data[3] === 0, '透明 PNG 尺寸');
  const actual3D = el('sView').getContext('2d').getImageData(0, 0, 1080, 720);
  ok(actual3D.data.every((v, i) => v === png3D.data[i]), 'PNG 不应含选点和坐标标记');
  click('sSend');
  await until(() => !el('sView') && text('filename').includes('三维实验-立方体'), '三维转为图片');
  await ready();
  ok(all('.thumb').length === n3D + 1 && text('size') === '1080 × 720 px' && readPixel(540, 360) === 236 && readPixel(600, 360) === 18, '送回工作台');
  await image(n3D - 1);
  ok(text('filename') === source3D && readPixel(0, 0) === 18 && text('viewHistory').includes('1 步'), '原图和历史隔离');
  done('T11 · 融合结果作纹理、透明 PNG 全像素、回到工作台及源图隔离');
  click('spaceOpen');
  click('sClose');
  click('spaceOpen');
  await until(() => !el('sSend').disabled, '快速重开三维');
  await ready3D();
  ok(el('s-material').value === 'photo' && el('s-shape').value === 'cube', '重开保留参数');
  click('sReset');
  await ready3D();
  for (const shape of ['pyramid', 'triangle', 'sphere']) {
    change('s-shape', shape);
    await ready3D();
    ok(el('sEdit').hidden === (shape === 'sphere'), '可编辑顶点范围 ' + shape);
    ok(read3D()[3] === 255, '绘制 ' + shape);
  }
  const startAngle = el('s-ry').value;
  click('sSpin');
  await until(() => el('s-ry').value !== startAngle, '模型旋转');
  click('sSpin');
  await ready3D();
  ok(el('sSpin').getAttribute('aria-pressed') === 'false', '可暂停自动旋转');
  click('sReset');
  click('sClose');
  ok(!el('sView') && all('.thumb').length === n3D + 1, '关闭三维');
  done('T12 · 重开、重置、五种模型、旋转与关闭');
  // The test frame only uses a separate course store.
  ok(w.name === 'pixellab-tests', '课程测试必须与日常记录隔离');
  const testKey = 'pixellab.academy.v1.test';
  w.localStorage.removeItem(testKey);
  const savedLab = () => JSON.parse(w.localStorage.getItem(testKey));
  const answerValues = {
    gray: 100,
    threshold: 176,
    blend: 50,
    kernel: 2,
    edge: 193,
    frequency: 20,
    connect: 1,
    holes: 2,
    circle: 2,
    resize: 1,
    affine: 1,
    rectify: 110,
    projection: 1,
    uv: 2,
    light: 0
  };
  const labReady = async () => {
    await until(() => el('uStage')?.getAttribute('aria-busy') === 'false', '实验输出');
    ok(!el('uReport').disabled, text('uTitle') + ' · ' + text('uRead'));
  };
  const adjustLab = async (t, v) => {
    if (t.options) click('uOpt' + v);else abInput('uInput', v);
    await labReady();
  };
  const sizes19 = async () => {
    for (const width of [320, 360, 390, 480, 610, 780, 860, 1080, 1440]) {
      frame.width = width;
      await wait(60);
      for (const box of [d.querySelector('header'), d.querySelector('.academy'), el('uBody'), ...all('.uBar,.uPrint,.uTask,.uVisual')]) {
        ok(box.scrollWidth <= box.clientWidth + 1, '课程布局溢出 ' + width + ' ' + box.className + ' ' + box.id + ' ' + box.scrollWidth + '/' + box.clientWidth);
      }
    }
    frame.width = 1080;
    await wait(50);
  };
  const beforeLessons = text('filename'),
    nLessons = all('.thumb').length;
  click('academyOpen');
  ok(all('.uCard').length === 15 && all('.uTrack').length === 5, '目录覆盖五条路径');
  click('uGroup3');
  ok(all('.uCard').length === 3, '按主题筛选');
  click('uGroup0');
  abInput('uSearch', 'SOBEL');
  ok(all('.uCard').length === 1 && el('uOpen-edge'), '算法名搜索');
  click('uMine');
  ok(!all('.uCard').length, '空记录');
  click('uAll');
  await sizes19();
  done('U01 · 五主题、搜索、记录与九种视口的目录');
  click('uResume');
  await labReady();
  frame.width = 390;
  await wait(90);
  ok(el('uCheck').getBoundingClientRect().bottom < 800, '手机首课验证按钮首屏可见');
  frame.width = 1080;
  await wait(90);
  click('uMode1');
  ok(el('uFigure1').hidden, '只看输入');
  click('uMode2');
  ok(el('uFigure0').hidden, '只看输出');
  click('uMode0');
  click('uMark');
  ok(el('uMark').getAttribute('aria-pressed') === 'false' && w.getComputedStyle(d.querySelector('.uImage i')).display === 'none', '可以隐藏测量点观察细节');
  click('uMark');
  click('uCanvas1');
  ok(text('uRead').includes('RGB'), '图像读数');
  click('uPlus');
  await labReady();
  ok(text('uValue') === '26%', '精调');
  const memo = '<img src=x onerror=bad()> & 第一行\n第二行';
  abInput('uNote', memo);
  abInput('uInput', 98);
  abInput('uInput', 65);
  click('uClose');
  ok(!el('uStage') && savedLab().items.gray.value === 65, '待渲染时关闭保留最后参数');
  // Use a fresh document in the same origin, independent of in-memory objects.
  if (!offlineTest) {
    const fresh = document.createElement('iframe');
    fresh.name = 'pixellab-tests';
    fresh.width = 380;
    fresh.height = 790;
    fresh.src = appURL;
    document.body.append(fresh);
    try {
      const node = id => fresh.contentDocument?.getElementById(id);
      await until(() => node('academyOpen')?.disabled === false, '全新工作台就绪');
      node('academyOpen').click();
      node('uResume').click();
      await until(() => node('uReport')?.disabled === false, '全新页面恢复');
      ok(node('uNote').value === memo && node('uInput').value === '65', '跨页面恢复数值和笔记');
    } finally {
      fresh.remove();
    }
  }
  click('academyOpen');
  click('uResume');
  await labReady();
  ok(el('uNote').value === memo && text('uValue') === '65%', '关闭后续学');
  click('uRelated-threshold');
  click('uRelated-connect');
  ok(text('uTitle').includes('对角相接'), '跨主题关联跳转');
  click('uHome');
  click('uOpen-edge');
  click('uHome');
  click('uMine');
  ok(all('.uCard').length === 4 && !d.querySelector('.uRecord img'), '记录转义');
  click('uAll');
  done('U02 · 并排、放大、取色、快速关闭、续学、笔记与关联');
  const errors19 = [];
  for (const t of courses.entries) {
    try {
      click('uOpen-' + t.id);
      await labReady();
      click('uReset');
      await labReady();
      click('uCheck');
      ok(el('uQuiz').hidden && text('uGuide'), '起点不应通过 ' + text('uMetrics'));
      const beforeTrace = text('uTrace');
      await adjustLab(t, answerValues[t.id]);
      ok(text('uTrace') !== beforeTrace && all('.uBarRow').length >= 2 && !/NaN|undefined/.test(text('uTrace')), '演算与参数联动');
      click('uCheck');
      ok(!el('uQuiz').hidden, '测量拒绝 ' + text('uMetrics') + ' ' + text('uGuide'));
      click('uAns' + (t.correct + 1) % 3);
      ok(el('uNext').hidden && text('uFeedback').includes('再想想'), '错题重试');
      click('uAns' + t.correct);
      ok(!el('uNext').hidden && savedLab().items[t.id].done, '完成进度');
      click('uReport');
      ok(all('.uPaper img').length === 2 && d.querySelector('.uPaper').textContent.includes('实验已完成') && !d.querySelector('.uPaper').textContent.includes('undefined'), '报告正文');
      if (t.id === 'gray') {
        click('uDownload');
        const html19 = await (await downloads.at(-1).blob).text();
        ok(downloads.at(-1).name.endsWith('.html') && html19.includes('&lt;img') && !html19.includes('<script') && !html19.includes('<img src=x') && (html19.match(/data:image\/png/g) || []).length === 2 && html19.includes('117 / 117 / 117'), '离线报告内容不符');
        const file19 = new DOMParser().parseFromString(html19, 'text/html');
        const png19 = await decoded(await (await fetch(file19.querySelectorAll('img')[1].src)).blob());
        const k19 = 4 * (62 * png19.width + 198);
        ok(png19.width === 320 && png19.height === 208 && png19.data.slice(k19, k19 + 3).join(',') === '117,117,117', '报告原图尺寸和中心像素应无测量标记');
        await sizes19();
      }
      click('uReturn');
      await until(() => !el('uReturn'), '返回实验');
      if (t.id === 'gray') {
        click('uReset');
        await labReady();
        click('uReport');
        ok(d.querySelector('.uPaper').textContent.includes('实验草稿'), '达标后的草稿不能继承结论');
        click('uReturn');
        await until(() => !el('uReturn'), '退出草稿');
        click('uRestore');
        await labReady();
        click('uCheck');
        click('uAns' + t.correct);
        click('uNext');
        await labReady();
        ok(savedLab().last === 'threshold', '下一节跳转');
      }
    } catch (e) {
      errors19.push(t.id + ' · ' + e.message);
      if (el('uReturn')) {
        click('uReturn');
        await wait(50);
      }
    }
    click('uHome');
    if (t.index % 3 === 2) done('U0' + (3 + t.group) + ' · ' + courses.tracks[t.group][0] + ' 已测，累计问题 ' + errors19.length);
  }
  ok(!errors19.length, errors19.join(' | '));
  ok(text('uProgress').includes('15 / 15'), '全部完成');
  click('uOpen-light');
  await labReady();
  click('uTransfer');
  await ready3D();
  ok(el('s-shape').value === 'sphere' && el('s-lightYaw').value === '0', '三维课程参数');
  click('sClose');
  click('spaceOpen');
  await ready3D();
  ok(el('s-shape').value !== 'sphere', '课程不得覆盖原场景');
  click('sClose');
  ok(beforeLessons === text('filename') && all('.thumb').length === nLessons, '实验没有改动工作台');
  done('U08 · 全部完成、三维继续探索及工作台隔离');
  click('academyOpen');
  click('uOpen-gray');
  await labReady();
  click('uTransfer');
  await until(() => !el('uHome'), '工作台新图');
  await ready();
  ok(all('.thumb').length === nLessons + 1 && text('filename').includes('课程-') && !el('courseLink').hidden, '新建课程图');
  ok(Math.abs(parseFloat(el('point').style.left) - 198.5 / 320 * 100) < .001, '工作台课程取样坐标');
  click('courseLink');
  await labReady();
  ok(text('uTitle').includes('落日'), '学习模式直达');
  click('uHome');
  click('uClear');
  click('uKeep');
  ok(all('.uCard').length === 15 && text('uProgress').includes('15 / 15'), '取消清空');
  click('uClear');
  click('uDelete');
  ok(text('uProgress').includes('0 / 15') && !Object.keys(savedLab().items).length, '清空学习进度');
  click('uClose');
  w.localStorage.removeItem(testKey);
  done('U09 · 新建练习图、直接进入关联课程与二次确认清空');
  const key20 = (node, key, opts = {}) => node.dispatchEvent(new w.KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...opts
  }));
  key20(el('frame'), 'k', {
    ctrlKey: true
  });
  ok(el('searchModal').open && all('#finderList [role=option]').length === 45, '45 个入口');
  abInput('finderText', 'FFT');
  ok(all('#finderList button').length === 2 && el('finder-工具-frequency') && el('finder-课程-frequency'), '英文别名与关联课程');
  key20(el('finderText'), 'ArrowDown');
  key20(el('finderText'), 'Enter');
  await labReady();
  ok(text('uTitle').includes('滤掉细纹'), '搜索进入指定课程');
  click('uClose');
  click('help');
  ok(all('#modal details').length >= 12 && text('modal').includes('2.0.0'), '分组帮助');
  click('guideFind');
  abInput('finderText', '没有的工具');
  ok(text('finderList').includes('没有匹配'), '空搜索');
  abInput('finderText', '缩图');
  key20(el('finderText'), 'Enter');
  await ready();
  ok(text('title') === '调整尺寸' && !el('searchModal').open, '键盘选中工具');
  w.localStorage.removeItem(testKey);
  done('R01 · 搜索工具和课程、上下键、帮助与空结果');
  const last20 = text('filename'),
    lastThumb = all('.thumb').at(-1);
  click('prevPic');
  await ready();
  ok(last20 !== text('filename'), '上一张');
  key20(el('frame'), ']');
  await ready();
  ok(last20 === text('filename') && lastThumb === all('.thumb').at(-1) && el('nextPic').disabled, '复用缩略图、保留图片和边界');
  click('work');
  await tool('adjust');
  for (const [width, height] of [[320, 640], [360, 740], [390, 844], [480, 860], [620, 820], [720, 900], [780, 960], [800, 750], [1024, 768], [1366, 768]]) {
    frame.width = width;
    frame.height = height;
    await wait(75);
    for (const node of [d.documentElement, d.querySelector('header'), el('library'), el('toolbar'), el('inspector'), el('scroll'), el('tray')]) {
      ok(node.scrollWidth <= node.clientWidth + 1, 'R02 横向溢出 ' + width + ' ' + (node.id || node.tagName) + ' ' + node.scrollWidth + '/' + node.clientWidth);
    }
    if (width <= 780) {
      click('mobileEdit');
      const surface = el('viewport').getBoundingClientRect(),
        area = el('scroll');
      ok(area.clientHeight >= 48 && surface.height > 95, '参数或画布不可用 ' + width + ' ' + area.clientHeight + '/' + surface.height);
      area.scrollTop = area.scrollHeight;
      ok(Math.abs(el('viewport').getBoundingClientRect().top - surface.top) < 1 && el('apply').getBoundingClientRect().bottom <= height + 1, '滚动时画布与应用区保留 ' + width);
      click('mobileHist');
      ok(el('hist').offsetHeight > 0 && el('params').offsetHeight === 0, '直方图');
      click('mobileLearn');
      ok(el('lesson').offsetHeight > 0, '演算面板');
      click('work');
    }
  }
  done('R02 · 十种视口、切图快捷键、参数与固定画布');
  frame.width = 390;
  frame.height = 844;
  await wait(80);
  click('fit');
  const plane = el('frame'),
    oldCapture = plane.setPointerCapture;
  const area = plane.getBoundingClientRect(),
    cx = area.x + area.width / 2,
    cy = area.y + area.height / 2;
  const finger = (event, id, delta) => plane.dispatchEvent(new w.PointerEvent(event, {
    bubbles: true,
    pointerId: id,
    pointerType: 'touch',
    clientX: cx + delta,
    clientY: cy
  }));
  plane.setPointerCapture = () => {};
  try {
    finger('pointerdown', 5, -38);
    finger('pointerdown', 7, 38);
    finger('pointermove', 5, -76);
    finger('pointermove', 7, 76);
    ok(Math.abs(plane.getBoundingClientRect().width / area.width - 2) < .02, '双指缩放应扩大两倍');
    finger('pointercancel', 5, -76);
    finger('pointerup', 7, 76);
    key20(plane, '0');
    ok(Math.abs(plane.getBoundingClientRect().width - area.width) < 1, '适应视图');
  } finally {
    plane.setPointerCapture = oldCapture;
  }
  click('learn');
  await ready();
  const left20 = parseFloat(el('point').style.left);
  key20(plane, 'ArrowRight', {
    shiftKey: true
  });
  await until(() => parseFloat(el('point').style.left) > left20, '键盘移动采样点');
  click('work');
  done('R03 · 双指缩放、取消手势、还原视图和键盘跨像素取样');
  frame.width = 1080;
  frame.height = 800;
  await wait(65);
  const blocks20 = new Uint8Array(830000);
  for (let i = 0; i < blocks20.length; i++) blocks20[i] = i * 23 + 17 & 255;
  const large20 = {
    name: '多块.bin',
    file: new Blob([blocks20])
  };
  const partial = [];
  const zip20 = await w.zipFiles([large20], () => false, n => partial.push(n));
  const raw20 = new Uint8Array(await zip20.arrayBuffer());
  const v20 = new DataView(raw20.buffer),
    offset20 = 30 + v20.getUint16(26, true);
  ok(partial.length === 4 && partial.at(-1) === 1 && raw20.slice(offset20, offset20 + blocks20.length).every((x, i) => x === blocks20[i]), '多块 ZIP 数据不符');
  ok(v20.getUint32(14, true) === 3290334222, '分块校验值');
  let halt20 = false,
    stopped20 = false;
  try {
    await w.zipFiles([large20], () => halt20, () => {
      halt20 = true;
    });
  } catch (e) {
    stopped20 = e.message.includes('取消');
  }
  ok(stopped20, '打包中断');
  done('R04 · ZIP 跨块读回、校验、进度及取消');
  const foreign = w.performance.getEntriesByType('resource').map(r => r.name).filter(n => /^https?:/.test(n) && new URL(n).origin !== location.origin);
  ok(!foreign.length, '有站外资源请求 ' + foreign.join(', '));
  ok(!violations.length, '脚本异常或策略拦截 ' + violations.join(', '));
  done('无站外资源请求、未捕获异常或策略违规');
  statusEl.textContent = (offlineTest ? '单文件版 · ' : '静态版 · ') + '通过 · ' + log.children.length + ' 组浏览器自测';
}
suite().catch(e => {
  statusEl.textContent = '失败 · ' + e.message;
  const line = document.createElement('strong');
  line.textContent = e.stack;
  log.append(line);
});
