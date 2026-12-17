/* =========================================================
 * korean_exam/ui/js/admin_questions.js
 * 메뉴 5: 문제은행 개별 문항 관리 (kq-*) & 객관식 보기 에디터
 * ========================================================= */

var currentChoicesDraft = [];

function toggleQuestionTypeFields() {
  const qType = document.getElementById("kq-type")?.value || "MCQ";
  const mcqArea = document.getElementById("kq-mcq-area");
  const shortArea = document.getElementById("kq-short-area");
  if (mcqArea) mcqArea.classList.toggle("hidden", qType !== "MCQ");
  if (shortArea) shortArea.classList.toggle("hidden", qType !== "SHORT");
}

function renderChoicesEditor(choices = [], correctChoiceId = "1") {
  const container = document.getElementById("kq-choices-list");
  if (!container) return;

  const list =
    Array.isArray(choices) && choices.length > 0
      ? choices
      : [
          { id: "1", text: "", image_url: "", audio_url: "", tts_text: "" },
          { id: "2", text: "", image_url: "", audio_url: "", tts_text: "" },
          { id: "3", text: "", image_url: "", audio_url: "", tts_text: "" },
          { id: "4", text: "", image_url: "", audio_url: "", tts_text: "" },
        ];

  currentChoicesDraft = list.map((c, idx) => ({
    id: String(c.id || idx + 1),
    text: c.text || "",
    image_url: c.image_url || "",
    audio_url: c.audio_url || "",
    tts_text: c.tts_text || "",
  }));

  const selectedCorrect = String(correctChoiceId || currentChoicesDraft[0]?.id || "1");

  container.innerHTML =
    currentChoicesDraft
      .map(
        (ch, idx) => `
      <div style="border:1px solid #e2e8f0; border-radius:6px; padding:8px; margin-bottom:8px; background:#f8fafc;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
          <label style="display:inline-flex; align-items:center; gap:4px; margin:0; cursor:pointer; font-weight:700; color:#1d4ed8;">
            <input type="radio" name="kq-correct-choice" value="${ch.id}" ${ch.id === selectedCorrect ? "checked" : ""} style="width:auto;" />
            정답 ${idx + 1}번
          </label>
          <input type="text" id="kq-ch-text-${idx}" value="${escapeHtmlAttr(ch.text)}" placeholder="보기 ${idx + 1} 텍스트 (밑줄: [u]단어[/u])..." style="flex:1;" />
          ${
            currentChoicesDraft.length > 2
              ? `<button type="button" class="danger" style="padding:3px 7px; font-size:11px;" onclick="removeChoiceRow(${idx})">삭제</button>`
              : ""
          }
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
          <input type="text" id="kq-ch-img-${idx}" value="${escapeHtmlAttr(ch.image_url)}" placeholder="보기 이미지 URL (선택)" style="font-size:12px;" />
          <input type="text" id="kq-ch-aud-${idx}" value="${escapeHtmlAttr(ch.audio_url)}" placeholder="보기 오디오 URL (선택)" style="font-size:12px;" />
          <input type="text" id="kq-ch-tts-${idx}" value="${escapeHtmlAttr(ch.tts_text)}" placeholder="보기 TTS 텍스트 (선택)" style="font-size:12px;" />
        </div>
      </div>
    `
      )
      .join("") +
    `<div style="display:flex; gap:6px; flex-wrap:wrap;">
      <button type="button" class="secondary" style="padding:4px 10px; font-size:12px;" onclick="addChoiceRow()">+ 보기 추가</button>
      <button type="button" class="secondary" style="padding:4px 10px; font-size:12px;" onmousedown="event.preventDefault()" onclick="wrapSelectionWithUnderlineTag('#kexam-sec-questions')"><u>U</u> 선택 글자 밑줄 태그([u])</button>
    </div>`;
}

function syncChoicesDraftFromDom() {
  const checkedRadio = document.querySelector('input[name="kq-correct-choice"]:checked');
  const checkedId = checkedRadio ? checkedRadio.value : currentChoicesDraft[0]?.id || "1";

  currentChoicesDraft = currentChoicesDraft.map((ch, idx) => ({
    id: ch.id,
    text: document.getElementById(`kq-ch-text-${idx}`)?.value || "",
    image_url: document.getElementById(`kq-ch-img-${idx}`)?.value || "",
    audio_url: document.getElementById(`kq-ch-aud-${idx}`)?.value || "",
    tts_text: document.getElementById(`kq-ch-tts-${idx}`)?.value || "",
  }));

  return checkedId;
}

