"use strict";

// Shared document state. A stack is immutable once installed. Commands keep
// references to that stack, never copies of canvases or decoded image data.
const journal = [],
  future = [];
const steps = d => d.stack.slice(0, d.index);
function size(d, list = steps(d)) {
  return list.reduce((wh, op) => dims(...wh, op), [d.w, d.h]);
}

function pending(d) {
  if (!d.preview) return false;
  const p = d.op;
  switch (p.id) {
    case 'frequency':
      return p.mode !== 'reconstruct' || p.channel !== 'rgb';
    case 'kernel':
      return p.channel !== 'rgb' || p.bias !== 0 || p.weights.some((v, i) => v !== (i === p.weights.length >> 1 ? p.divisor : 0));
    case 'adjust':
      return tools.adjust.fields.some(f => p[f.key] !== 0);
    case 'crop':
      return !!(p.x || p.y || p.width !== 100 || p.height !== 100 || p.flip || p.vertical || p.angle);
    case 'resize':
      {
        const wh = size(d);
        return dims(...wh, p).some((v, i) => v !== wh[i]);
      }
    case 'perspective':
      return graphics.coords(p).some((v, i) => v !== graphics.full[i]) || dims(...size(d), p).some((v, i) => v !== size(d)[i]);
    case 'blend':
      return p.opacity !== 0;
    case 'affine':
      return !!(p.angle || p.scale !== 100 || p.tx || p.ty || p.skew);
    default:
      return p.amount !== 0;
  }
}

function operation(params) {
  const {
    edit,
    ...op
  } = params;
  if (op.id === 'kernel') op.weights = Object.freeze([...op.weights]);
  return Object.freeze({
    ...op,
    version: 1
  });
}

function effective(d) {
  const ops = steps(d);
  if (pending(d)) ops.push(operation(d.op));
  return ops;
}

function processedSize(d, ops) {
  let wh = [d.w, d.h];
  check(...wh);
  ops.forEach((op, index) => {
    try {
      if (!tools[op.id] || Object.values(op).some(v => typeof v === 'number' && !Number.isFinite(v))) {
        throw Error('参数无效，请重新调整。');
      }
      graphics.validate(op);
      graphics.requireAssets(op);
      if (vision.has(op.id)) {
        vision.validate(op);
        if (!op.muted) vision.grid(...wh);
      }
      if (op.id === 'kernel') kernelPlan(op);
      if (op.id === 'frequency') {
        frequency.validate(op);
        if (!op.muted) frequency.grid(...wh, op);
      }
      wh = dims(...wh, op);
      check(...wh);
    } catch (e) {
      throw Error('第 ' + (index + 1) + ' 步 · ' + e.message);
    }
  });
  return wh;
}

function planFor(d, ops = effective(d), replace = false) {
  try {
    if (!replace && d.problem) throw Error(d.problem);
    const [width, height] = processedSize(d, ops);
    return Object.freeze({
      d,
      ops: Object.freeze(ops),
      width,
      height
    });
  } catch (e) {
    return {
      d,
      ops,
      error: e.message
    };
  }
}

function batchPlans(source, targets, replace) {
  const recipe = effective(source);
  if (!recipe.length || targets.includes(source)) throw Error('请选择有效的来源和目标');
  return targets.map(d => planFor(d, replace ? [...recipe] : [...effective(d), recipe.at(-1)], replace));
}

function outputPlans(list, format, quality = 0.92) {
  const seen = new Set();
  return [...new Set(list)].map(d => {
    const stem = d.name.normalize('NFC').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '_').trim();
    const base = (Array.from(stem).slice(0, 56).join('') || '图片') + '_PixelLab';
    let name = base,
      suffix = 1;
    while (seen.has(name.toLowerCase())) name = base + '_' + ++suffix;
    seen.add(name.toLowerCase());
    const plan = planFor(d);
    const request = Object.freeze({
      kind: 'export',
      uid: d.uid,
      file: d.file,
      ops: plan.ops,
      op: null,
      type: 'image/' + format,
      quality
    });
    return Object.freeze({
      ...plan,
      request,
      name: name + '.' + (format === 'jpeg' ? 'jpg' : format)
    });
  });
}

function freshDraft(d) {
  return {
    op: makeOp('adjust', ...size(d)),
    preview: true,
    dirty: false,
    problem: ''
  };
}

function snapshot(d) {
  return {
    stack: d.stack,
    index: d.index,
    op: {
      ...d.op
    },
    dirty: d.dirty,
    preview: d.preview,
    problem: d.problem || ''
  };
}

function setState(d, state) {
  Object.assign(d, state, {
    op: {
      ...state.op
    }
  });
}

