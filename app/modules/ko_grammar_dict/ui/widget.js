var loadedGrammarItems = [];
var editingGrammarId = null;
var loadedGrammarQuizItems = [];
var editingGrammarQuizId = null;
var currentGrammarPage = 1;

var gqQuestions = [];
var gqUserSelections = {};
var gqTimerInterval = null;
var gqTotalSeconds = 300;
var gqRemainingSeconds = 300;
var gqCurrentRoundNo = 1;
var gqCurrentAttemptMode = "NEW";
var gqCurrentSeriesId = null;
var gqCurrentQuizTitle = "문법 실전 시험";
var gqLastGradedData = null;

function getGrammarAttemptModeLabel(mode) {
  if (mode === "RETRY_WRONG") return "틀린 문항 다시보기";
  if (mode === "RETRY_ALL") return "전체 다시보기";
  return "본시험";
}

async function initGrammarModule() {
  editingGrammarId = null;
  editingGrammarQuizId = null;
  currentGrammarPage = 1;
  stopGrammarQuizTimer();

  const isAdmin = currentUser && currentUser.grade === "ADMIN";
  const adminArea = document.getElementById("grammar-admin-area");
  if (adminArea) adminArea.classList.toggle("hidden", !isAdmin);

  switchGrammarMainTab("DICT");
  await searchGrammar(null, 1);
  await loadGrammarDropdownOptions();
  if (isAdmin) {
    await loadAdminGrammarQuizList();
  }
}

function switchGrammarMainTab(tab) {
  const isDict = tab === "DICT";
  const isQuiz = tab === "QUIZ";
  const isHist = tab === "HISTORY";

  const dictView = document.getElementById("grammar-dict-view");
  const quizView = document.getElementById("grammar-quiz-view");
  const histView = document.getElementById("grammar-history-view");

  if (dictView) dictView.classList.toggle("hidden", !isDict);
  if (quizView) quizView.classList.toggle("hidden", !isQuiz);
  if (histView) histView.classList.toggle("hidden", !isHist);

  const dBtn = document.getElementById("g-tab-dict-btn");
  if (dBtn) dBtn.className = isDict ? "" : "secondary";

  const qBtn = document.getElementById("g-tab-quiz-btn");
  if (qBtn) {
    qBtn.className = isQuiz ? "" : "secondary";
    qBtn.style.background = isQuiz ? "#7c3aed" : "";
  }

  const hBtn = document.getElementById("g-tab-history-btn");
  if (hBtn) {
    hBtn.className = isHist ? "" : "secondary";
    hBtn.style.background = isHist ? "#0f766e" : "";
  }

  if (isHist) {
    loadMyGrammarQuizHistory();
  }
}

function openQuizForSpecificGrammar(grammarId) {
  switchGrammarMainTab("QUIZ");
  resetGrammarQuizSetup();
  const sel = document.getElementById("gq-filter-grammar");
  if (sel) sel.value = grammarId || "";
}

async function loadGrammarDropdownOptions() {
  const res = await fetch("/api/v1/modules/ko_grammar_dict/items?page=1&page_size=200", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];

  const adminSel = document.getElementById("gq-grammar-id");
  if (adminSel) {
    adminSel.innerHTML =
      `<option value="">일반 문법 문제 (특정 문법 미지정)</option>` +
      items.map(g => `<option value="${g.id}">[${g.level}] ${g.pattern} (${g.meaning_id})</option>`).join("");
  }

  const filterSel = document.getElementById("gq-filter-grammar");
  if (filterSel) {
    filterSel.innerHTML =
      `<option value="">전체 문법 혼합 출제</option>` +
      items.map(g => `<option value="${g.id}">[${g.level}] ${g.pattern} (${g.meaning_id})</option>`).join("");
  }
}

/* =========================================================
   1. 문법사전 목록 · 등록 · 수정 · 삭제
========================================================= */
function goGrammarPage(page) {
  searchGrammar(null, page);
  document.getElementById("grammar-title").scrollIntoView({ behavior: "smooth" });
}

