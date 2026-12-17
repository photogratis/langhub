/* =========================================================
 * korean_exam/ui/js/tab_take.js
 * 메뉴 1: 시험 응시 (공식 시험지, 랜덤 출제, 공유 링크, 타이머, 채점, 오답 재시험)
 * ========================================================= */

var examPointPoliciesCache = null;

function switchExamSetupMode(mode) {
  const isPaper = mode === "PAPER";
  const paperBox = document.getElementById("kexam-paper-select-box");
  const randomBox = document.getElementById("kexam-random-setup-box");
  const btnPaper = document.getElementById("ke-mode-btn-paper");
  const btnRandom = document.getElementById("ke-mode-btn-random");

  if (paperBox) paperBox.classList.toggle("hidden", !isPaper);
  if (randomBox) randomBox.classList.toggle("hidden", isPaper);
  if (btnPaper) btnPaper.classList.toggle("secondary", !isPaper);
  if (btnRandom) btnRandom.classList.toggle("secondary", isPaper);
}

async function fetchExamPointPolicies() {
  try {
    const res = await fetch("/api/v1/modules/korean_exam/point-policies", {
      headers: getAuthHeaders(false),
    });
    if (res.ok) {
      examPointPoliciesCache = await res.json();
      renderExamPointPolicyBanner();
    }
  } catch (e) {
    console.error("포인트 정책 조회 실패:", e);
  }
}

function getExamActionCost(actionKey) {
  if (!examPointPoliciesCache || !Array.isArray(examPointPoliciesCache.actions)) return 0;
  const found = examPointPoliciesCache.actions.find(a => a.action_key === actionKey);
  return found ? Number(found.cost || 0) : 0;
}

function getExamActionReward(actionKey) {
  if (!examPointPoliciesCache || !Array.isArray(examPointPoliciesCache.actions)) return 0;
  const found = examPointPoliciesCache.actions.find(a => a.action_key === actionKey);
  return found ? Number(found.reward || 0) : 0;
}

function renderExamPointPolicyBanner() {
  const banner = document.getElementById("ke-point-policy-banner");
  if (!banner || !examPointPoliciesCache) return;

  const paperCost = getExamActionCost("PAPER_START");
  const randCost = getExamActionCost("RANDOM_START");
  const retryCost = getExamActionCost("RETRY_EXAM");
  const passReward = getExamActionReward("EXAM_PASS");

  if (paperCost === 0 && randCost === 0 && retryCost === 0 && passReward === 0) {
    banner.innerHTML = "";
    return;
  }

  banner.innerHTML = `
    <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 14px; margin-bottom:12px; font-size:12.5px; color:#334155; display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
      <strong>💰 포인트 안내:</strong>
      <span>공식 시험지 <b>${paperCost > 0 ? `-${paperCost.toLocaleString()}P` : "무료"}</b></span>
      <span>· 랜덤 모의고사 <b>${randCost > 0 ? `-${randCost.toLocaleString()}P` : "무료"}</b></span>
      <span>· 재시험 <b>${retryCost > 0 ? `-${retryCost.toLocaleString()}P` : "무료"}</b></span>
      ${
        passReward > 0
          ? `<span style="color:#15803d;">· 신규 본시험 60점 이상 합격 보상 <b>+${passReward.toLocaleString()}P</b></span>`
          : ""
      }
    </div>
  `;
}

function openAuthModalForExam() {
  if (typeof openAuthModal === "function") {
    openAuthModal("login");
  } else {
    const authBtn = document.querySelector("[onclick*='openAuthModal']");
    if (authBtn) authBtn.click();
    else showMsg("상단 메뉴의 로그인 버튼을 눌러 로그인해 주세요.", true);
  }
}

/* =========================================================
 * 1. 공식 시험지 목록 및 공유 링크 랜딩
 * ========================================================= */
