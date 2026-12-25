"use strict";

// Each teaching view is derived from the last accepted render only. In
// particular, annotations never touch the image or the processing pipeline.
async function visionExample() {
  const button = $('cvExample'),
    origin = doc;
  if (!button || button.disabled || loading) return;
  button.disabled = true;
  try {
    const {
        width,
        height,
        data
      } = vision.fixture(),
      c = canvas(width, height),
      image = pixels(c);
    image.data.set(data);
    ctx(c).putImageData(image, 0, 0);
    const d = await newDoc(await encode(c), '几何实验图.png');
    if (doc !== origin || loading || $('modal').open || button !== $('cvExample')) {
      URL.revokeObjectURL(d.thumb);
      return;
    }
    d.op = makeOp(origin.op.id, width, height);
    // Create both attached and isolated weak edges for the Canny lesson.
    if (d.op.id === 'canny') Object.assign(d.op, {
      low: 60,
      high: 140
    });
    docs.push(d);
    mode = 'result';
    choose(d);
    if (!learning) setLearn(true);
    if (mobile()) $('middle').scrollIntoView({
      block: 'start'
    });
    toast({
      canny: '查看双阈值和边缘连接，比较哪些橙色弱边缘被保留。',
      houghLine: '查看投票图。最亮的两个峰对应斜条的两条长边。',
      houghCircle: '两个圆的半径分别为 39 和 51 像素。',
      contours: '矩形中有一个孔洞。试试只提取孔洞。',
      components: '两个方块仅在角上相接。试试切换为四连通。'
    }[d.op.id]);
  } catch (e) {
    toast('实验图生成失败。' + e.message);
  } finally {
    button.disabled = false;
  }
}
const cvStages = {
  gray: '灰度',
  smooth: '平滑',
  gradient: '梯度',
  thin: '非极大值抑制',
  dual: '双阈值',
  linked: '边缘连接',
  lineVotes: '直线投票',
  centres: '圆心投票',
  threshold: '前景分割',
  labels: '区域标记',
  boundary: '沿边追踪',
  output: '输出'
};
const cvNumber = n => Number(n.toFixed(2));
function cvCount(p, cv) {
  const a = cv.stats;
  if (p.id === 'components') return a.count;
  if (p.id === 'contours') return (p.scope === 'holes' ? 0 : a.outer) + (p.scope === 'outer' ? 0 : a.holes);
  return cv.items.length;
}

function cvSummary(p, cv) {
  const a = cv.stats;
  switch (p.id) {
    case 'canny':
      return [a.edges + ' 个边缘点', '强边缘 ' + a.strong, '保留弱边缘 ' + a.linked + ' / ' + a.weak];
    case 'components':
      return [a.count + ' 个区域', '滤除 ' + (a.initial - a.count) + ' 个', '前景 ' + a.total + ' px²'];
    case 'contours':
      return [cvCount(p, cv) + ' 条轮廓', '总长 ' + a.length + ' px', '图中外轮廓 ' + a.outer + ' · 孔洞 ' + a.holes];
    default:
      return [cv.items.length + (p.id === 'houghLine' ? ' 条直线' : ' 个圆'), '峰值 ' + a.peak + ' 票', '参与投票 ' + a.used + ' / ' + a.edges + ' 点'];
  }
}