async function searchGrammar(e, page = 1) {
  if (e) e.preventDefault();
  currentGrammarPage = page;

  const q = document.getElementById("g-search-q").value;
  const tag = document.getElementById("g-search-tag").value;
  const pageSize = document.getElementById("grammar-page-size").value || "15";

  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (q) params.append("q", q);
  if (tag) params.append("tag", tag);

  const container = document.getElementById("grammar-results");
  const pagContainer = document.getElementById("grammar-pagination");
  const totalInfo = document.getElementById("grammar-total-info");

  const res = await fetch(`/api/v1/modules/ko_grammar_dict/items?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    totalInfo.textContent = "";
    pagContainer.innerHTML = "";
    container.innerHTML = `<div style="padding:20px; text-align:center; color:#b91c1c; background:#fef2f2; border-radius:8px;">
      <b>접근 제한:</b> ${err.detail || "문법사전을 볼 권한이 없습니다."}
    </div>`;
    return;
  }

  const data = await res.json();
  loadedGrammarItems = data.items || [];
  totalInfo.innerHTML = `전체 <b>${data.total}</b>개 문법 (${data.page} / ${data.total_pages} 페이지)`;

  if (!loadedGrammarItems.length) {
    pagContainer.innerHTML = "";
    container.innerHTML = `<p style="color:#64748b; text-align:center;">등록된 문법 항목이 없습니다.</p>`;
    return;
  }

  const isAdmin = currentUser && currentUser.grade === "ADMIN";
  container.innerHTML = loadedGrammarItems
    .map(
      g => `
      <div class="word-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <strong style="font-size:18px; color:#0f172a;">${g.pattern}</strong>
            <span class="pos-badge">${g.level}</span>
            <span style="margin-left:8px; font-size:15px; font-weight:600; color:#2563eb;">${g.meaning_id}</span>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" style="padding:4px 9px; font-size:12px; background:#7c3aed;" onclick="openQuizForSpecificGrammar('${g.id}')">📝 문법 시험</button>
            ${
              isAdmin
                ? `
                  <button type="button" style="padding:4px 9px; font-size:12px;" onclick="startEditGrammarItem('${g.id}')">수정</button>
                  <button type="button" class="danger" onclick="deleteGrammarItem('${g.id}')">삭제</button>
                `
                : ""
            }
          </div>
        </div>
        ${g.usage_rule ? `<div style="font-size:13px; color:#475569; margin-top:6px;"><b>결합 규칙:</b> ${g.usage_rule}</div>` : ""}
        ${
          g.examples && g.examples.length
            ? `<div style="margin-top:8px; padding:8px; background:#fff; border-radius:6px; font-size:13px;">
                ${g.examples.map(ex => `<div>• <b>${ex.ko}</b><br/><span style="color:#64748b;">&nbsp;&nbsp;${ex.id}</span></div>`).join("")}
              </div>`
            : ""
        }
        <div style="margin-top:8px;">
          ${(g.tags || []).map(t => `<span class="tag">#${t}</span>`).join("")}
        </div>
      </div>
    `
    )
    .join("");

  if (pagContainer && typeof renderPaginationBar === "function") {
    pagContainer.innerHTML = renderPaginationBar(data.page, data.total_pages, "goGrammarPage");
  }
}

function startEditGrammarItem(id) {
  const item = loadedGrammarItems.find(g => g.id === id);
  if (!item) return;

  editingGrammarId = id;
  document.getElementById("g-pattern").value = item.pattern || "";
  document.getElementById("g-meaning").value = item.meaning_id || "";
  document.getElementById("g-level").value = item.level || "초급";
  document.getElementById("g-rule").value = item.usage_rule || "";
  document.getElementById("g-tags").value = (item.tags || []).join(", ");

  const firstEx = item.examples && item.examples.length ? item.examples[0] : null;
  document.getElementById("g-ex-ko").value = firstEx ? firstEx.ko : "";
  document.getElementById("g-ex-id").value = firstEx ? firstEx.id : "";

  document.getElementById("grammar-form-title").textContent = "[관리자] ① 한국어 문법 수정 중";
  document.getElementById("grammar-submit-btn").textContent = "수정 내용 저장";
  document.getElementById("grammar-cancel-btn").classList.remove("hidden");
  document.getElementById("grammar-admin-area").scrollIntoView({ behavior: "smooth" });
}

function cancelEditGrammarItem() {
  editingGrammarId = null;
  const form = document.getElementById("grammar-item-form");
  if (form) form.reset();
  document.getElementById("grammar-form-title").textContent = "[관리자] ① 새 한국어 문법 등록";
  document.getElementById("grammar-submit-btn").textContent = "문법 등록하기";
  document.getElementById("grammar-cancel-btn").classList.add("hidden");
}

async function submitGrammarItem(e) {
  e.preventDefault();
  const exKo = document.getElementById("g-ex-ko").value.trim();
  const exId = document.getElementById("g-ex-id").value.trim();

  const url = editingGrammarId
    ? `/api/v1/modules/ko_grammar_dict/items/${editingGrammarId}`
    : "/api/v1/modules/ko_grammar_dict/items";
  const method = editingGrammarId ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: getAuthHeaders(),
    body: JSON.stringify({
      pattern: document.getElementById("g-pattern").value,
      meaning_id: document.getElementById("g-meaning").value,
      level: document.getElementById("g-level").value,
      usage_rule: document.getElementById("g-rule").value,
      tags: document.getElementById("g-tags").value.split(","),
      examples: exKo || exId ? [{ ko: exKo, id: exId }] : [],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(`저장 실패: ${data.detail || "오류"}`, true);

  const wasEditing = Boolean(editingGrammarId);
  cancelEditGrammarItem();
  showMsg(wasEditing ? "문법 항목이 수정되었습니다." : "새 문법 항목이 등록되었습니다.");
  await searchGrammar(null, currentGrammarPage);
  await loadGrammarDropdownOptions();
}

async function deleteGrammarItem(id) {
  if (!confirm("이 문법 항목을 삭제하시겠습니까?")) return;
  if (editingGrammarId === id) cancelEditGrammarItem();
  await fetch(`/api/v1/modules/ko_grammar_dict/items/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  await searchGrammar(null, currentGrammarPage);
  await loadGrammarDropdownOptions();
}

/* =========================================================
   2. 관리자 문법 퀴즈 문항 등록 · 수정 · 조회 · 삭제
========================================================= */
function startEditGrammarQuizItem(quizId) {
  const item = loadedGrammarQuizItems.find(q => String(q.id) === String(quizId));
  if (!item) return;

  editingGrammarQuizId = item.id;
  document.getElementById("gq-grammar-id").value = item.grammar_id || "";
  document.getElementById("gq-level").value = item.level || "초급";
  document.getElementById("gq-sentence").value = item.question_sentence || "";
  document.getElementById("gq-correct").value = item.correct_answer || "";
  document.getElementById("gq-trans-id").value = item.translation_id || "";
  document.getElementById("gq-explanation").value = item.explanation || "";

  const formBox = document.getElementById("grammar-quiz-form");
  if (formBox) {
    formBox.style.background = "#fffbeb";
    formBox.style.borderColor = "#fcd34d";
  }
  const titleEl = document.getElementById("gq-form-title");
  if (titleEl) {
    titleEl.textContent = "[관리자] ② 문법 비교 선택 문제 수정 중";
    titleEl.style.color = "#92400e";
  }
  const submitBtn = document.getElementById("gq-submit-btn");
  if (submitBtn) {
    submitBtn.textContent = "문항 수정 저장";
    submitBtn.style.background = "#d97706";
  }
  const cancelBtn = document.getElementById("gq-cancel-btn");
  if (cancelBtn) cancelBtn.classList.remove("hidden");

  if (formBox) formBox.scrollIntoView({ behavior: "smooth" });
}

function cancelEditGrammarQuizItem() {
  editingGrammarQuizId = null;
  const formBox = document.getElementById("grammar-quiz-form");
  if (formBox) {
    formBox.reset();
    formBox.style.background = "#f5f3ff";
    formBox.style.borderColor = "#c4b5fd";
  }
  const titleEl = document.getElementById("gq-form-title");
  if (titleEl) {
    titleEl.textContent = "[관리자] ② 문법 비교 선택 문제 등록 (괄호 자동 인식)";
    titleEl.style.color = "#5b21b6";
  }
  const submitBtn = document.getElementById("gq-submit-btn");
  if (submitBtn) {
    submitBtn.textContent = "문법 시험 문제 등록하기";
    submitBtn.style.background = "#7c3aed";
  }
  const cancelBtn = document.getElementById("gq-cancel-btn");
  if (cancelBtn) cancelBtn.classList.add("hidden");
}

async function submitGrammarQuizItem(e) {
  e.preventDefault();
  clearMsg();

  const payload = {
    grammar_id: document.getElementById("gq-grammar-id").value || null,
    level: document.getElementById("gq-level").value,
    question_sentence: document.getElementById("gq-sentence").value.trim(),
    correct_answer: document.getElementById("gq-correct").value.trim(),
    translation_id: document.getElementById("gq-trans-id").value.trim(),
    explanation: document.getElementById("gq-explanation").value.trim(),
  };

  const url = editingGrammarQuizId
    ? `/api/v1/modules/ko_grammar_dict/quizzes/${editingGrammarQuizId}`
    : "/api/v1/modules/ko_grammar_dict/quizzes";
  const method = editingGrammarQuizId ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "문법 퀴즈 저장 실패", true);

  const wasEditing = Boolean(editingGrammarQuizId);
  cancelEditGrammarQuizItem();
  showMsg(wasEditing ? "문법 비교 시험 문항이 수정되었습니다!" : "문법 비교 시험 문항이 등록되었습니다!");
  await loadAdminGrammarQuizList();
}

