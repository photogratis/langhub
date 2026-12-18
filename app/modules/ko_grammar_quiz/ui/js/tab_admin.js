/* =========================================================
 * ko_grammar_quiz/ui/js/tab_admin.js
 * 메뉴 3: 관리자 문법 시험 문항 등록 · 수정 · 조회 · 삭제
 * ========================================================= */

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
    formBox.style.background = "#eff6ff";
    formBox.style.borderColor = "#93c5fd";
    formBox.scrollIntoView({ behavior: "smooth" });
  }
  const titleEl = document.getElementById("gq-form-title");
  if (titleEl) {
    titleEl.textContent = "[관리자] 문법 비교 선택 문제 수정 중";
    titleEl.style.color = "#1d4ed8";
  }
  const submitBtn = document.getElementById("gq-submit-btn");
  if (submitBtn) {
    submitBtn.textContent = "문법 시험 문제 수정 완료";
    submitBtn.style.background = "#2563eb";
  }
  const cancelBtn = document.getElementById("gq-cancel-btn");
  if (cancelBtn) cancelBtn.classList.remove("hidden");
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
    titleEl.textContent = "[관리자] 문법 비교 선택 문제 등록 (괄호 자동 인식)";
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
    ? `/api/v1/modules/ko_grammar_quiz/quizzes/${editingGrammarQuizId}`
    : "/api/v1/modules/ko_grammar_quiz/quizzes";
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
  if (typeof loadGrammarDropdownOptionsForQuiz === "function") {
    await loadGrammarDropdownOptionsForQuiz();
  }
}

async function loadAdminGrammarQuizList() {
  const container = document.getElementById("gq-admin-list");
  if (!container) return;

  const q = (document.getElementById("gq-admin-search-q")?.value || "").trim();
  const level = (document.getElementById("gq-admin-filter-level")?.value || "").trim();
  const params = new URLSearchParams();
  if (q) params.append("q", q);
  if (level) params.append("level", level);

  const queryStr = params.toString();
  const url = queryStr
    ? `/api/v1/modules/ko_grammar_quiz/quizzes?${queryStr}`
    : "/api/v1/modules/ko_grammar_quiz/quizzes";

  const res = await fetch(url, { headers: getAuthHeaders(false) });
  if (!res.ok) {
    container.innerHTML = `<p style="font-size:12px; color:#b91c1c; margin:0;">문법 시험 문항을 불러오지 못했습니다. (HTTP ${res.status})</p>`;
    return;
  }

  const list = await res.json();
  loadedGrammarQuizItems = list || [];

  if (!loadedGrammarQuizItems.length) {
    container.innerHTML = `<p style="font-size:12px; color:#6b21a8; margin:0;">등록되거나 검색된 문법 시험 문항이 없습니다.</p>`;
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
              <span class="pos-badge">${escapeGqHtml(item.level)}</span>
              ${gram ? `<span class="tag" style="background:#ede9fe; color:#5b21b6;">${escapeGqHtml(gram.pattern)}</span>` : ""}
              <strong>${escapeGqHtml(item.question_sentence)}</strong>
              <span style="color:#15803d; font-weight:700; margin-left:6px;">✔ 정답: ${escapeGqHtml(item.correct_answer)}</span>
              ${item.translation_id ? `<div style="font-size:12px; color:#64748b; margin-top:2px;">번역: ${escapeGqHtml(item.translation_id)}</div>` : ""}
              ${item.explanation ? `<div style="font-size:12px; color:#475569; margin-top:2px;">해설: ${escapeGqHtml(item.explanation)}</div>` : ""}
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
  const res = await fetch(`/api/v1/modules/ko_grammar_quiz/quizzes/${quizId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("문법 시험 문항이 삭제되었습니다.");
  await loadAdminGrammarQuizList();
  if (typeof loadGrammarDropdownOptionsForQuiz === "function") {
    await loadGrammarDropdownOptionsForQuiz();
  }
}