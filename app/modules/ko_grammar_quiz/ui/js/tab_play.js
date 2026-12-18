/* =========================================================
 * ko_grammar_quiz/ui/js/tab_play.js
 * 메뉴 1: 문법 시험 출제(문법별·태그 조합) · 응시 · 타이머 · 채점 · 오답 재시험
 * ========================================================= */

function toggleQuizTagSelection(tag) {
  if (gqSelectedTags.has(tag)) {
    gqSelectedTags.delete(tag);
  } else {
    gqSelectedTags.add(tag);
    // 태그를 선택하면 단일 문법 선택은 자동으로 해제
    const singleSel = document.getElementById("gq-filter-grammar");
    if (singleSel) singleSel.value = "";
  }
  renderQuizTagChips();
}

function clearSelectedQuizTags() {
  gqSelectedTags.clear();
  renderQuizTagChips();
}

function onGrammarSingleFilterChange() {
  const val = document.getElementById("gq-filter-grammar")?.value || "";
  if (val && gqSelectedTags.size > 0) {
    gqSelectedTags.clear();
    renderQuizTagChips();
  }
}

function renderQuizTagChips() {
  const container = document.getElementById("gq-tag-chips-container");
  const infoEl = document.getElementById("gq-selected-tags-info");
  if (!container) return;

  if (infoEl) {
    infoEl.textContent =
      gqSelectedTags.size > 0 ? `(${gqSelectedTags.size}개 태그 선택됨)` : "";
  }

  if (!gqAvailableTags.length) {
    container.innerHTML = `<span style="font-size:12px; color:#94a3b8;">등록된 문법 태그가 없습니다.</span>`;
    return;
  }

  container.innerHTML = gqAvailableTags
    .map(tag => {
      const isSelected = gqSelectedTags.has(tag);
      return `
        <button type="button" onclick='toggleQuizTagSelection(${JSON.stringify(tag)})'
          style="padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; cursor:pointer; border:1.5px solid ${
            isSelected ? "#7c3aed" : "#cbd5e1"
          }; background:${isSelected ? "#7c3aed" : "#f8fafc"}; color:${
            isSelected ? "#fff" : "#334155"
          };">
          #${escapeGqHtml(tag)}
        </button>
      `;
    })
    .join("");
}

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

  const setupBox = document.getElementById("gq-setup-box");
  const playBox = document.getElementById("gq-play-box");
  const resBox = document.getElementById("gq-result-box");
  if (setupBox) setupBox.classList.remove("hidden");
  if (playBox) playBox.classList.add("hidden");
  if (resBox) resBox.classList.add("hidden");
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
  const tags = grammar_id ? [] : Array.from(gqSelectedTags);
  const tag_match_mode = document.getElementById("gq-tag-match-mode")?.value || "ANY";

  const res = await fetch("/api/v1/modules/ko_grammar_quiz/quiz/generate", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      question_count,
      time_limit_seconds,
      level,
      grammar_id,
      tags,
      tag_match_mode,
    }),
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

  const res = await fetch("/api/v1/modules/ko_grammar_quiz/quiz/retry", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "재시험을 생성할 수 없습니다.", true);

  switchGrammarQuizTab("PLAY");
  _launchLoadedGrammarQuizSession(data);
  const titleEl = document.getElementById("grammar-quiz-title");
  if (titleEl) titleEl.scrollIntoView({ behavior: "smooth" });
}

async function retryGrammarQuizFromAttempt(attemptId, retryMode) {
  clearMsg();
  const res = await fetch("/api/v1/modules/ko_grammar_quiz/quiz/retry", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ attempt_id: attemptId, retry_mode: retryMode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "재시험을 불러오지 못했습니다.", true);

  switchGrammarQuizTab("PLAY");
  _launchLoadedGrammarQuizSession(data);
  const titleEl = document.getElementById("grammar-quiz-title");
  if (titleEl) titleEl.scrollIntoView({ behavior: "smooth" });
}

function renderInlineSentenceWithChoices(q) {
  const selected = gqUserSelections[q.question_no] || "";
  const buttonsHtml = (q.options || [])
    .map(opt => {
      const isSelected = selected === opt;
      return `<button type="button" onclick='selectGrammarOption(${q.question_no}, ${JSON.stringify(opt)})' style="display:inline-block; margin:0 3px; padding:4px 12px; border-radius:6px; font-size:16px; font-weight:800; cursor:pointer; border:2px solid ${
        isSelected ? "#7c3aed" : "#94a3b8"
      }; background:${isSelected ? "#7c3aed" : "#f8fafc"}; color:${
        isSelected ? "#fff" : "#1e293b"
      };">${escapeGqHtml(opt)}</button>`;
    })
    .join("<span style='color:#94a3b8; font-weight:700;'> / </span>");

  const parenRegex = /\([^()]+?\/[^()]+?\)/;
  if (parenRegex.test(q.question_sentence)) {
    return q.question_sentence.replace(
      parenRegex,
      `<span style="display:inline-flex; align-items:center; background:#f3e8ff; padding:3px 6px; border-radius:8px; margin:0 4px;">${buttonsHtml}</span>`
    );
  }
  return `${escapeGqHtml(q.question_sentence)}<div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">${buttonsHtml}</div>`;
}