function addChoiceRow() {
  const checkedId = syncChoicesDraftFromDom();
  const nextId = String(currentChoicesDraft.length + 1);
  currentChoicesDraft.push({ id: nextId, text: "", image_url: "", audio_url: "", tts_text: "" });
  renderChoicesEditor(currentChoicesDraft, checkedId);
}

function removeChoiceRow(idx) {
  const checkedId = syncChoicesDraftFromDom();
  currentChoicesDraft.splice(idx, 1);
  currentChoicesDraft = currentChoicesDraft.map((c, i) => ({ ...c, id: String(i + 1) }));
  renderChoicesEditor(currentChoicesDraft, checkedId);
}

async function loadBankQuestionsList(page = 1) {
  currentBankPage = page;
  const q = document.getElementById("kq-search-q")?.value.trim() || "";
  const level = document.getElementById("kq-filter-level")?.value || "";
  const category = document.getElementById("kq-filter-category")?.value || "";

  const params = new URLSearchParams({ page: String(page), page_size: "15" });
  if (q) params.append("q", q);
  if (level) params.append("level", level);
  if (category) params.append("category", category);

  const res = await fetch(`/api/v1/modules/korean_exam/questions?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });
  const container = document.getElementById("ke-bank-list");
  const pagContainer = document.getElementById("ke-bank-pagination");
  if (!container) return;

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    container.innerHTML = `<p style="color:#b91c1c;">${err.detail || "문제은행 문항 조회 실패"}</p>`;
    return;
  }

  const data = await res.json();
  kexamBankQuestions = data.items || [];

  if (!kexamBankQuestions.length) {
    if (pagContainer) pagContainer.innerHTML = "";
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">등록된 시험 문항이 없습니다.</p>`;
    return;
  }

  container.innerHTML = kexamBankQuestions
    .map(item => {
      const grpTitle = item.exam_question_groups?.title;
      return `
        <div class="word-card" style="background:#fff; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div>
              <span class="pos-badge">${item.question_type === "MCQ" ? "객관식" : "주관식"} · ${item.level} · ${item.category}</span>
              <span class="tag">기본 ${item.points || 10}점</span>
              ${grpTitle ? `<span class="tag" style="background:#f3e8ff; color:#6b21a8;">그룹: ${formatExamRichText(grpTitle)}</span>` : ""}
              <strong style="margin-left:6px;">${formatExamRichText(item.prompt_text)}</strong>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button type="button" style="padding:4px 9px; font-size:12px;" onclick="startEditExamQuestion('${item.id}')">수정</button>
              <button type="button" class="danger" style="padding:4px 9px; font-size:12px;" onclick="deleteExamQuestion('${item.id}')">삭제</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  if (pagContainer && typeof renderPaginationBar === "function") {
    pagContainer.innerHTML = renderPaginationBar(
      data.page || 1,
      data.total_pages || 1,
      "loadBankQuestionsList"
    );
  }
}

function startEditExamQuestion(qid) {
  const q = kexamBankQuestions.find(item => String(item.id) === String(qid));
  if (!q) return;

  editingQuestionId = q.id;
  document.getElementById("kq-group-id").value = q.group_id || "";
  document.getElementById("kq-group-order").value = q.group_order || 1;
  document.getElementById("kq-type").value = q.question_type || "MCQ";
  document.getElementById("kq-level").value = q.level || "초급";
  document.getElementById("kq-category").value = q.category || "읽기";
  document.getElementById("kq-points").value = q.points || 10;
  document.getElementById("kq-tags").value = (q.tags || []).join(", ");
  document.getElementById("kq-prompt").value = q.prompt_text || "";
  document.getElementById("kq-passage").value = q.passage_text || "";
  document.getElementById("kq-image").value = q.image_url || "";
  document.getElementById("kq-audio").value = q.audio_url || "";
  document.getElementById("kq-tts").value = q.tts_text || "";
  document.getElementById("kq-explanation").value = q.explanation || "";

  const shuffleEl = document.getElementById("kq-shuffle");
  if (shuffleEl) shuffleEl.checked = q.shuffle_choices !== false;

  toggleQuestionTypeFields();
  if ((q.question_type || "MCQ") === "MCQ") {
    renderChoicesEditor(q.choices || [], q.correct_choice_id || "1");
  } else {
    document.getElementById("kq-short-answers").value = (q.correct_short_answers || []).join(", ");
  }

  document.getElementById("ke-q-form-title").textContent = "시험 문항 수정 중";
  document.getElementById("kq-submit-btn").textContent = "문항 수정 저장";
  document.getElementById("kq-cancel-btn").classList.remove("hidden");
  document.getElementById("ke-q-form-title").scrollIntoView({ behavior: "smooth" });
}

function cancelEditExamQuestion() {
  editingQuestionId = null;
  const submitBtn = document.getElementById("kq-submit-btn");
  if (submitBtn && submitBtn.form) submitBtn.form.reset();

  document.getElementById("kq-type").value = "MCQ";
  toggleQuestionTypeFields();
  renderChoicesEditor([], "1");

  document.getElementById("ke-q-form-title").textContent = "새 시험 문항 등록";
  if (submitBtn) submitBtn.textContent = "문항 저장하기";
  document.getElementById("kq-cancel-btn").classList.add("hidden");
}

async function saveExamQuestion(e) {
  e.preventDefault();
  clearMsg();

  const qType = document.getElementById("kq-type").value;
  const groupId = document.getElementById("kq-group-id").value || null;
  const checkedChoiceId = syncChoicesDraftFromDom();

  const validChoices = currentChoicesDraft.filter(
    c => c.text.trim() || c.image_url.trim() || c.audio_url.trim() || c.tts_text.trim()
  );

  if (qType === "MCQ" && validChoices.length < 2) {
    return showMsg("객관식 문항은 최소 2개 이상의 보기를 입력해야 합니다.", true);
  }

  const shortAnswers = (document.getElementById("kq-short-answers")?.value || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);

  if (qType === "SHORT" && !shortAnswers.length) {
    return showMsg("주관식 정답을 최소 1개 이상 입력해 주세요.", true);
  }

  const body = {
    group_id: groupId,
    group_order: parseInt(document.getElementById("kq-group-order").value, 10) || 1,
    question_type: qType,
    level: document.getElementById("kq-level").value,
    category: document.getElementById("kq-category").value,
    points: parseInt(document.getElementById("kq-points").value, 10) || 10,
    tags: (document.getElementById("kq-tags").value || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean),
    prompt_text: document.getElementById("kq-prompt").value.trim(),
    passage_text: document.getElementById("kq-passage").value.trim(),
    image_url: document.getElementById("kq-image").value.trim(),
    audio_url: document.getElementById("kq-audio").value.trim(),
    tts_text: document.getElementById("kq-tts").value.trim(),
    choices: qType === "MCQ" ? validChoices : [],
    correct_choice_id: qType === "MCQ" ? checkedChoiceId : null,
    shuffle_choices: Boolean(document.getElementById("kq-shuffle")?.checked),
    correct_short_answers: qType === "SHORT" ? shortAnswers : [],
    explanation: document.getElementById("kq-explanation").value.trim(),
  };

  const url = editingQuestionId
    ? `/api/v1/modules/korean_exam/questions/${editingQuestionId}`
    : "/api/v1/modules/korean_exam/questions";

  const res = await fetch(url, {
    method: editingQuestionId ? "PUT" : "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = Array.isArray(data.detail)
      ? data.detail.map(d => d.msg).join(", ")
      : data.detail || "시험 문항 저장에 실패했습니다.";
    return showMsg(errMsg, true);
  }

  cancelEditExamQuestion();
  showMsg("시험 문항이 저장되었습니다.");
  await loadBankQuestionsList(currentBankPage);
}

async function deleteExamQuestion(qid) {
  if (!confirm("이 시험 문항을 문제은행에서 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_exam/questions/${qid}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("문항 삭제 실패", true);
  showMsg("시험 문항이 삭제되었습니다.");
  await loadBankQuestionsList(currentBankPage);
}