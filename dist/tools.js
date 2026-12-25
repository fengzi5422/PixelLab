const groups = [['基础工具', ['adjust', 'crop', 'resize']], ['图像处理', ['color', 'blur', 'kernel', 'frequency', 'sharp', 'equal']], ['计算机视觉', ['edge', 'canny', 'houghLine', 'houghCircle', 'threshold', 'morph', 'components', 'contours']], ['计算机图形学', ['affine', 'perspective', 'blend', 'emboss']]];
const range = (key, label, min, max, v = 0) => ({
  type: 'range',
  key,
  label,
  min,
  max,
  v
});
const num = (key, label) => ({
  type: 'number',
  key,
  label,
  min: 1,
  max: 8192,
  v: 100
});
const flag = (key, label, v = false) => ({
  type: 'flag',
  key,
  label,
  v
});
const select = (key, label, opts, v = Object.keys(opts)[0]) => ({
  type: 'select',
  key,
  label,
  opts,
  v
});
const amount = range('amount', '混合强度 (%)', 0, 100, 100),
  radius = range('radius', '半径 (px)', 1, 8, 1),
  th = range('threshold', '灰度阈值', 0, 255, 127);
const edgeFields = [select('smooth', '平滑窗口', {
  none: '关闭',
  small: '3 × 3',
  medium: '5 × 5',
  wide: '7 × 7'
}, 'medium'), range('low', '低阈值', 0, 255, 20), range('high', '高阈值', 0, 255, 48)];
const regionFields = [th, flag('invert', '以暗部为前景'), select('connect', '邻接方式', {
  eight: '八连通',
  four: '四连通'
}), range('minArea', '最小面积 (px²)', 1, 5000, 20)];
const drawing = select('output', '输出内容', {
  overlay: '叠加原图',
  mask: '黑底白线'
});
const detectors = [range('votes', '最低票数', 1, 1024, 28), range('limit', '最多保留', 1, 32, 8), range('stroke', '线宽 (px)', 1, 5, 2), drawing];
const interpolation = {
  nearest: '最近邻',
  linear: '双线性',
  cubic: '双三次'
};
const sampling = select('method', '重采样', interpolation, 'linear');
const asset = (key, label) => ({
  key,
  label,
  type: 'asset',
  min: -1,
  max: 2147483647,
  v: 0
});
const tools = {
  canny: {
    name: 'Canny 边缘',
    fields: [...edgeFields, select('output', '输出内容', {
      mask: '黑底白线',
      paper: '白底黑线',
      overlay: '叠加原图'
    })],
    note: '高阈值决定强边缘。低阈值决定哪些弱边缘有机会被保留。'
  },
  houghLine: {
    name: '霍夫直线',
    fields: [...edgeFields, ...detectors],
    note: '先提取 Canny 边缘，再寻找共线点。提高最低票数能减少短边和纹理造成的误检。'
  },
  houghCircle: {
    name: '霍夫圆',
    fields: [...edgeFields, range('minRadius', '最小半径 (px)', 2, 1024, 10), range('maxRadius', '最大半径 (px)', 2, 1024, 120), range('coverage', '最小覆盖率 (%)', 1, 100, 80), ...detectors],
    note: '只检测完整落在图内的圆。尽量缩小半径范围，减少背景纹理的干扰。'
  },
  components: {
    name: '连通域分析',
    fields: [...regionFields, select('output', '输出内容', {
      labels: '区域着色',
      overlay: '叠加原图',
      mask: '前景蒙版'
    })],
    note: '四连通只看上下左右。八连通也合并斜角相接的区域。'
  },
  contours: {
    name: '轮廓提取',
    fields: [...regionFields, select('scope', '提取范围', {
      all: '全部轮廓',
      outer: '仅外轮廓',
      holes: '仅孔洞'
    }), drawing],
    note: '青色标记外轮廓，橙色标记孔洞。周长沿像素单元的边界计算。'
  },
  kernel: {
    name: '卷积实验室',
    fields: []
  },
  frequency: {
    name: '频域实验室',
    fields: [select('mode', '处理方式', {
      low: '低通 · 平滑',
      high: '高通 · 细节',
      boost: '高频增强',
      reconstruct: '逆变换 · 原样重建'
    }), select('method', '滤波器', {
      gauss: '高斯',
      ideal: '理想',
      butter: '巴特沃斯'
    }), range('cutoff', '截止频率 (%)', 1, 100, 24), range('order', '滤波阶数', 1, 8, 2), range('gain', '高频增益 (%)', 1, 500, 100), select('display', '高通显示', {
      bias: '中灰偏置 +128',
      absolute: '绝对值'
    }), select('channel', '处理通道', {
      gray: '灰度',
      rgb: 'RGB 分通道'
    }), select('border', '边界处理', {
      periodic: '周期 · 原始尺寸',
      reflect: '镜像扩边后裁回'
    })],
    note: '截止频率以单轴奈奎斯特频率为 100%。低通保留缓慢变化，高通提取细节。周期边界会让两端相接，可用镜像扩边减轻边缘干扰。'
  },
  adjust: {
    name: '基础调整',
    fields: [range('bright', '亮度', -100, 100), range('contrast', '对比度', -100, 100), range('sat', '饱和度', -100, 100), range('temp', '色温', -100, 100), range('light', '高光', -100, 100), range('dark', '阴影', -100, 100)]
  },
  crop: {
    name: '裁剪与旋转',
    fields: [flag('edit', '在图上框选裁剪区域', true), select('angle', '顺时针旋转', {
      0: '不旋转',
      90: '90°',
      180: '180°',
      270: '270°'
    }, 0), flag('flip', '水平翻转'), flag('vertical', '垂直翻转'), range('x', '左侧起点 (%)', 0, 99), range('y', '顶部起点 (%)', 0, 99), range('width', '裁剪宽度 (%)', 1, 100, 100), range('height', '裁剪高度 (%)', 1, 100, 100)],
    note: '在图片上拖动框选。关闭框选可预览成图。先裁剪，再翻转和旋转。'
  },
  resize: {
    name: '调整尺寸',
    fields: [select('mode', '调整方式', {
      scale: '按比例',
      px: '按像素'
    }), range('scale', '缩放比例 (%)', 1, 300, 75), num('width', '宽度 (px)'), num('height', '高度 (px)'), flag('lock', '锁定宽高比', true), select('method', '重采样', {
      smooth: '浏览器平滑',
      ...interpolation
    })],
    note: '批量缩放会根据每张原图的尺寸分别计算。'
  },
  color: {
    name: '色彩变换',
    fields: [select('method', '转换模式', {
      gray: '灰度',
      invert: '反色',
      sepia: '复古棕褐',
      swap: '红蓝通道互换'
    }), amount]
  },
  blur: {
    name: '滤波与降噪',
    fields: [select('method', '滤波方法', {
      gauss: '高斯滤波',
      box: '均值滤波'
    }), range('radius', '半径 (px)', 1, 12, 3)],
    note: '半径越大，降噪越强，细节也会变得更模糊。'
  },
  sharp: {
    name: '图像锐化',
    fields: [range('amount', '锐化强度 (%)', 0, 200, 45)],
    note: '增强局部明暗差异。提高强度也会放大噪点。'
  },
  equal: {
    name: '直方图均衡',
    fields: [select('mode', '均衡通道', {
      light: '亮度',
      rgb: 'RGB 分通道'
    }), amount],
    note: '灰度集中在狭窄范围内时，可以用均衡化增强画面对比。'
  },
  edge: {
    name: '边缘检测',
    fields: [select('method', '检测算子', {
      sobel: 'Sobel',
      prewitt: 'Prewitt',
      laplace: 'Laplacian'
    }), range('gain', '响应强度 (%)', 10, 400, 120), range('threshold', '弱边缘阈值', 0, 255, 30), flag('invert', '白底黑线')],
    note: '提高阈值会隐藏较弱的边缘。放大图片可观察纹理和轮廓。'
  },
  threshold: {
    name: '阈值分割',
    fields: [select('method', '分割方法', {
      manual: '固定阈值',
      otsu: 'Otsu 自动阈值'
    }), th, flag('invert', '反转黑白')]
  },
  morph: {
    name: '形态学处理',
    fields: [select('method', '形态学运算', {
      dilate: '膨胀',
      erode: '腐蚀',
      open: '开运算',
      close: '闭运算'
    }), th, radius],
    note: '先按灰度阈值生成白色前景，再用方形邻域处理。'
  },
  affine: {
    name: '仿射变换',
    fields: [range('angle', '旋转角度 (°)', -180, 180, 12), range('scale', '缩放比例 (%)', 10, 200, 80), range('skew', '水平错切 (%)', -100, 100), range('tx', '水平平移 (%)', -100, 100), range('ty', '垂直平移 (%)', -100, 100), select('order', '变换顺序', {
      shearFirst: '先错切再旋转',
      rotateFirst: '先旋转再错切'
    }), range('ax', '中心 X (%)', 0, 100, 50), range('ay', '中心 Y (%)', 0, 100, 50), select('method', '重采样', {
      ...interpolation,
      smooth: '浏览器平滑'
    }, 'linear'), select('border', '图外填充', {
      clear: '透明',
      clamp: '复制边缘',
      reflect: '镜像延伸'
    })],
    note: '先围绕指定中心缩放，再按所选顺序错切和旋转，最后平移。画布尺寸不变。'
  },
  perspective: {
    name: '透视校正',
    fields: [select('mode', '输出尺寸', {
      auto: '按对边均长',
      same: '保持输入尺寸',
      px: '指定宽高'
    }), num('width', '宽度 (px)'), num('height', '高度 (px)'), sampling, ...graphics.keys.map((k, i) => ({
      type: 'number',
      key: k,
      label: ['左上', '右上', '右下', '左下'][i >> 1] + ' ' + k[0].toUpperCase() + ' (‰)',
      min: 0,
      max: 1000,
      v: [110, 120, 889, 63, 958, 939, 47, 886][i]
    }))],
    note: '拖动四角对准纸张，或填写千分比坐标。四角按左上、右上、右下、左下顺时针排列。'
  },
  blend: {
    name: '图像融合',
    fields: [asset('layer', '叠加图'), select('fit', '对齐方式', {
      cover: '居中铺满',
      contain: '完整居中',
      stretch: '拉伸对齐'
    }), select('mix', '混合模式', {
      normal: '正常',
      multiply: '正片叠底',
      screen: '滤色',
      difference: '差值'
    }), range('opacity', '不透明度 (%)', 0, 100, 50), select('mask', '蒙版', {
      none: '无',
      fade: '水平渐变',
      radial: '径向渐变',
      luma: '底图亮度',
      image: '图片亮度'
    }), asset('matte', '蒙版图'), range('mx', '中心 X (%)', 0, 100, 50), range('my', '中心 Y (%)', 0, 100, 50), range('radius', '半径 (%)', 1, 150, 60), range('feather', '羽化 (%)', 0, 100, 40), flag('invert', '反转蒙版')],
    note: '从列表选择另一张原图。蒙版图拉伸到画布，越白越显露叠加图。保存模板后需重新选择引用的图片。'
  },
  emboss: {
    name: '光照浮雕',
    fields: [range('angle', '光源方位 (°)', 0, 360, 135), range('depth', '浮雕深度 (%)', 0, 500, 200)],
    note: '把灰度看作表面高度，用虚拟光源模拟凹凸纹理。'
  }
};
function makeOp(id, w, h) {
  if (id === 'kernel') return presetKernel();
  const p = {
    id,
    ...Object.fromEntries(tools[id].fields.map(f => [f.key, f.v]))
  };
  if (id === 'resize' || id === 'perspective') {
    p.width = w;
    p.height = h;
  }
  return p;
}