function renderGrammarQuizQuestions() {
  const container = document.getElementById("gq-questions-container");
  if (!container) return;

  container.innerHTML = gqQuestions
    .map(
      q => `
      <div class="word-card" style="background:#fff; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div>
            <span class="tag" style="background:#4c1d95; color:#fff;">문제 ${q.question_no}</span>
            <span class="pos-badge">${escapeGqHtml(q.level)}</span>
            ${
              q.grammar_meaning
                ? `<span class="tag" style="background:#ede9fe; color:#5b21b6;">힌트: ${escapeGqHtml(q.grammar_meaning)}</span>`
                : ""
            }
          </div>
          <small style="color:#64748b;">알맞은 표현을 클릭하세요</small>
        </div>

        <div style="font-size:19px; font-weight:700; color:#0f172a; line-height:1.9; margin:6px 0;">
          ${renderInlineSentenceWithChoices(q)}
        </div>

        ${
          q.translation_id
            ? `<div style="font-size:13px; color:#64748b; margin-top:4px;">뜻: ${escapeGqHtml(q.translation_id)}</div>`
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
    if (
      unanswered > 0 &&
      !confirm(`아직 선택하지 않은 문항이 ${unanswered}개 있습니다. 제출하시겠습니까?`)
    ) {
      return;
    }
  }

  stopGrammarQuizTimer();
  const elapsed_seconds = Math.max(1, gqTotalSeconds - gqRemainingSeconds);
  const answers = gqQuestions.map(q => ({
    question_no: q.question_no,
    quiz_id: q.quiz_id,
    selected_answer: gqUserSelections[q.question_no] || null,
  }));

  const res = await fetch("/api/v1/modules/ko_grammar_quiz/quiz/grade", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      quiz_title: gqCurrentQuizTitle,
      series_id: gqCurrentSeriesId,
      round_no: gqCurrentRoundNo,
      attempt_mode: gqCurrentAttemptMode,
      time_limit_seconds: gqTotalSeconds,
      elapsed_seconds,
      answers,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "채점 중 오류가 발생했습니다.", true);

  gqLastGradedData = data;
  document.getElementById("gq-play-box").classList.add("hidden");
  document.getElementById("gq-result-box").classList.remove("hidden");

  const roundLabel = `${data.round_no || 1}회차 (${getGrammarAttemptModeLabel(data.attempt_mode)})`;
  document.getElementById("gq-result-summary").innerHTML = `
    <div style="font-size:14px; color:#5b21b6; font-weight:700;">${escapeGqHtml(data.quiz_title || "문법 실전 시험")} · [${roundLabel}] 채점 결과</div>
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

  const allBtn = document.getElementById("gq-res-all");
  const wrongBtn = document.getElementById("gq-res-wrong");
  if (allBtn) allBtn.className = filterMode === "ALL" ? "" : "secondary";
  if (wrongBtn) wrongBtn.className = filterMode === "WRONG" ? "" : "secondary";

  const rows =
    filterMode === "WRONG"
      ? (gqLastGradedData.results || []).filter(r => !r.is_correct)
      : gqLastGradedData.results || [];

  const listEl = document.getElementById("gq-result-list");
  if (!listEl) return;

  if (!rows.length) {
    listEl.innerHTML = `<p style="text-align:center; color:#16a34a; font-weight:700; padding:16px;">틀린 문항이 없습니다. 완벽합니다!</p>`;
    return;
  }

  listEl.innerHTML = rows
    .map(
      r => `
      <div class="word-card" style="background:${r.is_correct ? "#f0fdf4" : "#fef2f2"}; border-color:${r.is_correct ? "#bbf7d0" : "#fecaca"};">
        <div>
          <span class="tag" style="background:${r.is_correct ? "#16a34a" : "#dc2626"}; color:#fff;">${r.question_no}번 · ${r.is_correct ? "정답 (O)" : "오답 (X)"}</span>
          ${r.grammar_pattern ? `<span class="pos-badge">${escapeGqHtml(r.grammar_pattern)}</span>` : ""}
          <strong style="margin-left:6px; font-size:16px;">${escapeGqHtml(r.completed_sentence)}</strong>
        </div>
        ${r.translation_id ? `<div style="font-size:12px; color:#64748b; margin-top:4px;">뜻: ${escapeGqHtml(r.translation_id)}</div>` : ""}
        <div style="font-size:13px; margin-top:6px;">
          내 선택: <b style="color:${r.is_correct ? "#166534" : "#b91c1c"};">${escapeGqHtml(r.user_answer)}</b>
          &nbsp;|&nbsp; 정답: <b style="color:#15803d;">${escapeGqHtml(r.correct_answer)}</b>
          ${r.explanation ? `<div style="margin-top:4px; color:#475569;">해설: ${escapeGqHtml(r.explanation)}</div>` : ""}
        </div>
      </div>
    `
    )
    .join("");
}