async function loadAdminGrammarQuizList() {
  const container = document.getElementById("gq-admin-list");
  if (!container) return;

  const res = await fetch("/api/v1/modules/ko_grammar_dict/quizzes", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    container.innerHTML = `<p style="font-size:12px; color:#b91c1c; margin:0;">문법 시험 문항을 불러오지 못했습니다. (HTTP ${res.status})</p>`;
    return;
  }
  const list = await res.json();
  loadedGrammarQuizItems = list || [];

  if (!loadedGrammarQuizItems.length) {
    container.innerHTML = `<p style="font-size:12px; color:#6b21a8; margin:0;">아직 등록된 문법 시험 문항이 없습니다.</p>`;
    return;
  }

  container.innerHTML =
    `<div style="font-size:12px; font-weight:700; color:#5b21b6; margin-bottom:6px;">등록된 문법 시험 문항 (${loadedGrammarQuizItems.length}개)</div>` +
    loadedGrammarQuizItems
      .map(item => {
        const gram = item.ko_grammar_dictionary;
        return `
          <div style="background:#fff; border:1px solid #ddd6fe; border-radius:6px; padding:8px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="font-size:13px;">
              <span class="pos-badge">${item.level}</span>
              ${gram ? `<span class="tag" style="background:#ede9fe; color:#5b21b6;">${gram.pattern}</span>` : ""}
              <strong>${item.question_sentence}</strong>
              <span style="color:#15803d; font-weight:700; margin-left:6px;">✔ 정답: ${item.correct_answer}</span>
              ${item.translation_id ? `<div style="font-size:12px; color:#64748b; margin-top:2px;">번역: ${item.translation_id}</div>` : ""}
              ${item.explanation ? `<div style="font-size:12px; color:#475569; margin-top:2px;">해설: ${item.explanation}</div>` : ""}
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button type="button" style="padding:3px 8px; font-size:11px;" onclick="startEditGrammarQuizItem('${item.id}')">수정</button>
              <button type="button" class="danger" style="padding:3px 8px; font-size:11px;" onclick="deleteGrammarQuizItem('${item.id}')">삭제</button>
            </div>
          </div>
        `;
      })
      .join("");
}