function cvText(key, p, cv) {
  const s = cv.stats;
  const output = {
    canny: `强边缘与连通的弱边缘相加，得到 ${s.edges} 个边缘点。改变输出底色只影响显示与导出的像素，不改变计数。`,
    houghLine: '将票数达到门槛的局部峰值去重，按票数保留直线。每条线延伸至图像边界。θ 表示法线角，0° 对应竖直线。',
    houghCircle: `对 ${s.centres} 个候选圆心统计边缘距离，利用邻近边缘微调圆心和半径，再检查圆周上方向一致的边缘。覆盖率达到 ${p.coverage}% 才保留。仅考虑完整落在画面里的圆。`,
    components: '面积等于区域的像素数，质心是像素坐标的平均值。周长为朝向背景或图外的单位边数，包含孔洞边界。',
    contours: '外轮廓围住的面积包含孔洞。将所有外轮廓面积相加再减去孔洞面积，得到前景面积。表中仅列出当前范围内的轮廓。'
  };
  switch (key) {
    case 'gray':
      return '按 Y = 0.299R + 0.587G + 0.114B 四舍五入为灰度，完全透明处取 0 并排除出前景。后续步骤在当前工具的输入尺寸上计算。';
    case 'smooth':
      return p.smooth === 'none' ? '平滑已关闭，直接对灰度图求梯度。打开平滑后，细小纹理会减弱。' : `横、纵方向依次使用权重 [${{
        small: '1, 2, 1',
        medium: '1, 4, 6, 4, 1',
        wide: '1, 6, 15, 20, 15, 6, 1'
      }[p.smooth]}] 做归一化加权平均。图外复制最近的像素。`;
    case 'gradient':
      return '用 Sobel 求横向和纵向变化 Gx、Gy。梯度强度 M = √(Gx² + Gy²) / 4。变化越快，画面越亮。';
    case 'thin':
      return `将梯度方向归到四个方向，沿该方向与前后两点比较，仅保留局部极大值。并列时只取一侧，得到 ${s.maxima} 个候选点。`;
    case 'dual':
      return `青色为强边缘，M ≥ ${p.high}，共 ${s.strong} 点。橙色为弱边缘，${p.low} ≤ M < ${p.high}，共 ${s.weak} 点。更弱的响应被舍弃。`;
    case 'linked':
      return `从强边缘开始沿八邻域追踪，保留所有能连到强边缘的弱点。本次接入 ${s.linked} 点，丢弃 ${s.weak - s.linked} 个孤立弱点。`;
    case 'lineVotes':
      return `每个边缘点按 ρ = x cosθ + y sinθ 投票。横轴是法线角 θ（0° 至 179°），纵轴是有符号距离 ρ（−${s.diag} 至 ${s.diag} px）。亮点表示许多边缘点落在同一直线上。`;
    case 'centres':
      return `沿每个边缘点的梯度正反方向，在 ${p.minRadius} 至 ${p.maxRadius} px 半径内投票。累加 3 × 3 邻域的票数，峰值为 ${s.peak}。亮点是潜在圆心。`;
    case 'threshold':
      return `将非透明且灰度 ${p.invert ? '≤' : '>'} ${p.threshold} 的像素标为白色前景，其他像素作为背景。此时尚未按面积筛选。`;
    case 'labels':
      return `${p.connect === 'eight' ? '八连通将角点相接的像素合并' : '四连通只合并有公共边的像素'}。从 ${s.initial} 个区域中保留面积至少为 ${p.minArea} px² 的 ${s.count} 个。颜色循环使用，编号唯一。`;
    case 'boundary':
      return `沿像素方格的外露边追踪闭环，依绕行方向区分外轮廓和孔洞。本页显示${{
        all: '两类边界',
        outer: '外轮廓',
        holes: '孔洞'
      }[p.scope]}，长度为 ${s.length} px。青色代表外侧，橙色代表孔洞。`;
    default:
      return output[p.id];
  }
}

function cvLesson(p, cv, sample) {
  const {
      x,
      y
    } = sample.dst,
    a = sample.visionPoint;
  if (!a) return;
  let detail, lesson;
  if ('label' in a) {
    const name = a.label === 0 ? '背景' : a.label < 0 ? '面积不足，已滤除' : '区域 #' + a.label;
    const border = ['', ' · 外轮廓', ' · 孔洞边缘', ' · 内外边界重合'][a.border];
    detail = `(${x}, ${y})　${name}${border}\n灰度 ${p.invert ? '≤' : '>'} ${p.threshold} 为前景，完全透明除外`;
    lesson = cvText('labels', p, cv);
  } else {
    const state = ['非边缘', '孤立弱边缘，舍弃', '强边缘', '连通弱边缘，保留'][a.state];
    detail = `(${x}, ${y})　${state}\n平滑后 ${a.blur}　Gx ${a.gx}　Gy ${a.gy}\nM = √(Gx² + Gy²) / 4 ≈ ${cvNumber(a.mag)}\n抑制后 ${cvNumber(a.thin)}`;
    lesson = p.id === 'houghLine' ? '边缘点沿 ρ = x cosθ + y sinθ 投票。峰值给出直线的法线角和到原点的有符号距离。' : p.id === 'houghCircle' ? '沿梯度正反方向寻找圆心。多个点的方向交汇能形成峰值，再用圆周上的边缘验证半径。' : cvText('linked', p, cv);
  }
  $('lesson').innerHTML = `<h3>${icon('cap')}${tools[p.id].name} · 像素取样</h3><pre id="cvSample">${esc(detail)}</pre><p>${lesson}</p>`;
}

