"use strict";

let play = null,
  track = 0,
  axis = 0,
  fixture = false,
  fixtureT = 30,
  fixtureKey = "step",
  fixtureInv = false;
function stopPlay(reset = false) {
  pauseKernel(reset);
  clearInterval(play);
  play = null;
  if (reset) {
    track = 0;
    axis = 0;
    fixture = false;
    fixtureT = 30;
    fixtureKey = 'step';
    fixtureInv = false;
  }
  if ($('playLab')) $('playLab').textContent = '播放';
}

function lab() {
  const root = $('lesson');
  root.innerHTML = '<h3>' + icon('cap') + 'Sobel 逐格演算</h3><div class="tabs"><button id="real">画面取样</button><button id="fixed">标准样例</button></div><div id="labCase"></div><div id="stageLabel"></div><div class="gLabels"><span>输入灰度</span><span id="weightName">横向权重</span></div><div class="grids" id="matrices"></div><div class="formula" id="formula" role="status" aria-live="polite"></div><div id="axes"><button id="gx">横向 Gx</button><button id="gy">纵向 Gy</button><b id="steps"></b></div><div id="player"><button id="prevLab">上一步</button><button id="playLab">播放</button><button id="nextLab">下一步</button><button id="replayLab">重播</button></div><div id="finalCalc"></div><details><summary>为什么边缘更亮？</summary><p>左右或上下相近时，正负权重互相抵消。点一下天空，再点屋顶轮廓，对照两个梯度。图像边界用最近的像素补齐。</p></details>';
  function setup() {
    $('point').hidden = $('hint').hidden = fixture || hold || mode === 'original';
    $('real').setAttribute('aria-pressed', !fixture);
    $('fixed').setAttribute('aria-pressed', fixture);
    $('real').classList.toggle('on', !fixture);
    $('fixed').classList.toggle('on', fixture);
    $('labCase').innerHTML = fixture ? '<p>仅演算样例，画布和导出保持原样。</p><div class="row">测试图' + menu('fixtureKey', {
      step: '竖直边缘',
      flat: '平坦区域',
      strong: '强边缘'
    }, fixtureKey, '测试图') + '</div><div class="thresholdBtn"><span>阈值</span>' + [30, 192, 193].map(t => '<button data-t="' + t + '">' + t + '</button>').join('') + '<label><input type="checkbox" id="flipLab" ' + (fixtureInv ? 'checked' : '') + '> 反色</label></div>' : '<p>点选画面更换像素。蓝框标出当前乘积。</p>';
    if (fixture) {
      $('fixtureKey').onchange = e => {
        fixtureKey = e.target.value;
        stopPlay();
        track = axis = 0;
        draw();
      };
      $('flipLab').onchange = e => {
        fixtureInv = e.target.checked;
        stopPlay();
        draw();
      };
      $$('[data-t]').forEach(el => el.onclick = () => {
        fixtureT = +el.dataset.t;
        stopPlay();
        draw();
      });
    }
    draw();
  }
  function draw() {
    const p = result.op,
      r = result.sample,
      grid = fixture ? Array(3).fill({
        step: [10, 10, 50],
        flat: [10, 10, 10],
        strong: [0, 0, 255]
      }[fixtureKey]).flat() : r.src.grid;
    const settings = fixture ? {
      method: 'sobel',
      gain: 120,
      threshold: fixtureT,
      invert: fixtureInv
    } : p;
    const {
      gain,
      threshold,
      invert: inv
    } = settings;
    const {
      x,
      y,
      kx,
      ky,
      magnitude: m,
      response: resp,
      out,
      sums
    } = edgeTrace(grid, settings);
    const k = [kx, ky];
    const i = track - 1;
    const mat = v => '<div class="kernel">' + v.map((x, j) => '<span role="img" aria-label="第' + (1 + Math.floor(j / 3)) + '行第' + (j % 3 + 1) + '列，输入' + grid[j] + '，权重' + k[axis][j] + '，乘积' + grid[j] * k[axis][j] + '" class="' + (i === j ? 'hot' : j < i ? 'past' : '') + '">' + x + '</span>').join('') + '</div>';
    $('stageLabel').textContent = (fixture ? '样例中心点' : '像素 (' + r.dst.x + ', ' + r.dst.y + ')') + '　·　' + (track === 9 ? '本方向已算完' : '第 ' + (track || 1) + ' 格' + (!track ? '待计算' : ''));
    $('weightName').textContent = (axis ? '纵向' : '横向') + '权重';
    $('matrices').innerHTML = mat(grid) + ' × ' + mat(k[axis]);
    $('formula').textContent = track ? grid[i] + ' × (' + k[axis][i] + ') = ' + grid[i] * k[axis][i] + '　累计 ' + sums[axis][track] : '从左上角开始，按行乘加';
    $('gx').setAttribute('aria-pressed', !axis);
    $('gy').setAttribute('aria-pressed', !!axis);
    $('gx').classList.toggle('active', !axis);
    $('gy').classList.toggle('active', !!axis);
    $('steps').textContent = track + ' / 9';
    $('prevLab').disabled = !track && !axis;
    $('nextLab').disabled = axis === 1 && track === 9;
    $('playLab').textContent = play ? '暂停' : '播放';
    $$('[data-t]').forEach(el => el.classList.toggle('active', +el.dataset.t === threshold));
    $('finalCalc').innerHTML = '<div>Gx = ' + x + '　 Gy = ' + y + '</div><div>幅值 ' + dec(m) + ' × ' + gain + '% ≈ ' + dec(resp) + '</div><div>阈值 ' + threshold + ' · ' + (resp < threshold ? '较弱，置零' : '达到阈值，保留') + (inv ? ' · 反色' : '') + '</div><b><i style="background:rgb(' + out + ',' + out + ',' + out + ')"></i> 最终灰度 ' + out + '</b>' + (!fixture && r.dst.alpha < 255 ? '<div>透明度通道 ' + r.dst.alpha + ' / 255 · 画布实际灰度 ' + r.dst.rgb[0] + '。透明像素存储时可能取整。</div>' : '');
  }
  function advance() {
    if (track < 9) track++;else if (axis === 0) {
      axis = 1;
      track = 1;
    }
    if (track === 9 && axis === 1) stopPlay();
    draw();
  }
  function go() {
    if (track === 9 && axis === 1) {
      track = axis = 0;
    }
    play = setInterval(advance, 650);
    draw();
  }
  $('prevLab').onclick = () => {
    stopPlay();
    if (axis && track <= 1) {
      track = 9;
      axis = 0;
    } else if (track > 0) track--;
    draw();
  };
  $('nextLab').onclick = () => {
    stopPlay();
    advance();
  };
  $('playLab').onclick = () => {
    if (play) {
      stopPlay();
      draw();
    } else go();
  };
  $('replayLab').onclick = () => {
    stopPlay();
    axis = track = 0;
    go();
  };
  $('gx').onclick = $('gy').onclick = e => {
    stopPlay();
    axis = +(e.target.id === 'gy');
    track = 0;
    draw();
  };
  $('real').onclick = $('fixed').onclick = e => {
    stopPlay();
    fixture = e.target.id === 'fixed';
    track = axis = 0;
    setup();
  };
  setup();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPlay();
});