async function deleteGrammarQuizItem(quizId) {
  if (!confirm("이 문법 시험 문항을 삭제하시겠습니까?")) return;
  if (String(editingGrammarQuizId) === String(quizId)) {
    cancelEditGrammarQuizItem();
  }
  const res = await fetch(`/api/v1/modules/ko_grammar_dict/quizzes/${quizId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  await loadAdminGrammarQuizList();
}

/* =========================================================
   3. 학생용 문법 시험 응시 · 타이머 · 채점 · 오답 다시풀기
========================================================= */
function stopGrammarQuizTimer() {
  if (gqTimerInterval) {
    clearInterval(gqTimerInterval);
    gqTimerInterval = null;
  }
}

function resetGrammarQuizSetup() {
  stopGrammarQuizTimer();
  gqCurrentRoundNo = 1;
  gqCurrentAttemptMode = "NEW";
  gqCurrentSeriesId = null;
  document.getElementById("gq-setup-box").classList.remove("hidden");
  document.getElementById("gq-play-box").classList.add("hidden");
  document.getElementById("gq-result-box").classList.add("hidden");
}

function _launchLoadedGrammarQuizSession(data) {
  gqQuestions = data.questions || [];
  gqUserSelections = {};
  gqTotalSeconds = data.time_limit_seconds || 300;
  gqRemainingSeconds = gqTotalSeconds;
  gqCurrentRoundNo = data.round_no || 1;
  gqCurrentAttemptMode = data.attempt_mode || "NEW";
  gqCurrentSeriesId = data.series_id || null;
  gqCurrentQuizTitle = data.quiz_title || "문법 실전 시험";

  const badgeEl = document.getElementById("gq-round-badge");
  if (badgeEl) {
    badgeEl.textContent = `${gqCurrentRoundNo}회차 · ${getGrammarAttemptModeLabel(gqCurrentAttemptMode)}`;
    badgeEl.style.background =
      gqCurrentAttemptMode === "RETRY_WRONG"
        ? "#d97706"
        : gqCurrentAttemptMode === "RETRY_ALL"
        ? "#7c3aed"
        : "#2563eb";
  }

  const titleEl = document.getElementById("gq-play-title");
  if (titleEl) titleEl.textContent = gqCurrentQuizTitle;

  document.getElementById("gq-setup-box").classList.add("hidden");
  document.getElementById("gq-result-box").classList.add("hidden");
  document.getElementById("gq-play-box").classList.remove("hidden");

  renderGrammarQuizQuestions();
  updateGrammarQuizProgress();
  startGrammarQuizCountdown();
}

async function startGrammarQuiz(e) {
  e.preventDefault();
  clearMsg();

  const question_count = parseInt(document.getElementById("gq-count").value, 10) || 10;
  const mins = parseInt(document.getElementById("gq-mins").value, 10) || 5;
  const time_limit_seconds = mins * 60;
  const level = document.getElementById("gq-filter-level").value || null;
  const grammar_id = document.getElementById("gq-filter-grammar").value || null;

  const res = await fetch("/api/v1/modules/ko_grammar_dict/quiz/generate", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ question_count, time_limit_seconds, level, grammar_id }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "문법 시험을 생성할 수 없습니다.", true);

  _launchLoadedGrammarQuizSession(data);
}

async function retryGrammarQuiz(retryMode) {
  if (!gqLastGradedData || !Array.isArray(gqLastGradedData.results)) return;
  clearMsg();

  const targetRows =
    retryMode === "RETRY_WRONG"
      ? gqLastGradedData.results.filter(r => !r.is_correct)
      : gqLastGradedData.results;

  const quizIds = targetRows.map(r => r.quiz_id).filter(Boolean);
  if (!quizIds.length) {
    return showMsg("다시 풀 문항이 없습니다.", true);
  }

  const nextRoundNo = (gqLastGradedData.round_no || 1) + 1;
  const payload = {
    attempt_id: gqLastGradedData.attempt_id || null,
    quiz_ids: quizIds,
    series_id: gqLastGradedData.series_id || null,
    quiz_title: gqLastGradedData.quiz_title || gqCurrentQuizTitle,
    retry_mode: retryMode,
    round_no: nextRoundNo,
  };

  const res = await fetch("/api/v1/modules/ko_grammar_dict/quiz/retry", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "재시험을 생성할 수 없습니다.", true);

  _launchLoadedGrammarQuizSession(data);
  document.getElementById("grammar-title").scrollIntoView({ behavior: "smooth" });
}

async function retryGrammarQuizFromAttempt(attemptId, retryMode) {
  clearMsg();
  const res = await fetch("/api/v1/modules/ko_grammar_dict/quiz/retry", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      attempt_id: attemptId,
      retry_mode: retryMode,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "재시험을 생성할 수 없습니다.", true);

  switchGrammarMainTab("QUIZ");
  _launchLoadedGrammarQuizSession(data);
  document.getElementById("grammar-title").scrollIntoView({ behavior: "smooth" });
}

function renderInlineSentenceWithChoices(q) {
  const selected = gqUserSelections[q.question_no] || "";
  const buttonsHtml = q.options
    .map(opt => {
      const isSelected = selected === opt;
      return `<button
        type="button"
        onclick='selectGrammarOption(${q.question_no}, ${JSON.stringify(opt)})'
        style="display:inline-block; margin:0 3px; padding:4px 12px; border-radius:6px; font-size:16px; font-weight:800; cursor:pointer; border:2px solid ${
          isSelected ? "#7c3aed" : "#94a3b8"
        }; background:${isSelected ? "#7c3aed" : "#f8fafc"}; color:${isSelected ? "#fff" : "#1e293b"};"
      >${opt}</button>`;
    })
    .join("<span style='color:#94a3b8; font-weight:700;'> / </span>");

  const parenRegex = /\([^()]+?\/[^()]+?\)/;
  if (parenRegex.test(q.question_sentence)) {
    return q.question_sentence.replace(
      parenRegex,
      `<span style="display:inline-flex; align-items:center; background:#f3e8ff; padding:3px 6px; border-radius:8px; margin:0 4px;">${buttonsHtml}</span>`
    );
  }

  return `${q.question_sentence}<div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">${buttonsHtml}</div>`;
}

