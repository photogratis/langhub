/* =========================================================
 * ko_grammar_quiz/ui/widget.js
 * 한국어 문법 시험 코어 상태 · 태그/문법 옵션 로더 · 탭 전환 · 초기화
 * ========================================================= */

var loadedGrammarQuizItems = [];
var editingGrammarQuizId = null;

var gqAvailableTags = [];
var gqSelectedTags = new Set();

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

function escapeGqHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getGrammarAttemptModeLabel(mode) {
  if (mode === "RETRY_WRONG") return "틀린 문항 다시보기";
  if (mode === "RETRY_ALL") return "전체 다시보기";
  return "본시험";
}

async function loadGrammarDropdownOptionsForQuiz() {
  const [dictRes, tagRes] = await Promise.all([
    fetch("/api/v1/modules/ko_grammar_dict/items?page=1&page_size=200", {
      headers: getAuthHeaders(false),
    }),
    fetch("/api/v1/modules/ko_grammar_dict/tags", {
      headers: getAuthHeaders(false),
    }),
  ]);

  if (dictRes.ok) {
    const data = await dictRes.json();
    const items = data.items || [];

    const adminSel = document.getElementById("gq-grammar-id");
    if (adminSel) {
      adminSel.innerHTML =
        `<option value="">일반 문법 문제 (특정 문법 미지정)</option>` +
        items
          .map(
            g =>
              `<option value="${g.id}">[${escapeGqHtml(g.level)}] ${escapeGqHtml(g.pattern)} (${escapeGqHtml(g.meaning_id)})</option>`
          )
          .join("");
    }

    const filterSel = document.getElementById("gq-filter-grammar");
    if (filterSel) {
      filterSel.innerHTML =
        `<option value="">전체 문법 (또는 아래 태그 조합 선택)</option>` +
        items
          .map(g => {
            const cnt = Number(g.quiz_count || 0);
            return `<option value="${g.id}" ${cnt === 0 ? "disabled" : ""}>[${escapeGqHtml(g.level)}] ${escapeGqHtml(g.pattern)} (${escapeGqHtml(g.meaning_id)}) — ${cnt}문제</option>`;
          })
          .join("");
    }
  }

  if (tagRes.ok) {
    gqAvailableTags = (await tagRes.json()) || [];
    if (typeof renderQuizTagChips === "function") {
      renderQuizTagChips();
    }
  }
}

function switchGrammarQuizTab(tab) {
  const isPlay = tab === "PLAY";
  const isHist = tab === "HISTORY";
  const isAdmin = tab === "ADMIN";

  const playView = document.getElementById("gq-view-play");
  const histView = document.getElementById("gq-view-history");
  const adminView = document.getElementById("gq-view-admin");
  if (playView) playView.classList.toggle("hidden", !isPlay);
  if (histView) histView.classList.toggle("hidden", !isHist);
  if (adminView) adminView.classList.toggle("hidden", !isAdmin);

  const pBtn = document.getElementById("gq-tab-play-btn");
  if (pBtn) {
    pBtn.className = isPlay ? "" : "secondary";
    pBtn.style.background = isPlay ? "#7c3aed" : "";
  }

  const hBtn = document.getElementById("gq-tab-history-btn");
  if (hBtn) {
    hBtn.className = isHist ? "" : "secondary";
    hBtn.style.background = isHist ? "#0f766e" : "";
  }

  const aBtn = document.getElementById("gq-tab-admin-btn");
  if (aBtn) {
    const userIsAdmin = currentUser && String(currentUser.grade || "").toUpperCase() === "ADMIN";
    aBtn.className = (isAdmin ? "" : "secondary") + (userIsAdmin ? "" : " hidden");
    aBtn.style.background = isAdmin ? "#1e293b" : "";
  }

  if (isHist && typeof loadMyGrammarQuizHistory === "function") {
    loadMyGrammarQuizHistory();
  } else if (isAdmin && typeof loadAdminGrammarQuizList === "function") {
    loadAdminGrammarQuizList();
  }
}

async function initGrammarQuizModule() {
  editingGrammarQuizId = null;
  gqSelectedTags.clear();
  if (typeof stopGrammarQuizTimer === "function") stopGrammarQuizTimer();
  if (typeof resetGrammarQuizSetup === "function") resetGrammarQuizSetup();

  const isAdmin = currentUser && String(currentUser.grade || "").toUpperCase() === "ADMIN";
  const adminBtn = document.getElementById("gq-tab-admin-btn");
  if (adminBtn) adminBtn.classList.toggle("hidden", !isAdmin);

  switchGrammarQuizTab("PLAY");
  await loadGrammarDropdownOptionsForQuiz();

  // 문법사전에서 [📝 문법 시험] 버튼을 눌러 진입한 경우 해당 문법 자동 선택
  try {
    const presetGrammarId = sessionStorage.getItem("ko_grammar_quiz_preset_grammar_id");
    if (presetGrammarId) {
      sessionStorage.removeItem("ko_grammar_quiz_preset_grammar_id");
      const filterSel = document.getElementById("gq-filter-grammar");
      if (filterSel) filterSel.value = presetGrammarId;
    }
  } catch (e) {
    console.warn(e);
  }
}