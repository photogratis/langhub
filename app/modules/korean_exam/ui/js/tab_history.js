/* =========================================================
 * korean_exam/ui/js/tab_history.js
 * 메뉴 2: 내 시험 기록 (회차별 응시 이력 조회, 상세 오답 확인, 재시험, 삭제)
 * ========================================================= */

async function loadMyExamHistory() {
  const container = document.getElementById("ke-history-list");
  const detailBox = document.getElementById("ke-history-detail");
  if (detailBox) detailBox.classList.add("hidden");
  if (!container) return;

  if (!currentUser) {
    container.innerHTML = `
      <div style="text-align:center; padding:24px; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px;">
        <p style="color:#92400e; font-weight:700; margin:0 0 8px 0;">로그인한 회원만 응시 기록 및 오답 반복 재시험 기능을 이용할 수 있습니다.</p>
        <button type="button" style="background:#d97706;" onclick="openAuthModalForExam()">로그인 / 회원가입하기</button>
      </div>
    `;
    return;
  }

  if (typeof fetchExamPointPolicies === "function" && !examPointPolicyCache) {
    await fetchExamPointPolicies();
  }

  const res = await fetch("/api/v1/modules/korean_exam/my-attempts", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    container.innerHTML = `<p style="color:#b91c1c;">시험 기록을 불러오지 못했습니다.</p>`;
    return;
  }

  const attempts = await res.json();
  if (!attempts.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:20px;">아직 응시한 시험 기록이 없습니다.</p>`;
    return;
  }

  window._cachedExamAttempts = attempts;
  const retryCost = typeof getExamActionCost === "function" ? getExamActionCost("RETRY_EXAM") : 0;
  const retryCostTag = retryCost > 0 ? ` (-${retryCost.toLocaleString()}P)` : "";

  const seriesMap = new Map();
  attempts.forEach(a => {
    const sid = a.series_id || a.id;
    if (!seriesMap.has(sid)) {
      seriesMap.set(sid, {
        series_id: sid,
        has_real_series: Boolean(a.series_id),
        exam_title: a.exam_title,
        rounds: [],
      });
    }
    seriesMap.get(sid).rounds.push(a);
  });

  container.innerHTML = Array.from(seriesMap.values())
    .map(group => {
      group.rounds.sort((a, b) => (a.round_no || 1) - (b.round_no || 1));
      const latest = group.rounds[group.rounds.length - 1];

      const roundsHtml = group.rounds
        .map(r => {
          const dt = r.created_at ? new Date(r.created_at).toLocaleString("ko-KR") : "";
          const badgeBg =
            r.attempt_mode === "RETRY_WRONG"
              ? "#fef3c7; color:#92400e"
              : r.attempt_mode === "RETRY_ALL"
              ? "#f3e8ff; color:#6b21a8"
              : "#dbeafe; color:#1e40af";
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 10px; background:#fff; border:1px solid #e2e8f0; border-radius:6px; margin-top:6px;">
              <div style="font-size:13px;">
                <span class="tag" style="background:${badgeBg};">${r.round_no || 1}회차 · ${getAttemptModeLabel(r.attempt_mode)}</span>
                <b style="font-size:15px; color:#1d4ed8; margin:0 6px;">${r.score}점</b>
                <span>(정답 ${r.correct_count}/${r.total_questions} · 오답 ${r.wrong_count}개)</span>
                <span style="color:#64748b; font-size:11.5px; margin-left:6px;">${dt}</span>
              </div>
              <div style="display:flex; gap:5px; flex-wrap:wrap;">
                <button type="button" style="padding:4px 9px; font-size:12px;" onclick="viewAttemptDetailById('${r.id}')">상세 오답</button>
                ${
                  r.wrong_count > 0
                    ? `<button type="button" style="padding:4px 9px; font-size:12px; background:#d97706;" onclick="retryExamFromAttempt('${r.id}', 'RETRY_WRONG')">
                        오답 재시험 (${r.wrong_count}문항${retryCostTag})
                      </button>`
                    : ""
                }
                <button type="button" style="padding:4px 9px; font-size:12px; background:#7c3aed;" onclick="retryExamFromAttempt('${r.id}', 'RETRY_ALL')">
                  전체 재시험${retryCostTag}
                </button>
                <button type="button" class="danger" style="padding:4px 8px; font-size:12px;" onclick="deleteExamAttemptRecord('${r.id}')">회차 삭제</button>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="word-card" style="background:#f8fafc; margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <strong style="font-size:16px; color:#0f172a;">${escapeHtmlAttr(group.exam_title)}</strong>
              <span class="tag" style="margin-left:6px;">총 ${group.rounds.length}회 응시 · 최근 ${latest.score}점</span>
            </div>
            ${
              group.has_real_series
                ? `<button type="button" class="danger" style="padding:4px 9px; font-size:12px;" onclick="deleteExamSeriesRecord('${group.series_id}')">시리즈 전체 삭제</button>`
                : ""
            }
          </div>
          ${roundsHtml}
        </div>
      `;
    })
    .join("");
}

function viewAttemptDetailById(attemptId) {
  const attempt = (window._cachedExamAttempts || []).find(a => a.id === attemptId);
  if (!attempt) return;

  const detailBox = document.getElementById("ke-history-detail");
  if (!detailBox) return;
  detailBox.classList.remove("hidden");

  const retryCost = typeof getExamActionCost === "function" ? getExamActionCost("RETRY_EXAM") : 0;
  const retryCostTag = retryCost > 0 ? ` (-${retryCost.toLocaleString()}P)` : "";

  const roundTitle = `${attempt.round_no || 1}회차 · ${getAttemptModeLabel(attempt.attempt_mode)}`;
  detailBox.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <h4 style="margin:0;">[${escapeHtmlAttr(attempt.exam_title)} - ${roundTitle}] 상세 정오답 내역 (${attempt.score}점)</h4>
      <div style="display:flex; gap:6px;">
        ${
          attempt.wrong_count > 0
            ? `<button type="button" style="background:#d97706; padding:5px 10px; font-size:12px;" onclick="retryExamFromAttempt('${attempt.id}', 'RETRY_WRONG')">
                이 회차 틀린 문항만 다시보기 (${attempt.wrong_count}문항${retryCostTag})
              </button>`
            : ""
        }
        <button type="button" style="background:#7c3aed; padding:5px 10px; font-size:12px;" onclick="retryExamFromAttempt('${attempt.id}', 'RETRY_ALL')">
          이 회차 전체 다시보기${retryCostTag}
        </button>
      </div>
    </div>
    ${(attempt.detail_results || [])
      .map(
        r => `
        <div class="word-card" style="background:${r.is_correct ? "#f0fdf4" : "#fef2f2"}; border-color:${r.is_correct ? "#bbf7d0" : "#fecaca"};">
          <span class="tag" style="background:${r.is_correct ? "#16a34a" : "#dc2626"}; color:#fff;">${r.display_no}번 · ${r.is_correct ? "정답" : "오답"} (${r.earned_points}/${r.max_points}점)</span>
          <strong style="margin-left:6px;">${formatExamRichText(r.prompt_text)}</strong>
          <div style="font-size:13px; margin-top:6px;">
            제출: <b>${formatExamRichText(r.user_answer)}</b> | 정답: <b style="color:#15803d;">${formatExamRichText(r.correct_answer)}</b>
            ${r.explanation ? `<br/><small style="color:#475569;">해설: ${formatExamRichText(r.explanation)}</small>` : ""}
          </div>
        </div>
      `
      )
      .join("")}
  `;
  detailBox.scrollIntoView({ behavior: "smooth" });
}

async function deleteExamAttemptRecord(attemptId) {
  if (!confirm("이 시험 회차 기록을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_exam/my-attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("시험 기록이 삭제되었습니다.");
  loadMyExamHistory();
}

async function deleteExamSeriesRecord(seriesId) {
  if (!confirm("이 시험의 1회차~재시험 전체 기록을 모두 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_exam/my-series/${seriesId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("시리즈 삭제 실패", true);
  showMsg("시험 시리즈 기록이 모두 삭제되었습니다.");
  loadMyExamHistory();
}