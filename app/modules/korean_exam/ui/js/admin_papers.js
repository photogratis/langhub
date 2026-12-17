/* =========================================================
 * korean_exam/ui/js/admin_papers.js
 * 공식 시험지 목록 · 제작 · 수정 · 문항 담기(아코디언/호버/순서변경) · QR 공유
 * ========================================================= */

var draggingPaperItemIdx = null;

function buildQuestionDetailPreview(item) {
  if (!item) return "";
  const grpTitle = item.exam_question_groups?.title;
  const grpHtml = grpTitle
    ? `<div style="font-size:11px; color:#6b21a8; font-weight:700; margin-bottom:3px;">📁 그룹: ${escapeHtmlAttr(grpTitle)}</div>`
    : "";

  const tagsHtml =
    Array.isArray(item.tags) && item.tags.length
      ? `<div style="margin-top:3px;">${item.tags
          .map(
            t =>
              `<span class="tag" style="font-size:10.5px; background:#eff6ff; color:#1d4ed8;">#${escapeHtmlAttr(t)}</span>`
          )
          .join(" ")}</div>`
      : "";

  const passageHtml = item.passage_text
    ? `<div style="margin-top:4px; padding:5px 7px; background:#f8fafc; border-left:2px solid #94a3b8; font-size:11.5px; color:#334155; white-space:pre-line; max-height:90px; overflow-y:auto;">${escapeHtmlAttr(item.passage_text)}</div>`
    : "";

  let answerHtml = "";
  if ((item.question_type || "MCQ") === "MCQ" && Array.isArray(item.choices) && item.choices.length) {
    answerHtml = `<div style="margin-top:4px; font-size:11.5px; color:#475569; display:flex; flex-direction:column; gap:2px;">
      ${item.choices
        .map((c, i) => {
          const isAns = String(c.id) === String(item.correct_choice_id);
          const label =
            c.text ||
            (c.image_url
              ? "[이미지 보기]"
              : c.audio_url
              ? "[오디오 보기]"
              : c.tts_text
              ? `[TTS] ${c.tts_text}`
              : "");
          return `<div style="${isAns ? "color:#15803d; font-weight:700;" : ""}">
            ${isAns ? "✔" : "•"} (${i + 1}) ${escapeHtmlAttr(label)}
          </div>`;
        })
        .join("")}
    </div>`;
  } else if (item.question_type === "SHORT" && Array.isArray(item.correct_short_answers)) {
    answerHtml = `<div style="margin-top:4px; font-size:11.5px; color:#15803d; font-weight:700;">
      ✔ 주관식 정답: ${escapeHtmlAttr(item.correct_short_answers.join(", "))}
    </div>`;
  }

  return `${grpHtml}${tagsHtml}${passageHtml}${answerHtml}`;
}

/* =========================================================
 * 1. 좌측: 문제은행 문항 피커
 * ========================================================= */
async function loadPaperPickerQuestions(page = 1) {
  paperPickerPage = page;
  const q = document.getElementById("kp-picker-q")?.value.trim() || "";
  const level = document.getElementById("kp-picker-level")?.value || "";

  const params = new URLSearchParams({ page: String(page), page_size: "15" });
  if (q) params.append("q", q);
  if (level) params.append("level", level);

  const res = await fetch(`/api/v1/modules/korean_exam/questions?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });
  const listEl = document.getElementById("kp-picker-list");
  const pagEl = document.getElementById("kp-picker-pagination");
  if (!listEl) return;

  if (!res.ok) {
    listEl.innerHTML = `<p style="color:#b91c1c; font-size:12px;">문항을 불러오지 못했습니다.</p>`;
    return;
  }

  const data = await res.json();
  paperPickerQuestions = data.items || [];
  const selectedIds = new Set(paperSelectedItems.map(item => String(item.question_id)));

  if (!paperPickerQuestions.length) {
    if (pagEl) pagEl.innerHTML = "";
    listEl.innerHTML = `<p style="color:#64748b; font-size:12px; text-align:center; padding:16px;">검색된 문항이 없습니다.</p>`;
    return;
  }

  listEl.innerHTML = paperPickerQuestions
    .map(item => {
      const isAdded = selectedIds.has(String(item.id));
      const grp = item.exam_question_groups?.title;
      return `
        <div style="border-bottom:1px solid #e2e8f0; padding:8px 4px; display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
          <div style="font-size:12.5px; line-height:1.4; flex:1; min-width:0;">
            <div>
              <span class="pos-badge" style="font-size:10.5px;">${item.level} · ${item.category}</span>
              <span class="tag" style="font-size:10.5px;">기본 ${item.points || 10}점</span>
              ${grp ? `<span style="color:#6b21a8; font-weight:700; font-size:11px;">[${escapeHtmlAttr(grp)}]</span>` : ""}
            </div>
            <div style="font-weight:600; color:#0f172a; margin-top:3px;">${escapeHtmlAttr(item.prompt_text)}</div>
            ${buildQuestionDetailPreview(item)}
          </div>
          <button
            type="button"
            class="${isAdded ? "secondary" : ""}"
            style="padding:5px 9px; font-size:11.5px; white-space:nowrap; flex-shrink:0;"
            onclick="addQuestionToPaper('${item.id}')"
          >
            ${isAdded ? "✓ 담김" : "+ 담기"}
          </button>
        </div>
      `;
    })
    .join("");

  if (pagEl && typeof renderPaginationBar === "function") {
    pagEl.innerHTML = renderPaginationBar(
      data.page || 1,
      data.total_pages || 1,
      "loadPaperPickerQuestions"
    );
  }
}

