/* =========================================================
 * ko_grammar_quiz/ui/js/tab_history.js
 * 메뉴 2: 내 문법 시험 응시 이력 조회 · 상세 정오답 · 삭제
 * ========================================================= */

async function loadMyGrammarQuizHistory() {
  const container = document.getElementById("gq-history-list");
  const detailBox = document.getElementById("gq-history-detail");
  if (!container) return;
  if (detailBox) detailBox.classList.add("hidden");

  if (!currentUser) {
    container.innerHTML = `
      <div style="text-align:center; padding:24px; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px;">
        <p style="color:#92400e; font-weight:700; margin:0 0 8px 0;">로그인한 회원만 문법 시험 응시 기록 및 회차별 오답 복습 이력을 확인할 수 있습니다.</p>
        <button type="button" style="background:#d97706;" onclick="if(typeof openBaseView==='function'){openBaseView('auth');}">로그인 / 회원가입하기</button>
      </div>
    `;
    return;
  }

  const res = await fetch("/api/v1/modules/ko_grammar_quiz/quiz/my-attempts", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    container.innerHTML = `<p style="color:#b91c1c; text-align:center;">시험 기록을 불러오지 못했습니다.</p>`;
    return;
  }

  const attempts = await res.json();
  window._cachedGrammarAttempts = attempts;

  if (!attempts.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:20px;">아직 응시한 문법 시험 기록이 없습니다.</p>`;
    return;
  }

  // series_id 기준으로 묶어 회차별 진행 흐름 표시
  const seriesMap = new Map();
  attempts.forEach(a => {
    const sid = a.series_id || a.id;
    if (!seriesMap.has(sid)) seriesMap.set(sid, []);
    seriesMap.get(sid).push(a);
  });

  const blocks = [];
  seriesMap.forEach((rounds, sid) => {
    rounds.sort((a, b) => (a.round_no || 1) - (b.round_no || 1));
    const latest = rounds[rounds.length - 1];
    const title = latest.quiz_title || "문법 실전 시험";

    const roundRowsHtml = rounds
      .map(r => {
        const dt = r.created_at ? new Date(r.created_at).toLocaleString("ko-KR") : "";
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 10px; background:#fff; border:1px solid #e2e8f0; border-radius:6px; margin-top:6px;">
            <div style="font-size:13px;">
              <span class="tag" style="background:#ede9fe; color:#5b21b6;">${r.round_no || 1}회차 · ${getGrammarAttemptModeLabel(r.attempt_mode)}</span>
              <b style="margin-left:6px; color:#0f172a;">${r.score}점</b>
              <span style="color:#475569;">(${r.correct_count}/${r.total_questions}문항 · ${r.elapsed_seconds}초)</span>
              <small style="color:#94a3b8; margin-left:6px;">${dt}</small>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <button type="button" style="padding:3px 8px; font-size:11.5px;" onclick="viewGrammarAttemptDetail('${r.id}')">상세 해설</button>
              ${
                r.wrong_count > 0
                  ? `<button type="button" style="padding:3px 8px; font-size:11.5px; background:#d97706;" onclick="retryGrammarQuizFromAttempt('${r.id}', 'RETRY_WRONG')">오답 재시험</button>`
                  : ""
              }
              <button type="button" style="padding:3px 8px; font-size:11.5px; background:#7c3aed;" onclick="retryGrammarQuizFromAttempt('${r.id}', 'RETRY_ALL')">전체 재시험</button>
              <button type="button" class="danger" style="padding:3px 8px; font-size:11.5px;" onclick="deleteGrammarAttemptRecord('${r.id}')">삭제</button>
            </div>
          </div>
        `;
      })
      .join("");

    blocks.push(`
      <div class="word-card" style="background:#faf5ff; border-color:#ddd6fe; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <strong style="font-size:15.5px; color:#4c1d95;">${escapeGqHtml(title)}</strong>
            <span class="pos-badge" style="margin-left:6px;">총 ${rounds.length}회 응시</span>
          </div>
          ${
            rounds.length > 1
              ? `<button type="button" class="danger" style="padding:3px 8px; font-size:11px;" onclick="deleteGrammarSeriesRecord('${sid}')">시리즈 전체 삭제</button>`
              : ""
          }
        </div>
        ${roundRowsHtml}
      </div>
    `);
  });

  container.innerHTML = blocks.join("");
}

function viewGrammarAttemptDetail(attemptId) {
  const attempt = (window._cachedGrammarAttempts || []).find(a => String(a.id) === String(attemptId));
  if (!attempt) return;

  const detailBox = document.getElementById("gq-history-detail");
  if (!detailBox) return;
  detailBox.classList.remove("hidden");

  const roundTitle = `${attempt.round_no || 1}회차 · ${getGrammarAttemptModeLabel(attempt.attempt_mode)}`;
  detailBox.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <h4 style="margin:0;">[${escapeGqHtml(attempt.quiz_title || "문법 실전 시험")} - ${roundTitle}] 상세 정오답 내역 (${attempt.score}점)</h4>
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
            ${r.grammar_pattern ? `<span class="pos-badge">${escapeGqHtml(r.grammar_pattern)}</span>` : ""}
            <strong style="margin-left:6px; font-size:15px;">${escapeGqHtml(r.completed_sentence)}</strong>
          </div>
          ${r.translation_id ? `<div style="font-size:12px; color:#64748b; margin-top:4px;">뜻: ${escapeGqHtml(r.translation_id)}</div>` : ""}
          <div style="font-size:13px; margin-top:6px;">
            제출: <b style="color:${r.is_correct ? "#166534" : "#b91c1c"};">${escapeGqHtml(r.user_answer)}</b>
            | 정답: <b style="color:#15803d;">${escapeGqHtml(r.correct_answer)}</b>
            ${r.explanation ? `<br/><small style="color:#475569;">해설: ${escapeGqHtml(r.explanation)}</small>` : ""}
          </div>
        </div>
      `
      )
      .join("")}
  `;
  detailBox.scrollIntoView({ behavior: "smooth" });
}

async function deleteGrammarAttemptRecord(attemptId) {
  if (!confirm("이 시험 회차 기록을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/ko_grammar_quiz/quiz/my-attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("시험 기록이 삭제되었습니다.");
  await loadMyGrammarQuizHistory();
}

async function deleteGrammarSeriesRecord(seriesId) {
  if (!confirm("이 시험 시리즈의 모든 회차 기록을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/ko_grammar_quiz/quiz/my-series/${seriesId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("시리즈 삭제 실패", true);
  showMsg("시리즈 전체 기록이 삭제되었습니다.");
  await loadMyGrammarQuizHistory();
}