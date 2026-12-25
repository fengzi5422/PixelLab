"use strict";

function fileLine(d, detail, aside, checkbox = '', error = '') {
  return '<label class="fileLine' + (error ? ' invalid' : '') + '">' + checkbox + '<img src="' + d.thumb + '" alt="">' + '<span><b title="' + esc(d.name) + '">' + esc(d.name) + '</b><small>' + esc(detail) + '</small>' + (error ? '<small class="reason">' + esc(error) + '</small>' : '') + '</span><strong>' + esc(aside) + '</strong></label>';
}
$('batch').onclick = () => {
  const ops = effective(doc),
    list = docs.filter(d => d !== doc);
  if (!ops.length || !list.length) return;
  const last = ops.at(-1);
  dialog('批量应用', '<div class="source"><small>来源图片 · 保持原状</small>' + fileLine(doc, ops.length + ' 步' + (pending(doc) ? '，含预览' : '') + ' · ' + label(last), wh(doc)) + '</div>' + '<div class="tabs"><button id="append">追加最后一步</button><button id="replace">复制全部步骤</button></div>' + '<p id="explain"></p><label class="row"><b id="selectedN"></b><span>全选 <input id="all" type="checkbox" checked></span></label>' + '<div class="list" id="targets"></div><p class="dim">缩略图为原图，右侧为预计尺寸。完成后可一次撤销整批。</p>', cancel() + okay('应用'));
  $('modal').className = 'wide';
  const chosen = new Set(list);
  let replace = false,
    plans;
  const selected = () => plans.filter(p => chosen.has(p.d));
  function syncCount() {
    const n = chosen.size,
      failed = selected().filter(row => row.error);
    $('all').checked = n === list.length;
    $('all').indeterminate = !!n && n < list.length;
    $('selectedN').textContent = '目标图片 · 已选 ' + n + ' / ' + list.length;
    $('ok').textContent = (replace ? '替换 ' : '追加至 ') + n + ' 张';
    $('ok').disabled = !n || !!failed.length;
    $('error').textContent = failed.length ? failed[0].d.name + ' 等 ' + failed.length + ' 张未通过预检，请修改参数或取消勾选。' : '';
  }
  function draw() {
    plans = batchPlans(doc, list, replace);
    for (const id of ['replace', 'append']) {
      const active = id === 'replace' === replace;
      $(id).classList.toggle('on', active);
      $(id).setAttribute('aria-pressed', active);
    }
    $('explain').className = replace ? 'warning' : 'dim';
    $('explain').textContent = replace ? '每张目标都从原图开始。现有步骤和未应用的预览将被替换。' : '保留目标已有步骤，提交目标中的预览，再追加「' + label(last) + '」。';
    $('targets').innerHTML = plans.map(row => {
      const d = row.d,
        desc = d.index + ' 步' + (pending(d) ? ' + 预览' : '') + ' → ' + row.ops.length + ' 步 · ' + wh(d);
      return fileLine(d, desc, footprint(row), '<input class="target" type="checkbox" ' + (chosen.has(d) ? 'checked' : '') + '>', row.error);
    }).join('');
    $$('.target').forEach((el, i) => el.onchange = () => {
      if (el.checked) chosen.add(list[i]);else chosen.delete(list[i]);
      syncCount();
    });
    syncCount();
  }
  $('append').onclick = () => {
    replace = false;
    draw();
  };
  $('replace').onclick = () => {
    replace = true;
    draw();
  };
  $('all').onchange = e => {
    chosen.clear();
    if (e.target.checked) list.forEach(d => chosen.add(d));
    draw();
  };
  $('ok').onclick = () => {
    applyBatch(selected(), replace);
    $('modal').close();
    tray();
    toast('已更新 ' + chosen.size + ' 张，来源图保持不变');
  };
  draw();
};
function exportDialog(selection) {
  const opts = selection ? {
    selected: '选中图片（' + selection.length + ' 张）'
  } : docs.length > 1 ? {
    one: '当前图片',
    all: '全部图片（' + docs.length + ' 张）'
  } : {
    one: '当前图片'
  };
  dialog('导出清单', '<div class="row">导出范围' + menu('scope', opts, selection ? 'selected' : 'one', '导出范围') + '</div>' + '<div class="row">图片格式' + menu('format', {
    png: 'PNG',
    jpeg: 'JPEG',
    webp: 'WebP'
  }, 'png', '图片格式') + '</div>' + '<div id="qualityWrap" class="range" hidden><div class="row">图片质量<span id="qText">92%</span></div>' + '<input type="range" aria-label="图片质量" id="quality" min="1" max="100" value="92"></div>' + '<div id="manifest" class="list"></div><p class="dim" id="note"></p><progress hidden id="progress"></progress>', cancel() + okay('导出'));
  $('modal').className = 'wide';
  let plans;
  function syncOut() {
    const ext = $('format').value;
    const list = selection || ($('scope').value === 'all' ? docs : [doc]);
    plans = outputPlans(list, ext, +$('quality').value / 100);
    $('qualityWrap').hidden = ext === 'png';
    $('qText').textContent = $('quality').value + '%';
    $('quality').style.cssText = '--a:0%;--z:' + $('quality').value + '%';
    $('manifest').innerHTML = plans.map(row => {
      const {
        d,
        name
      } = row;
      return fileLine(d, name + ' · ' + (pending(d) ? '含预览' : '已应用 ' + d.index + ' 步'), footprint(row), '', row.error);
    }).join('');
    $('note').textContent = plans.filter(p => pending(p.d)).length + ' 张含当前预览。缩略图为原图。导出不写入历史。' + (ext === 'jpeg' ? 'JPEG 透明区域填白。' : '') + (plans.length > 1 ? '多图合并为 ZIP。' : '');
    $('ok').textContent = plans.length > 1 ? '导出 ' + plans.length + ' 张 · ZIP' : '导出 1 张';
    $('ok').disabled = plans.some(row => row.error);
    $('error').textContent = $('ok').disabled ? '请返回工作台修正未通过预检的图片，或在批量管理中排除它们。' : '';
  }
  $('scope').onchange = $('format').onchange = $('quality').oninput = syncOut;
  syncOut();
  $('ok').onclick = () => exportImages(plans);
}