function visible(k, p) {
  if (p.id === 'affine' && k === 'border') return p.method !== 'smooth';
  if (p.id === 'perspective' && ['width', 'height'].includes(k)) return p.mode === 'px';
  if (p.id === 'blend') {
    if (k === 'fit') return p.layer > 0;
    if (k === 'matte') return p.mask === 'image';
    if (k === 'invert') return p.mask !== 'none';
    if (['mx', 'my', 'radius', 'feather'].includes(k)) return p.mask === 'radial';
  }
  if (p.id === 'frequency') {
    if (k === 'gain') return p.mode === 'boost' || p.mode === 'high';
    if (k === 'display') return p.mode === 'high';
    if (k === 'order') return p.mode !== 'reconstruct' && p.method === 'butter';
    if (k === 'cutoff' || k === 'method') return p.mode !== 'reconstruct';
  }
  if (p.id === 'threshold' && k === 'threshold') return p.method !== 'otsu';
  if (p.id === 'resize') {
    if (k === 'scale') return p.mode === 'scale';
    if (['width', 'height', 'lock'].includes(k)) return p.mode === 'px';
  }
  return true;
}

function matrix(v) {
  return '<div class="kernel">' + v.map(x => '<span>' + x + '</span>').join('') + '</div>';
}
const rows = (g, k) => '<div class="grids">' + matrix(g) + ' × ' + matrix(k) + '</div>',
  dec = n => Number(n.toFixed(2));