function cvPaint(c, f) {
  const img = ctx(c).createImageData(f.width, f.height);
  img.data.set(f.data);
  paint(c, img);
}

// Preserve layout while dragging a parameter. Hide old results from view,
// focus and assistive technology until the new render has been accepted.
function resetVision(d) {
  const root = $('cvLab');
  if (!root.hidden && d?.preview && root.dataset.uid === String(d.uid) && root.dataset.tool === d.op.id) {
    root.inert = true;
    root.setAttribute('aria-busy', 'true');
    return;
  }
  if (root.inert) $('lesson').hidden = true;
  root.inert = false;
  root.removeAttribute('aria-busy');
  root.hidden = true;
  root.replaceChildren();
}

function visionPanel(r, picking) {
  const root = $('cvLab'),
    p = r.op,
    cv = r.info.cv;
  if (picking) cvLesson(p, cv, r.sample);
  if (!root.hidden && !root.inert && !!$('cvSteps') === !!picking) return;
  const offset = $('cvSteps')?.scrollLeft || 0;
  root.inert = false;
  root.removeAttribute('aria-busy');
  root.dataset.uid = doc.uid;
  root.dataset.tool = p.id;
  const [main, ...extra] = cvSummary(p, cv);
  root.innerHTML = `<div class="cvHead"><strong id="cvCount">${main}</strong><span id="cvExtra">${extra.join('　')}</span><button id="cvOpen" class="btn">${icon('expand')}查看分析</button></div>`;
  if (picking) {
    root.insertAdjacentHTML('beforeend', `<div id="cvSteps">${cv.frames.map((f, i) => `<button data-cv="${i}" aria-label="第 ${i + 1} 步 · ${cvStages[f.key]}"><canvas></canvas><span>${i + 1} ${cvStages[f.key]}</span></button>`).join('')}</div>`);
    $$('#cvSteps button').forEach((b, i) => {
      cvPaint(b.querySelector('canvas'), cv.frames[i]);
      b.onclick = () => cvDialog(p, cv, i);
    });
  }
  $('cvOpen').onclick = () => cvDialog(p, cv, cv.frames.length - 1);
  root.hidden = false;
  if (picking) $('cvSteps').scrollLeft = offset;
}

function cvRows(p, cv) {
  const s = cv.stats;
  switch (p.id) {
    case 'canny':
      return [['分类', '点数'], ['局部极大值', s.maxima], ['强边缘', s.strong], ['弱边缘', s.weak], ['连通弱边缘', s.linked], ['保留边缘', s.edges]];
    case 'houghLine':
      return [['法线角 θ (°)', '距离 ρ (px)', '票数', '起点 X', '起点 Y', '终点 X', '终点 Y'], ...cv.items.map(a => [a.theta, a.rho, a.votes, ...[a.x1, a.y1, a.x2, a.y2].map(cvNumber)])];
    case 'houghCircle':
      return [['圆心 X', '圆心 Y', '半径 (px)', '覆盖率 (%)', '票数'], ...cv.items.map(a => [a.x, a.y, a.radius, cvNumber(a.coverage), a.votes])];
    case 'components':
      return [['编号', '面积 (px²)', '周长 (px)', '质心 X', '质心 Y', '左', '上', '宽', '高'], ...cv.items.map(a => [a.id, a.area, a.perimeter, cvNumber(a.cx), cvNumber(a.cy), a.x, a.y, a.width, a.height])];
    case 'contours':
      return [['区域', '类型', '围合面积 (px²)', '周长 (px)', '左', '上', '宽', '高'], ...cv.items.map(a => [a.id, a.hole ? '孔洞' : '外轮廓', a.area, a.perimeter, a.x, a.y, a.width, a.height])];
  }
}

function cvCSV(id, rows) {
  const csv = rows.map(row => row.join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], {
    type: 'text/csv;charset=utf-8'
  }));
  link.download = 'PixelLab-' + id + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function cvHighlight(c, cv, item) {
  const g = ctx(c),
    sx = c.width / cv.w,
    sy = c.height / cv.h;
  g.save();
  g.scale(sx, sy);
  g.translate(.5, .5);
  g.beginPath();
  if ('rho' in item) {
    g.moveTo(item.x1, item.y1);
    g.lineTo(item.x2, item.y2);
  } else if ('radius' in item) g.arc(item.x, item.y, item.radius, 0, 2 * Math.PI);else g.rect(item.x - .5, item.y - .5, item.width, item.height);
  g.lineWidth = 4 / sx;
  g.strokeStyle = '#11274d';
  g.stroke();
  g.lineWidth = 2 / sx;
  g.strokeStyle = '#ffde5b';
  g.stroke();
  g.restore();
}