/* =========================================================
 * 2. 우측: 선택된 문항 리스트 (컴팩트 아코디언 + 호버 미리보기 + 순서 변경)
 * ========================================================= */
function addQuestionToPaper(qid) {
  if (paperSelectedItems.some(it => String(it.question_id) === String(qid))) return;
  const found =
    paperPickerQuestions.find(q => String(q.id) === String(qid)) ||
    kexamBankQuestions.find(q => String(q.id) === String(qid));
  if (!found) return;

  paperSelectedItems.push({
    question_id: String(found.id),
    raw_question: found,
    points: found.points || 10,
    expanded: false,
  });
  renderPaperSelectedItems();
  loadPaperPickerQuestions(paperPickerPage);
}

function removeQuestionFromPaper(idx) {
  hidePaperItemHoverPreview();
  paperSelectedItems.splice(idx, 1);
  renderPaperSelectedItems();
  loadPaperPickerQuestions(paperPickerPage);
}

function movePaperItem(idx, delta) {
  hidePaperItemHoverPreview();
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= paperSelectedItems.length) return;
  const [moved] = paperSelectedItems.splice(idx, 1);
  paperSelectedItems.splice(targetIdx, 0, moved);
  renderPaperSelectedItems();
}

function toggleSelectedPaperItemAccordion(idx) {
  if (!paperSelectedItems[idx]) return;
  paperSelectedItems[idx].expanded = !paperSelectedItems[idx].expanded;
  renderPaperSelectedItems();
}

function updatePaperItemPoints(idx, val) {
  const pts = Math.max(1, parseInt(val, 10) || 1);
  if (paperSelectedItems[idx]) {
    paperSelectedItems[idx].points = pts;
  }
  updatePaperTotalBadge();
}

function updatePaperTotalBadge() {
  const totalPts = paperSelectedItems.reduce(
    (acc, cur) => acc + (parseInt(cur.points, 10) || 0),
    0
  );
  const el = document.getElementById("kp-selected-summary");
  if (el) el.textContent = `총 ${paperSelectedItems.length}문항 · ${totalPts}점`;
}

/* 드래그 앤 드롭 순서 변경 */
function handlePaperItemDragStart(e, idx) {
  draggingPaperItemIdx = idx;
  hidePaperItemHoverPreview();
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  }
  e.currentTarget.style.opacity = "0.5";
}

function handlePaperItemDragOver(e) {
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = "move";
  }
  e.currentTarget.style.borderTop = "2px solid #2563eb";
}

function handlePaperItemDragLeave(e) {
  e.currentTarget.style.borderTop = "";
}

function handlePaperItemDrop(e, targetIdx) {
  e.preventDefault();
  e.currentTarget.style.borderTop = "";
  if (draggingPaperItemIdx === null || draggingPaperItemIdx === targetIdx) return;

  const [moved] = paperSelectedItems.splice(draggingPaperItemIdx, 1);
  paperSelectedItems.splice(targetIdx, 0, moved);
  draggingPaperItemIdx = null;
  renderPaperSelectedItems();
}

function handlePaperItemDragEnd(e) {
  draggingPaperItemIdx = null;
  e.currentTarget.style.opacity = "1";
}