function atStep(stack, index = stack.length) {
  return {
    stack,
    index,
    op: makeOp('adjust'),
    preview: true,
    dirty: false,
    problem: ''
  };
}

function record(name, docs, after, {
  batch = false,
  discardDraft = false
} = {}) {
  const before = docs.map(d => discardDraft ? atStep(d.stack, d.index) : snapshot(d));
  const cmd = {
    name,
    docs,
    before,
    after,
    batch
  };
  docs.forEach((d, i) => setState(d, after[i]));
  journal.push(cmd);
  future.length = 0;
}

function applyBatch(plans, replace) {
  if (!plans.length || plans.some(plan => plan.error)) throw Error('所选图片未通过预检。');
  record(replace ? '批量替换' : '批量追加', plans.map(row => row.d), plans.map(row => atStep(row.ops)), {
    batch: true
  });
}

function moveHistory(undo) {
  const from = undo ? journal : future,
    to = undo ? future : journal;
  if (!from.length) return;
  const cmd = from.pop();
  const states = undo ? cmd.before : cmd.after;
  cmd.docs.forEach((d, i) => setState(d, states[i]));
  to.push(cmd);
}

function hasConflict(cmd, undo) {
  const expected = undo ? cmd.after : cmd.before;
  return cmd.docs.some((d, i) => d.dirty && pending(d) && (!expected[i].dirty || JSON.stringify(d.op) !== JSON.stringify(expected[i].op)));
}

function hasChanges(d) {
  if (d.problem) return true;
  if (!d.saved && !d.index && !d.dirty) return false;
  return JSON.stringify(effective(d)) !== (d.saved || '[]');
}

function captureBranch(d, ops) {
  const frozen = Object.freeze(ops.map(operation));
  const [width, height] = processedSize(d, frozen);
  return Object.freeze({
    uid: d.uid,
    width,
    height,
    ops: frozen
  });
}

function applyBranch(d, branch) {
  if (branch.uid !== d.uid) throw Error('对比方案与当前图片不匹配。');
  const checked = captureBranch(d, branch.ops);
  if (JSON.stringify(effective(d)) === JSON.stringify(checked.ops)) return false;
  record('采用对比方案', [d], [atStep(checked.ops)]);
  return true;
}

function sampleCanLeave(d) {
  return d.demo && !d.reference && !d.index && !d.dirty && !journal.some(c => c.docs.includes(d)) && !future.some(c => c.docs.includes(d));
}
const wh = (d, ops = effective(d)) => size(d, ops).join(' × ');
const footprint = plan => plan.error ? '请检查' : plan.width + ' × ' + plan.height;
function label(p) {
  const title = (p.muted ? '已停用 · ' : '') + tools[p.id].name;
  switch (p.id) {
    case 'frequency':
      return title + ' · ' + {
        low: '低通',
        high: '高通',
        boost: '增强',
        reconstruct: '重建'
      }[p.mode];
    case 'kernel':
      return title + ' · ' + Math.sqrt(p.weights.length) + '×' + Math.sqrt(p.weights.length);
    case 'resize':
      return title + (p.mode === 'scale' ? ' ' + p.scale + '%' : '');
    case 'color':
      return title + ' · ' + {
        gray: '灰度',
        invert: '反色',
        sepia: '棕褐',
        swap: '红蓝互换'
      }[p.method];
    case 'perspective':
      return title + ' · ' + {
        auto: '自动',
        same: '原尺寸',
        px: p.width + ' × ' + p.height
      }[p.mode];
    case 'blend':
      return title + ' · ' + tools.blend.fields.find(f => f.key === 'mix').opts[p.mix] + ' ' + p.opacity + '%';
    case 'canny':
      return title + ' · ' + p.low + '–' + p.high;
    case 'houghLine':
      return title + ' · ≥ ' + p.votes + ' 票';
    case 'houghCircle':
      return title + ' · ' + p.minRadius + '–' + p.maxRadius + ' px';
    case 'components':
    case 'contours':
      return title + ' · ' + (p.connect === 'four' ? '四' : '八') + '连通';
    case 'edge':
      return title + ' · ' + p.method.toUpperCase();
    default:
      return title;
  }
}

// View-space coordinates relative to the viewport centre. A pointer or a
// moving pinch midpoint is the anchor, so the same pixel stays under it.
function anchoredZoom(start, target, from, to = from) {
  const scale = Math.max(.01, Math.min(Math.max(16, start.max || 0), target));
  const ratio = scale / start.mag;
  return {
    mag: scale,
    dx: to.x - (from.x - start.dx) * ratio,
    dy: to.y - (from.y - start.dy) * ratio
  };
}