function renderGrammarQuizQuestions() {
  const container = document.getElementById("gq-questions-container");
  container.innerHTML = gqQuestions
    .map(
      q => `
      <div class="word-card" style="background:#fff; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div>
            <span class="tag" style="background:#4c1d95; color:#fff;">문제 ${q.question_no}</span>
            <span class="pos-badge">${q.level}</span>
            ${q.grammar_pattern ? `<span class="tag" style="background:#ede9fe; color:#5b21b6;">힌트: ${q.grammar_meaning}</span>` : ""}
          </div>
          <small style="color:#64748b;">알맞은 표현을 클릭하세요</small>
        </div>

        <div style="font-size:19px; font-weight:700; color:#0f172a; line-height:1.9; margin:6px 0;">
          ${renderInlineSentenceWithChoices(q)}
        </div>

        ${
          q.translation_id
            ? `<div style="font-size:13px; color:#64748b; margin-top:4px;">뜻: ${q.translation_id}</div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

function selectGrammarOption(questionNo, optionText) {
  gqUserSelections[questionNo] = optionText;
  renderGrammarQuizQuestions();
  updateGrammarQuizProgress();
}

function updateGrammarQuizProgress() {
  const answered = Object.keys(gqUserSelections).length;
  const el = document.getElementById("gq-progress");
  if (el) el.textContent = `${answered} / ${gqQuestions.length} 문항 선택 완료`;
}

function startGrammarQuizCountdown() {
  stopGrammarQuizTimer();
  const timerEl = document.getElementById("gq-timer");

  const tick = () => {
    const m = String(Math.floor(gqRemainingSeconds / 60)).padStart(2, "0");
    const s = String(gqRemainingSeconds % 60).padStart(2, "0");
    if (timerEl) timerEl.textContent = `${m}:${s}`;

    if (gqRemainingSeconds <= 0) {
      stopGrammarQuizTimer();
      finishGrammarQuiz(true);
      return;
    }
    gqRemainingSeconds -= 1;
  };
  tick();
  gqTimerInterval = setInterval(tick, 1000);
}

async function finishGrammarQuiz(isTimeout) {
  if (!isTimeout) {
    const unanswered = gqQuestions.filter(q => !gqUserSelections[q.question_no]).length;
    if (unanswered > 0 && !confirm(`아직 선택하지 않은 문항이 ${unanswered}개 있습니다. 제출하시겠습니까?`)) {
      return;
    }
  }

  stopGrammarQuizTimer();
  if (isTimeout) showMsg("제한 시간이 종료되어 자동 채점합니다.", true);

  const elapsed_seconds = Math.max(0, gqTotalSeconds - gqRemainingSeconds);
  const answers = gqQuestions.map(q => ({
    quiz_id: q.quiz_id,
    question_no: q.question_no,
    selected_answer: gqUserSelections[q.question_no] || null,
  }));

  const res = await fetch("/api/v1/modules/ko_grammar_dict/quiz/grade", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      quiz_title: gqCurrentQuizTitle,
      elapsed_seconds,
      time_limit_seconds: gqTotalSeconds,
      series_id: gqCurrentSeriesId,
      round_no: gqCurrentRoundNo,
      attempt_mode: gqCurrentAttemptMode,
      answers,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "채점 오류", true);

  gqLastGradedData = data;
  document.getElementById("gq-play-box").classList.add("hidden");
  document.getElementById("gq-result-box").classList.remove("hidden");

  const roundLabel = `${data.round_no || 1}회차 (${getGrammarAttemptModeLabel(data.attempt_mode)})`;
  document.getElementById("gq-result-summary").innerHTML = `
    <div style="font-size:14px; color:#5b21b6; font-weight:700;">${data.quiz_title || "문법 실전 시험"} · [${roundLabel}] 채점 결과</div>
    <div style="font-size:36px; font-weight:900; color:#4c1d95; margin:6px 0;">${data.score}점</div>
    <div style="font-size:13.5px; color:#334155;">
      총 <b>${data.total_questions}</b>문항 중
      <span style="color:#16a34a; font-weight:700;">정답 ${data.correct_count}개</span> /
      <span style="color:#dc2626; font-weight:700;">오답 ${data.wrong_count}개</span>
      &nbsp;|&nbsp; 소요 시간: <b>${data.elapsed_seconds}초</b>
    </div>
    <div style="margin-top:8px; font-size:12px; color:${data.is_saved ? "#166534" : "#b45309"};">
      ${
        data.is_saved
          ? `✔ [내 문법 시험 기록]에 ${data.round_no}회차 기록으로 자동 저장되었습니다.`
          : "※ 비로그인 상태이므로 현재 DB 이력에는 저장되지 않습니다. (아래 버튼으로 즉시 재시험은 가능합니다)"
      }
    </div>
  `;

  const nextRound = (data.round_no || 1) + 1;
  const actionsEl = document.getElementById("gq-result-actions");
  if (actionsEl) {
    actionsEl.innerHTML = `
      ${
        data.wrong_count > 0
          ? `<button type="button" style="flex:1; background:#d97706; padding:11px;" onclick="retryGrammarQuiz('RETRY_WRONG')">
              틀린 문항만 다시 시험보기 (${data.wrong_count}문항 · ${nextRound}회차)
            </button>`
          : ""
      }
      <button type="button" style="flex:1; background:#7c3aed; padding:11px;" onclick="retryGrammarQuiz('RETRY_ALL')">
        전체 시험 다시보기 (${data.total_questions}문항 · ${nextRound}회차)
      </button>
      <button type="button" class="secondary" style="padding:11px 16px;" onclick="resetGrammarQuizSetup()">
        새 시험 응시하기
      </button>
    `;
  }

  renderGrammarQuizResults("ALL");
}

function renderGrammarQuizResults(filterMode) {
  if (!gqLastGradedData) return;
  document.getElementById("gq-res-all").className = filterMode === "ALL" ? "" : "secondary";
  document.getElementById("gq-res-wrong").className = filterMode === "WRONG" ? "" : "secondary";

  const items =
    filterMode === "WRONG"
      ? gqLastGradedData.results.filter(r => !r.is_correct)
      : gqLastGradedData.results;

  const container = document.getElementById("gq-result-list");
  if (!items.length) {
    container.innerHTML = `<p style="text-align:center; color:#15803d; font-weight:700; padding:16px;">틀린 문항이 없습니다! 완벽합니다.</p>`;
    return;
  }

  container.innerHTML = items
    .map(
      r => `
      <div class="word-card" style="background:${r.is_correct ? "#f0fdf4" : "#fef2f2"}; border-color:${r.is_correct ? "#bbf7d0" : "#fecaca"};">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <div>
            <span class="tag" style="background:${r.is_correct ? "#16a34a" : "#dc2626"}; color:#fff;">
              문제 ${r.question_no} · ${r.is_correct ? "정답 (O)" : "오답 (X)"}
            </span>
            ${r.grammar_pattern ? `<span class="pos-badge">${r.grammar_pattern}</span>` : ""}
          </div>
        </div>
        <div style="font-size:16px; font-weight:700; color:#0f172a; margin-bottom:6px;">${r.completed_sentence}</div>
        ${r.translation_id ? `<div style="font-size:12.5px; color:#64748b; margin-bottom:6px;">뜻: ${r.translation_id}</div>` : ""}
        <div style="font-size:13px; line-height:1.7;">
          <div><b>내가 선택한 답:</b> <span style="color:${r.is_correct ? "#166534" : "#b91c1c"}; font-weight:700;">${r.user_answer}</span></div>
          ${!r.is_correct ? `<div><b>정답:</b> <span style="color:#15803d; font-weight:800;">${r.correct_answer}</span></div>` : ""}
          ${r.explanation ? `<div style="margin-top:6px; padding:8px; background:#fff; border-radius:6px; color:#334155;"><b>해설:</b> ${r.explanation}</div>` : ""}
        </div>
      </div>
    `
    )
    .join("");
}

/* =========================================================
   4. 내 문법 시험 응시 이력 조회 · 상세 보기 · 삭제
========================================================= */
async function loadMyGrammarQuizHistory() {
  const container = document.getElementById("gq-history-list");
  const detailBox = document.getElementById("gq-history-detail");
  if (!container) return;
  if (detailBox) detailBox.classList.add("hidden");

  if (!currentUser) {
    container.innerHTML = `<div style="text-align:center; padding:24px; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px;">
      <p style="color:#92400e; font-weight:700; margin:0 0 8px 0;">로그인한 회원만 문법 시험 응시 기록 및 회차별 오답 복습 이력을 확인할 수 있습니다.</p>
      <button type="button" style="background:#d97706;" onclick="if(typeof openBaseView==='function'){openBaseView('auth');}">로그인 / 회원가입하기</button>
    </div>`;
    return;
  }

  const res = await fetch("/api/v1/modules/ko_grammar_dict/quiz/my-attempts", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    container.innerHTML = `<p style="color:#b91c1c;">문법 시험 기록을 불러오지 못했습니다. (HTTP ${res.status})</p>`;
    return;
  }

  const attempts = await res.json();
  if (!attempts.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:20px;">아직 응시한 문법 시험 기록이 없습니다.</p>`;
    return;
  }

  window._cachedGrammarAttempts = attempts;

  const seriesMap = new Map();
  attempts.forEach(att => {
    const sid = String(att.series_id || att.id);
    if (!seriesMap.has(sid)) {
      seriesMap.set(sid, { series_id: sid, title: att.quiz_title || "문법 실전 시험", rounds: [] });
    }
    const group = seriesMap.get(sid);
    if (att.round_no === 1) group.title = att.quiz_title || group.title;
    group.rounds.push(att);
  });

  container.innerHTML = Array.from(seriesMap.values())
    .map(series => {
      series.rounds.sort((a, b) => (a.round_no || 1) - (b.round_no || 1));
      const roundsHtml = series.rounds
        .map(r => {
          const dt = r.created_at ? new Date(r.created_at).toLocaleString() : "";
          const modeLabel = getGrammarAttemptModeLabel(r.attempt_mode);
          const badgeColor =
            r.attempt_mode === "RETRY_WRONG"
              ? "#d97706"
              : r.attempt_mode === "RETRY_ALL"
              ? "#7c3aed"
              : "#2563eb";
          return `
            <div style="background:#fff; border:1px solid #e2e8f0; border-radius:6px; padding:10px; margin-top:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div>
                <span class="tag" style="background:${badgeColor}; color:#fff;">${r.round_no || 1}회차 · ${modeLabel}</span>
                <strong style="margin-left:6px; font-size:15px;">${r.score}점</strong>
                <span style="font-size:12.5px; color:#475569; margin-left:6px;">
                  (정답 ${r.correct_count} / 오답 ${r.wrong_count} / 총 ${r.total_questions}문항 · ${r.elapsed_seconds}초)
                </span>
                <div style="font-size:11.5px; color:#94a3b8; margin-top:2px;">응시일시: ${dt}</div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="secondary" style="padding:4px 9px; font-size:12px;" onclick="viewGrammarAttemptDetail('${r.id}')">상세 정오답</button>
                ${
                  r.wrong_count > 0
                    ? `<button type="button" style="background:#d97706; padding:4px 9px; font-size:12px;" onclick="retryGrammarQuizFromAttempt('${r.id}', 'RETRY_WRONG')">오답 재시험 (${r.wrong_count})</button>`
                    : ""
                }
                <button type="button" style="background:#7c3aed; padding:4px 9px; font-size:12px;" onclick="retryGrammarQuizFromAttempt('${r.id}', 'RETRY_ALL')">전체 재시험</button>
                <button type="button" class="danger" style="padding:4px 8px; font-size:12px;" onclick="deleteSingleGrammarAttempt('${r.id}')">삭제</button>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="word-card" style="background:#f8fafc; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <strong style="font-size:16px; color:#0f172a;">📘 ${series.title}</strong>
              <span class="tag" style="margin-left:6px;">총 ${series.rounds.length}회 응시</span>
            </div>
            <button type="button" class="danger" style="padding:4px 9px; font-size:12px;" onclick="deleteGrammarSeriesRecord('${series.series_id}')">시리즈 전체 삭제</button>
          </div>
          ${roundsHtml}
        </div>
      `;
    })
    .join("");
}

function viewGrammarAttemptDetail(attemptId) {
  const attempt = (window._cachedGrammarAttempts || []).find(a => a.id === attemptId);
  if (!attempt) return;

  const detailBox = document.getElementById("gq-history-detail");
  detailBox.classList.remove("hidden");

  const roundTitle = `${attempt.round_no || 1}회차 · ${getGrammarAttemptModeLabel(attempt.attempt_mode)}`;
  detailBox.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <h4 style="margin:0;">[${attempt.quiz_title || "문법 실전 시험"} - ${roundTitle}] 상세 정오답 내역 (${attempt.score}점)</h4>
      <div style="display:flex; gap:6px;">
        ${
          attempt.wrong_count > 0
            ? `<button type="button" style="background:#d97706; padding:5px 10px; font-size:12px;" onclick="retryGrammarQuizFromAttempt('${attempt.id}', 'RETRY_WRONG')">
                이 회차 틀린 문항만 다시보기 (${attempt.wrong_count}문항)
              </button>`
            : ""
        }
        <button type="button" style="background:#7c3aed; padding:5px 10px; font-size:12px;" onclick="retryGrammarQuizFromAttempt('${attempt.id}', 'RETRY_ALL')">
          이 회차 전체 다시보기
        </button>
      </div>
    </div>
    ${(attempt.detail_results || [])
      .map(
        r => `
        <div class="word-card" style="background:${r.is_correct ? "#f0fdf4" : "#fef2f2"}; border-color:${r.is_correct ? "#bbf7d0" : "#fecaca"};">
          <div>
            <span class="tag" style="background:${r.is_correct ? "#16a34a" : "#dc2626"}; color:#fff;">${r.question_no}번 · ${r.is_correct ? "정답 (O)" : "오답 (X)"}</span>
            ${r.grammar_pattern ? `<span class="pos-badge">${r.grammar_pattern}</span>` : ""}
            <strong style="margin-left:6px; font-size:15px;">${r.completed_sentence}</strong>
          </div>
          ${r.translation_id ? `<div style="font-size:12px; color:#64748b; margin-top:4px;">뜻: ${r.translation_id}</div>` : ""}
          <div style="font-size:13px; margin-top:6px;">
            제출: <b style="color:${r.is_correct ? "#166534" : "#b91c1c"};">${r.user_answer}</b>
            | 정답: <b style="color:#15803d;">${r.correct_answer}</b>
            ${r.explanation ? `<br/><small style="color:#475569;">해설: ${r.explanation}</small>` : ""}
          </div>
        </div>
      `
      )
      .join("")}
  `;
  detailBox.scrollIntoView({ behavior: "smooth" });
}

async function deleteSingleGrammarAttempt(attemptId) {
  if (!confirm("이 회차의 문법 시험 기록을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/ko_grammar_dict/quiz/my-attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("기록 삭제 실패", true);
  showMsg("선택한 회차 기록이 삭제되었습니다.");
  loadMyGrammarQuizHistory();
}

async function deleteGrammarSeriesRecord(seriesId) {
  if (!confirm("이 문법 시험과 연결된 모든 회차 기록을 한꺼번에 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/ko_grammar_dict/quiz/my-series/${seriesId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("시리즈 삭제 실패", true);
  showMsg("연관된 전체 회차 기록이 삭제되었습니다.");
  loadMyGrammarQuizHistory();
}