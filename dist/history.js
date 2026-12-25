"use strict";

function restore(undo) {
  const cmd = (undo ? journal : future).at(-1);
  if (!cmd) return;
  const finish = () => {
    if ((undo ? journal : future).at(-1) !== cmd) return;
    $('modal').close();
    moveHistory(undo);
    if (cmd.docs.includes(doc)) {
      fit = true;
      mode = 'result';
      rerender();
    }
    tray();
    toast((undo ? '已撤销「' : '已重做「') + cmd.name + '」 · ' + cmd.docs.length + ' 张');
  };
  if (hasConflict(cmd, undo)) {
    dialog('有新的参数预览', '<p>继续将放弃受影响图片中新调整的预览，恢复「' + esc(cmd.name) + '」' + (undo ? '之前' : '之后') + '的状态。</p>', cancel() + okay(undo ? '放弃并撤销' : '放弃并重做'));
    $('ok').onclick = finish;
  } else finish();
}

function commit(auto = false) {
  if (!doc || !pending(doc) || doc.problem || updating) return false;
  const plan = planFor(doc);
  if (plan.error) {
    toast(plan.error);
    return false;
  }
  record((auto ? '自动应用 · ' : '应用 · ') + label(doc.op), [doc], [atStep(plan.ops)], {
    discardDraft: true
  });
  return true;
}
$('apply').onclick = () => {
  if (commit()) {
    rerender();
    toast('已应用 1 步，可继续叠加效果');
  }
};
$('reset').onclick = () => {
  if (!doc) return;
  const id = doc.op.id;
  Object.assign(doc, freshDraft(doc));
  doc.op = makeOp(id, ...size(doc));
  doc.preview = id === 'adjust' || id === 'crop';
  rerender();
  toast('已取消当前预览，已应用的步骤不变');
};
$('undo').onclick = () => restore(true);
$('redo').onclick = () => restore(false);
$('history').onclick = () => {
  const list = ['原始图片', ...doc.stack.map(label)];
  const stack = list.map((n, i) => '<button data-step="' + i + '" class="item ' + (i === doc.index ? 'active' : '') + '">' + icon(i ? doc.stack[i - 1].id : 'image') + esc(n) + '<div class="grow"></div>' + (i === doc.index ? icon('check') : '') + '</button>').join('');
  const entries = journal.slice().reverse().map(j => '<div class="entry">' + esc(j.name) + '<small>' + esc(j.docs.map(d => d.name).join('、')) + '</small></div>').join('');
  dialog('操作历史', '<p class="dim">' + esc(doc.name) + ' · 点击步骤可回到该位置，同时清除当前预览。可撤销此操作。</p><div class="list">' + stack + '</div><h3>全局撤销记录</h3><div class="list">' + (entries || '<p>还没有提交的操作。</p>') + '</div>', '<button id="backOne" class="btn" ' + (!journal.length ? 'disabled' : '') + '>撤销上一次</button><button id="forwardOne" class="btn" ' + (!future.length ? 'disabled' : '') + '>重做</button>');
  $('backOne').onclick = () => restore(true);
  $('forwardOne').onclick = () => restore(false);
  $$('[data-step]').forEach(el => el.onclick = () => {
    const i = +el.dataset.step;
    if (i !== doc.index) {
      record('回到第 ' + i + ' 步', [doc], [atStep(doc.stack, i)]);
      mode = 'result';
      fit = true;
      rerender();
    }
    $('modal').close();
  });
};
window.addEventListener('beforeunload', e => {
  if (docs.some(hasChanges)) {
    e.preventDefault();
    e.returnValue = '';
  }
});