function lesson(p, {
  src: a,
  dst: b,
  outside
}, info) {
  const y = a.grid[4],
    g = a.grid,
    [R, G, B] = a.rgb,
    yp = gray(R, G, B);
  let why = '',
    math = '',
    tip = '',
    grid = '';
  switch (p.id) {
    case 'adjust':
      {
        const c = 1 + p.contrast / 100,
          s = 1 + p.sat / 100,
          t = p.bright * 1.4 + p.light * (yp / 255) ** 2 + p.dark * (1 - yp / 255) ** 2;
        why = '先算亮度 Y，调整它与中灰 128 的距离，再改变各通道与亮度的差。色温分别增减红、蓝通道。';
        math = 'Y = 0.299R + 0.587G + 0.114B\n  = ' + dec(yp) + '\nR′ = 128 + (Y−128) × ' + dec(c) + '\n   + (R−Y) × ' + dec(c) + ' × ' + dec(s) + '\n   + (' + dec(t) + ') + (' + dec(p.temp * .65) + ')\n   ≈ ' + b.rgb[0];
        tip = '将饱和度降到 −100、色温调到 0。三个通道会相同，图像变成灰度。公式最后两项是明暗补偿和色温补偿。';
        break;
      }
    case 'color':
      why = '逐像素转换颜色，再按混合强度将原图和目标颜色加权相加。每个像素独立变化。';
      math = {
        gray: 'Y = 0.299R + 0.587G + 0.114B\n  ≈ ' + y + '，目标 = [Y,Y,Y]',
        invert: '目标 = [255−R,255−G,255−B]',
        swap: '目标 = [B,G,R]',
        sepia: '目标红色 = 0.393R + 0.769G\n         + 0.189B'
      }[p.method] + '\n输出 = 原值 × ' + dec(1 - p.amount / 100) + ' + 目标 × ' + p.amount / 100;
      tip = '将反色应用两次，每次混合强度设为 100%，结果会回到原图。';
      break;
    case 'threshold':
      why = p.method === 'otsu' ? 'Otsu 遍历候选阈值，让两组像素的类间方差最大。阈值随输入图片变化。' : '用灰度分界线把连续的明暗变成黑白两类。超过阈值的像素默认设为白色。';
      math = (p.method === 'otsu' ? '最大化 w₀w₁(μ₀−μ₁)²\n' : '') + 'Y = ' + y + ' ' + (y > info.threshold ? '>' : '≤') + ' ' + info.threshold + '\n' + (p.invert ? '反转后' : '输出') + ' = ' + b.rgb[0];
      tip = '试着将手动阈值放在明暗两组像素之间，再比较自动分割的结果。w 表示组内像素占比，μ 表示组内均值。';
      break;
    case 'edge':
      {
        const m = p.method === 'laplace',
          k = p.method === 'sobel' ? 2 : 1;
        const {
          x: gx,
          y: gy,
          magnitude: v
        } = edgeTrace(g, p);
        why = m ? '左侧是灰度邻域，右侧是拉普拉斯核。对应相乘再求和，取绝对值以突出明暗变化。' : '左侧是灰度邻域，右侧是横向梯度核。对应相乘再求和得到 Gx，转置核得到 Gy。';
        grid = rows(g, m ? [0, 1, 0, 1, -4, 1, 0, 1, 0] : [-1, 0, 1, -k, 0, k, -1, 0, 1]);
        math = (m ? '|∇²Y| = ' + v : 'Gx = ' + gx + '，Gy = ' + gy + '\n√(Gx² + Gy²) ≈ ' + dec(v)) + '\n增益后 ≈ ' + dec(v * p.gain / 100) + '，阈值 ' + p.threshold + '\n最终灰度 = ' + b.rgb[0];
        tip = '点击天空和物体轮廓。平坦区域的正负权重互相抵消，边界处的梯度较大。低于阈值的响应会被置零。';
        break;
      }
    case 'blur':
      {
        const r = p.radius,
          n = 2 * r + 1,
          k = info.k;
        why = (p.method === 'box' ? '邻域内每个像素权重相等。' : '中心权重更高，越远的像素影响越小。') + '先横向、再纵向加权，对三个通道分别求和。';
        if (r === 1) grid = rows(a.red, k.flatMap(x => k.map(y => Number((x * y).toFixed(3)))));
        math = '邻域 ' + n + ' × ' + n + '，权重总和 = 1\n' + (p.method === 'box' ? '权重 = 1 / ' + n * n : 'σ = ' + (r + 1) / 2 + '，w ∝ exp(−d² / 2σ²)') + '\nR′ = Σ(邻域红值 × 权重)\n   ≈ ' + b.rgb[0];
        tip = '将半径设为 1，查看红通道的 3 × 3 邻域和权重矩阵。切换两种滤波器，比较对边缘的影响。';
        break;
      }
    case 'sharp':
      {
        let k = p.amount / 100,
          r = a.red,
          diff = 4 * R - r[1] - r[3] - r[5] - r[7];
        why = '用中心红值减去上下左右的影响，提取局部细节后加回原图。其余通道同理。';
        grid = rows(r, [0, -1, 0, -1, 4, -1, 0, -1, 0]);
        math = '细节 D = 4R − 四邻域之和\n       = ' + diff + '\nR′ = ' + R + ' + ' + k + ' × (' + diff + ')\n   ≈ ' + b.rgb[0];
        tip = '选择树梢处的像素，逐步增加锐化。超出 0 到 255 的数值会被截断。';
        break;
      }
    case 'equal':
      {
        const l = p.mode === 'light',
          i = l ? y : R,
          v = info.maps[l ? 3 : 0][i];
        why = '统计每个灰度级的像素数量，累加成分布函数 F，减去首个非零累计占比 F₀，再将范围拉伸到 0 至 255。';
        math = 'T = 255 × (F−F₀) / (1−F₀)\n' + (l ? '亮度' : '红通道') + ' T(' + i + ') = ' + v + '\nR′ = ' + R + ' + (' + (v - i) + ') × ' + p.amount / 100 + '\n   ≈ ' + b.rgb[0];
        tip = '切换亮度和 RGB 分通道。分别拉伸三个通道可能改变色相，观察直方图和画面颜色。';
        break;
      }
    case 'morph':
      {
        why = '先将灰度大于阈值的点设为白色。膨胀取邻域最大值，腐蚀取最小值。';
        const n = 2 * p.radius + 1;
        if (n === 3) grid = '<div class="grids">' + matrix(g.map(x => x > p.threshold ? 255 : 0)) + '</div>';
        math = n + ' × ' + n + ' 邻域，阈值 ' + p.threshold + '\n' + {
          dilate: '膨胀 = max',
          erode: '腐蚀 = min',
          open: '开运算 = 先腐蚀后膨胀',
          close: '闭运算 = 先膨胀后腐蚀'
        }[p.method] + '\n最终灰度 = ' + b.rgb[0];
        tip = '观察小白点和黑色空隙。开运算可移除较小的白色区域，闭运算能填补小孔。';
        break;
      }
    case 'crop':
      why = '选出矩形，再以矩形中心为原点翻转、旋转。每旋转 90°，宽高就交换一次。';
      math = '起点 (' + info.region.slice(0, 2).join(', ') + ')\n区域 ' + info.region.slice(2).join(' × ') + '\n顺时针 ' + p.angle + '° 后 ' + b.w + ' × ' + b.h + '\n输入坐标 (' + a.x + ', ' + a.y + ')';
      tip = '关闭框选后，在结果图点击取样。试试旋转 90°，查看输出坐标在原图中对应哪里。';
      break;
    case 'emboss':
      why = '用左右、上下像素的灰度差估计表面坡度，再计算它沿光照方向的分量。平坦区域显示中灰。';
      math = 'Δx = ' + (g[3] - g[5]) + '，Δy = ' + (g[1] - g[7]) + '，θ = ' + p.angle + '°\nD = Δx cosθ + Δy sinθ\n灰度 = 128 + ' + p.depth / 100 + ' × D\n     ≈ ' + b.rgb[0];
      tip = '将光源方位旋转 180°，观察凸起和凹陷的视觉变化。';
      break;
  }
  const sw = v => '<span><i style="background:rgb(' + v.join(',') + ')"></i>' + v.join(', ') + '</span>';
  return '<h3>' + icon('cap') + '算法原理</h3><p>' + why + '</p><b>像素实验 · (' + b.x + ', ' + b.y + ')</b>' + (outside ? '<p>取样点在输入画面外，输出透明。</p>' : '<div class="colors">' + sw(a.rgb) + ' → ' + sw(b.rgb) + '</div>') + grid + '<pre>' + math + '</pre><details><summary>动手试一试</summary><p>' + tip + '</p></details>';
}