async function loadPublishedExamPapersForStudent() {
  await fetchExamPointPolicies();
  const container = document.getElementById("ke-published-papers-list");
  if (!container) return;

  container.innerHTML = `<p style="color:#64748b; font-size:13px;">시험지 목록을 불러오는 중...</p>`;
  try {
    const res = await fetch("/api/v1/modules/korean_exam/papers", {
      headers: getAuthHeaders(false),
    });
    const papers = res.ok ? await res.json() : [];

    if (!papers.length) {
      container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">현재 공개된 공식 시험지가 없습니다. [조건별 랜덤 출제]를 이용해 보세요.</p>`;
      return;
    }

    const paperCost = getExamActionCost("PAPER_START");
    const passReward = getExamActionReward("EXAM_PASS");

    container.innerHTML = papers
      .map(p => {
        const qCount = (p.items || []).length;
        const mins = Math.round((p.time_limit_seconds || 600) / 60);
        const costTag =
          paperCost > 0
            ? `<span class="tag" style="background:#fee2e2; color:#b91c1c; margin-left:4px;">응시료 -${paperCost.toLocaleString()}P</span>`
            : `<span class="tag" style="background:#e0f2fe; color:#0369a1; margin-left:4px;">무료</span>`;
        const rewardTag =
          passReward > 0
            ? `<span class="tag" style="background:#dcfce7; color:#15803d; margin-left:4px;">합격 +${passReward.toLocaleString()}P</span>`
            : "";

        return `
          <div class="word-card" style="background:#fff; margin-bottom:8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div>
                <span class="pos-badge">${p.level} · ${p.category}</span>
                ${costTag}
                ${rewardTag}
                <strong style="margin-left:6px; font-size:15px; color:#0f172a;">${escapeHtmlAttr(p.title)}</strong>
                ${
                  p.description
                    ? `<div style="font-size:12.5px; color:#475569; margin-top:4px;">${escapeHtmlAttr(p.description)}</div>`
                    : ""
                }
                <div style="font-size:12px; color:#64748b; margin-top:4px;">
                  문항 수: <b>${qCount}문항</b> · 총점: <b>${p.total_points}점</b> · 제한 시간: <b>${mins}분</b> · 출제자: ${escapeHtmlAttr(p.creator_name || "선생님")}
                </div>
              </div>
              <button type="button" style="background:#16a34a; padding:8px 16px;" onclick="startPublishedPaper('${p.id}')">
                ▶ 응시 시작
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  } catch (e) {
    container.innerHTML = `<p style="color:#b91c1c;">시험지 목록을 불러오지 못했습니다.</p>`;
  }
}

async function loadSharedPaperLanding(paperId) {
  await fetchExamPointPolicies();
  const res = await fetch(`/api/v1/modules/korean_exam/papers/${paperId}/info`);
  if (!res.ok) return showMsg("유효하지 않거나 비공개된 시험 링크입니다.", true);

  const info = await res.json();
  const landingEl = document.getElementById("ke-shared-paper-landing");
  if (!landingEl) return;

  const paperCost = getExamActionCost("PAPER_START");
  const passReward = getExamActionReward("EXAM_PASS");

  landingEl.classList.remove("hidden");
  landingEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
      <div>
        <span class="tag" style="background:#2563eb; color:#fff;">공유된 공식 시험지</span>
        <span class="pos-badge">${info.level} · ${info.category}</span>
        ${
          paperCost > 0
            ? `<span class="tag" style="background:#fee2e2; color:#b91c1c;">응시료 -${paperCost.toLocaleString()}P</span>`
            : `<span class="tag" style="background:#e0f2fe; color:#0369a1;">무료 응시</span>`
        }
        ${
          passReward > 0
            ? `<span class="tag" style="background:#dcfce7; color:#15803d;">합격 보상 +${passReward.toLocaleString()}P</span>`
            : ""
        }
        <h3 style="margin:8px 0 4px 0; color:#0f172a;">${escapeHtmlAttr(info.title)}</h3>
        ${
          info.description
            ? `<p style="margin:0 0 8px 0; font-size:13.5px; color:#334155;">${escapeHtmlAttr(info.description)}</p>`
            : ""
        }
        <div style="font-size:13px; color:#475569;">
          문항 수: <b>${info.question_count}문항</b> · 총 배점: <b>${info.total_points}점</b> · 제한 시간: <b>${Math.round((info.time_limit_seconds || 600) / 60)}분</b> · 출제자: ${escapeHtmlAttr(info.creator_name || "선생님")}
        </div>
      </div>
      <button type="button" style="background:#16a34a; padding:12px 20px; font-size:14px;" onclick="confirmAndStartSharedPaper('${info.id}')">
        ▶ 지금 바로 시험 시작하기 ${paperCost > 0 ? `(-${paperCost.toLocaleString()}P)` : ""}
      </button>
    </div>
    ${
      !currentUser
        ? `<div style="margin-top:12px; padding:10px 12px; background:#fffbeb; border:1px solid #fcd34d; border-radius:6px; font-size:12.5px; color:#92400e;">
            ※ 비회원 상태로 응시하면 채점 결과는 확인할 수 있으나 <b>기록이 저장되지 않습니다.</b> 오답 반복 재시험을 원하시면 먼저 로그인해 주세요.
          </div>`
        : ""
    }
  `;
}

function confirmAndStartSharedPaper(paperId) {
  if (!currentUser) {
    const ok = confirm(
      "현재 비회원 상태입니다.\n" +
        "비회원은 시험을 봐도 시험 결과가 저장되지 않으며, 틀린 문제를 반복해서 다시 시험 볼 수 없습니다.\n\n" +
        "[확인]을 누르면 비회원으로 바로 시험을 시작하고,\n" +
        "[취소]를 누르면 먼저 로그인/회원가입을 진행할 수 있습니다."
    );
    if (!ok) {
      openAuthModalForExam();
      return;
    }
  }
  const landingEl = document.getElementById("ke-shared-paper-landing");
  if (landingEl) landingEl.classList.add("hidden");
  startPublishedPaper(paperId, true);
}

/* =========================================================
 * 2. 시험 시작 (공식 시험지 / 조건별 랜덤 / 오답·전체 재시험)
 * ========================================================= */
async function startPublishedPaper(paperId, skipGuestConfirm = false) {
  clearMsg();
  const cost = getExamActionCost("PAPER_START");

  if (cost > 0) {
    if (!currentUser) {
      showMsg(`이 시험은 ${cost.toLocaleString()}P가 필요합니다. 로그인 후 이용해 주세요.`, true);
      openAuthModalForExam();
      return;
    }
    if (!confirm(`이 시험 응시 시 ${cost.toLocaleString()}P가 차감됩니다. 시작하시겠습니까?`)) {
      return;
    }
  } else if (!currentUser && !skipGuestConfirm) {
    const proceed = confirm(
      "현재 비회원 상태입니다.\n" +
        "비회원은 시험을 봐도 시험 결과가 기록되지 않으며, 틀린 문제를 반복해서 다시 시험 볼 수 없습니다.\n\n" +
        "계속 비회원으로 시험을 시작하시겠습니까?"
    );
    if (!proceed) {
      openAuthModalForExam();
      return;
    }
  }

  const res = await fetch(`/api/v1/modules/korean_exam/papers/${paperId}/start`, {
    method: "POST",
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "시험지 로드 실패", true);

  if (data.point_transaction) {
    const tx = data.point_transaction;
    const spent = Number(tx.spent_free || 0) + Number(tx.spent_cash || 0);
    showMsg(`응시료 ${spent.toLocaleString()}P가 차감되었습니다. (남은 잔액: ${Number(tx.total_point || 0).toLocaleString()}P)`);
  }

  _launchLoadedExamPaper(data);
}

async function startKoreanExam(e) {
  e.preventDefault();
  clearMsg();

  const cost = getExamActionCost("RANDOM_START");
  if (cost > 0) {
    if (!currentUser) {
      showMsg(`모의고사 응시는 ${cost.toLocaleString()}P가 필요합니다. 로그인 후 이용해 주세요.`, true);
      openAuthModalForExam();
      return;
    }
    if (!confirm(`모의고사 시작 시 ${cost.toLocaleString()}P가 차감됩니다. 시작하시겠습니까?`)) {
      return;
    }
  } else if (!currentUser) {
    const proceed = confirm(
      "현재 비회원 상태입니다.\n" +
        "비회원은 시험 결과가 저장되지 않으며 오답 재시험 기능을 이용할 수 없습니다.\n\n" +
        "계속 비회원으로 시험을 시작하시겠습니까?"
    );
    if (!proceed) {
      openAuthModalForExam();
      return;
    }
  }

  const body = {
    exam_title: document.getElementById("ke-title").value.trim(),
    level: document.getElementById("ke-level").value || null,
    category: document.getElementById("ke-category").value || null,
    question_type: document.getElementById("ke-qtype").value || null,
    max_questions: parseInt(document.getElementById("ke-max-q").value, 10) || 10,
    time_limit_seconds: (parseInt(document.getElementById("ke-mins").value, 10) || 10) * 60,
    tag: document.getElementById("ke-tag").value.trim() || null,
  };

  const res = await fetch("/api/v1/modules/korean_exam/generate", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "시험지 생성 실패", true);

  if (data.point_transaction) {
    const tx = data.point_transaction;
    const spent = Number(tx.spent_free || 0) + Number(tx.spent_cash || 0);
    showMsg(`응시료 ${spent.toLocaleString()}P가 차감되었습니다. (남은 잔액: ${Number(tx.total_point || 0).toLocaleString()}P)`);
  }

  _launchLoadedExamPaper(data);
}

async function retryExamFromAttempt(attemptId, retryMode) {
  clearMsg();
  const cost = getExamActionCost("RETRY_EXAM");
  if (cost > 0) {
    if (!currentUser) {
      showMsg(`재시험은 ${cost.toLocaleString()}P가 필요합니다. 로그인 후 이용해 주세요.`, true);
      openAuthModalForExam();
      return;
    }
    if (!confirm(`재시험 시작 시 ${cost.toLocaleString()}P가 차감됩니다. 계속하시겠습니까?`)) {
      return;
    }
  }

  if (typeof stopAllExamAudio === "function") stopAllExamAudio();

  const res = await fetch("/api/v1/modules/korean_exam/retry", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ attempt_id: attemptId, retry_mode: retryMode }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "재시험 생성 실패", true);

  if (data.point_transaction) {
    const tx = data.point_transaction;
    const spent = Number(tx.spent_free || 0) + Number(tx.spent_cash || 0);
    showMsg(`재시험 응시료 ${spent.toLocaleString()}P가 차감되었습니다. (남은 잔액: ${Number(tx.total_point || 0).toLocaleString()}P)`);
  }

  switchKexamTab("take");
  _launchLoadedExamPaper(data);
}

/* =========================================================
 * 3. 시험지 렌더링 (그룹 문항 1개 이상일 때 그룹 제목·지시문·지문 노출 + 밑줄 지원)
 * ========================================================= */
function stopExamTimer() {
  if (examTimerInterval) {
    clearInterval(examTimerInterval);
    examTimerInterval = null;
  }
}

function resetKexamToSetup() {
  if (typeof stopAllExamAudio === "function") stopAllExamAudio();
  stopExamTimer();
  currentExamPaper = null;
  examUserAnswers = {};

  document.getElementById("kexam-setup-box").classList.remove("hidden");
  document.getElementById("kexam-play-box").classList.add("hidden");
  document.getElementById("kexam-result-box").classList.add("hidden");
  loadPublishedExamPapersForStudent();
}

function _launchLoadedExamPaper(data) {
  currentExamPaper = data;
  examUserAnswers = {};
  examTotalSeconds = data.time_limit_seconds;
  examRemainingSeconds = data.time_limit_seconds;

  data.sections.forEach(sec => {
    sec.questions.forEach(q => {
      examUserAnswers[q.question_id] = {
        question_id: q.question_id,
        display_no: q.display_no,
        points: q.points,
        selected_choice_id: null,
        short_answer_text: "",
      };
    });
  });

  const roundNo = data.next_round_no || 1;
  const modeLabel = getAttemptModeLabel(data.attempt_mode || "NEW");
  const badgeEl = document.getElementById("ke-round-badge");
  badgeEl.textContent = `${roundNo}회차 · ${modeLabel}`;
  badgeEl.style.background =
    data.attempt_mode === "RETRY_WRONG"
      ? "#d97706"
      : data.attempt_mode === "RETRY_ALL"
      ? "#7c3aed"
      : "#2563eb";

  document.getElementById("ke-play-title").textContent = data.exam_title;
  document.getElementById("kexam-setup-box").classList.add("hidden");
  document.getElementById("kexam-result-box").classList.add("hidden");
  document.getElementById("kexam-play-box").classList.remove("hidden");

  renderExamPaper();
  updateExamProgress();
  startExamCountdown();

  const autoPlayBox = document.getElementById("ke-auto-play");
  if (
    autoPlayBox &&
    autoPlayBox.checked &&
    data.sections.length > 0 &&
    typeof playQuestionSequence === "function"
  ) {
    setTimeout(() => playQuestionSequence(0, 0), 400);
  }
}

function _normalizeExamTitleCompare(str) {
  return stripExamMarkupTags(str)
    .replace(/\s+/g, "")
    .replace(/[.?!~]+$/g, "")
    .trim();
}

function renderExamPaper() {
  const container = document.getElementById("ke-sections-container");
  container.innerHTML = currentExamPaper.sections
    .map((sec, sIdx) => {
      const isGrouped = sec.section_type === "GROUP" && Boolean(sec.group_info);
      const grp = isGrouped ? sec.group_info : null;

      const showGroupTitle =
        grp &&
        grp.title &&
        _normalizeExamTitleCompare(grp.title) !== _normalizeExamTitleCompare(grp.instruction);

      const groupHeaderHtml = grp
        ? `
          <div style="background:#f5f3ff; border:2px solid #c4b5fd; border-radius:8px; padding:14px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
              <div>
                ${
                  showGroupTitle
                    ? `<div style="font-size:12.5px; font-weight:700; color:#6d28d9; margin-bottom:3px;">📁 ${formatExamRichText(grp.title)}</div>`
                    : ""
                }
                <strong style="color:#5b21b6; font-size:15px;">[${sec.range_label}] ${formatExamRichText(grp.instruction)}</strong>
              </div>
              ${
                grp.audio_url || grp.tts_text
                  ? `<button type="button" style="background:#7c3aed; padding:5px 10px; font-size:12px;" onclick='playSingleMediaOrTTS("${grp.audio_url || ""}", ${JSON.stringify(grp.tts_text || "")})'>
                      ▶ 공통 지문 듣기
                    </button>`
                  : ""
              }
            </div>
            ${
              grp.passage_text
                ? `<div style="margin-top:8px; padding:10px; background:#fff; border-radius:6px; font-size:14px; line-height:1.7; white-space:pre-line;">${formatExamRichText(grp.passage_text)}</div>`
                : ""
            }
            ${
              grp.image_url
                ? `<div style="margin-top:8px;"><img src="${grp.image_url}" style="max-width:100%; max-height:260px; border-radius:6px; border:1px solid #ddd6fe;" /></div>`
                : ""
            }
          </div>
        `
        : "";

      const questionsHtml = sec.questions
        .map((q, qIdx) => {
          const hasAnyAudio = Boolean(
            (grp && (grp.audio_url || grp.tts_text)) ||
              q.audio_url ||
              q.tts_text ||
              (q.choices || []).some(c => c.audio_url || c.tts_text)
          );

          const normPrompt = _normalizeExamTitleCompare(q.prompt_text);
          const isSameAsGroup =
            grp &&
            normPrompt &&
            (normPrompt === _normalizeExamTitleCompare(grp.title) ||
              normPrompt === _normalizeExamTitleCompare(grp.instruction));

          const showPromptTitle = !isSameAsGroup && Boolean((q.prompt_text || "").trim());

          return `
            <div class="word-card" style="background:#fff; margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                <div>
                  <span class="tag" style="background:#1e293b; color:#fff;">${q.display_no}번</span>
                  <span class="pos-badge">${q.level} · ${q.category}</span>
                  <span class="tag" style="background:#fef3c7; color:#92400e; margin-left:4px;">배점 ${q.points}점</span>
                </div>
                ${
                  hasAnyAudio
                    ? `<button type="button" style="background:#0284c7; padding:5px 10px; font-size:12px;" onclick="playQuestionSequence(${sIdx}, ${qIdx})">
                        ▶ 문항·보기 순차 듣기
                      </button>`
                    : ""
                }
              </div>

              ${
                showPromptTitle
                  ? `<div style="font-size:16px; font-weight:700; color:#0f172a; margin-bottom:8px; line-height:1.5;">${formatExamRichText(q.prompt_text)}</div>`
                  : ""
              }

              ${
                q.passage_text
                  ? `<div style="padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; font-size:14px; line-height:1.7; margin-bottom:10px; white-space:pre-line;">${formatExamRichText(q.passage_text)}</div>`
                  : ""
              }
              ${
                q.image_url
                  ? `<div style="margin-bottom:10px;"><img src="${q.image_url}" style="max-width:100%; max-height:240px; border-radius:6px; border:1px solid #cbd5e1;" /></div>`
                  : ""
              }

              ${
                q.question_type === "MCQ"
                  ? `
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                      ${(q.choices || [])
                        .map(
                          (ch, cIdx) => `
                          <div
                            id="ke-choice-${q.question_id}-${ch.id}"
                            onclick="selectExamChoice('${q.question_id}', '${ch.id}')"
                            style="border:1px solid #cbd5e1; background:#f8fafc; border-radius:6px; padding:10px; cursor:pointer; transition:0.15s;"
                          >
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                              <span style="font-weight:700; font-size:14px;">${cIdx + 1}. ${formatExamRichText(ch.text || "")}</span>
                              ${
                                ch.audio_url || ch.tts_text
                                  ? `<button type="button" style="padding:3px 7px; font-size:11px; background:#475569;" onclick='event.stopPropagation(); stopAllExamAudio(); audioQueueCancelled=false; playSingleMediaOrTTS("${ch.audio_url || ""}", ${JSON.stringify(ch.tts_text || "")})'>
                                      🔊 듣기
                                    </button>`
                                  : ""
                              }
                            </div>
                            ${
                              ch.image_url
                                ? `<img src="${ch.image_url}" style="max-width:100%; max-height:130px; margin-top:6px; border-radius:4px;" />`
                                : ""
                            }
                          </div>
                        `
                        )
                        .join("")}
                    </div>
                  `
                  : `
                    <div>
                      <label>주관식 답안 입력</label>
                      <input
                        type="text"
                        placeholder="정답을 한국어로 입력하세요..."
                        oninput="updateExamShortAnswer('${q.question_id}', this.value)"
                      />
                    </div>
                  `
              }
            </div>
          `;
        })
        .join("");

      return `<div style="margin-bottom:20px;">${groupHeaderHtml}${questionsHtml}</div>`;
    })
    .join("");

  updateExamProgress();
}

function selectExamChoice(questionId, choiceId) {
  if (!examUserAnswers[questionId]) return;
  examUserAnswers[questionId].selected_choice_id = choiceId;

  document.querySelectorAll(`[id^="ke-choice-${questionId}-"]`).forEach(el => {
    const isPicked = el.id === `ke-choice-${questionId}-${choiceId}`;
    el.style.borderColor = isPicked ? "#2563eb" : "#cbd5e1";
    el.style.background = isPicked ? "#eff6ff" : "#f8fafc";
    el.style.boxShadow = isPicked ? "0 0 0 2px rgba(37,99,235,0.2)" : "none";
  });

  updateExamProgress();
}

function updateExamShortAnswer(questionId, val) {
  if (examUserAnswers[questionId]) {
    examUserAnswers[questionId].short_answer_text = val;
  }
  updateExamProgress();
}

function updateExamProgress() {
  const all = Object.values(examUserAnswers);
  const done = all.filter(
    a => a.selected_choice_id || (a.short_answer_text && a.short_answer_text.trim())
  ).length;
  const progEl = document.getElementById("ke-progress-text");
  if (progEl) progEl.textContent = `${done} / ${all.length} 응답 완료`;
}

function startExamCountdown() {
  stopExamTimer();
  const timerEl = document.getElementById("ke-timer");
  timerEl.textContent = formatMMSS(examRemainingSeconds);
  timerEl.style.color = "#fbbf24";

  examTimerInterval = setInterval(() => {
    examRemainingSeconds -= 1;
    timerEl.textContent = formatMMSS(examRemainingSeconds);
    if (examRemainingSeconds <= 30) timerEl.style.color = "#f87171";

    if (examRemainingSeconds <= 0) {
      stopExamTimer();
      showMsg("제한 시간이 만료되어 답안이 자동 제출됩니다.", true);
      submitKoreanExam(true);
    }
  }, 1000);
}

/* =========================================================
 * 4. 답안 제출 · 채점 결과 및 비회원 결과 이관
 * ========================================================= */
async function submitKoreanExam(isTimeout = false) {
  if (!isTimeout) {
    const all = Object.values(examUserAnswers);
    const unanswered = all.filter(
      a => !a.selected_choice_id && !(a.short_answer_text && a.short_answer_text.trim())
    ).length;
    if (
      unanswered > 0 &&
      !confirm(`아직 작성하지 않은 문항이 ${unanswered}개 있습니다. 제출하시겠습니까?`)
    ) {
      return;
    }
  }

  if (typeof stopAllExamAudio === "function") stopAllExamAudio();
  stopExamTimer();

  const elapsed = Math.max(1, examTotalSeconds - examRemainingSeconds);
  const payload = {
    exam_title: currentExamPaper.exam_title,
    elapsed_seconds: elapsed,
    time_limit_seconds: examTotalSeconds,
    series_id: currentExamPaper.series_id || null,
    attempt_mode: currentExamPaper.attempt_mode || "NEW",
    answers: Object.values(examUserAnswers),
  };

  const res = await fetch("/api/v1/modules/korean_exam/submit", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const result = await res.json();
  if (!res.ok) return showMsg(result.detail || "채점 요청 실패", true);

  lastExamGradeResult = result;

  if (!result.is_saved && !currentUser) {
    try {
      sessionStorage.setItem(GUEST_PENDING_RESULT_KEY, JSON.stringify(result));
    } catch (e) {
      console.warn("비회원 임시 결과 저장 실패:", e);
    }
  }

  renderExamGradeResult(result);
}

function renderExamGradeResult(result) {
  document.getElementById("kexam-play-box").classList.add("hidden");
  document.getElementById("kexam-result-box").classList.remove("hidden");

  const pass = result.score >= 60;
  const rewardTx = result.reward_transaction;
  const rewardHtml = rewardTx
    ? `<div style="margin-top:8px; display:inline-block; background:#dcfce7; color:#15803d; padding:5px 12px; border-radius:999px; font-size:13px; font-weight:700;">
        🎉 합격 보상 +${Number(rewardTx.rewarded_amount || 0).toLocaleString()}P 지급 완료!
      </div>`
    : "";

  const guestNoticeHtml = !result.is_saved
    ? `<div style="margin-top:10px; padding:10px; background:#fffbeb; border:1px solid #fcd34d; border-radius:6px; font-size:13px; color:#92400e;">
        현재 비회원 응시 결과이므로 DB에 영구 저장되지 않았습니다.
        <button type="button" style="margin-left:8px; background:#d97706; padding:4px 10px; font-size:12px;" onclick="openAuthModalForExam()">로그인하여 기록 저장하기</button>
      </div>`
    : "";

  document.getElementById("ke-result-summary").innerHTML = `
    <div style="font-size:13px; color:#475569; margin-bottom:4px;">
      ${result.round_no || 1}회차 · ${getAttemptModeLabel(result.attempt_mode || "NEW")}
    </div>
    <h3 style="margin:0 0 8px 0; color:#0f172a;">${escapeHtmlAttr(result.exam_title)}</h3>
    <div style="font-size:32px; font-weight:900; color:${pass ? "#16a34a" : "#dc2626"};">
      ${result.score}점 <span style="font-size:15px; font-weight:600; color:#334155;">(${result.earned_points} / ${result.total_points}점)</span>
    </div>
    <div style="font-size:14px; color:#334155; margin-top:6px;">
      총 ${result.total_questions}문항 중 <b>정답 ${result.correct_count}개</b> · <b style="color:#dc2626;">오답 ${result.wrong_count}개</b> · 소요 시간 ${formatMMSS(result.elapsed_seconds)}
    </div>
    ${rewardHtml}
    ${guestNoticeHtml}
  `;

  const actionsEl = document.getElementById("ke-result-actions");
  const retryButtons =
    result.is_saved && result.attempt_id
      ? `
        ${
          result.wrong_count > 0
            ? `<button type="button" style="background:#d97706;" onclick="retryExamFromAttempt('${result.attempt_id}', 'RETRY_WRONG')">
                🔁 틀린 문항만 다시 풀기 (${result.wrong_count}문항)
              </button>`
            : ""
        }
        <button type="button" style="background:#7c3aed;" onclick="retryExamFromAttempt('${result.attempt_id}', 'RETRY_ALL')">
          🔄 전체 문항 다시 풀기
        </button>
      `
      : "";

  actionsEl.innerHTML = `
    ${retryButtons}
    <button type="button" class="secondary" onclick="resetKexamToSetup()">목록으로 돌아가기</button>
  `;

  renderExamResultDetails("ALL");
}

function renderExamResultDetails(filterMode) {
  const btnAll = document.getElementById("ke-res-all");
  const btnWrong = document.getElementById("ke-res-wrong");
  if (btnAll) btnAll.classList.toggle("secondary", filterMode !== "ALL");
  if (btnWrong) btnWrong.classList.toggle("secondary", filterMode !== "WRONG");

  const listEl = document.getElementById("ke-result-list");
  if (!listEl || !lastExamGradeResult) return;

  const items = (lastExamGradeResult.detail_results || []).filter(d =>
    filterMode === "WRONG" ? !d.is_correct : true
  );

  if (!items.length) {
    listEl.innerHTML = `<p style="text-align:center; color:#16a34a; padding:20px; font-weight:700;">🎉 틀린 문항이 없습니다!</p>`;
    return;
  }

  listEl.innerHTML = items
    .map(
      d => `
      <div class="word-card" style="border-left:5px solid ${d.is_correct ? "#16a34a" : "#dc2626"}; margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <div>
            <span class="tag" style="background:${d.is_correct ? "#dcfce7; color:#166534" : "#fee2e2; color:#991b1b"};">
              ${d.display_no}번 · ${d.is_correct ? "정답" : "오답"} (${d.points}점)
            </span>
          </div>
        </div>
        <div style="font-weight:700; font-size:15px; color:#0f172a; margin-bottom:6px;">${formatExamRichText(d.prompt_text || "")}</div>
        ${
          d.passage_text
            ? `<div style="padding:8px; background:#f8fafc; border-radius:6px; font-size:13px; margin-bottom:6px; white-space:pre-line;">${formatExamRichText(d.passage_text)}</div>`
            : ""
        }
        <div style="font-size:13.5px; margin-top:4px;">
          내 답안: <b style="color:${d.is_correct ? "#16a34a" : "#dc2626"};">${formatExamRichText(d.user_answer)}</b>
          ${
            !d.is_correct
              ? `&nbsp;|&nbsp; 정답: <b style="color:#16a34a;">${formatExamRichText(d.correct_answer)}</b>`
              : ""
          }
        </div>
        ${
          d.explanation
            ? `<div style="margin-top:8px; padding:8px 10px; background:#eff6ff; border-radius:6px; font-size:13px; color:#1e40af;">
                💡 <b>해설:</b> ${formatExamRichText(d.explanation)}
              </div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

async function claimPendingGuestResult() {
  const raw = sessionStorage.getItem(GUEST_PENDING_RESULT_KEY);
  if (!raw || !currentUser) return;

  try {
    const parsed = JSON.parse(raw);
    const res = await fetch("/api/v1/modules/korean_exam/claim-guest-attempt", {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        exam_title: parsed.exam_title,
        elapsed_seconds: parsed.elapsed_seconds || 0,
        time_limit_seconds: parsed.time_limit_seconds || 600,
        total_questions: parsed.total_questions,
        correct_count: parsed.correct_count,
        wrong_count: parsed.wrong_count,
        earned_points: parsed.earned_points,
        total_points: parsed.total_points,
        score: parsed.score,
        detail_results: parsed.detail_results || [],
      }),
    });

    if (res.ok) {
      sessionStorage.removeItem(GUEST_PENDING_RESULT_KEY);
      showMsg("비회원 상태로 응시했던 시험 기록이 내 계정에 저장되었습니다!");
    }
  } catch (e) {
    console.error("비회원 시험 결과 이관 오류:", e);
  }
}