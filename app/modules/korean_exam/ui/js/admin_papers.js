/* =========================================================
 * korean_exam/ui/js/admin_papers.js
 * 메뉴 3: 공식 시험지 제작 (kp-*), 문항 선택/배점 설정, 링크·QR 공유 모달
 * ========================================================= */

function buildQuestionDetailPreview(item) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const tagsHtml = tags.length
    ? `<div style="margin-top:3px;">${tags
        .map(t => `<span class="tag" style="font-size:10px; padding:1px 6px;">#${escapeHtmlAttr(t)}</span>`)
        .join("")}</div>`
    : "";

  const passageRaw = (item.passage_text || "").trim();
  const passageHtml = passageRaw
    ? `<div style="font-size:11.5px; color:#475569; background:#f8fafc; border-left:2px solid #94a3b8; padding:3px 6px; margin-top:4px;">
        ${escapeHtmlAttr(passageRaw.length > 90 ? passageRaw.slice(0, 90) + "…" : passageRaw)}
      </div>`
    : "";

  let answerHtml = "";
  if ((item.question_type || "MCQ") === "MCQ" && Array.isArray(item.choices) && item.choices.length) {
    const cid = String(item.correct_choice_id || "");
    const choiceBadges = item.choices
      .map((c, i) => {
        const isAns = String(c.id) === cid;
        const txt = (c.text || "").trim() || (c.image_url ? "[이미지]" : c.audio_url || c.tts_text ? "[음성]" : "");
        return `<span style="display:inline-block; margin-right:6px; ${
          isAns ? "color:#15803d; font-weight:700;" : "color:#64748b;"
        }">${i + 1}) ${escapeHtmlAttr(txt)}${isAns ? " ✓" : ""}</span>`;
      })
      .join("");
    answerHtml = `<div style="font-size:11px; margin-top:4px; line-height:1.4;">${choiceBadges}</div>`;
  } else if (Array.isArray(item.correct_short_answers) && item.correct_short_answers.length) {
    answerHtml = `<div style="font-size:11px; color:#15803d; font-weight:700; margin-top:4px;">
      정답: ${escapeHtmlAttr(item.correct_short_answers.join(", "))}
    </div>`;
  }

  return `${tagsHtml}${passageHtml}${answerHtml}`;
}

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
    listEl.innerHTML = `<p style="color:#b91c1c; font-size:12px;">문항을 불러오지 못했습니다. (HTTP ${res.status})</p>`;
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
              ${grp ? `<span style="color:#6b21a8; font-weight:700; font-size:11px;">[${escapeHtmlAttr(grp)}]</span>` : ""}
            </div>
            <div style="font-weight:600; color:#0f172a; margin-top:2px;">${escapeHtmlAttr(item.prompt_text)}</div>
            ${buildQuestionDetailPreview(item)}
          </div>
          <button
            type="button"
            class="${isAdded ? "secondary" : ""}"
            style="padding:4px 8px; font-size:11.5px; white-space:nowrap; flex-shrink:0;"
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
  });
  renderPaperSelectedItems();
  loadPaperPickerQuestions(paperPickerPage);
}

function removeQuestionFromPaper(idx) {
  paperSelectedItems.splice(idx, 1);
  renderPaperSelectedItems();
  loadPaperPickerQuestions(paperPickerPage);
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

function renderPaperSelectedItems() {
  updatePaperTotalBadge();
  const container = document.getElementById("kp-selected-list");
  if (!container) return;

  if (!paperSelectedItems.length) {
    container.innerHTML = `<p style="color:#64748b; font-size:12px; text-align:center; padding:30px 10px;">좌측 문제은행에서 <b>[+ 담기]</b> 버튼을 눌러 출제할 문항을 추가하세요.</p>`;
    return;
  }

  container.innerHTML = paperSelectedItems
    .map(
      (item, idx) => `
      <div style="border-bottom:1px solid #e2e8f0; padding:8px 4px; display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
        <div style="font-size:12.5px; flex:1; min-width:0;">
          <div><b>${idx + 1}번.</b> ${escapeHtmlAttr(item.raw_question?.prompt_text || "")}</div>
          ${item.raw_question ? buildQuestionDetailPreview(item.raw_question) : ""}
        </div>
        <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
          <input type="number" min="1" value="${item.points}" style="width:54px; padding:3px 5px; font-size:12px;" onchange="updatePaperItemPoints(${idx}, this.value)" />
          <span style="font-size:11px;">점</span>
          <button type="button" class="danger" style="padding:3px 7px; font-size:11px;" onclick="removeQuestionFromPaper(${idx})">✕</button>
        </div>
      </div>
    `
    )
    .join("");
}

async function saveExamPaper(e) {
  e.preventDefault();
  clearMsg();

  if (!paperSelectedItems.length) {
    return showMsg("시험지에 최소 1문항 이상 담아주세요.", true);
  }

  const titleVal = document.getElementById("kp-title")?.value.trim() || "";
  if (!titleVal) {
    return showMsg("시험지 제목을 입력해 주세요.", true);
  }

  const submitBtn = document.getElementById("kp-submit-btn");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "저장 중...";
  }

  const body = {
    title: titleVal,
    description: document.getElementById("kp-desc")?.value.trim() || "",
    level: document.getElementById("kp-level")?.value || "혼합",
    category: document.getElementById("kp-category")?.value || "종합",
    time_limit_seconds: (parseInt(document.getElementById("kp-mins")?.value, 10) || 10) * 60,
    is_published: document.getElementById("kp-published")?.value === "true",
    items: paperSelectedItems.map((it, idx) => ({
      question_id: String(it.question_id),
      points: parseInt(it.points, 10) || 10,
      order_no: idx + 1,
    })),
  };

  try {
    const url = editingPaperId
      ? `/api/v1/modules/korean_exam/papers/${editingPaperId}`
      : "/api/v1/modules/korean_exam/papers";

    const res = await fetch(url, {
      method: editingPaperId ? "PUT" : "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(body),
    });

    const rawText = await res.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch (_) {
      data = { detail: rawText };
    }

    if (!res.ok) {
      const errMsg = Array.isArray(data.detail)
        ? data.detail.map(d => d.msg).join(", ")
        : data.detail || `시험지 저장 실패 (HTTP ${res.status})`;
      return showMsg(errMsg, true);
    }

    cancelEditExamPaper();
    showMsg("시험지가 저장되었습니다!");
    await loadManagedExamPapers();
  } catch (err) {
    console.error("saveExamPaper error:", err);
    showMsg(`시험지 저장 중 오류가 발생했습니다: ${err.message}`, true);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = editingPaperId ? "시험지 수정 저장" : "시험지 저장 및 배포";
    }
  }
}

