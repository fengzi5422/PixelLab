"use strict";

// Search is an index of existing controls. Only the editor's own handlers
// commit edits, start lessons, validate files or open the export sheet.
const studio = (() => {
  const aliases = {
    adjust: '调色 亮度 曝光 饱和度 色温 对比度',
    crop: '旋转 截图 剪裁 翻转',
    resize: '缩图 放大 分辨率 插值 缩小 像素',
    color: '灰度 黑白 反色 棕褐',
    blur: '高斯 模糊 柔化 平滑',
    kernel: '矩阵 滤波 卷积核 gaussian',
    frequency: 'fft 低通 高通 傅里叶 频谱',
    sharp: '清晰 增强',
    equal: '均衡化 对比度',
    edge: 'sobel prewitt laplacian 轮廓 梯度',
    threshold: '二值化 otsu 黑白分割',
    morph: '腐蚀 膨胀 开运算 闭运算',
    affine: '旋转 错切 平移 矩阵',
    perspective: '纠偏 透视矫正 矫正 拉直',
    blend: '混合 蒙版 叠加 图层 透明度',
    emboss: '高光 凹凸 光照',
    components: '计数 分割 物体',
    contours: '周长 孔洞',
    canny: '边缘检测 双阈值',
    houghLine: '直线检测',
    houghCircle: '圆形检测 半径'
  };
  const entries = [];
  const action = (id, symbol, title, tags) => entries.push({
    id,
    symbol,
    title,
    tags,
    kind: '功能',
    disabled: () => $(id).disabled,
    run: () => $(id).click()
  });
  action('import', 'upload', '导入图片', '打开照片 图片列表');
  action('academyOpen', 'book', '学习中心', '课程 实验报告 笔记');
  action('flow', 'flow', '流程编排', '模板 节点 JSON 流水线');
  action('spaceOpen', 'emboss', '三维实验室', '3D UV 模型 渲染 纹理');
  action('abOpen', 'split', '方案对比', 'A/B 差异图 MAE PSNR');
  action('manage', 'checks', '批量管理', '移除 多张 导出');
  action('history', 'history', '操作历史', '撤销 恢复');
  action('export', 'download', '导出图片', '下载 保存 PNG JPEG WebP ZIP');
  action('help', 'help', '使用指南', '快捷键 帮助');
  const toolButtons = new Map($$('.tool').map(b => [b.dataset.tool, b]));
  for (const [name, ids] of groups) for (const id of ids) entries.push({
    id,
    kind: '工具',
    symbol: id,
    title: tools[id].name,
    desc: name,
    tags: aliases[id],
    disabled: () => !doc || loading,
    run: () => {
      const b = toolButtons.get(id);
      const parent = b.closest('.group');
      if (parent.classList.contains('closed')) parent.querySelector('.cat').click();
      if (document.body.classList.contains('focus')) $('focus').click();
      b.click();
      b.scrollIntoView({
        block: 'nearest',
        inline: 'nearest'
      });
    }
  });
  for (const t of courses.entries) entries.push({
    id: t.id,
    kind: '课程',
    symbol: 'book',
    title: t.title,
    desc: t.tag,
    tags: [t.tool, t.goal, aliases[t.tool]].join(' '),
    disabled: () => $('academyOpen').disabled,
    run: () => openCourse(t.id)
  });
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s/·_-]/g, '');
  const modal = $('searchModal');
  let category, results, selected;
  function activate(i) {
    if (!results.length) return;
    selected = (i + results.length) % results.length;
    for (const [index, b] of $$('#finderList button').entries()) {
      b.setAttribute('aria-selected', index === selected);
      if (index === selected) {
        $('finderText').setAttribute('aria-activedescendant', b.id);
        const list = $('finderList');
        if (b.offsetTop < list.scrollTop) list.scrollTop = b.offsetTop;
        if (b.offsetTop + b.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = b.offsetTop + b.offsetHeight - list.clientHeight;
      }
    }
  }
  function search() {
    const terms = $('finderText').value.trim().split(/\s+/).map(norm).filter(Boolean);
    const matches = [];
    for (const e of entries) {
      if (category !== '全部' && e.kind !== category) continue;
      const title = norm(e.title),
        fields = norm([e.title, e.id, e.desc, e.tags, e.kind].join(' '));
      if (!terms.every(t => fields.includes(t))) continue;
      const rank = terms.reduce((a, t) => a + (title === t ? 0 : title.includes(t) ? 1 : norm(e.desc || '').includes(t) ? 2 : 3), 0);
      matches.push({
        e,
        rank: rank + (e.disabled() ? 20 : 0)
      });
    }
    results = matches.sort((a, b) => a.rank - b.rank).map(m => m.e);
    $('finderText').removeAttribute('aria-activedescendant');
    $('finderCount').textContent = results.length + ' 项';
    $$('#finderKinds button').forEach(b => b.setAttribute('aria-pressed', b.textContent === category));
    $('finderList').innerHTML = results.map((e, i) => `<button type="button" role="option" tabindex="-1" id="finder-${e.kind}-${e.id}" data-index="${i}" aria-disabled="${e.disabled()}">
      <span>${icon(e.symbol)}</span><div><b>${esc(e.title)}</b>${e.desc ? '<small>' + esc(e.desc) + '</small>' : ''}</div>
      <small>${e.disabled() ? !doc ? '需要图片' : '处理中' : e.kind}</small>${icon('chev')}</button>`).join('') || '<p>没有匹配项。试试“缩图”“Sobel”或“傅里叶”。</p>';
    $('finderList').scrollTop = 0;
    activate(0);
  }
  function execute(i) {
    const item = results[i];
    if (!item || item.disabled()) return;
    modal.close();
    item.run();
  }
  function find() {
    if (document.querySelector('dialog[open]')) return;
    stopPlay();
    category = '全部';
    modal.innerHTML = `<div class="finderBar">${icon('search')}<input role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="finderList" id="finderText" type="text" autocomplete="off" maxlength="64" placeholder="搜索工具、课程或功能" aria-label="搜索工具、课程或功能">
      <button id="finderClose" class="icon" aria-label="关闭搜索">${icon('x')}</button></div>
      <div id="finderKinds">${['全部', '工具', '课程', '功能'].map(s => '<button>' + s + '</button>').join('')}<span id="finderCount" role="status"></span></div>
      <div role="listbox" aria-label="搜索结果" id="finderList"></div>
      <div class="finderEnd"><span>↑ ↓ 选择　 Enter 进入　 Esc 关闭</span>图片只在本机处理</div>`;
    $('finderClose').onclick = () => modal.close();
    $('finderKinds').onclick = e => {
      if (!e.target.matches('button')) return;
      category = e.target.textContent;
      search();
      $('finderText').focus();
    };
    $('finderText').oninput = search;
    $('finderText').onkeydown = e => {
      if (e.isComposing) return;
      if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'Enter') execute(selected);else activate(selected + (e.key === 'ArrowDown' ? 1 : -1));
      }
    };
    $('finderList').onclick = e => {
      const b = e.target.closest('[data-index]');
      if (b) execute(+b.dataset.index);
    };
    modal.showModal();
    search();
    $('finderText').focus();
  }
  const helpSections = [["找到工具和课程", "按 / 或 Ctrl / ⌘ + K 打开搜索，输入“缩图”“卷积”“FFT”等名称。用上下键选择，回车进入，Esc 退出。按 [ 和 ] 切换图片，原来的预览和操作记录会保留。"], ["手机操作", "两指开合缩放，放大后单指平移。轻点百分比在原始尺寸与适应画布间切换。常规竖屏编辑时可分别滚动画布下方的参数和工具列表。点放大镜可以直接查找工具或课程。"], ["导入与预览", "点击导入、拖放或粘贴图片。第一次导入会移除未编辑的示例。原图仅在浏览器中处理，刷新前请导出结果。"], ["组合多个效果", "点击工具可以试用默认参数。点击「应用效果」保留这一步。手动修改过的参数在切换工具时自动应用。操作历史可恢复先前步骤。"], ["流程编排", "用顶栏的「流程编排」编辑当前步骤。可拖动排序、停用节点、查看中间图，或套用模板。应用会从每张原图重新执行并替换所选步骤，支持一次撤销。保存到本机的模板仅含设置，导出 JSON 可带到其他设备。"], ["互动课程", "在顶栏打开课程，从 5 个主题里挑一节。使用专门的实验图调节一个参数，验证测量值后完成自测。进度与笔记保存在当前浏览器。可导出独立 HTML 实验报告，在浏览器中打印。"], ["学习模式", "点选图上的像素，查看输入、输出和公式。在「卷积实验室」自定义 3×3 或 5×5 核，开启演算后可滑窗或逐格乘加。在「边缘检测」选择 Sobel 可逐格演算，标准样例与画布互不影响。直方图展示当前结果。滑动对比左侧始终为导入时的原图。"], ["频域实验室", "试试新建条纹实验图。点击任一频谱查看该频点的幅值和相位。低通保留粗条纹，高通提取细条纹。选择原样重建可以测量逆变换误差。RGB 分通道会分别处理三色，谱图切换只影响查看。频域网格最多 4,194,304 点，大图请先调整尺寸。"], ["视觉分析", "在 Canny、霍夫直线、霍夫圆、连通域或轮廓工具中，新建几何实验图。学习模式可逐步检查中间图、取样和查看测量结果。单步上限 4,194,304 像素，超出时请先调整尺寸。"], ["计算机图形学", "在透视校正中拖动四角框住纸张。调整尺寸、仿射变换和透视校正均可比较三种插值与坐标映射。图像融合可以任选列表中的原图作为叠加图或蒙版。网格只用于观察。"], ["方案对比", "点击画布上方 A/B，将当前预览固定为 A，回到工作台修改参数。再次打开对比，选择并排、滑动或差异图。尺寸相同且每张不超过 4,194,304 像素时可以查看误差、取样并导出差异图。采用方案后可撤销。流程内的比较仅修改当前流程草稿。"], ["三维实验室", "从顶栏打开 3D。拖动画面环绕模型，选择顶点查看坐标变换。切换光照材质，用当前图片做纹理。点击模型观察三角形和像素计算。加入工作台会新建 1080 × 720 图片，原图保持不变。"], ["批量处理", "「批量应用」可以把当前效果或完整步骤复制给选中的图片，再从「导出图片」选择全部，或在「批量管理」中指定图片。导出包含当前预览。点击「取消预览」放弃试用，整批应用可一次撤销。"], ["快捷操作", "按住眼睛图标查看原图。滚轮缩放，放大后拖动平移。F 切换专注视图，Ctrl / ⌘ + Z 撤销，配合 Shift 重做。"], ["画布键盘操作", "聚焦画布后，用 + 和 − 缩放，0 适应画布。方向键平移，学习模式下用方向键逐像素移动取样点，按住 Shift 每次移动 10 个像素。空格暂看原图。"], ["保存与容量", "图片及编辑历史保留在当前页面，关闭前请导出。浏览器仅在本机保存课程记录和主动保存的流程模板。单图上限为 16,777,216 像素，单边不超过 8192 px。导出静态图片不含原 EXIF 信息。大图建议先缩小，批量任务可以分组导出。"]];
  $('help').onclick = () => {
    dialog('使用指南', `<div class="guideIntro"><strong>PixelLab 2.0.0</strong><span>${offline ? '离线单文件' : '静态网站'} · ${worker ? '后台计算' : '本机计算'}</span>
      <p>先用示例图试试滑动对比，或导入自己的图片。所有图像处理都在你的浏览器内完成。</p></div>
      <div class="guideLinks"><button id="guideFind" class="btn">${icon('search')}查找工具</button>
      <button id="guideLearn" class="btn blue" ${$('academyOpen').disabled ? 'disabled' : ''}>${icon('book')}开始学习</button></div>
      ${helpSections.map(([h, p]) => `<details><summary>${esc(h)}</summary><p>${esc(p)}</p></details>`).join('')}`);
    $('modal').className = 'guideModal';
    $('modal').scrollTop = 0;
    $('guideFind').onclick = () => {
      $('modal').close();
      find();
    };
    $('guideLearn').onclick = () => {
      $('modal').close();
      openCourse();
    };
  };
  function advance(direction) {
    const i = docs.indexOf(doc);
    if (i < 0 || loading || !docs[i + direction]) return;
    choose(docs[i + direction]);
  }
  $('prevPic').onclick = () => advance(-1);
  $('nextPic').onclick = () => advance(1);
  $('finder').onclick = find;
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        find();
      }
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      find();
    }
    if (e.key === '?') $('help').click();
    if (e.key === '[' || e.key === ']') advance(e.key === '[' ? -1 : 1);
  });
  function section(id) {
    if (id === 'lesson' && (!learning || !doc?.preview || doc.problem)) id = 'params';
    $('scroll').dataset.pane = id;
    for (const b of $$('#mobileSections button')) b.setAttribute('aria-pressed', b.getAttribute('aria-controls') === id);
    $('scroll').scrollTop = 0;
  }
  for (const b of $$('#mobileSections button')) b.onclick = () => {
    const id = b.getAttribute('aria-controls');
    if (id === 'lesson' && !learning) setLearn(true);
    section(id);
  };
  function update() {
    const i = docs.indexOf(doc);
    $('picPosition').parentElement.hidden = docs.length < 2;
    $('picPosition').textContent = i + 1 + ' / ' + docs.length;
    $('prevPic').disabled = i <= 0 || loading;
    $('nextPic').disabled = i < 0 || i >= docs.length - 1 || loading;
    $('mobileSections').hidden = !doc;
    $('mobileLearn').disabled = !doc?.preview || !!doc?.problem;
    if ($('mobileLearn').disabled && $('scroll').dataset.pane === 'lesson') section('params');
    if (modal.open) search();
  }
  return {
    section,
    update
  };
})();
