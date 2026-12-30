(function () {
  'use strict';

  const STORAGE_KEY = 'final_exam_quiz_progress_v1';
  const THEME_KEY = 'final_exam_quiz_theme_v1';
  const PREFS_KEY = 'final_exam_quiz_prefs_v1';
  const RELEASE_KEY = 'final_exam_quiz_seen_version_v1';
  const WRONG_CLEAR_STREAK = 2; // 错题需连续答对 2 次自动移出

  // 每次发新版若需弹窗提醒，在数组最前面追加一个新版本对象；静默修复则不改最新版本号
  const APP_RELEASES = [
    {
      version: 'v1.5',
      date: '2026-12-30',
      items: [
        {
          title: 'Python 简答原题更新',
          desc: '项目五 OOP 手写简答已替换为最新课堂原题（Student 类构造方法初始化姓名、性别及私有属性分数），并同步更新 Python 速查模板。',
        },
      ],
    },
    {
      version: 'v1.4',
      date: '2026-12-29',
      items: [
        {
          title: '服务器题库更新',
          desc: '按老师最新划定范围，项目七已替换为《DNS 域名专题》2 道押题大题，并同步更新速查表。',
        },
        {
          title: '错题本优化',
          desc: '错题本卡片右上角新增「移出错题本」按钮（带二次确认）。',
        },
        {
          title: '状态重置',
          desc: '全部题目页的题号导航栏新增「重置状态」，可一键清空当前列表正误颜色重刷（保留错题本与个人备忘）。',
        },
        {
          title: '界面精简',
          desc: '压缩电脑端左侧栏并优化手机单行顶栏与双页签目录，题号导航更易直达。',
        },
      ],
    },
  ];
  const APP_RELEASE = APP_RELEASES[0];

  const DATA = window.EXAM_DATA;
  if (!DATA || !Array.isArray(DATA.questions)) {
    document.getElementById('quizCard').innerHTML =
      '<div class="empty-state"><h3>未检测到题库数据</h3><p>请确认 data/questions_bundle.js 存在且未被拦截。</p></div>';
    return;
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return fallback;
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  let progress = loadJson(STORAGE_KEY, { records: {}, examHistory: [] });
  if (!progress.records) progress.records = {};
  if (!Array.isArray(progress.examHistory)) progress.examHistory = [];

  let prefs = loadJson(PREFS_KEY, { shuffleOpts: false, fastMode: false });

  function saveProgress() {
    saveJson(STORAGE_KEY, progress);
  }

  function savePrefs() {
    saveJson(PREFS_KEY, prefs);
  }

  function getRec(qid) {
    if (!progress.records[qid]) {
      progress.records[qid] = {
        status: null,
        wrongCount: 0,
        wrongStreak: 0,
        inWrongBook: false,
        mastery: null,
        draft: '',
        note: '',
      };
    }
    const r = progress.records[qid];
    if (typeof r.wrongStreak !== 'number') r.wrongStreak = 0;
    if (typeof r.note !== 'string') r.note = '';
    return r;
  }

  // 运行时状态
  const state = {
    subjectId: DATA.subjects[0].id,
    mode: 'all', // all | unanswered | wrong | weak | exam
    chapter: 'ALL',
    typeFilter: 'ALL',
    keyword: '',
    shuffle: false,
    shuffleOpts: !!prefs.shuffleOpts,
    fastMode: !!prefs.fastMode,
    filteredIds: [],
    currentIndex: 0,
    statsTab: 'chapters',
    autoNextTimer: null,

    // 当前会话缓存
    sessionDraftSel: {},   // qid -> Set(origKeys)
    sessionFillVals: {},   // qid -> string[]
    sessionSubmitted: {},  // qid -> boolean
    optionOrderMap: {},    // qid -> array of original option objects in display order

    // 模拟考状态
    exam: {
      active: false,
      finished: false,
      reviewFilter: 'all', // all | wrong
      ids: [],
      answers: {},         // qid -> Set(origKeys) | string[] | string
      results: {},         // qid -> 'correct' | 'wrong' | 'subjective'
      durationTotalSec: 3600,
      secondsLeft: 0,
      timerHandle: null,
    },
  };

  // DOM 引用
  const els = {
    subjectTabs: document.getElementById('subjectTabs'),
    mobileSubjectSelect: document.getElementById('mobileSubjectSelect'),
    searchInput: document.getElementById('searchInput'),
    mobileSearchBtn: document.getElementById('mobileSearchBtn'),
    mobileSearchBar: document.getElementById('mobileSearchBar'),
    mobileSearchInput: document.getElementById('mobileSearchInput'),
    themeToggle: document.getElementById('themeToggle'),
    exportBtn: document.getElementById('exportBtn'),
    importBtn: document.getElementById('importBtn'),
    mobileExportBtn: document.getElementById('mobileExportBtn'),
    mobileImportBtn: document.getElementById('mobileImportBtn'),
    importFile: document.getElementById('importFile'),
    statsModalBtn: document.getElementById('statsModalBtn'),
    statsModal: document.getElementById('statsModal'),
    statsModalTabs: document.getElementById('statsModalTabs'),
    statsModalBody: document.getElementById('statsModalBody'),
    closeStatsModal: document.getElementById('closeStatsModal'),
    cheatsheetBtn: document.getElementById('cheatsheetBtn'),
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    cheatsheetDrawer: document.getElementById('cheatsheetDrawer'),
    drawerTabs: document.getElementById('drawerTabs'),
    drawerSearchInput: document.getElementById('drawerSearchInput'),
    drawerBody: document.getElementById('drawerBody'),
    closeDrawerBtn: document.getElementById('closeDrawerBtn'),
    mobileMenuBtn: document.getElementById('mobileMenuBtn'),
    sidebarPanel: document.getElementById('sidebarPanel'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    closeSidebarBtn: document.getElementById('closeSidebarBtn'),
    sidebarTabs: document.getElementById('sidebarTabs'),
    progressPanel: document.getElementById('progressPanel'),
    progressToggle: document.getElementById('progressToggle'),
    progressToggleLabel: document.getElementById('progressToggleLabel'),
    startExamBtn: document.getElementById('startExamBtn'),
    desktopFilterSlot: document.getElementById('desktopFilterSlot'),
    mobileFilterSlot: document.getElementById('mobileFilterSlot'),
    filterControls: document.getElementById('filterControls'),
    chapterSelect: document.getElementById('chapterSelect'),
    typeSelect: document.getElementById('typeSelect'),
    shuffleToggle: document.getElementById('shuffleToggle'),
    shuffleOptToggle: document.getElementById('shuffleOptToggle'),
    fastModeToggle: document.getElementById('fastModeToggle'),
    qGrid: document.getElementById('qGrid'),
    navSummary: document.getElementById('navSummary'),
    resetStatusBtn: document.getElementById('resetStatusBtn'),
    confirmModal: document.getElementById('confirmModal'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmMsg: document.getElementById('confirmMsg'),
    confirmOkBtn: document.getElementById('confirmOkBtn'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    confirmCloseBtn: document.getElementById('confirmCloseBtn'),
    releaseModal: document.getElementById('releaseModal'),
    releaseVersionTag: document.getElementById('releaseVersionTag'),
    releaseDateText: document.getElementById('releaseDateText'),
    releaseList: document.getElementById('releaseList'),
    releaseHistoryWrap: document.getElementById('releaseHistoryWrap'),
    toggleHistoryReleaseBtn: document.getElementById('toggleHistoryReleaseBtn'),
    releaseHistoryList: document.getElementById('releaseHistoryList'),
    releaseCloseBtn: document.getElementById('releaseCloseBtn'),
    releaseAckBtn: document.getElementById('releaseAckBtn'),
    openReleaseBtn: document.getElementById('openReleaseBtn'),
    quizCard: document.getElementById('quizCard'),
    examBanner: document.getElementById('examBanner'),
    examProgressText: document.getElementById('examProgressText'),
    examTimer: document.getElementById('examTimer'),
    exitExamBtn: document.getElementById('exitExamBtn'),
    finishExamBtn: document.getElementById('finishExamBtn'),
    examReportCard: document.getElementById('examReportCard'),
    resetSubjectBtn: document.getElementById('resetSubjectBtn'),
  };

  const qById = new Map(DATA.questions.map((q) => [q.id, q]));

  function subjectQuestions(subId = state.subjectId) {
    return DATA.questions.filter((q) => q.subject === subId);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // 轻量词法语法高亮（零依赖，支持 JS / Python）
  function highlightCode(code, subject) {
    const escaped = escapeHtml(code);
    const isPy = subject === 'python';
    const kwList = isPy
      ? 'def|class|return|if|elif|else|for|in|while|global|import|from|pass|None|True|False|and|or|not|self'
      : 'function|const|let|var|return|if|else|for|of|in|new|this|super|yield|true|false|null|undefined|class';

    const tokenRe = isPy
      ? /(#[^\n]*)|(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|'(?:\\.|[^'])*?')|\b(def|class|return|if|elif|else|for|in|while|global|import|from|pass|None|True|False|and|or|not|self)\b|\b(print|len|range|sorted|str|int|float|bool|list|dict)\b|\b(\d+(?:\.\d+)?)\b/g
      : /(\/\/[^\n]*)|(`(?:\\.|[^`])*`|'(?:\\.|[^'])*?'|"(?:\\.|[^"])*?")|\b(function|const|let|var|return|if|else|for|of|in|new|this|super|yield|true|false|null|undefined|class)\b|\b(console|log|setTimeout|setInterval|Promise|Map|Set|Symbol|Object|Array)\b|\b(\d+(?:\.\d+)?)\b/g;

    // 针对已 escapeHtml 的文本，用更稳妥的原始正则分段替换
    const rawRe = isPy
      ? /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\n])*"|'(?:\\.|[^'\n])*')|\b(def|class|return|if|elif|else|for|in|while|global|import|from|pass|None|True|False|and|or|not|self)\b|\b(print|len|range|sorted|str|int|float|bool|list|dict)\b|\b(\d+(?:\.\d+)?)\b/g
      : /(\/\/[^\n]*)|(`[\s\S]*?`|"(?:\\.|[^"\n])*"|'(?:\\.|[^'\n])*')|\b(function|const|let|var|return|if|else|for|of|in|new|this|super|yield|true|false|null|undefined|class)\b|\b(console|setTimeout|setInterval|Promise|Map|Set|Symbol|Object|Array)\b|\b(\d+(?:\.\d+)?)\b/g;

    let out = '';
    let last = 0;
    const src = String(code ?? '');
    let m;
    while ((m = rawRe.exec(src)) !== null) {
      if (m.index > last) out += escapeHtml(src.slice(last, m.index));
      if (m[1]) out += `<span class="tok-com">${escapeHtml(m[1])}</span>`;
      else if (m[2]) out += `<span class="tok-str">${escapeHtml(m[2])}</span>`;
      else if (m[3]) out += `<span class="tok-kw">${escapeHtml(m[3])}</span>`;
      else if (m[4]) out += `<span class="tok-fn">${escapeHtml(m[4])}</span>`;
      else if (m[5]) out += `<span class="tok-num">${escapeHtml(m[5])}</span>`;
      last = rawRe.lastIndex;
    }
    if (last < src.length) out += escapeHtml(src.slice(last));
    void escaped; void kwList; void tokenRe;
    return out;
  }

  function normalizeText(s) {
    return String(s ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[，、；：（）()]/g, '');
  }

  function isChoiceType(q) {
    return q.type === 'single' || q.type === 'multi' || q.type === 'judge';
  }

  function shuffleArray(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 获取展示用的选项列表（带 displayKey 与 origKey）
  function getDisplayOptions(q) {
    const orig = q.options || [];
    if (!state.shuffleOpts || q.type === 'judge' || orig.length <= 1) {
      return orig.map((o) => ({ displayKey: o.key, origKey: o.key, text: o.text }));
    }
    if (!state.optionOrderMap[q.id]) {
      state.optionOrderMap[q.id] = shuffleArray(orig);
    }
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    return state.optionOrderMap[q.id].map((o, idx) => ({
      displayKey: letters[idx] || o.key,
      origKey: o.key,
      text: o.text,
    }));
  }

  function formatDisplayAnswer(q) {
    const disp = getDisplayOptions(q);
    const ansSet = new Set(q.answer || []);
    if (q.type === 'judge') {
      return ansSet.has('T') ? '正确' : '错误';
    }
    return disp.filter((d) => ansSet.has(d.origKey)).map((d) => d.displayKey).join('、');
  }

  function checkChoiceCorrect(q, selOrigSet) {
    const a = Array.from(selOrigSet || []).sort().join(',');
    const b = [...(q.answer || [])].sort().join(',');
    return a.length > 0 && a === b;
  }

  function checkFillCorrect(q, vals) {
    const blanks = q.blanks || [];
    if (!blanks.length) return false;
    return blanks.every((ans, i) => {
      const userVal = normalizeText(vals[i] || '');
      if (!userVal) return false;
      const candidates = [ans, ans.replace(/[（(][^）)]+[）)]/g, '')].map(normalizeText);
      return candidates.some((c) => c && (c === userVal || (c.length >= 2 && userVal.includes(c))));
    });
  }

  function clearAutoNext() {
    if (state.autoNextTimer) {
      clearTimeout(state.autoNextTimer);
      state.autoNextTimer = null;
    }
  }

  // =========================================================
  // 主题切换与初始开关同步
  // =========================================================
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-mode', mode);
    els.themeToggle.textContent = mode === 'dark' ? '浅色' : '深色';
    try { localStorage.setItem(THEME_KEY, mode); } catch (_) {}
  }

  const savedTheme = (() => {
    try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (_) { return 'light'; }
  })();
  applyTheme(savedTheme);
  els.shuffleOptToggle.checked = state.shuffleOpts;
  els.fastModeToggle.checked = state.fastMode;

  els.themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-mode');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // =========================================================
  // 科目与筛选器初始化
  // =========================================================
  function switchSubject(subId) {
    if (subId === state.subjectId) return;
    if (state.exam.active && !confirm('切换科目将退出当前模拟考，确认继续？')) {
      if (els.mobileSubjectSelect) els.mobileSubjectSelect.value = state.subjectId;
      return;
    }
    clearAutoNext();
    stopExamTimer();
    state.exam.active = false;
    state.exam.finished = false;
    els.examReportCard.classList.add('hidden');
    state.subjectId = subId;
    state.mode = 'all';
    state.chapter = 'ALL';
    state.typeFilter = 'ALL';
    state.keyword = '';
    if (els.searchInput) els.searchInput.value = '';
    if (els.mobileSearchInput) els.mobileSearchInput.value = '';
    populateFilters();
    rebuildList(true);
  }

  function renderSubjectTabs() {
    els.subjectTabs.innerHTML = '';
    DATA.subjects.forEach((sub) => {
      const btn = document.createElement('button');
      btn.className = 'subject-tab' + (sub.id === state.subjectId ? ' active' : '');
      btn.innerHTML = `<span>${escapeHtml(sub.shortName)}</span><span class="tab-cnt">${sub.count}</span>`;
      btn.addEventListener('click', () => switchSubject(sub.id));
      els.subjectTabs.appendChild(btn);
    });

    if (els.mobileSubjectSelect) {
      els.mobileSubjectSelect.innerHTML = DATA.subjects.map((sub) =>
        `<option value="${sub.id}">${escapeHtml(sub.shortName)} (${sub.count})</option>`
      ).join('');
      els.mobileSubjectSelect.value = state.subjectId;
    }
  }

  function populateFilters() {
    const qs = subjectQuestions();
    const chapters = Array.from(new Set(qs.map((q) => q.chapter)));
    const types = Array.from(new Set(qs.map((q) => q.type)));
    const typeNames = {
      single: '单选题',
      multi: '多选题',
      judge: '判断题',
      fill: '填空题',
      code: '代码 / 模板题',
      subjective: '简答 / 计算 / 大题',
    };

    els.chapterSelect.innerHTML = `<option value="ALL">全部章节 (${qs.length})</option>` +
      chapters.map((c) => {
        const cnt = qs.filter((q) => q.chapter === c).length;
        return `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${cnt})</option>`;
      }).join('');
    els.chapterSelect.value = state.chapter;

    els.typeSelect.innerHTML = `<option value="ALL">全部题型</option>` +
      types.map((t) => {
        const cnt = qs.filter((q) => q.type === t).length;
        return `<option value="${t}">${typeNames[t] || t} (${cnt})</option>`;
      }).join('');
    els.typeSelect.value = state.typeFilter;
  }

  // =========================================================
  // 列表构建与侧栏指标刷新
  // =========================================================
  function updateSidebarMetrics() {
    const qs = subjectQuestions();
    let done = 0, objDone = 0, objOk = 0, wrongCnt = 0, weakCnt = 0, unansweredCnt = 0;

    qs.forEach((q) => {
      const rec = progress.records[q.id];
      if (!rec || !rec.status) {
        unansweredCnt++;
      } else {
        done++;
        if (isChoiceType(q) || q.type === 'fill') {
          objDone++;
          if (rec.status === 'correct') objOk++;
        }
      }
      if (rec && rec.inWrongBook) wrongCnt++;
      if (rec && (rec.mastery === 'hard' || rec.mastery === 'vague')) weakCnt++;
    });

    const pct = qs.length ? Math.round((done / qs.length) * 100) : 0;
    const accStr = objDone ? `${Math.round((objOk / objDone) * 100)}%` : '--';
    document.getElementById('overallRate').textContent = `${pct}%`;
    document.getElementById('progressBar').style.width = `${pct}%`;
    document.getElementById('metricDone').textContent = `${done}/${qs.length}`;
    document.getElementById('metricAcc').textContent = accStr;
    document.getElementById('metricWrong').textContent = String(wrongCnt);
    document.getElementById('metricWeak').textContent = String(weakCnt);

    // 同步紧凑进度磁贴摘要
    const cDone = document.getElementById('compactDone');
    const cAcc = document.getElementById('compactAcc');
    const cWrong = document.getElementById('compactWrong');
    if (cDone) cDone.textContent = `${done}/${qs.length}`;
    if (cAcc) cAcc.textContent = accStr;
    if (cWrong) cWrong.textContent = String(wrongCnt);

    document.getElementById('countAll').textContent = String(qs.length);
    document.getElementById('countUnanswered').textContent = String(unansweredCnt);
    document.getElementById('countWrong').textContent = String(wrongCnt);
    document.getElementById('countWeak').textContent = String(weakCnt);

    document.querySelectorAll('#modeNav .mode-tile').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.mode);
    });
  }

  function rebuildList(resetIdx = false) {
    clearAutoNext();
    if (state.mode === 'exam' && state.exam.active) {
      if (state.exam.finished && state.exam.reviewFilter === 'wrong') {
        state.filteredIds = state.exam.ids.filter((id) => {
          const res = state.exam.results[id];
          const rec = progress.records[id];
          return res === 'wrong' || (res === 'subjective' && (!rec || rec.mastery !== 'good'));
        });
      } else {
        state.filteredIds = [...state.exam.ids];
      }
    } else {
      let list = subjectQuestions();
      if (state.mode === 'unanswered') {
        list = list.filter((q) => !(progress.records[q.id] && progress.records[q.id].status));
      } else if (state.mode === 'wrong') {
        list = list.filter((q) => progress.records[q.id] && progress.records[q.id].inWrongBook);
        // 错题本默认按历史错误次数倒序排（最顽固的排最前）
        list.sort((a, b) => (getRec(b.id).wrongCount || 0) - (getRec(a.id).wrongCount || 0));
      } else if (state.mode === 'weak') {
        list = list.filter((q) => {
          const r = progress.records[q.id];
          return r && (r.mastery === 'hard' || r.mastery === 'vague' || r.inWrongBook);
        });
      }

      if (state.chapter !== 'ALL') {
        list = list.filter((q) => q.chapter === state.chapter);
      }
      if (state.typeFilter !== 'ALL') {
        list = list.filter((q) => q.type === state.typeFilter);
      }
      if (state.keyword.trim()) {
        const kw = state.keyword.trim().toLowerCase();
        list = list.filter((q) =>
          (q.stem || '').toLowerCase().includes(kw) ||
          (q.chapter || '').toLowerCase().includes(kw) ||
          (q.explanation || '').toLowerCase().includes(kw) ||
          (q.code || '').toLowerCase().includes(kw) ||
          (getRec(q.id).note || '').toLowerCase().includes(kw)
        );
      }

      let ids = list.map((q) => q.id);
      if (state.shuffle) ids = shuffleArray(ids);
      state.filteredIds = ids;
    }

    if (resetIdx || state.currentIndex >= state.filteredIds.length) {
      state.currentIndex = 0;
    }
    renderAll();
  }

  // =========================================================
  // 模拟考引擎
  // =========================================================
  function startExam() {
    clearAutoNext();
    const subMeta = DATA.subjects.find((s) => s.id === state.subjectId);
    const preset = (subMeta && subMeta.examPreset) || { single: 20, durationMin: 45 };
    const qs = subjectQuestions();

    const picked = [];
    const buckets = ['single', 'multi', 'judge', 'fill', 'code', 'subjective'];
    buckets.forEach((t) => {
      const need = preset[t] || 0;
      if (!need) return;
      const pool = shuffleArray(qs.filter((q) => q.type === t));
      picked.push(...pool.slice(0, need));
    });

    if (!picked.length) {
      alert('当前科目题库不足，无法组卷。');
      return;
    }

    stopExamTimer();
    state.mode = 'exam';
    state.exam.active = true;
    state.exam.finished = false;
    state.exam.reviewFilter = 'all';
    state.exam.ids = picked.map((q) => q.id);
    state.exam.answers = {};
    state.exam.results = {};
    state.exam.durationTotalSec = (preset.durationMin || 60) * 60;
    state.exam.secondsLeft = state.exam.durationTotalSec;
    state.optionOrderMap = {};
    state.currentIndex = 0;

    els.examReportCard.classList.add('hidden');
    els.examBanner.classList.remove('hidden');

    state.exam.timerHandle = setInterval(() => {
      state.exam.secondsLeft--;
      updateExamBanner();
      if (state.exam.secondsLeft <= 0) {
        finishExam();
      }
    }, 1000);

    rebuildList(true);
  }

  function stopExamTimer() {
    if (state.exam.timerHandle) {
      clearInterval(state.exam.timerHandle);
      state.exam.timerHandle = null;
    }
  }

  function updateExamBanner() {
    if (!state.exam.active) {
      els.examBanner.classList.add('hidden');
      return;
    }
    els.examBanner.classList.remove('hidden');
    const answered = state.exam.ids.filter((id) => {
      const a = state.exam.answers[id];
      if (!a) return false;
      if (a instanceof Set) return a.size > 0;
      if (Array.isArray(a)) return a.some((x) => String(x || '').trim() !== '');
      return String(a).trim() !== '';
    }).length;
    els.examProgressText.textContent = `已答 ${answered} / ${state.exam.ids.length}`;
    const mm = String(Math.floor(Math.max(0, state.exam.secondsLeft) / 60)).padStart(2, '0');
    const ss = String(Math.max(0, state.exam.secondsLeft) % 60).padStart(2, '0');
    els.examTimer.textContent = `${mm}:${ss}`;
    els.finishExamBtn.classList.toggle('hidden', state.exam.finished);
  }

  function renderExamReport(objCorrect, objTotal, subjTotal, acc) {
    els.examReportCard.classList.remove('hidden');
    els.examReportCard.innerHTML = `
      <div class="q-header" style="margin-bottom:12px;">
        <strong>模拟考交卷结果（错题已收录至错题本）</strong>
        <button class="btn btn-sm" id="closeReportBtn">返回日常刷题</button>
      </div>
      <div class="report-grid">
        <div class="report-box">
          <div class="report-val">${state.exam.ids.length}</div>
          <div class="report-lbl">试卷总题数</div>
        </div>
        <div class="report-box">
          <div class="report-val">${objCorrect} / ${objTotal}</div>
          <div class="report-lbl">客观 / 填空答对</div>
        </div>
        <div class="report-box">
          <div class="report-val">${acc}%</div>
          <div class="report-lbl">客观正确率</div>
        </div>
        <div class="report-box">
          <div class="report-val">${subjTotal}</div>
          <div class="report-lbl">主观 / 代码题</div>
        </div>
      </div>
      <div class="report-bar">
        <span class="muted" style="font-size:13px;">点击下方筛选或左侧题号逐题复盘：</span>
        <div class="seg-group">
          <button class="seg-btn ${state.exam.reviewFilter === 'all' ? 'active' : ''}" data-rev-filter="all">全部题目 (${state.exam.ids.length})</button>
          <button class="seg-btn ${state.exam.reviewFilter === 'wrong' ? 'active' : ''}" data-rev-filter="wrong">仅看错题与未掌握</button>
        </div>
      </div>
    `;

    document.getElementById('closeReportBtn').addEventListener('click', () => {
      state.exam.active = false;
      state.exam.finished = false;
      state.mode = 'all';
      els.examReportCard.classList.add('hidden');
      rebuildList(true);
    });

    els.examReportCard.querySelectorAll('[data-rev-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.exam.reviewFilter = btn.dataset.revFilter;
        renderExamReport(objCorrect, objTotal, subjTotal, acc);
        rebuildList(true);
      });
    });
  }

  function finishExam() {
    stopExamTimer();
    state.exam.finished = true;

    let objTotal = 0;
    let objCorrect = 0;
    let subjTotal = 0;

    state.exam.ids.forEach((id) => {
      const q = qById.get(id);
      const rec = getRec(id);
      const ans = state.exam.answers[id];

      if (isChoiceType(q)) {
        objTotal++;
        const ok = checkChoiceCorrect(q, ans instanceof Set ? ans : new Set());
        state.exam.results[id] = ok ? 'correct' : 'wrong';
        if (ok) {
          objCorrect++;
          markCorrectProgress(rec);
        } else {
          markWrongProgress(rec);
        }
      } else if (q.type === 'fill') {
        objTotal++;
        const ok = checkFillCorrect(q, Array.isArray(ans) ? ans : []);
        state.exam.results[id] = ok ? 'correct' : 'wrong';
        if (ok) {
          objCorrect++;
          markCorrectProgress(rec);
        } else {
          markWrongProgress(rec);
        }
      } else {
        subjTotal++;
        state.exam.results[id] = 'subjective';
        if (typeof ans === 'string' && ans.trim()) {
          rec.draft = ans;
          rec.status = 'reviewed';
        }
      }
    });

    const acc = objTotal ? Math.round((objCorrect / objTotal) * 100) : 0;
    const usedSec = Math.max(1, state.exam.durationTotalSec - Math.max(0, state.exam.secondsLeft));
    const subMeta = DATA.subjects.find((s) => s.id === state.subjectId);
    progress.examHistory.unshift({
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      subjectId: state.subjectId,
      subjectName: subMeta ? subMeta.shortName : state.subjectId,
      total: state.exam.ids.length,
      objCorrect,
      objTotal,
      acc,
      usedSec,
    });
    if (progress.examHistory.length > 50) progress.examHistory.length = 50;
    saveProgress();

    renderExamReport(objCorrect, objTotal, subjTotal, acc);
    rebuildList(true);
  }

  // 统一更新对错记录（含连对 2 次移出错题本逻辑）
  function markCorrectProgress(rec) {
    rec.status = 'correct';
    if (rec.inWrongBook) {
      rec.wrongStreak = (rec.wrongStreak || 0) + 1;
      if (rec.wrongStreak >= WRONG_CLEAR_STREAK) {
        rec.inWrongBook = false;
        rec.wrongStreak = 0;
      }
    }
  }

  function markWrongProgress(rec) {
    rec.status = 'wrong';
    rec.wrongCount = (rec.wrongCount || 0) + 1;
    rec.wrongStreak = 0;
    rec.inWrongBook = true;
  }

  // =========================================================
  // 统一二次确认弹窗
  // =========================================================
  let confirmCallback = null;

  function openConfirmDialog({ title, message, okText = '确认', onConfirm }) {
    els.confirmTitle.textContent = title;
    els.confirmMsg.textContent = message;
    els.confirmOkBtn.textContent = okText;
    confirmCallback = onConfirm;
    els.confirmModal.classList.remove('hidden');
  }

  function closeConfirmDialog() {
    els.confirmModal.classList.add('hidden');
    confirmCallback = null;
  }

  els.confirmCancelBtn.addEventListener('click', closeConfirmDialog);
  els.confirmCloseBtn.addEventListener('click', closeConfirmDialog);
  els.confirmModal.addEventListener('click', (e) => {
    if (e.target === els.confirmModal) closeConfirmDialog();
  });
  els.confirmOkBtn.addEventListener('click', () => {
    const fn = confirmCallback;
    closeConfirmDialog();
    if (typeof fn === 'function') fn();
  });

  // =========================================================
  // 版本更新公告弹窗（仅在新版本首次打开时自动弹一次）
  // =========================================================
  let releaseHistoryExpanded = false;

  function renderReleaseHistory() {
    const older = APP_RELEASES.slice(1);
    if (!els.releaseHistoryWrap || !older.length) {
      if (els.releaseHistoryWrap) els.releaseHistoryWrap.classList.add('hidden');
      return;
    }
    els.releaseHistoryWrap.classList.remove('hidden');
    els.toggleHistoryReleaseBtn.textContent = releaseHistoryExpanded
      ? '收起历史更新'
      : `查看历史更新（${older.length} 个旧版本）`;
    els.releaseHistoryList.classList.toggle('hidden', !releaseHistoryExpanded);
    if (releaseHistoryExpanded) {
      els.releaseHistoryList.innerHTML = older.map((rel) => `
        <div>
          <div class="release-hist-group-head">
            <span class="tag tag-plain">${escapeHtml(rel.version)}</span>
            <span class="mono muted" style="font-size:12px;">${escapeHtml(rel.date)}</span>
          </div>
          <ul class="release-hist-items">
            ${rel.items.map((it) => `<li><strong>${escapeHtml(it.title)}</strong>：${escapeHtml(it.desc)}</li>`).join('')}
          </ul>
        </div>
      `).join('');
    }
  }

  function openReleaseModal() {
    if (!els.releaseModal) return;
    releaseHistoryExpanded = false;
    els.releaseVersionTag.textContent = APP_RELEASE.version;
    els.releaseDateText.textContent = APP_RELEASE.date;
    els.releaseList.innerHTML = APP_RELEASE.items.map((it) =>
      `<li><span class="release-item-title">${escapeHtml(it.title)}</span>${escapeHtml(it.desc)}</li>`
    ).join('');
    renderReleaseHistory();
    els.releaseModal.classList.remove('hidden');
  }

  if (els.toggleHistoryReleaseBtn) {
    els.toggleHistoryReleaseBtn.addEventListener('click', () => {
      releaseHistoryExpanded = !releaseHistoryExpanded;
      renderReleaseHistory();
    });
  }

  function closeReleaseModal() {
    if (!els.releaseModal) return;
    els.releaseModal.classList.add('hidden');
    try { localStorage.setItem(RELEASE_KEY, APP_RELEASE.version); } catch (_) {}
  }

  if (els.releaseCloseBtn) els.releaseCloseBtn.addEventListener('click', closeReleaseModal);
  if (els.releaseAckBtn) els.releaseAckBtn.addEventListener('click', closeReleaseModal);
  if (els.releaseModal) {
    els.releaseModal.addEventListener('click', (e) => {
      if (e.target === els.releaseModal) closeReleaseModal();
    });
  }
  if (els.openReleaseBtn) {
    els.openReleaseBtn.textContent = `更新说明 (${APP_RELEASE.version})`;
    els.openReleaseBtn.addEventListener('click', openReleaseModal);
  }

  // 题号导航渲染
  function renderGrid() {
    els.qGrid.innerHTML = '';
    const ids = state.filteredIds;
    els.navSummary.textContent = ids.length ? `${state.currentIndex + 1} / ${ids.length}` : '0 / 0';
    if (els.resetStatusBtn) {
      const showReset = state.mode === 'all' && !state.exam.active && ids.length > 0;
      els.resetStatusBtn.classList.toggle('hidden', !showReset);
    }

    ids.forEach((id, idx) => {
      const btn = document.createElement('button');
      btn.className = 'q-cell';
      btn.textContent = String(idx + 1);

      if (idx === state.currentIndex) {
        btn.classList.add('current');
      } else if (state.exam.active && !state.exam.finished) {
        const a = state.exam.answers[id];
        const has = a instanceof Set ? a.size > 0 : Array.isArray(a) ? a.some(Boolean) : Boolean(a);
        if (has) btn.classList.add('st-answered');
      } else if (state.exam.active && state.exam.finished) {
        const r = state.exam.results[id];
        if (r === 'correct') btn.classList.add('st-ok');
        else if (r === 'wrong') btn.classList.add('st-err');
        else btn.classList.add('st-warn');
      } else {
        const rec = progress.records[id];
        if (rec) {
          if (rec.status === 'correct' || rec.mastery === 'good') btn.classList.add('st-ok');
          else if (rec.status === 'wrong' || rec.mastery === 'hard') btn.classList.add('st-err');
          else if (rec.mastery === 'vague') btn.classList.add('st-warn');
        }
      }

      btn.addEventListener('click', () => {
        clearAutoNext();
        state.currentIndex = idx;
        closeSidebar();
        renderAll();
      });
      els.qGrid.appendChild(btn);
    });
  }

  // =========================================================
  // 做题主卡片渲染
  // =========================================================
  function renderCard() {
    const ids = state.filteredIds;
    if (!ids.length) {
      const hint = state.mode === 'wrong'
        ? '当前科目错题本为空。'
        : state.mode === 'weak'
        ? '当前科目没有标记为“不会”或“模糊”的题目。'
        : state.exam.active && state.exam.reviewFilter === 'wrong'
        ? '本次模拟考客观题全部答对，且主观题均已标记掌握。'
        : '当前筛选条件下没有匹配题目，可切换章节或清空搜索词。';
      els.quizCard.innerHTML = `<div class="empty-state"><h3>暂无题目</h3><p>${hint}</p></div>`;
      return;
    }

    const q = qById.get(ids[state.currentIndex]);
    const rec = getRec(q.id);
    const inActiveExam = state.exam.active && !state.exam.finished;
    const isSubmitted = state.exam.active ? state.exam.finished : !!state.sessionSubmitted[q.id];

    const selSet = state.exam.active
      ? (state.exam.answers[q.id] instanceof Set ? state.exam.answers[q.id] : new Set())
      : (state.sessionDraftSel[q.id] || new Set());

    const fillVals = state.exam.active
      ? (Array.isArray(state.exam.answers[q.id]) ? state.exam.answers[q.id] : [])
      : (state.sessionFillVals[q.id] || []);

    const wrongBadge = rec.inWrongBook
      ? `<span class="tag tag-warn">错 ${rec.wrongCount || 1} 次 · 连对 ${rec.wrongStreak}/${WRONG_CLEAR_STREAK} 移出</span>`
      : '';

    const tagsHtml = [
      `<span class="tag">${escapeHtml(q.typeLabel)}</span>`,
      `<span class="tag tag-plain">${escapeHtml(q.chapter)}</span>`,
      wrongBadge,
      rec.mastery === 'hard' ? `<span class="tag tag-warn">不会</span>` : '',
      rec.mastery === 'vague' ? `<span class="tag tag-warn">模糊</span>` : '',
    ].filter(Boolean).join('');

    const codeHtml = q.code
      ? `<pre class="code-block"><code>${highlightCode(q.code, q.subject)}</code></pre>`
      : '';

    let inputHtml = '';
    if (isChoiceType(q)) {
      const dispOpts = getDisplayOptions(q);
      inputHtml = '<div class="options">' + dispOpts.map((opt) => {
        let cls = 'opt-row';
        const isSel = selSet.has(opt.origKey);
        const isAns = (q.answer || []).includes(opt.origKey);
        if (isSubmitted) {
          if (isAns) cls += ' correct';
          else if (isSel && !isAns) cls += ' wrong';
        } else if (isSel) {
          cls += ' selected';
        }
        return `<div class="${cls}" data-orig-key="${opt.origKey}">
          <span class="opt-key">${escapeHtml(opt.displayKey)}</span>
          <span>${escapeHtml(opt.text)}</span>
        </div>`;
      }).join('') + '</div>';
    } else if (q.type === 'fill') {
      const blanks = q.blanks || [''];
      inputHtml = '<div class="fill-list">' + blanks.map((ans, idx) => {
        const val = fillVals[idx] || '';
        let cls = 'fill-input';
        if (isSubmitted) {
          const ok = checkFillCorrect({ blanks: [ans] }, [val]);
          cls += ok ? ' ok' : ' err';
        }
        return `<div class="fill-item">
          <span class="fill-idx">第 ${idx + 1} 空</span>
          <input class="${cls}" data-fill-idx="${idx}" type="text" value="${escapeHtml(val)}"
            placeholder="输入答案..." ${isSubmitted ? 'readonly' : ''} autocomplete="off" />
        </div>`;
      }).join('') + '</div>';
    } else {
      const draftVal = state.exam.active
        ? (typeof state.exam.answers[q.id] === 'string' ? state.exam.answers[q.id] : '')
        : (rec.draft || '');
      inputHtml = `<textarea class="scratchpad" id="draftArea" placeholder="在此写下推演结果或代码草稿（自动保存，不强制填写）...">${escapeHtml(draftVal)}</textarea>`;
    }

    // 解析区
    let answerHtml = '';
    if (isSubmitted) {
      let headerClass = 'info';
      let headerText = '参考答案与解析';
      let extraBtn = '';

      if (isChoiceType(q)) {
        const ok = checkChoiceCorrect(q, selSet);
        headerClass = ok ? 'ok' : 'err';
        const dispAns = formatDisplayAnswer(q);
        headerText = `${ok ? '回答正确' : '回答有误'} · 正确答案：${dispAns}`;
        if (rec.inWrongBook) {
          extraBtn = `<button class="btn btn-sm" id="removeWrongBtn">直接移出错题本</button>`;
        }
      } else if (q.type === 'fill') {
        const ok = checkFillCorrect(q, fillVals);
        headerClass = ok ? 'ok' : 'err';
        headerText = `${ok ? '核对通过' : '存在差异'} · 标准答案：${q.answerText || (q.blanks || []).join(' / ')}`;
        if (!ok) {
          extraBtn = `<button class="btn btn-sm" id="markFillOkBtn">意思一致，标为答对</button>`;
        }
      } else {
        headerText = q.answerText ? `参考答案：${q.answerText}` : '参考答案与采分点';
      }

      const rubricHtml = Array.isArray(q.rubric) && q.rubric.length
        ? `<ul class="rubric-list">${q.rubric.map((r) =>
            `<li>${escapeHtml(r.text)}${r.score ? `<span class="score-tag">${escapeHtml(r.score)}</span>` : ''}</li>`
          ).join('')}</ul>`
        : '';

      const isCodeExplanation = q.type === 'code' && q.explanation && (q.explanation.includes('class ') || q.explanation.includes('new Promise'));
      const expHtml = q.explanation
        ? (isCodeExplanation
            ? `<pre class="answer-code"><code>${highlightCode(q.explanation, q.subject)}</code></pre>`
            : `<div class="answer-text">${escapeHtml(q.explanation)}</div>`)
        : '';

      const warnHtml = q.warning ? `<div class="warn-box">${escapeHtml(q.warning)}</div>` : '';

      const masteryHtml = (!isChoiceType(q) && q.type !== 'fill') ? `
        <div class="mastery-bar">
          <span class="mastery-label">标记本题掌握度（用于“待强化”优先复测）：</span>
          <div class="mastery-btns">
            <button class="m-btn hard ${rec.mastery === 'hard' ? 'active' : ''}" data-mastery="hard">不会</button>
            <button class="m-btn vague ${rec.mastery === 'vague' ? 'active' : ''}" data-mastery="vague">模糊</button>
            <button class="m-btn good ${rec.mastery === 'good' ? 'active' : ''}" data-mastery="good">已掌握</button>
          </div>
        </div>` : '';

      answerHtml = `
        <div class="answer-panel">
          <div class="answer-status ${headerClass}">
            <span>${escapeHtml(headerText)}</span>
            ${extraBtn}
          </div>
          ${rubricHtml}
          ${expHtml}
          ${warnHtml}
          ${masteryHtml}
        </div>`;
    }

    // 个人备忘（非进行中模拟考显示）
    const noteHtml = !inActiveExam ? `
      <div class="note-box">
        <div class="note-label">
          <span>个人备忘</span>
          <span>自动保存</span>
        </div>
        <textarea class="note-input" id="noteInput" rows="1" placeholder="记一句自己的口诀、易错点或理解备注...">${escapeHtml(rec.note || '')}</textarea>
      </div>` : '';

    let primaryBtnHtml = '';
    if (!inActiveExam) {
      if (isSubmitted) {
        primaryBtnHtml = state.currentIndex < ids.length - 1
          ? `<button class="btn btn-primary" id="primaryActionBtn">下一题</button>`
          : `<button class="btn" id="retryBtn">重做本题</button>`;
      } else {
        const lbl = isChoiceType(q) || q.type === 'fill' ? '提交判分' : '查看答案与采分点';
        primaryBtnHtml = `<button class="btn btn-primary" id="primaryActionBtn">${lbl}</button>`;
      }
    }

    const retryInline = (!inActiveExam && isSubmitted && state.currentIndex < ids.length - 1)
      ? `<button class="btn" id="retryBtn">重做本题</button>`
      : '';

    const cornerRemoveHtml = (state.mode === 'wrong' && !inActiveExam && rec.inWrongBook)
      ? `<button class="corner-remove-btn" id="cornerRemoveWrongBtn">移出错题本</button>`
      : '';

    els.quizCard.innerHTML = `
      <div class="q-header">
        <div class="q-tags">${tagsHtml}</div>
        <div class="q-header-right">
          ${cornerRemoveHtml}
          <span class="mono muted" style="font-size:12.5px;">${state.currentIndex + 1} / ${ids.length}</span>
        </div>
      </div>
      <div class="q-stem">${escapeHtml(q.stem)}</div>
      ${codeHtml}
      ${inputHtml}
      <div class="actions">
        <div class="actions-left">
          <button class="btn" id="prevBtn" ${state.currentIndex === 0 ? 'disabled' : ''}>上一题</button>
          <button class="btn" id="nextBtn" ${state.currentIndex >= ids.length - 1 ? 'disabled' : ''}>下一题</button>
        </div>
        <div class="actions-right">
          ${retryInline}
          ${primaryBtnHtml}
        </div>
      </div>
      ${answerHtml}
      ${noteHtml}
    `;

    bindCardEvents(q, inActiveExam, isSubmitted);
  }

  function bindCardEvents(q, inActiveExam, isSubmitted) {
    if (isChoiceType(q) && !isSubmitted) {
      els.quizCard.querySelectorAll('.opt-row').forEach((row) => {
        row.addEventListener('click', () => {
          const origKey = row.dataset.origKey;
          let targetSet;
          if (inActiveExam) {
            if (!(state.exam.answers[q.id] instanceof Set)) state.exam.answers[q.id] = new Set();
            targetSet = state.exam.answers[q.id];
          } else {
            if (!state.sessionDraftSel[q.id]) state.sessionDraftSel[q.id] = new Set();
            targetSet = state.sessionDraftSel[q.id];
          }

          if (q.type === 'multi') {
            if (targetSet.has(origKey)) targetSet.delete(origKey);
            else targetSet.add(origKey);
            renderAll();
          } else {
            targetSet.clear();
            targetSet.add(origKey);
            // 极速刷题：非模拟考模式下单选/判断点击即判
            if (!inActiveExam && state.fastMode) {
              submitCurrentQuestion(q, true);
            } else {
              renderAll();
            }
          }
        });
      });
    }

    if (q.type === 'fill' && !isSubmitted) {
      els.quizCard.querySelectorAll('.fill-input').forEach((inp) => {
        inp.addEventListener('input', (e) => {
          const idx = Number(e.target.dataset.fillIdx);
          if (inActiveExam) {
            if (!Array.isArray(state.exam.answers[q.id])) state.exam.answers[q.id] = [];
            state.exam.answers[q.id][idx] = e.target.value;
            updateExamBanner();
          } else {
            if (!state.sessionFillVals[q.id]) state.sessionFillVals[q.id] = [];
            state.sessionFillVals[q.id][idx] = e.target.value;
          }
        });
      });
    }

    const draftArea = document.getElementById('draftArea');
    if (draftArea) {
      draftArea.addEventListener('input', (e) => {
        if (inActiveExam) {
          state.exam.answers[q.id] = e.target.value;
          updateExamBanner();
        } else {
          const rec = getRec(q.id);
          rec.draft = e.target.value;
          saveProgress();
        }
      });
    }

    const noteInput = document.getElementById('noteInput');
    if (noteInput) {
      noteInput.addEventListener('input', (e) => {
        const rec = getRec(q.id);
        rec.note = e.target.value;
        saveProgress();
      });
    }

    document.getElementById('prevBtn').addEventListener('click', () => {
      clearAutoNext();
      if (state.currentIndex > 0) { state.currentIndex--; renderAll(); }
    });
    document.getElementById('nextBtn').addEventListener('click', () => {
      clearAutoNext();
      if (state.currentIndex < state.filteredIds.length - 1) { state.currentIndex++; renderAll(); }
    });

    const primaryBtn = document.getElementById('primaryActionBtn');
    if (primaryBtn) {
      primaryBtn.addEventListener('click', () => {
        clearAutoNext();
        if (isSubmitted) {
          if (state.currentIndex < state.filteredIds.length - 1) { state.currentIndex++; renderAll(); }
        } else {
          submitCurrentQuestion(q, false);
        }
      });
    }

    const retryBtn = document.getElementById('retryBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        clearAutoNext();
        state.sessionSubmitted[q.id] = false;
        delete state.sessionDraftSel[q.id];
        delete state.sessionFillVals[q.id];
        delete state.optionOrderMap[q.id];
        const rec = getRec(q.id);
        rec.status = null;
        rec.mastery = null;
        saveProgress();
        renderAll();
      });
    }

    function handleRemoveFromWrongBook() {
      openConfirmDialog({
        title: '移出错题本',
        message: '确定将本题移出错题本吗？移出后本题的正误状态也会恢复为未做。',
        okText: '确认移出',
        onConfirm: () => {
          const rec = getRec(q.id);
          rec.inWrongBook = false;
          rec.wrongStreak = 0;
          rec.status = null;
          state.sessionSubmitted[q.id] = false;
          delete state.sessionDraftSel[q.id];
          delete state.sessionFillVals[q.id];
          saveProgress();
          if (state.mode === 'wrong') rebuildList(false);
          else renderAll();
        },
      });
    }

    const removeWrongBtn = document.getElementById('removeWrongBtn');
    if (removeWrongBtn) removeWrongBtn.addEventListener('click', handleRemoveFromWrongBook);

    const cornerRemoveWrongBtn = document.getElementById('cornerRemoveWrongBtn');
    if (cornerRemoveWrongBtn) cornerRemoveWrongBtn.addEventListener('click', handleRemoveFromWrongBook);

    const markFillOkBtn = document.getElementById('markFillOkBtn');
    if (markFillOkBtn) {
      markFillOkBtn.addEventListener('click', () => {
        const rec = getRec(q.id);
        markCorrectProgress(rec);
        saveProgress();
        renderAll();
      });
    }

    els.quizCard.querySelectorAll('[data-mastery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = getRec(q.id);
        rec.mastery = btn.dataset.mastery;
        rec.status = 'reviewed';
        saveProgress();
        renderAll();
      });
    });
  }

  function submitCurrentQuestion(q, fromFastMode) {
    const rec = getRec(q.id);
    let isCorrect = false;

    if (isChoiceType(q)) {
      const sel = state.sessionDraftSel[q.id] || new Set();
      if (sel.size === 0) {
        alert('请先选择选项后再提交。');
        return;
      }
      isCorrect = checkChoiceCorrect(q, sel);
      if (isCorrect) markCorrectProgress(rec);
      else markWrongProgress(rec);
    } else if (q.type === 'fill') {
      const vals = state.sessionFillVals[q.id] || [];
      isCorrect = checkFillCorrect(q, vals);
      if (isCorrect) markCorrectProgress(rec);
      else markWrongProgress(rec);
    } else {
      if (!rec.status) rec.status = 'reviewed';
    }

    state.sessionSubmitted[q.id] = true;
    saveProgress();
    renderAll();

    // 极速模式下答对后自动切下一题
    if (fromFastMode && isCorrect && state.currentIndex < state.filteredIds.length - 1) {
      clearAutoNext();
      state.autoNextTimer = setTimeout(() => {
        state.currentIndex++;
        renderAll();
      }, 450);
    }
  }

  function renderAll() {
    renderSubjectTabs();
    updateSidebarMetrics();
    updateExamBanner();
    renderGrid();
    renderCard();
  }

  // =========================================================
  // 统计与模拟考历史弹窗
  // =========================================================
  function renderStatsModalBody() {
    els.statsModalTabs.querySelectorAll('.modal-tab').forEach((t) => {
      t.classList.toggle('active', t.dataset.statsTab === state.statsTab);
    });

    if (state.statsTab === 'chapters') {
      const qs = subjectQuestions();
      const chapters = Array.from(new Set(qs.map((q) => q.chapter)));
      const rows = chapters.map((ch) => {
        const list = qs.filter((q) => q.chapter === ch);
        let done = 0, objDone = 0, objOk = 0, weak = 0;
        list.forEach((q) => {
          const r = progress.records[q.id];
          if (r && r.status) {
            done++;
            if (isChoiceType(q) || q.type === 'fill') {
              objDone++;
              if (r.status === 'correct') objOk++;
            }
          }
          if (r && (r.inWrongBook || r.mastery === 'hard' || r.mastery === 'vague')) weak++;
        });
        const accStr = objDone ? `${Math.round((objOk / objDone) * 100)}%` : '--';
        return `<tr>
          <td>${escapeHtml(ch)}</td>
          <td class="mono">${done} / ${list.length}</td>
          <td class="mono">${accStr}</td>
          <td class="mono">${weak}</td>
          <td><button class="btn btn-sm" data-jump-chapter="${escapeHtml(ch)}">去刷本章</button></td>
        </tr>`;
      }).join('');

      els.statsModalBody.innerHTML = `
        <table class="chapter-table">
          <thead>
            <tr>
              <th>章节 / 模块</th>
              <th>已测</th>
              <th>客观正确率</th>
              <th>错题 / 待强化</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;

      els.statsModalBody.querySelectorAll('[data-jump-chapter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.mode = 'all';
          state.chapter = btn.dataset.jumpChapter;
          els.chapterSelect.value = state.chapter;
          els.statsModal.classList.add('hidden');
          rebuildList(true);
        });
      });
    } else {
      const hist = progress.examHistory || [];
      if (!hist.length) {
        els.statsModalBody.innerHTML = `<div class="empty-state"><h3>暂无模拟考记录</h3><p>在左侧点击“开始模拟考”并交卷后，这里会自动记录每次成绩。</p></div>`;
        return;
      }
      const rows = hist.map((h) => {
        const mm = Math.floor((h.usedSec || 0) / 60);
        const ss = (h.usedSec || 0) % 60;
        return `<tr>
          <td class="mono">${escapeHtml(h.time)}</td>
          <td>${escapeHtml(h.subjectName)}</td>
          <td class="mono">${h.objCorrect} / ${h.objTotal}</td>
          <td class="mono">${h.acc}%</td>
          <td class="mono">${mm}分${ss}秒</td>
        </tr>`;
      }).join('');
      els.statsModalBody.innerHTML = `
        <table class="chapter-table">
          <thead>
            <tr>
              <th>交卷时间</th>
              <th>科目</th>
              <th>客观答对</th>
              <th>正确率</th>
              <th>用时</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    }
  }

  function openStatsModal() {
    renderStatsModalBody();
    els.statsModal.classList.remove('hidden');
  }

  // =========================================================
  // 考前速查右侧抽屉
  // =========================================================
  let drawerSubjectId = state.subjectId;
  let drawerOpen = false;

  function renderDrawer() {
    const csData = window.CHEATSHEET_DATA || {};
    els.drawerTabs.innerHTML = '';
    DATA.subjects.forEach((sub) => {
      const btn = document.createElement('button');
      btn.className = 'drawer-tab' + (sub.id === drawerSubjectId ? ' active' : '');
      btn.textContent = sub.shortName;
      btn.addEventListener('click', () => {
        drawerSubjectId = sub.id;
        renderDrawer();
      });
      els.drawerTabs.appendChild(btn);
    });

    const sheet = csData[drawerSubjectId];
    if (!sheet) {
      els.drawerBody.innerHTML = '<div class="empty-state"><h3>暂无速查资料</h3></div>';
      return;
    }

    const kw = (els.drawerSearchInput.value || '').trim().toLowerCase();
    const sectionsHtml = sheet.sections.map((sec) => {
      if (sec.type === 'kv') {
        const matched = sec.items.filter(([k, v]) =>
          !kw || k.toLowerCase().includes(kw) || v.toLowerCase().includes(kw)
        );
        if (!matched.length) return '';
        return `
          <div class="cs-section">
            <h3>${escapeHtml(sec.heading)}</h3>
            <div class="cs-kv-list">
              ${matched.map(([k, v]) => `
                <div class="cs-kv-item">
                  <div class="cs-k">${escapeHtml(k)}</div>
                  <div class="cs-v">${escapeHtml(v)}</div>
                </div>`).join('')}
            </div>
          </div>`;
      } else {
        const matched = sec.items.filter((txt) => !kw || txt.toLowerCase().includes(kw));
        if (!matched.length) return '';
        return `
          <div class="cs-section">
            <h3>${escapeHtml(sec.heading)}</h3>
            <ul class="cs-list">
              ${matched.map((txt) => `<li>${escapeHtml(txt)}</li>`).join('')}
            </ul>
          </div>`;
      }
    }).filter(Boolean).join('');

    els.drawerBody.innerHTML = sectionsHtml || '<div class="empty-state"><p>当前科目速查中未找到匹配关键词。</p></div>';
  }

  function openDrawer() {
    drawerSubjectId = state.subjectId;
    drawerOpen = true;
    els.drawerSearchInput.value = '';
    renderDrawer();
    els.drawerBackdrop.classList.remove('hidden');
    els.cheatsheetDrawer.classList.add('open');
    els.cheatsheetDrawer.setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    drawerOpen = false;
    els.cheatsheetDrawer.classList.remove('open');
    els.cheatsheetDrawer.setAttribute('aria-hidden', 'true');
    els.drawerBackdrop.classList.add('hidden');
  }

  els.cheatsheetBtn.addEventListener('click', () => {
    if (drawerOpen) closeDrawer();
    else openDrawer();
  });
  els.closeDrawerBtn.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);
  els.drawerSearchInput.addEventListener('input', renderDrawer);

  // =========================================================
  // 手机端左侧目录抽屉控制
  // =========================================================
  let sidebarOpen = false;

  function openSidebar() {
    sidebarOpen = true;
    els.sidebarBackdrop.classList.remove('hidden');
    els.sidebarPanel.classList.add('open');
  }

  function closeSidebar() {
    sidebarOpen = false;
    els.sidebarPanel.classList.remove('open');
    els.sidebarBackdrop.classList.add('hidden');
  }

  if (els.mobileMenuBtn) els.mobileMenuBtn.addEventListener('click', openSidebar);
  if (els.closeSidebarBtn) els.closeSidebarBtn.addEventListener('click', closeSidebar);
  if (els.sidebarBackdrop) els.sidebarBackdrop.addEventListener('click', closeSidebar);

  // 手机端抽屉双页签切换（题号与进度 | 模式与筛选）
  if (els.sidebarTabs) {
    els.sidebarTabs.querySelectorAll('.sidebar-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.stab;
        els.sidebarPanel.setAttribute('data-mobile-tab', key);
        els.sidebarTabs.querySelectorAll('.sidebar-tab').forEach((t) => {
          t.classList.toggle('active', t === tab);
        });
      });
    });
  }

  // 可折叠进度磁贴切换
  function toggleProgressTile() {
    if (!els.progressPanel) return;
    const isCollapsed = els.progressPanel.classList.toggle('collapsed');
    els.progressToggle.setAttribute('aria-expanded', String(!isCollapsed));
    if (els.progressToggleLabel) {
      els.progressToggleLabel.textContent = isCollapsed ? '展开' : '收起';
    }
  }
  if (els.progressToggle) {
    els.progressToggle.addEventListener('click', toggleProgressTile);
    els.progressToggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleProgressTile();
      }
    });
  }

  // 手机端科目下拉切换
  if (els.mobileSubjectSelect) {
    els.mobileSubjectSelect.addEventListener('change', (e) => {
      switchSubject(e.target.value);
    });
  }

  // 手机端搜索图标折叠展开
  if (els.mobileSearchBtn && els.mobileSearchBar) {
    els.mobileSearchBtn.addEventListener('click', () => {
      const willOpen = els.mobileSearchBar.classList.contains('hidden');
      els.mobileSearchBar.classList.toggle('hidden', !willOpen);
      els.mobileSearchBtn.classList.toggle('active', willOpen);
      if (willOpen && els.mobileSearchInput) {
        els.mobileSearchInput.focus();
      }
    });
  }

  // 响应式动态挂载筛选控件：桌面端在右侧卡片上方，手机端在目录抽屉“模式与筛选”内
  const mobileMedia = window.matchMedia('(max-width: 900px)');
  function syncResponsiveLayout() {
    if (!els.filterControls || !els.desktopFilterSlot || !els.mobileFilterSlot) return;
    if (mobileMedia.matches) {
      if (els.filterControls.parentElement !== els.mobileFilterSlot) {
        els.mobileFilterSlot.appendChild(els.filterControls);
      }
    } else {
      if (els.filterControls.parentElement !== els.desktopFilterSlot) {
        els.desktopFilterSlot.appendChild(els.filterControls);
      }
      if (sidebarOpen) closeSidebar();
    }
  }
  if (mobileMedia.addEventListener) mobileMedia.addEventListener('change', syncResponsiveLayout);
  else if (mobileMedia.addListener) mobileMedia.addListener(syncResponsiveLayout);
  syncResponsiveLayout();

  // =========================================================
  // 全局事件绑定
  // =========================================================
  document.querySelectorAll('#modeNav .mode-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      closeSidebar();
      if (state.exam.active && !confirm('切换模式将退出当前模拟考，确认继续？')) return;
      clearAutoNext();
      stopExamTimer();
      state.exam.active = false;
      state.exam.finished = false;
      els.examReportCard.classList.add('hidden');
      state.mode = m;
      rebuildList(true);
    });
  });

  if (els.startExamBtn) {
    els.startExamBtn.addEventListener('click', () => {
      closeSidebar();
      startExam();
    });
  }

  els.chapterSelect.addEventListener('change', (e) => {
    state.chapter = e.target.value;
    rebuildList(true);
  });

  els.typeSelect.addEventListener('change', (e) => {
    state.typeFilter = e.target.value;
    rebuildList(true);
  });

  els.shuffleToggle.addEventListener('change', (e) => {
    state.shuffle = e.target.checked;
    rebuildList(true);
  });

  els.shuffleOptToggle.addEventListener('change', (e) => {
    state.shuffleOpts = e.target.checked;
    prefs.shuffleOpts = state.shuffleOpts;
    savePrefs();
    state.optionOrderMap = {};
    renderAll();
  });

  els.fastModeToggle.addEventListener('change', (e) => {
    state.fastMode = e.target.checked;
    prefs.fastMode = state.fastMode;
    savePrefs();
  });

  function handleSearchInput(val) {
    state.keyword = val;
    if (els.searchInput && els.searchInput.value !== val) els.searchInput.value = val;
    if (els.mobileSearchInput && els.mobileSearchInput.value !== val) els.mobileSearchInput.value = val;
    rebuildList(true);
  }
  if (els.searchInput) els.searchInput.addEventListener('input', (e) => handleSearchInput(e.target.value));
  if (els.mobileSearchInput) els.mobileSearchInput.addEventListener('input', (e) => handleSearchInput(e.target.value));

  els.exitExamBtn.addEventListener('click', () => {
    if (!state.exam.finished && !confirm('确定退出本次模拟考？当前未交卷作答不会计入统计。')) return;
    stopExamTimer();
    state.exam.active = false;
    state.exam.finished = false;
    state.mode = 'all';
    els.examReportCard.classList.add('hidden');
    rebuildList(true);
  });

  els.finishExamBtn.addEventListener('click', () => {
    if (confirm('确认交卷并统一判分？')) finishExam();
  });

  els.statsModalBtn.addEventListener('click', openStatsModal);
  els.closeStatsModal.addEventListener('click', () => els.statsModal.classList.add('hidden'));
  els.statsModal.addEventListener('click', (e) => {
    if (e.target === els.statsModal) els.statsModal.classList.add('hidden');
  });
  els.statsModalTabs.querySelectorAll('.modal-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.statsTab = tab.dataset.statsTab;
      renderStatsModalBody();
    });
  });

  if (els.resetStatusBtn) {
    els.resetStatusBtn.addEventListener('click', () => {
      const targetIds = [...state.filteredIds];
      if (!targetIds.length) return;
      openConfirmDialog({
        title: '重置题目状态',
        message: `确定将当前列表中的 ${targetIds.length} 道题目正误状态重置为未做吗？（仅重置正误颜色与掌握度，保留错题本记录与个人备忘）`,
        okText: '确认重置',
        onConfirm: () => {
          clearAutoNext();
          targetIds.forEach((id) => {
            const rec = progress.records[id];
            if (rec) {
              rec.status = null;
              rec.mastery = null;
            }
            state.sessionSubmitted[id] = false;
            delete state.sessionDraftSel[id];
            delete state.sessionFillVals[id];
          });
          saveProgress();
          renderAll();
        },
      });
    });
  }

  els.resetSubjectBtn.addEventListener('click', () => {
    const sub = DATA.subjects.find((s) => s.id === state.subjectId);
    if (!confirm(`确定清空【${sub ? sub.shortName : ''}】的所有刷题进度与错题记录吗？此操作不可撤销。`)) return;
    subjectQuestions().forEach((q) => {
      delete progress.records[q.id];
      delete state.sessionSubmitted[q.id];
      delete state.sessionDraftSel[q.id];
      delete state.sessionFillVals[q.id];
    });
    saveProgress();
    rebuildList(true);
  });

  // 导出 / 导入进度（桌面端与手机抽屉共用）
  function triggerExport() {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `final-exam-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (els.exportBtn) els.exportBtn.addEventListener('click', triggerExport);
  if (els.mobileExportBtn) els.mobileExportBtn.addEventListener('click', triggerExport);
  if (els.importBtn) els.importBtn.addEventListener('click', () => els.importFile.click());
  if (els.mobileImportBtn) els.mobileImportBtn.addEventListener('click', () => els.importFile.click());
  els.importFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed.records !== 'object') throw new Error('格式无效');
        if (!Array.isArray(parsed.examHistory)) parsed.examHistory = [];
        progress = parsed;
        saveProgress();
        rebuildList(true);
        alert('进度导入成功。');
      } catch (err) {
        alert('导入失败：文件不是有效的进度 JSON。');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  // 键盘快捷键
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
    if (e.key === 'Escape') {
      if (!els.confirmModal.classList.contains('hidden')) { closeConfirmDialog(); return; }
      if (els.releaseModal && !els.releaseModal.classList.contains('hidden')) { closeReleaseModal(); return; }
      if (drawerOpen) { closeDrawer(); return; }
      if (sidebarOpen) { closeSidebar(); return; }
      if (!els.statsModal.classList.contains('hidden')) { els.statsModal.classList.add('hidden'); return; }
    }
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'c' || e.key === 'C') {
      if (drawerOpen) closeDrawer();
      else openDrawer();
      return;
    }
    if (!els.confirmModal.classList.contains('hidden') || (els.releaseModal && !els.releaseModal.classList.contains('hidden')) || drawerOpen || !els.statsModal.classList.contains('hidden')) return;

    const ids = state.filteredIds;
    if (!ids.length) return;
    const q = qById.get(ids[state.currentIndex]);

    if (e.key === 'ArrowLeft' && state.currentIndex > 0) {
      clearAutoNext();
      state.currentIndex--;
      renderAll();
    } else if (e.key === 'ArrowRight' && state.currentIndex < ids.length - 1) {
      clearAutoNext();
      state.currentIndex++;
      renderAll();
    } else if (e.key === 'Enter') {
      const btn = document.getElementById('primaryActionBtn');
      if (btn) btn.click();
    } else if (['1', '2', '3', '4'].includes(e.key) && isChoiceType(q)) {
      const idx = Number(e.key) - 1;
      const rows = els.quizCard.querySelectorAll('.opt-row');
      if (rows[idx]) rows[idx].click();
    }
  });

  populateFilters();
  rebuildList(true);

  // 检测版本更新，首次进入新版本时弹一次更新说明
  try {
    if (localStorage.getItem(RELEASE_KEY) !== APP_RELEASE.version) {
      openReleaseModal();
    }
  } catch (_) {}

  // 注册 PWA Service Worker（仅在 HTTP/HTTPS 托管环境下启用，本地双击 file:// 静默跳过）
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