function cvDialog(p, cv, start) {
  const [headers, ...rows] = cvRows(p, cv),
    last = cv.frames.length - 1;
  const truncated = cvCount(p, cv) > cv.items.length;
  const notes = truncated ? '按面积列出前 100 项，CSV 导出相同明细。汇总统计包含全部结果。' : p.id === 'canny' ? '保留边缘 = 强边缘 + 连通弱边缘。' : rows.length ? '点击行号定位。左上角为原点，向右为 X 正向，向下为 Y 正向。' : '';
  const empty = p.id === 'houghCircle' ? '未找到圆。请检查半径范围，或降低最低票数和覆盖率。' : p.id === 'houghLine' ? '未找到直线。请降低最低票数或调低边缘阈值。' : '当前范围没有结果。请检查前景阈值、最小面积和选择范围。';
  const table = rows.length ? `<div class="cvTable"><table><thead><tr>${cv.items.length ? '<th>定位</th>' : ''}${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row, i) => `<tr>${cv.items.length ? `<td><button data-cv-row="${i}" aria-label="定位第 ${i + 1} 项">${i + 1}</button></td>` : ''}${row.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p>${empty}</p>`;
  dialog(tools[p.id].name + ' · 过程与测量', `<div id="cvTabs">${cv.frames.map((f, i) => `<button data-stage="${i}">${i + 1} ${cvStages[f.key]}</button>`).join('')}</div>
    <div class="cvInspect"><div id="cvMat"><canvas id="cvLarge" role="img"></canvas></div>
    <section><div class="cvHead"><strong id="cvStageName"></strong><button id="cvPrev" class="btn">上一步</button><button id="cvNext" class="btn">下一步</button></div>
    <p id="cvDesc" aria-live="polite"></p><div class="cvBadge">${cvSummary(p, cv).join(' · ')}</div>
    <p class="cvSmall">输入 ${cv.w} × ${cv.h} px　中间图为缩略显示，测量使用输入尺寸。${cv.stats.used < cv.stats.edges ? '本次投票已抽样。' : ''}</p></section></div>
    <div class="cvHead"><strong>测量明细</strong><button class="btn" id="cvCsv" ${rows.length ? '' : 'disabled'}>导出 CSV</button></div>
    <p class="cvSmall" id="cvNotes">${notes}</p>${table}`);
  const modal = $('modal'),
    buttons = $$('#cvTabs button'),
    selectors = $$('[data-cv-row]');
  modal.className = 'cvModal';
  let current;
  function show(i, focus = -1) {
    current = i;
    const frame = cv.frames[i],
      c = $('cvLarge');
    cvPaint(c, frame);
    if (focus >= 0) cvHighlight(c, cv, cv.items[focus]);
    $('cvStageName').textContent = cvStages[frame.key] + (focus >= 0 ? ' · 第 ' + (focus + 1) + ' 项' : '');
    c.setAttribute('aria-label', $('cvStageName').textContent);
    $('cvDesc').textContent = cvText(frame.key, p, cv);
    $('cvPrev').disabled = !i;
    $('cvNext').disabled = i === last;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    selectors.forEach((b, j) => b.setAttribute('aria-pressed', focus === j));
  }
  buttons.forEach((b, i) => b.onclick = () => show(i));
  selectors.forEach((b, i) => {
    b.closest('tr').onclick = () => {
      show(last, b.getAttribute('aria-pressed') === 'true' ? -1 : i);
      if ($('cvMat').getBoundingClientRect().top < modal.getBoundingClientRect().top) modal.scrollTop = 0;
    };
  });
  $('cvPrev').onclick = () => show(current - 1);
  $('cvNext').onclick = () => show(current + 1);
  $('cvCsv').onclick = () => cvCSV(p.id, [headers, ...rows]);
  modal.addEventListener('close', () => {
    if (!modal.open && modal.classList.contains('cvModal')) modal.replaceChildren();
  }, {
    once: true
  });
  show(start);
  modal.scrollTop = 0;
}