/* 제목 마우스 호버 시 플로팅 상세 미리보기 */
function showPaperItemHoverPreview(e, idx) {
  const item = paperSelectedItems[idx];
  const popover = document.getElementById("kp-hover-preview-popover");
  if (!item || !item.raw_question || !popover) return;
  if (item.expanded) return; // 이미 아코디언으로 펼쳐져 있으면 중복 팝오버 생략

  const q = item.raw_question;
  popover.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
      <span class="pos-badge" style="font-size:10.5px;">${q.question_type === "MCQ" ? "객관식" : "주관식"} · ${q.level} · ${q.category}</span>
      <span style="font-size:11px; color:#64748b;">클릭하여 고정 펼치기</span>
    </div>
    <div style="font-weight:700; font-size:13px; color:#0f172a; margin-bottom:4px;">${idx + 1}번. ${escapeHtmlAttr(q.prompt_text || "")}</div>
    ${buildQuestionDetailPreview(q)}
  `;

  popover.classList.remove("hidden");

  const rect = e.currentTarget.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  let left = rect.left - popRect.width - 12;
  if (left < 12) {
    left = Math.min(window.innerWidth - popRect.width - 12, rect.left);
  }
  let top = rect.top;
  if (top + popRect.height > window.innerHeight - 12) {
    top = Math.max(12, window.innerHeight - popRect.height - 12);
  }

  popover.style.left = `${Math.max(12, left)}px`;
  popover.style.top = `${top}px`;
}

function hidePaperItemHoverPreview() {
  const popover = document.getElementById("kp-hover-preview-popover");
  if (popover) popover.classList.add("hidden");
}

function renderPaperSelectedItems() {
  updatePaperTotalBadge();
  const container = document.getElementById("kp-selected-list");
  if (!container) return;

  if (!paperSelectedItems.length) {
    container.innerHTML = `<p style="color:#64748b; font-size:12px; text-align:center; padding:36px 10px;">좌측 문제은행에서 <b>[+ 담기]</b> 버튼을 눌러 출제할 문항을 추가하세요.</p>`;
    return;
  }

  container.innerHTML = paperSelectedItems
    .map((item, idx) => {
      const q = item.raw_question || {};
      const isExpanded = Boolean(item.expanded);
      const isFirst = idx === 0;
      const isLast = idx === paperSelectedItems.length - 1;

      return `
        <div
          draggable="true"
          ondragstart="handlePaperItemDragStart(event, ${idx})"
          ondragover="handlePaperItemDragOver(event)"
          ondragleave="handlePaperItemDragLeave(event)"
          ondrop="handlePaperItemDrop(event, ${idx})"
          ondragend="handlePaperItemDragEnd(event)"
          style="border:1px solid ${isExpanded ? "#93c5fd" : "#e2e8f0"}; background:${isExpanded ? "#f8fafc" : "#fff"}; border-radius:7px; padding:7px 8px; margin-bottom:6px; transition:0.15s;"
        >
          <!-- 상단 한 줄 컴팩트 헤더 (제목 중심) -->
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
            <div style="display:flex; align-items:center; gap:5px; flex:1; min-width:0;">
              <span title="드래그하여 순서 변경" style="cursor:grab; color:#94a3b8; font-size:13px; user-select:none; padding:0 2px;">☰</span>
              <div style="display:flex; flex-direction:column; gap:1px;">
                <button
                  type="button"
                  class="secondary"
                  title="위로 이동"
                  ${isFirst ? "disabled" : ""}
                  style="padding:0 4px; font-size:9px; line-height:1.2; opacity:${isFirst ? "0.35" : "1"};"
                  onclick="movePaperItem(${idx}, -1)"
                >▲</button>
                <button
                  type="button"
                  class="secondary"
                  title="아래로 이동"
                  ${isLast ? "disabled" : ""}
                  style="padding:0 4px; font-size:9px; line-height:1.2; opacity:${isLast ? "0.35" : "1"};"
                  onclick="movePaperItem(${idx}, 1)"
                >▼</button>
              </div>
              <span class="tag" style="background:#1e293b; color:#fff; font-size:11px; flex-shrink:0;">${idx + 1}번</span>
              <div
                onmouseenter="showPaperItemHoverPreview(event, ${idx})"
                onmouseleave="hidePaperItemHoverPreview()"
                onclick="toggleSelectedPaperItemAccordion(${idx})"
                style="font-size:12.5px; font-weight:600; color:#0f172a; cursor:pointer; flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:${isExpanded ? "normal" : "nowrap"};"
              >
                <span style="color:#2563eb; font-size:11px; margin-right:3px;">${isExpanded ? "▾" : "▸"}</span>
                ${escapeHtmlAttr(q.prompt_text || "(발문 없음)")}
              </div>
            </div>

            <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
              <input
                type="number"
                min="1"
                value="${item.points}"
                title="문항 배점"
                style="width:48px; padding:3px 4px; font-size:12px; text-align:right;"
                onchange="updatePaperItemPoints(${idx}, this.value)"
              />
              <span style="font-size:11px; color:#475569;">점</span>
              <button
                type="button"
                class="danger"
                title="시험지에서 제외"
                style="padding:3px 6px; font-size:11px;"
                onclick="removeQuestionFromPaper(${idx})"
              >✕</button>
            </div>
          </div>

          <!-- 아코디언 상세 영역 (클릭 시 펼침) -->
          ${
            isExpanded
              ? `<div style="margin-top:8px; padding-top:8px; border-top:1px dashed #cbd5e1;">
                  <div style="margin-bottom:4px;">
                    <span class="pos-badge" style="font-size:10.5px;">${q.question_type === "MCQ" ? "객관식" : "주관식"} · ${q.level || "-"} · ${q.category || "-"}</span>
                  </div>
                  ${buildQuestionDetailPreview(q)}
                </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");
}

/* =========================================================
 * 3. 공식 시험지 목록 · 제작 · 수정 · 삭제 · 공유 모달
 * ========================================================= */
function openNewExamPaperEditor() {
  resetExamPaperEditorForm();
  switchKexamTab("paper-editor");
}

function resetExamPaperEditorForm() {
  editingPaperId = null;
  paperSelectedItems = [];
  const submitBtn = document.getElementById("kp-submit-btn");
  if (submitBtn && submitBtn.form) submitBtn.form.reset();

  const titleEl = document.getElementById("ke-paper-form-title");
  if (titleEl) titleEl.textContent = "✏️ 새 공식 시험지 만들기";
  if (submitBtn) submitBtn.textContent = "시험지 저장 및 배포";
  const cancelBtn = document.getElementById("kp-cancel-btn");
  if (cancelBtn) cancelBtn.classList.add("hidden");

  renderPaperSelectedItems();
}

async function saveExamPaper(e) {
  e.preventDefault();
  clearMsg();

  if (!paperSelectedItems.length) {
    return showMsg("시험지에 최소 1문항 이상 담아주세요.", true);
  }

  const body = {
    title: document.getElementById("kp-title").value.trim(),
    description: document.getElementById("kp-desc").value.trim(),
    level: document.getElementById("kp-level").value,
    category: document.getElementById("kp-category").value,
    time_limit_seconds: (parseInt(document.getElementById("kp-mins").value, 10) || 10) * 60,
    is_published: document.getElementById("kp-published").value === "true",
    items: paperSelectedItems.map((it, idx) => ({
      question_id: String(it.question_id),
      points: parseInt(it.points, 10) || 10,
      order_no: idx + 1,
    })),
  };

  const isEditing = Boolean(editingPaperId);
  const url = isEditing
    ? `/api/v1/modules/korean_exam/papers/${editingPaperId}`
    : "/api/v1/modules/korean_exam/papers";

  const res = await fetch(url, {
    method: isEditing ? "PUT" : "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = Array.isArray(data.detail)
      ? data.detail.map(d => d.msg).join(", ")
      : data.detail || `시험지 저장 실패 (HTTP ${res.status})`;
    return showMsg(errMsg, true);
  }

  resetExamPaperEditorForm();
  switchKexamTab("papers");
  showMsg(isEditing ? "시험지가 수정되었습니다!" : "새 시험지가 저장되었습니다!");
}

async function loadManagedExamPapers() {
  const container = document.getElementById("ke-managed-papers-list");
  if (!container) return;

  container.innerHTML = `<p style="color:#64748b; font-size:13px;">시험지 목록을 불러오는 중...</p>`;
  const res = await fetch("/api/v1/modules/korean_exam/papers?include_unpublished=true", {
    headers: getAuthHeaders(false),
  });
  managedPapersCache = res.ok ? await res.json() : [];

  if (!managedPapersCache.length) {
    container.innerHTML = `<div style="text-align:center; padding:28px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; color:#64748b;">
      아직 제작된 시험지가 없습니다. 우측 상단의 <b>[+ 새 시험지 만들기]</b> 버튼을 눌러 시험지를 만들어 보세요.
    </div>`;
    return;
  }

  container.innerHTML = managedPapersCache
    .map(
      p => `
      <div class="word-card" style="margin-bottom:8px; background:#fff;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <span class="tag" style="background:${p.is_published ? "#dcfce7; color:#166534" : "#f1f5f9; color:#475569"};">
              ${p.is_published ? "공개 중" : "비공개"}
            </span>
            <span class="pos-badge">${p.level} · ${p.category}</span>
            <strong style="margin-left:6px; font-size:16px; color:#0f172a;">${escapeHtmlAttr(p.title)}</strong>
            ${
              p.description
                ? `<div style="font-size:12.5px; color:#475569; margin-top:3px;">${escapeHtmlAttr(p.description)}</div>`
                : ""
            }
            <div style="font-size:12px; color:#64748b; margin-top:4px;">
              구성: <b>${(p.items || []).length}문항</b> · 총점: <b>${p.total_points}점</b> · 시간: <b>${Math.round((p.time_limit_seconds || 600) / 60)}분</b> · 출제자: ${escapeHtmlAttr(p.creator_name || "-")}
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" style="padding:5px 10px; font-size:12px; background:#0284c7;" onclick='openExamShareModal("${p.id}", ${JSON.stringify(p.title)})'>🔗 링크·QR 배포</button>
            <button type="button" style="padding:5px 10px; font-size:12px;" onclick="startEditExamPaper('${p.id}')">✏️ 수정</button>
            <button type="button" class="danger" style="padding:5px 10px; font-size:12px;" onclick="deleteExamPaperRecord('${p.id}')">삭제</button>
          </div>
        </div>
      </div>
    `
    )
    .join("");
}

async function startEditExamPaper(paperId) {
  const p = managedPapersCache.find(item => String(item.id) === String(paperId));
  if (!p) return;

  editingPaperId = p.id;
  document.getElementById("kp-title").value = p.title || "";
  document.getElementById("kp-desc").value = p.description || "";
  document.getElementById("kp-level").value = p.level || "혼합";
  document.getElementById("kp-category").value = p.category || "종합";
  document.getElementById("kp-mins").value = Math.round((p.time_limit_seconds || 600) / 60);
  document.getElementById("kp-published").value = p.is_published ? "true" : "false";

  const res = await fetch("/api/v1/modules/korean_exam/questions?page=1&page_size=200", {
    headers: getAuthHeaders(false),
  });
  const qData = res.ok ? await res.json() : { items: [] };
  const qMap = new Map((qData.items || []).map(q => [String(q.id), q]));

  paperSelectedItems = (p.items || [])
    .sort((a, b) => (a.order_no || 1) - (b.order_no || 1))
    .map(it => {
      const found = qMap.get(String(it.question_id)) || {
        id: String(it.question_id),
        prompt_text: "(삭제된 문항)",
        level: "-",
        category: "-",
        question_type: "MCQ",
      };
      return {
        question_id: String(it.question_id),
        raw_question: found,
        points: it.points || 10,
        expanded: false,
      };
    });

  document.getElementById("ke-paper-form-title").textContent = `✏️ 공식 시험지 수정 중: ${p.title}`;
  document.getElementById("kp-submit-btn").textContent = "시험지 수정 저장";
  document.getElementById("kp-cancel-btn").classList.remove("hidden");

  switchKexamTab("paper-editor");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function cancelEditExamPaper() {
  resetExamPaperEditorForm();
  switchKexamTab("papers");
}

async function deleteExamPaperRecord(paperId) {
  if (!confirm("이 시험지를 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_exam/papers/${paperId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("시험지 삭제 실패", true);
  showMsg("시험지가 삭제되었습니다.");
  await loadManagedExamPapers();
}

function openExamShareModal(paperId, paperTitle) {
  const modal = document.getElementById("ke-share-modal");
  if (!modal) {
    return showMsg("공유 모달 UI를 찾을 수 없습니다. 브라우저를 새로고침(Ctrl+Shift+R)해 주세요.", true);
  }
  const shareUrl = `${window.location.origin}${window.location.pathname}?module=korean_exam&paper_id=${paperId}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(shareUrl)}`;

  document.getElementById("ke-share-title").textContent = `🔗 ${paperTitle}`;
  document.getElementById("ke-share-url-input").value = shareUrl;
  document.getElementById("ke-share-qr-img").src = qrUrl;
  document.getElementById("ke-share-qr-download").href = qrUrl;

  modal.classList.remove("hidden");
  modal.style.display = "flex";
}

function copyExamShareUrl() {
  const input = document.getElementById("ke-share-url-input");
  if (!input) return;
  input.select();
  navigator.clipboard?.writeText(input.value);
  showMsg("시험 응시 링크가 클립보드에 복사되었습니다!");
}

function closeExamShareModal() {
  const modal = document.getElementById("ke-share-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.style.display = "none";
}