async function loadManagedExamPapers() {
  const res = await fetch("/api/v1/modules/korean_exam/papers?include_unpublished=true", {
    headers: getAuthHeaders(false),
  });
  managedPapersCache = res.ok ? await res.json() : [];
  const container = document.getElementById("ke-managed-papers-list");
  if (!container) return;

  if (!managedPapersCache.length) {
    container.innerHTML = `<p style="color:#64748b;">아직 제작된 시험지가 없습니다.</p>`;
    return;
  }

  container.innerHTML = managedPapersCache
    .map(
      p => `
      <div class="word-card" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <span class="tag" style="background:${p.is_published ? "#dcfce7; color:#166534" : "#f1f5f9; color:#475569"};">
              ${p.is_published ? "공개 중" : "비공개"}
            </span>
            <span class="pos-badge">${p.level} · ${p.category}</span>
            <strong style="margin-left:6px; font-size:16px;">${escapeHtmlAttr(p.title)}</strong>
            <div style="font-size:12px; color:#64748b; margin-top:4px;">
              구성: ${(p.items || []).length}문항 · 총점: ${p.total_points}점 · 시간: ${Math.round((p.time_limit_seconds || 600) / 60)}분 · 출제자: ${escapeHtmlAttr(p.creator_name || "-")}
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" style="padding:4px 9px; font-size:12px; background:#0284c7;" onclick='openExamShareModal("${p.id}", ${JSON.stringify(p.title)})'>🔗 링크·QR 배포</button>
            <button type="button" style="padding:4px 9px; font-size:12px;" onclick="startEditExamPaper('${p.id}')">수정</button>
            <button type="button" class="danger" style="padding:4px 9px; font-size:12px;" onclick="deleteExamPaperRecord('${p.id}')">삭제</button>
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
      };
    });

  renderPaperSelectedItems();
  loadPaperPickerQuestions(paperPickerPage);

  document.getElementById("ke-paper-form-title").textContent = "공식 시험지 수정 중";
  document.getElementById("kp-submit-btn").textContent = "시험지 수정 저장";
  document.getElementById("kp-cancel-btn").classList.remove("hidden");
  document.getElementById("ke-paper-form-title").scrollIntoView({ behavior: "smooth" });
}

function cancelEditExamPaper() {
  editingPaperId = null;
  paperSelectedItems = [];
  const submitBtn = document.getElementById("kp-submit-btn");
  if (submitBtn && submitBtn.form) submitBtn.form.reset();

  renderPaperSelectedItems();
  loadPaperPickerQuestions(1);

  document.getElementById("ke-paper-form-title").textContent = "새 공식 시험지 만들기";
  if (submitBtn) submitBtn.textContent = "시험지 저장 및 배포";
  document.getElementById("kp-cancel-btn").classList.add("hidden");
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

/* =========================================================
 * 시험지 링크 · QR 공유 모달 제어
 * ========================================================= */
function openExamShareModal(paperId, paperTitle) {
  const modal = document.getElementById("ke-share-modal");
  if (!modal) {
    return showMsg("공유 모달 UI를 찾을 수 없습니다. 브라우저를 새로고침(Ctrl+Shift+R)해 주세요.", true);
  }

  const shareUrl = `${window.location.origin}/?module=korean_exam&paper_id=${encodeURIComponent(paperId)}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(shareUrl)}`;

  const titleEl = document.getElementById("ke-share-title");
  if (titleEl) titleEl.textContent = `[${paperTitle}] 응시 링크 · QR 공유`;

  const urlInput = document.getElementById("ke-share-url-input");
  if (urlInput) urlInput.value = shareUrl;

  const qrImg = document.getElementById("ke-share-qr-img");
  if (qrImg) qrImg.src = qrUrl;

  const qrDown = document.getElementById("ke-share-qr-download");
  if (qrDown) qrDown.href = qrUrl;

  modal.classList.remove("hidden");
  modal.style.display = "flex";
}

function closeExamShareModal() {
  const modal = document.getElementById("ke-share-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.style.display = "none";
}

function copyExamShareUrl() {
  const input = document.getElementById("ke-share-url-input");
  if (!input) return;
  input.select();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(input.value)
      .then(() => showMsg("시험 응시 링크가 클립보드에 복사되었습니다!"))
      .catch(() => {
        document.execCommand("copy");
        showMsg("시험 응시 링크가 복사되었습니다!");
      });
  } else {
    document.execCommand("copy");
    showMsg("시험 응시 링크가 복사되었습니다!");
  }
}