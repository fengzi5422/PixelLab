"use strict";

// Deterministic fixtures only. No document, selected media, viewport or
// live worker cache is mutated while running lessons or making reports.
const courseLab = (() => {
  const names = {
    dusk: '暮色山谷',
    bands: '八级灰阶',
    edge: '双阶跃信号',
    stripes: '复合条纹',
    impulse: '脉冲与点阵',
    vision: '几何实验图',
    sheet: '斜拍方格纸',
    tiles: '灰度色块',
    cube: '立方体',
    ball: '球体'
  };
  function dusk() {
    const c = canvas(320, 208),
      g = ctx(c);
    const grad = g.createLinearGradient(0, 0, 0, 140);
    grad.addColorStop(0, '#5b89dc');
    grad.addColorStop(.42, '#f7b19a');
    grad.addColorStop(.85, '#ffe1a0');
    g.fillStyle = grad;
    g.fillRect(0, 0, 320, 208);
    function path(color, ...xy) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(xy[0], xy[1]);
      for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
      g.closePath();
      g.fill();
    }
    for (const [radius, color] of [[43, '#ffdbc034'], [35, '#ffe0ab61'], [27, 'rgb(220,80,40)']]) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(198, 62, radius, 0, Math.PI * 2);
      g.fill();
    }
    path('#9a86a5', 0, 110, 54, 75, 71, 82, 118, 52, 134, 71, 143, 74, 180, 103, 204, 90, 215, 95, 262, 58, 284, 69, 320, 47, 320, 137, 0, 137);
    path('#ffe3c8', 85, 73, 118, 52, 134, 71, 122, 66, 114, 70, 106, 68, 100, 74, 100, 66);
    path('#656897', 0, 77, 17, 63, 58, 102, 95, 82, 147, 111, 176, 105, 203, 120, 267, 83, 287, 92, 320, 64, 320, 135, 0, 135);
    const water = g.createLinearGradient(0, 125, 0, 208);
    water.addColorStop(0, '#ffd490');
    water.addColorStop(.4, '#f49675');
    water.addColorStop(1, '#95467f');
    g.fillStyle = water;
    g.fillRect(0, 125, 320, 83);
    for (let i = 0; i < 42; i++) {
      const x = (i * 67 + 17) % 340;
      g.fillStyle = '#ffd89188';
      g.fillRect(x, 128 + i * 23 % 77, 5 + i % 17, 1);
      g.fillStyle = '#fff8b8bb';
      g.fillRect(182 + Math.cos(i * 2.7) * (6 + i / 4), 126 + i * 1.9, 32 - i / 2, 1);
    }
    path('#344572', 0, 86, 26, 96, 40, 90, 66, 106, 85, 109, 156, 135, 0, 133);
    path('#223550', 320, 87, 289, 107, 263, 109, 243, 120, 217, 130, 320, 132);
    path('#142b47', 0, 128, 94, 156, 113, 170, 140, 177, 166, 208, 0, 208);
    path('#142b47', 320, 137, 292, 162, 273, 168, 232, 200, 206, 208, 320, 208);
    for (let i = 0; i < 33; i++) {
      const x = i < 19 ? i * 6 : 320 - (i - 19) * 6,
        y = i < 19 ? 139 + x * .31 : 149 + (320 - x) * .63;
      const size = (i * 19 % 18 + 9) * (i % 3 === 0 ? 1.7 : 1);
      g.fillStyle = '#112841';
      g.fillRect(x - 1, y - size, 2, size);
      for (let j = 0; j < 3; j++) {
        const w = size * (.11 + .05 * j),
          b = y - size * (.6 - .21 * j);
        path('#112841', x - w, b, x, b - size * .47, x + w, b);
      }
    }
    path('#302748', 135, 149, 162, 149, 157, 153, 140, 153);
    path('#fff0bf', 150, 129, 150, 147, 138, 147);
    path('#bd4a4c', 152, 133, 159, 147, 152, 147);
    return c;
  }
  function fixture(t) {
    if (t.source === 'dusk') return dusk();
    if (t.source === 'sheet') return practiceSheet().image;
    if (t.source === 'stripes') return practiceStripes();
    if (t.tool === '3d') return null;
    if (t.source === 'vision') {
      const {
          width,
          height,
          data
        } = vision.fixture(),
        c = canvas(width, height);
      ctx(c).putImageData(new ImageData(data, width, height), 0, 0);
      return c;
    }
    const [w, h] = t.source === 'tiles' ? [4, 3] : t.source === 'impulse' ? [17, 11] : [320, 208];
    const c = canvas(w, h),
      img = ctx(c).createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      let value;
      if (t.source === 'tiles') value = [[229, 182, 47, 64], [0, 20, 90, 210], [50, 195, 220, 86]][y][x];
      if (t.source === 'impulse') value = x === 8 && y === 5 ? 240 : (x === 2 || x === 14 || y === 1 || y === 9) && x >= 2 && x <= 14 && y >= 1 && y <= 9 ? 145 : 0;
      if (t.source === 'bands') value = 16 + 32 * Math.floor(x / 40);
      if (t.source === 'edge') value = x < 160 ? 32 : x < 240 ? 80 : 208;
      img.data.set([value, value, value, 255], i);
    }
    ctx(c).putImageData(img, 0, 0);
    return c;
  }
  function render3(s) {
    const a = space3D,
      w = 361,
      h = 241;
    const c = canvas(w, h),
      g = ctx(c),
      f = a.frame(s, w, h),
      geo = a.mesh(s);
    const scene = a.project(geo, f),
      env = {
        s,
        f,
        texture: render3D.pattern(s.material)
      };
    const img = g.createImageData(w, h);
    render3D.raster(scene, env, img.data, new Float32Array(w * h));
    for (let i = 0; i < img.data.length; i += 4) if (!img.data[i + 3]) img.data.set([20, 35, 59, 255], i);
    g.putImageData(img, 0, 0);
    return {
      c,
      pixels: scene.pixels,
      probe: render3D.sample(a.pick(scene, w / 2, h / 2), env)
    };
  }
  async function run(t, v, source) {
    const op = courses.plan(t, v);
    let input = source,
      out,
      info = {},
      left,
      right;
    if (t.tool === '3d') {
      const before = t.id === 'projection' ? {
        ...op,
        distance: 7
      } : courses.plan(t, t.start);
      left = render3(before);
      right = render3(op);
      input = left.c;
      out = right.c;
    } else {
      const response = await executeStep(source, op, {}, true);
      out = response.c;
      info = response.info;
    }
    const image = pixels(out),
      observation = courses.inspect(t, v, {
        image,
        info,
        left,
        right
      });
    const coords = [];
    if (t.id === 'affine') {
      coords.push([240, 104], graphics.project(info.geometry.forward, 240, 104));
    } else if (t.id === 'rectify') {
      coords.push([540 * .11, 400 * .12], graphics.project(info.geometry.forward, 540 * .11, 400 * .12));
    } else if (t.focus) {
      coords.push(t.focus.map((k, i) => (k + .5) * [input.width / image.width, input.height / image.height][i]), t.focus.map(k => k + .5));
    }
    return {
      t,
      v,
      input,
      out,
      op,
      observation,
      coords
    };
  }
  function captions(t) {
    return t.id === 'projection' ? ['相机距离 7', '相机距离 10'] : t.tool === '3d' ? ['初始状态', '当前设置'] : ['输入', '处理结果'];
  }
  // A small, live worked example accompanies the measured output. Keep
  // explanations numerical so that changing the control changes the reasoning.
  function reasoning({
    t,
    v,
    op,
    observation,
    coords,
    out
  }) {
    const [a, b] = observation.metrics.map(pair => pair[1]);
    const rows = [];
    let text = '';
    function bar(name, value, max = 255, label = value, tone = '') {
      rows.push({
        name,
        label,
        tone,
        percent: Math.min(100, Math.max(0, 100 * value / max))
      });
    }
    const rgbBars = () => {
      const rgb = a.split(' / ').map(Number);
      ['R', 'G', 'B'].forEach((channel, i) => bar(channel, rgb[i], 255, rgb[i], channel));
    };
    switch (t.id) {
      case 'gray':
        rgbBars();
        text = `红通道从 220 向灰度 117 靠近。220 + (117 − 220) × ${v}% 取整后是 ${a.split(' / ')[0]}。`;
        break;
      case 'threshold':
        {
          const white = Number.parseFloat(a);
          bar('白色', white, 100, a);
          bar('黑色', 100 - white, 100, 100 - white + '%');
          const survivors = Array.from({
            length: 8
          }, (_, i) => 16 + i * 32).filter(x => x > v);
          text = survivors.length ? `从灰度 ${survivors[0]} 开始有 ${survivors.length} 格超过 ${v}，每格占 12.5%。` : `最亮的一格是 240，也没超过 ${v}。`;
          break;
        }
      case 'blend':
        bar('底图', 100 - v, 100, b);
        bar('渐变', v, 100, v + '%');
        text = `取样点的渐变绿色约为 126.53。80 × ${100 - v}% + 126.53 × ${v}% 取整后得到 ${a}。`;
        break;
      case 'kernel':
        bar('中心', op.weights[4], op.divisor, op.weights[4] + '/' + op.divisor);
        bar('上方', op.weights[1], op.divisor, op.weights[1] + '/' + op.divisor);
        text = `权重先除以 ${op.divisor}。中心输出由 240 × ${op.weights[4]} ÷ ${op.divisor} 取整得到 ${a}，正上方得到 ${b}。`;
        break;
      case 'edge':
        bar('弱边', 192, 512, 192);
        bar('强边', 512, 512, 512);
        bar('阈值', v, 512, v);
        text = `弱边响应 4 × (80 − 32) = 192，${a ? '达到阈值' : '低于阈值'}。强边响应 512 超过显示上限，记为 ${b}。`;
        break;
      case 'frequency':
        bar('粗纹', 6.25, 100, '6.25%');
        bar('细纹', 50, 100, '50%');
        bar('截止', v, 100, v + '%');
        text = `横向每 32 像素重复的分量${a ? '被保留' : '被滤掉'}，纵向每 4 像素重复的分量${b ? '被保留' : '被滤掉'}。`;
        break;
      case 'connect':
        bar('正邻', 4, 4, 4);
        bar('对角', v ? 0 : 4, 4, v ? 0 : 4);
        text = `从 (57, 203) 走一步${v ? '无法' : '可以'}到达 (58, 204)。左下方的两块被分成 ${v ? 2 : 1} 个区域。`;
        break;
      case 'holes':
        text = `孔洞长 200 px，${op.scope === 'outer' ? '本次已排除。' : '本次计入总长。'}当前合计 ${b}。`;
        bar('外缘', Number.parseFloat(b) - (v === 1 ? 0 : 200), Number.parseFloat(b), Number.parseFloat(b) - (v === 1 ? 0 : 200));
        bar('内孔', v === 1 ? 0 : 200, Number.parseFloat(b), v === 1 ? 0 : 200);
        break;
      case 'circle':
        bar('小圆', 39, 60, '39 px');
        bar('大圆', 51, 60, '51 px');
        bar('下限', op.minRadius, 60, op.minRadius + ' px');
        text = `只搜索 ${op.minRadius} 至 ${op.maxRadius} px 的半径。对候选圆进行边缘覆盖率筛选后，留下 ${a}。`;
        break;
      case 'resize':
        bar('左邻', 20);
        bar('右邻', 90);
        bar('输出', a);
        text = ['中心映射到 x = 1.5。等距时最近邻取右边一格，直接复制 90。', '落点到两侧等距。20 × 0.5 + 90 × 0.5 = 55。', '外侧的 0 和 210 也参与计算，权重可以为负，所以输出低于 55。'][v];
        break;
      case 'affine':
        bar('原始 X', 240, 320, 240);
        bar('变换 X', coords[1][0], 320, a);
        text = v ? '旋转后相对中心向下约 45.25 px。水平错切再向右移动约 27.15 px。' : '先错切时相对中心的纵向位移为 0，水平位移也为 0。接着旋转得到当前坐标。';
        break;
      case 'rectify':
        bar('真实 X', 110, t.max, '110‰');
        bar('取样 X', v, t.max, v + '‰');
        text = `原图宽 540 px，取样位置与纸角水平相差 ${Number((Math.abs(v - 110) * .54).toFixed(2))} px。投影后角点误差为 ${a}。`;
        break;
      case 'projection':
        {
          const x = Number.parseFloat(a),
            y = Number.parseFloat(b);
          bar('距离 7', x, out.width, a);
          bar('距离 10', y, out.width, b);
          text = `相机拉远后，正面底边投影的水平宽度约为原来的 ${Math.round(y / x * 100)}%。${v ? '正交投影的缩放由视野高度决定。' : '透视除法让远处的几何体更小。'}`;
          break;
        }
      case 'uv':
        rgbBars();
        text = ['着色视图混合了材质和光照，不能直接读出 UV。', '法线视图用颜色表示朝向，正面法线沿 Z 轴。', '中心纹理坐标约为 (0.5, 0.5)，红绿通道各约为 255 的一半。', '深度视图把距离变成灰度，平行于屏幕的正面亮度一致。'][v];
        break;
      case 'light':
        bar('漫反射', a, 1, a);
        bar('红通道', b, 255, b);
        text = `光线与中心法线夹角约 ${Math.abs(v)}°，余弦约为 ${a}。环境光保持不变，红通道读数为 ${b}。`;
        break;
    }
    return {
      rows,
      text
    };
  }
  function params({
    t,
    v,
    op
  }) {
    const kv = [[t.parameter, courses.label(t, v)]];
    const variable = {
      gray: 'amount',
      threshold: 'threshold',
      blend: 'opacity',
      edge: 'threshold',
      frequency: 'cutoff',
      connect: 'connect',
      holes: 'scope',
      circle: 'minRadius',
      resize: 'method',
      affine: 'order',
      rectify: 'x0'
    };
    if (t.tool === '3d') {
      kv.push(['模型', space3D.shapes[op.shape]], ['距离', t.id === 'projection' ? '7 → 10' : op.distance]);
      if (t.id !== 'uv') kv.push(['视图', render3D.passes[op.pass]]);
      if (t.id !== 'projection') kv.push(['投影', op.projection === 'ortho' ? '正交' : '透视']);
      if (t.id !== 'light') kv.push(['光源方位角', op.lightYaw + '°']);
      kv.push(['光源仰角', op.lightPitch + '°'], ['光源强度', op.power], ['环境光', op.ambient], ['相机仰角', op.pitch + '°'], ['模型 Y 轴旋转', op.ry + '°']);
    } else if (t.id === 'kernel') {
      kv.push(['卷积核', op.weights.join(' ')], ['除数', op.divisor]);
    } else for (const field of tools[t.tool].fields) {
      const key = field.key,
        x = op[key];
      if (key === variable[t.id] || !visible(key, op) || key === 'edit' || key === 'lock' || key === 'layer') continue;
      const name = field.label;
      const value = field.opts?.[x] ?? (typeof x === 'boolean' ? x ? '开启' : '关闭' : x);
      kv.push([name, value]);
    }
    if (t.tool === 'blend') kv.push(['叠加图', '内置冷暖渐变']);
    return kv;
  }
  return {
    names,
    fixture,
    run,
    captions,
    params,
    reasoning
  };
})();
