"use strict";

// The workbook has its own state and lifetime. Unfinished edits in the
// workbench are deliberately outside the persistence boundary.
const openCourse = (() => {
  const key = 'pixellab.academy.v1' + (window.name === 'pixellab-tests' ? '.test' : '');
  const c = courses,
    lab = courseLab;
  const num = t => String(t.index + 1).padStart(2, '0');
  const heading = t => c.tracks[t.group][0] + ' · ' + t.tag;
  const size = image => image.width + ' × ' + image.height;
  const button = (id, label, symbol, style = 'btn') => `<button class="${style}" id="${id}">${symbol ? icon(symbol) : ''}${label}</button>`;
  const pressed = (id, on) => $(id).setAttribute('aria-pressed', on);
  const draw = (el, src) => {
    el.width = src.width;
    el.height = src.height;
    el.getContext('2d').drawImage(src, 0, 0);
  };
  let state,
    dialogBox,
    current,
    serial = 0,
    storing = true;
  let group, records, search, listTop;
  function storeProgress(reset = false) {
    try {
      // Merge unrelated lessons from other tabs; never serialize the canvas.
      if (storing && !reset && current) {
        const disk = c.restore(localStorage.getItem(key));
        disk.items[current.id] = state.items[current.id];
        state.items = disk.items;
      }
      localStorage.setItem(key, JSON.stringify(state));
      storing = true;
    } catch {
      storing = false;
    }
    storageMessage();
  }
  function storageMessage() {
    const s = $('uStorage');
    if (!s) return;
    s.textContent = storing ? '进度和笔记自动保存在本机' : '本机存储不可用，关闭页面前请导出报告';
    s.classList.toggle('uWarn', !storing);
  }
  function close() {
    serial++;
    dialogBox.close();
    dialogBox.remove();
    dialogBox = null;
    current = null;
  }
  function open(id) {
    if (loading || updating || document.querySelector('dialog[open]')) return;
    stopPlay();
    if (storing) {
      try {
        state = c.restore(localStorage.getItem(key));
      } catch {
        storing = false;
      }
    }
    state ??= c.fresh();
    group = null;
    records = false;
    search = '';
    listTop = 0;
    dialogBox = document.createElement('dialog');
    dialogBox.className = 'academy';
    dialogBox.setAttribute('aria-labelledby', 'uTitle');
    dialogBox.oncancel = e => {
      e.preventDefault();
      close();
    };
    document.body.append(dialogBox);
    const t = c.find(id);
    if (t) lessonView(t);else home();
    dialogBox.showModal();
  }
  function shell(title, actions, content, back) {
    dialogBox.innerHTML = `<div class="uBar">${back ? button('uHome', '课程目录', 'sidebar', 'uBack') : '<span class="uLogo">' + icon('book') + '</span>'}
      <h2 tabindex="-1" id="uTitle">${title}</h2><div class="grow"></div>${actions}
      <button id="uClose" aria-label="关闭学习中心" class="icon">${icon('x')}</button></div>
      <div id="uBody">${content}</div>`;
    $('uClose').onclick = close;
    if (back) $('uHome').onclick = home;
    storageMessage();
    if (dialogBox.open) $('uTitle').focus({
      preventScroll: true
    });
  }
  function home() {
    current = null;
    const token = ++serial;
    const {
        completed,
        total,
        percent
      } = c.progress(state),
      last = c.find(state.last);
    const suggest = last && !state.items[last.id]?.done ? last : c.next(state, last) || last || c.entries[0];
    const started = state.items[suggest.id],
      complete = completed === total;
    shell('学习中心', `<div class="uTabs">${button('uAll', '全部课程', null, '')}${button('uMine', '我的记录', null, '')}</div>`, `<div class="uInner">
        <div id="uHero">
          <div class="uIntro"><div class="uEyebrow">${complete ? '全部完成' : started ? '上次学到' : completed ? '下一节实验' : '从这里开始'}　/　${num(suggest)}　${heading(suggest)}</div>
            <strong>${suggest.title}</strong>
            <div class="uRow">${button('uResume', complete ? '回顾实验' : started ? '继续实验' : '开始实验', 'chev', 'btn')}
              <div id="uProgress"><span>已完成 <b>${completed} / ${total}</b></span><div><i style="width:${percent}%"></i></div></div>
            </div>
          </div>
          <div class="uArt" aria-hidden="true"><div><canvas id="uCoverA"></canvas><canvas id="uCoverB"></canvas><i></i></div></div>
        </div>
        <div class="uSelectors"><div id="uFilters">
          ${['全部主题', ...c.tracks.map(a => a[0])].map((name, i) => button('uGroup' + i, name, null, '')).join('')}
          </div><input id="uSearch" type="search" placeholder="搜索课程或知识点" aria-label="搜索课程或知识点" maxlength="60"></div>
        <div id="uCards"></div>
        <div class="uFoot"><span id="uStorage"></span><button id="uClear">清空学习记录</button></div>
        <div id="uConfirm" hidden>将删除全部课程的进度和笔记，此操作无法撤销。${button('uKeep', '取消')}${button('uDelete', '确认清空')}</div>
      </div>`);
    const heroValue = started?.saved ?? (started && started.value !== suggest.start ? started.value : {
      threshold: 176,
      frequency: 20,
      circle: 2,
      rectify: 110,
      uv: 2,
      light: 0
    }[suggest.id] ?? suggest.max);
    lab.run(suggest, heroValue, lab.fixture(suggest)).then(r => {
      if (token !== serial) return;
      draw($('uCoverA'), r.input);
      draw($('uCoverB'), r.out);
    }).catch(() => {
      if (token === serial) $('uHero').classList.add('noArt');
    });
    function start(t) {
      listTop = $('uBody').scrollTop;
      lessonView(t);
    }
    $('uResume').onclick = () => start(suggest);
    $('uSearch').value = search;
    $('uSearch').oninput = e => {
      search = e.target.value;
      cards();
    };
    $('uAll').onclick = () => filter(false);
    $('uMine').onclick = () => filter(true);
    function filter(mine) {
      records = mine;
      group = null;
      search = $('uSearch').value = '';
      cards();
      $('uBody').scrollTop = 0;
    }
    for (let i = 0; i <= c.tracks.length; i++) $('uGroup' + i).onclick = () => {
      group = i ? i - 1 : null;
      cards();
    };
    $('uClear').onclick = () => {
      $('uConfirm').hidden = false;
      $('uKeep').focus();
    };
    $('uKeep').onclick = () => {
      $('uConfirm').hidden = true;
      $('uClear').focus();
    };
    $('uDelete').onclick = () => {
      state = c.fresh();
      storeProgress(true);
      group = null;
      records = false;
      search = '';
      listTop = 0;
      home();
    };
    function cards() {
      pressed('uMine', records);
      pressed('uAll', !records);
      for (let i = 0; i <= c.tracks.length; i++) pressed('uGroup' + i, i === (group ?? -1) + 1);
      const query = search.trim().toLowerCase();
      const visible = c.entries.filter(t => (group === null || t.group === group) && (!records || state.items[t.id]) && [t.title, heading(t), t.parameter, t.goal, t.tool, state.items[t.id]?.note].join(' ').toLowerCase().includes(query));
      $('uCards').innerHTML = c.tracks.map(([name, symbol, subtitle], i) => {
        const lessons = visible.filter(t => t.group === i);
        if (!lessons.length) return '';
        return `<div class="uTrack uG${i}"><div class="uRow"><h3>${icon(symbol)}${name}</h3><span>${subtitle}</span><b>${c.progress(state, i).completed} / 3</b></div>
          <div class="uGrid">${lessons.map(t => {
          const r = state.items[t.id];
          return `<button id="uOpen-${t.id}" class="uCard"><span class="uRow"><b>${num(t)}　${t.tag}</b>
              <small class="${r?.done ? 'uGood' : r ? 'uActive' : ''}">${r?.done ? icon('check') + '已完成' : r ? '进行中' : '未开始'}</small></span>
              <strong>${t.title}${icon('chev')}</strong>
              ${records ? '<span class="uRecord">' + esc(r.note || t.parameter + ' · ' + c.label(t, r.value)) + '</span>' : ''}</button>`;
        }).join('')}</div></div>`;
      }).join('') || `<div class="uEmpty">${records && !Object.keys(state.items).length ? '还没有实验记录。开始一节课，进度就会出现在这里。' : '没有匹配的实验。试试其他知识点或主题。'}</div>`;
      for (const t of visible) $('uOpen-' + t.id).onclick = () => start(t);
      $('uClear').hidden = !Object.keys(state.items).length;
    }
    cards();
    $('uBody').scrollTop = listTop;
  }
  function lessonView(t) {
    current = t;
    state.last = t.id;
    const r = state.items[t.id] ??= c.start(t);
    const source = lab.fixture(t),
      labels = lab.captions(t);
    const controls = t.options ? `<div class="uOptions">${t.options.map((name, i) => button('uOpt' + i, name, null, '')).join('')}</div>` : `<div class="uRange"><button id="uMinus" aria-label="减小${t.parameter}">${icon('minus')}</button>
      <input id="uInput" aria-label="${t.parameter}" type="range" min="${t.min}" max="${t.max}" step="${t.step}">
      <button id="uPlus" aria-label="增大${t.parameter}">${icon('plus')}</button></div>`;
    shell(num(t) + '　' + t.title, button('uReport', '实验报告', 'download'), `<div class="uLesson uG${t.group}">
        <div class="uVisual"><div class="uPanel">
          <div class="uRow uLabel"><b>${courseLab.names[t.source]}</b>
            <div class="uTabs">${['并排', '输入', '结果'].map((s, i) => button('uMode' + i, s, null, '')).join('')}</div>
          </div>
          <div id="uStage" aria-busy="true">${labels.map((name, i) => `<figure id="uFigure${i}"><div class="uImage">
            <canvas id="uCanvas${i}" aria-label="${name}"></canvas><i hidden></i></div><figcaption>${name} <span id="uSize${i}"></span></figcaption></figure>`).join('')}</div>
          <div class="uProbe"><button id="uMark" aria-pressed="true" hidden>测量点</button><span id="uRead" aria-live="polite">正在生成实验图…</span></div>
          <div class="uRow uParam"><b>${t.parameter}</b><output id="uValue"></output><span class="grow"></span>
          ${button('uRestore', '恢复达标值', null, '')}${button('uReset', '初始值', 'reset', '')}</div>
          ${controls}
          <div id="uMetrics"></div></div>
          <details id="uTheory"><summary>公式与原理</summary><code>${esc(t.formula)}</code><p>${esc(t.reason)}</p></details>
          <div class="uRow uTransfer">${button('uTransfer', t.tool === '3d' ? '在三维实验室继续' : '在工作台继续', t.tool === '3d' ? 'emboss' : 'layout')}<span>${t.tool === '3d' ? '单独打开课程场景' : '新建练习图，保留当前参数'}</span></div>
        </div>
        <div class="uRail"><div class="uTask">
          <div class="uTopic">${icon(c.tracks[t.group][1])}${heading(t)}</div>
          <h3>实验目标</h3><p>${t.goal}</p>
          <details id="uHint"><summary>查看提示</summary><p>${t.hint}</p></details>
          <div id="uTrace"></div>
          <div id="uGuide" role="status"></div>
          ${button('uCheck', '验证结果', 'check', 'btn blue')}
          <div id="uQuiz" hidden><h3 tabindex="-1" id="uAsk">理解自测</h3><p>${t.question}</p>
            ${t.answers.map((s, i) => button('uAns' + i, `<b>${String.fromCharCode(65 + i)}</b>${esc(s)}`, null, 'uAnswer')).join('')}
            <div id="uFeedback" role="status"></div>
            ${button('uNext', '下一节实验', 'chev', 'btn blue')}
          </div>
        </div>
        <div class="uNotes">
          <div class="uRow"><label for="uNote">实验笔记</label><small id="uCount"></small></div>
          <textarea id="uNote" rows="3" maxlength="800" placeholder="记录观察到的变化，试着用自己的话解释原因…"></textarea>
          <span id="uStorage"></span>
        </div>
        <div class="uRelated"><h3>关联知识</h3>${t.related.map(id => button('uRelated-' + id, c.find(id).tag, 'chev', '')).join('')}</div>
        </div>
      </div>`, true);
    storeProgress();
    const note = $('uNote');
    note.value = r.note;
    const count = () => $('uCount').textContent = note.value.length + ' / 800';
    count();
    note.oninput = () => {
      r.note = note.value.slice(0, 800);
      count();
      storeProgress();
    };
    t.related.forEach(id => $('uRelated-' + id).onclick = () => lessonView(c.find(id)));
    let result,
      attempted = false,
      transfer = false;
    function showMode(m) {
      for (let i = 0; i < 3; i++) pressed('uMode' + i, i === m);
      $('uFigure0').hidden = m === 2;
      $('uFigure1').hidden = m === 1;
      $('uStage').classList.toggle('uSingle', m !== 0);
    }
    for (let i = 0; i < 3; i++) $('uMode' + i).onclick = () => showMode(i);
    showMode(0);
    $('uMark').onclick = () => {
      const hidden = $('uStage').classList.toggle('uHideDots');
      pressed('uMark', !hidden);
    };
    function adjust(value) {
      if (r.value === value || !c.valid(t, value)) return;
      c.edit(t, r, value);
      attempted = false;
      storeProgress();
      refresh();
    }
    $('uReset').onclick = () => adjust(t.start);
    $('uRestore').onclick = () => adjust(r.saved);
    if (t.options) t.options.forEach((_, i) => $('uOpt' + i).onclick = () => adjust(i));else {
      $('uInput').oninput = e => adjust(Number(e.target.value));
      $('uMinus').onclick = () => adjust(r.value - t.step);
      $('uPlus').onclick = () => adjust(r.value + t.step);
    }
    const focusStep = id => {
      const el = $(id);
      el.focus({
        preventScroll: true
      });
      el.scrollIntoView({
        block: 'nearest'
      });
    };
    $('uCheck').onclick = () => {
      if (!result) return;
      attempted = true;
      const ok = c.verify(t, r, result.v, result.observation);
      storeProgress();
      response();
      if (ok) {
        focusStep('uAns0');
        $('uQuiz').scrollIntoView({
          block: 'nearest'
        });
      } else $('uCheck').scrollIntoView({
        block: 'nearest'
      });
    };
    t.answers.forEach((_, i) => $('uAns' + i).onclick = () => {
      if (!result || !r.verified || r.answer === t.correct) return;
      const ok = c.answer(t, r, i);
      storeProgress();
      response();
      if (ok) focusStep('uNext');else $('uFeedback').scrollIntoView({
        block: 'nearest'
      });
    });
    $('uReport').onclick = () => {
      if (result) report(result, r);
    };
    $('uTransfer').onclick = async () => {
      if (!result || transfer) return;
      const snapshot = result,
        token = serial;
      if (t.tool === '3d') {
        close();
        openSceneLab(snapshot.op);
        return;
      }
      transfer = true;
      $('uTransfer').disabled = true;
      try {
        const d = await newDoc(await encode(snapshot.input), '课程-' + t.title + '.png');
        if (token !== serial) {
          URL.revokeObjectURL(d.thumb);
          return;
        }
        d.op = snapshot.op;
        d.dirty = true;
        const probe = snapshot.coords[1]?.map((v, i) => clamp(v / [snapshot.out.width, snapshot.out.height][i], 0, .999999));
        docs.push(d);
        close();
        mode = 'result';
        choose(d, probe);
        if (!learning) setLearn(true);
        if (mobile()) $('middle').scrollIntoView({
          block: 'start'
        });
        toast('练习图已新建，可以继续取样和调整参数。');
      } catch (e) {
        if (token === serial) $('uRead').textContent = '未能打开练习图，' + e.message;
      } finally {
        transfer = false;
        if (current === t && result && $('uTransfer')) $('uTransfer').disabled = false;
      }
    };
    function response() {
      const verified = r.verified && result?.observation.pass,
        solved = verified && r.answer === t.correct;
      $('uCheck').hidden = !!verified;
      $('uCheck').disabled = !result;
      $('uGuide').className = verified ? 'uGood' : attempted ? 'uWarn' : '';
      $('uGuide').textContent = verified ? '✓ 测量通过' : attempted && result ? result.observation.guide : '';
      $('uQuiz').hidden = !verified;
      $('uRestore').hidden = !r.done || r.value === r.saved;
      if (!verified) return;
      t.answers.forEach((_, i) => {
        const btn = $('uAns' + i);
        btn.disabled = solved;
        pressed(btn.id, r.answer === i);
        btn.classList.toggle('uWrong', !solved && r.answer === i);
      });
      $('uFeedback').className = solved ? 'uGood' : 'uWarn';
      $('uFeedback').textContent = r.answer == null ? '' : (solved ? '本节已完成。' : '再想想。') + t.explain;
      const next = c.next(state, t);
      $('uNext').hidden = !solved;
      $('uNext').innerHTML = (next ? '下一节 · ' + next.tag : '全部完成 · 回顾课程') + icon('chev');
      $('uNext').onclick = () => next ? lessonView(next) : home();
    }
    function refresh() {
      const token = ++serial,
        v = r.value;
      result = null;
      $('uStage').setAttribute('aria-busy', 'true');
      $('uTrace').setAttribute('aria-busy', 'true');
      $('uReport').disabled = $('uTransfer').disabled = true;
      $('uValue').textContent = c.label(t, v);
      if (t.options) t.options.forEach((_, i) => pressed('uOpt' + i, i === v));else {
        $('uInput').value = v;
        $('uInput').setAttribute('aria-valuetext', c.label(t, v));
        $('uPlus').disabled = v === t.max;
        $('uMinus').disabled = v === t.min;
      }
      response();
      requestAnimationFrame(async () => {
        if (token !== serial) return;
        try {
          const output = await lab.run(t, v, source);
          if (token !== serial) return;
          result = output;
          if (r.verified && !output.observation.pass) {
            c.edit(t, r, v);
            storeProgress();
          }
          const {
            input,
            out,
            observation,
            coords
          } = output;
          $('uMark').hidden = !coords.length;
          $('uRead').textContent = '点击图像读取坐标和 RGB';
          [input, out].forEach((src, i) => {
            const el = $('uCanvas' + i),
              dot = el.nextElementSibling;
            draw(el, src);
            $('uSize' + i).textContent = size(src);
            el.style.imageRendering = src.width < 32 ? 'pixelated' : 'auto';
            el.parentElement.style.setProperty('--ratio', src.width / src.height);
            const p = coords[i];
            dot.hidden = !p || p[0] < 0 || p[1] < 0 || p[0] > src.width || p[1] > src.height;
            if (!dot.hidden) {
              dot.style.left = p[0] / src.width * 100 + '%';
              dot.style.top = p[1] / src.height * 100 + '%';
            }
            el.onclick = e => {
              const bounds = el.getBoundingClientRect();
              const x = Math.min(src.width - 1, Math.max(0, Math.floor((e.clientX - bounds.left) * src.width / bounds.width)));
              const y = Math.min(src.height - 1, Math.max(0, Math.floor((e.clientY - bounds.top) * src.height / bounds.height)));
              const rgb = el.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3);
              $('uRead').textContent = labels[i] + ' (' + x + ', ' + y + ')　RGB ' + rgb.join(' / ');
            };
          });
          const trace = lab.reasoning(output);
          $('uTrace').innerHTML = `<strong>跟着算</strong>` + trace.rows.map(({
            name,
            label,
            tone,
            percent
          }) => `<div class="uBarRow"><span>${esc(name)}</span><div><i class="uTone${tone}" style="width:${percent}%"></i></div><b>${esc(label)}</b></div>`).join('') + `<p>${esc(trace.text)}</p>`;
          $('uMetrics').innerHTML = observation.metrics.map(([k, val]) => `<div><span>${k}</span><b>${esc(val)}</b></div>`).join('');
          $('uReport').disabled = false;
          $('uTransfer').disabled = transfer;
          response();
        } catch (e) {
          if (token !== serial) return;
          result = null;
          $('uTrace').textContent = $('uMetrics').textContent = '';
          $('uRead').textContent = '实验未完成，' + e.message;
        } finally {
          if (token === serial) {
            $('uStage').setAttribute('aria-busy', 'false');
            $('uTrace').setAttribute('aria-busy', 'false');
          }
        }
      });
    }
    refresh();
  }
  // Preview and download share the same immutable, script-free snapshot.
  function report(result, r) {
    const {
        t,
        observation,
        input,
        out
      } = result,
      labels = lab.captions(t);
    const passed = r.verified && observation.pass && r.value === result.v;
    const completed = passed && r.answer === t.correct;
    const status = completed ? '实验已完成' : passed ? '测量通过 · 自测未完成' : '实验草稿 · 尚未验证通过';
    const table = list => `<dl>${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
    const pictures = [input, out].map((src, i) => {
      const copy = document.createElement('canvas');
      draw(copy, src);
      return `<figure><img class="${src.width < 32 ? 'uSmall' : ''}" src="${copy.toDataURL()}" alt="${labels[i]}"><figcaption>${labels[i]} · ${size(src)}</figcaption></figure>`;
    }).join('');
    const date = new Date().toLocaleString('zh-CN', {
      hour12: false
    });
    const article = `<article class="uPaper">
      <small>PixelLab 2.0.0　/　${heading(t)}　/　${date}</small>
      <h1>${num(t)}　${t.title}</h1><b>${status}</b><p>${esc(t.goal)}</p>
      <div class="uPictures">${pictures}</div>
      <h3>测量结果</h3>${table(observation.metrics)}
      <p>${esc(completed ? '已达到目标并通过自测。' : passed ? '已达到目标，待完成自测。' : observation.pass ? '已达到数值目标，请回到课程验证。' : observation.guide)}</p>
      <h3>实验参数 · ${lab.names[t.source]}</h3>${table(lab.params(result))}
      <h3>本次演算</h3><p>${esc(lab.reasoning(result).text)}</p>
      <h3>公式与原理</h3><code>${esc(t.formula)}</code><p>${esc(t.reason)}</p>
      <h3>理解自测</h3><p>${esc(t.question)}</p>
      <p>${passed && r.answer != null ? (completed ? '回答正确 · ' : '还需重试 · ') + esc(t.answers[r.answer]) + '<br>' + esc(t.explain) : '尚未作答'}</p>
      <h3>实验笔记</h3><p class="uText">${esc(r.note || '尚无笔记')}</p>
      <small>关联知识　${t.related.map(id => c.find(id).tag).join('　·　')}</small>
    </article>`;
    const css = `.uPaper{color:#162945;background:white;max-width:780px;padding:24px;margin:auto;overflow-wrap:anywhere;font:15px/1.6 system-ui,sans-serif}
      .uPaper h1{font-size:24px;margin:12px 0}.uPaper h3{font-size:16px;border-top:1px solid #dfe5ef;padding-top:12px;margin:16px 0 6px}
      .uPaper b{color:#1d59b5}.uPaper p{font-size:14px;color:#36465f;margin:8px 0}
      .uPaper .uText{white-space:pre-wrap}.uPaper small,.uPaper figcaption,.uPaper dt{color:#566787}
      .uPaper .uPictures,.uPaper dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}
      .uPaper figure{margin:0;text-align:center;font-size:13px}.uPaper img{width:100%;max-height:235px;object-fit:contain;display:block;margin-bottom:5px}
      .uPaper .uSmall{image-rendering:pixelated}.uPaper dl div{border-left:3px solid #dbe7fb;padding:0 8px;font-size:14px}.uPaper dd{margin:0;font-weight:600}
      @media(max-width:600px){.uPaper{padding:12px}.uPaper h1{font-size:20px}}
      @media print{.uPaper{padding:0}.uPaper h3{break-after:avoid}.uPaper dl,.uPaper figure,.uPaper p{break-inside:avoid}}`;
    const preview = document.createElement('dialog');
    preview.className = 'uPrint';
    preview.setAttribute('aria-label', '实验报告预览');
    preview.innerHTML = `<style>${css}</style><div class="uBar"><h2>实验报告</h2><span class="grow"></span>
      ${button('uDownload', '下载 HTML', 'download', 'btn blue')}<button id="uReturn" class="icon" aria-label="关闭报告">${icon('x')}</button></div>${article}`;
    document.body.append(preview);
    $('uReturn').onclick = () => {
      preview.close();
      preview.remove();
    };
    preview.onclose = () => preview.remove();
    $('uDownload').onclick = () => {
      const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
        <title>PixelLab · ${esc(t.title)}</title><style>${css}</style></head><body>${article}</body></html>`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([html], {
        type: 'text/html;charset=utf-8'
      }));
      a.download = 'PixelLab-' + num(t) + '-' + t.title + '.html';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    };
    preview.showModal();
  }
  $('academyOpen').onclick = () => open();
  $('courseLink').onclick = () => open($('courseLink').dataset.course);
  return open;
})();
