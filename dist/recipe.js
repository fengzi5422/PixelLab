"use strict";

// Only the numeric/enum/flag schema is serializable. A recipe contains neither
// image bytes, filenames, URLs nor executable code. Reject malformed input as
// a whole before displaying, saving or installing it.
const flowLimit = 64,
  flowBytes = 65536;
function readFlow(value) {
  const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const keys = (x, allowed) => Object.keys(x).every(k => allowed.includes(k));
  if (!plain(value) || !keys(value, ['type', 'version', 'name', 'operations']) || value.type !== 'pixellab-flow' || value.version !== 1) throw Error('仅支持 PixelLab 流程格式 v1。');
  if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > 48 || /[\u0000-\u001f]/.test(value.name)) throw Error('流程名须为 1 至 48 个字符。');
  if (!Array.isArray(value.operations) || value.operations.length < 1 || value.operations.length > flowLimit) throw Error('一个流程可包含 1 至 ' + flowLimit + ' 个节点。');
  const operations = Array.from(value.operations, (p, i) => {
    const fail = why => {
      throw Error('第 ' + (i + 1) + ' 个节点 · ' + why);
    };
    if (!plain(p) || typeof p.id !== 'string' || !Object.hasOwn(tools, p.id) || p.version !== 1) fail('未知工具或版本。');
    if (Object.hasOwn(p, 'muted') && typeof p.muted !== 'boolean') fail('启用状态无效。');
    // Version 1.5 affine nodes used the browser sampler and a centred pivot.
    if (p.id === 'affine' && ['ax', 'ay', 'order', 'method', 'border'].every(k => !Object.hasOwn(p, k))) p = {
      ...p,
      ax: 50,
      ay: 50,
      order: 'shearFirst',
      method: 'smooth',
      border: 'clear'
    };
    const model = makeOp(p.id, 1, 1);
    delete model.edit;
    if (!keys(p, [...Object.keys(model), 'muted', 'version']) || !Object.keys(model).every(k => Object.hasOwn(p, k))) fail('字段缺失或包含多余字段。');
    if (p.id === 'kernel') {
      try {
        kernelPlan(p);
      } catch (e) {
        fail(e.message);
      }
    }
    for (const f of tools[p.id].fields) {
      if (f.key === 'edit') continue;
      const v = p[f.key];
      const valid = f.type === 'select' ? typeof v === typeof f.v && Object.hasOwn(f.opts, v) : f.type === 'flag' ? typeof v === 'boolean' : Number.isInteger(v) && v >= f.min && v <= f.max;
      if (!valid) fail(f.label + ' 超出允许范围。');
    }
    try {
      graphics.validate(p);
    } catch (e) {
      fail(e.message);
    }
    if (vision.has(p.id)) try {
      vision.validate(p);
    } catch (e) {
      fail(e.message);
    }
    if (p.id === 'crop' && (p.x + p.width > 100 || p.y + p.height > 100)) fail('裁剪范围超出原图。');
    return operation(p);
  });
  return Object.freeze({
    type: 'pixellab-flow',
    version: 1,
    name: value.name.trim(),
    operations: Object.freeze(operations)
  });
}

function createFlow(name, ops) {
  return readFlow({
    type: 'pixellab-flow',
    version: 1,
    name,
    operations: ops.map(operation)
  });
}

// External recipes never resolve numeric ids against unrelated local files.
function portableFlow(item) {
  const checked = readFlow(item);
  return createFlow(checked.name, checked.operations.map(p => p.id === 'blend' ? {
    ...p,
    layer: p.layer === 0 ? 0 : -1,
    matte: p.mask === 'image' ? -1 : 0
  } : p));
}

function decodeFlow(json) {
  if (typeof json !== 'string' || json.length > flowBytes) throw Error('流程文件超过 64 KiB。');
  let source;
  try {
    source = JSON.parse(json);
  } catch {
    throw Error('JSON 格式有误，原流程已保留。');
  }
  return portableFlow(source);
}

function flowTemplates() {
  const op = (id, custom) => ({
    ...makeOp(id, 1200, 800),
    ...custom
  });
  return [createFlow('Sobel 线稿', [op('color'), presetKernel('soft'), op('edge', {
    threshold: 42,
    invert: true
  })]), createFlow('黑白文稿', [op('color'), op('equal'), op('threshold', {
    method: 'otsu'
  })]), createFlow('缩图锐化', [op('resize', {
    scale: 50
  }), op('sharp', {
    amount: 35
  })]), createFlow('暖色胶片', [op('adjust', {
    temp: 22,
    contrast: 14,
    dark: 10
  }), op('color', {
    method: 'sepia',
    amount: 32
  }), op('sharp', {
    amount: 25
  })])];
}

// Each target starts from its own original. No document is modified until
// every intermediate size has passed and the user has confirmed replacement.
function flowPlans(targets, recipe) {
  const checked = readFlow(recipe);
  if (!targets.length || !checked.operations.some(p => !p.muted)) throw Error('请至少选择一张图片并启用一个节点。');
  return targets.map(d => planFor(d, checked.operations, true));
}

function installFlow(targets, recipe) {
  const plans = flowPlans(targets, recipe);
  const failed = plans.find(r => r.error);
  if (failed) throw Error(failed.d.name + ' · ' + failed.error);
  record('应用流程', targets, plans.map(row => atStep(row.ops)), {
    batch: targets.length > 1
  });
}