async function exportImages(plans) {
  const out = [],
    progress = $('progress'),
    m = $('modal');
  let stopped = false,
    stage = '';
  const stop = () => {
    stopped = true;
    m.close();
    if (doc) refresh();
  };
  $('close').onclick = $('cancel').onclick = stop;
  m.oncancel = stop;
  $$('#modal select,#modal input,#ok').forEach(el => el.disabled = true);
  $('error').textContent = '';
  $('cancel').textContent = '取消导出';
  progress.hidden = false;
  progress.max = plans.length * (plans.length > 1 ? 2 : 1);
  progress.value = 0;
  try {
    for (const {
      d,
      name,
      request,
      width,
      height
    } of plans) {
      stage = d.name;
      $('ok').textContent = '正在导出 ' + (out.length + 1) + ' / ' + plans.length;
      const result = await job(request);
      if (stopped) return;
      if (width !== result.width || height !== result.height) throw Error('实际尺寸与计划不符，请重新预览');
      out.push({
        file: result.file,
        name
      });
      progress.value = out.length;
    }
    stage = 'ZIP 打包';
    $('ok').textContent = '准备下载…';
    const item = out.length === 1 ? out[0] : {
      file: await zipFiles(out, () => stopped, count => {
        if (stopped) return;
        progress.value = out.length + count;
        $('ok').textContent = '正在打包 · ' + Math.floor(count / out.length * 100) + '%';
      }),
      name: 'PixelLab-' + out.length + '.zip'
    };
    if (stopped) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(item.file);
    link.download = item.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    for (const {
      d,
      ops
    } of plans) d.saved = JSON.stringify(ops);
    m.close();
    toast('已生成 ' + out.length + ' 张图片 · ' + bytes(item.file.size));
  } catch (e) {
    if (stopped) return;
    $('error').textContent = stage + ' · ' + e.message + ' 可重试或减少选中图片数。';
    $$('#modal select,#modal input,#ok').forEach(el => el.disabled = false);
    $('ok').textContent = '重试';
    $('cancel').textContent = '取消';
    progress.hidden = true;
  } finally {
    // Rebuild the active sampling cache after exporting another document.
    // A cancelled job must never interrupt a replacement job or newer edit.
    if (!stopped && doc) refresh();
  }
}
$('export').onclick = () => exportDialog(null);
