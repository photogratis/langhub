/* =========================================================
 * korean_exam/ui/js/admin_groups.js
 * 메뉴 6: 공통 지문 그룹 관리 (kg-*)
 * ========================================================= */

async function loadExamGroupsForSelect() {
  const res = await fetch("/api/v1/modules/korean_exam/groups", {
    headers: getAuthHeaders(false),
  });
  kexamGroups = res.ok ? await res.json() : [];

  const sel = document.getElementById("kq-group-id");
  if (sel) {
    sel.innerHTML =
      `<option value="">단독 문항 (그룹 없음)</option>` +
      kexamGroups
        .map(g => `<option value="${g.id}">[${g.level}/${g.category}] ${escapeHtmlAttr(stripExamMarkupTags(g.title))}</option>`)
        .join("");
  }
}

async function loadExamGroupsList() {
  await loadExamGroupsForSelect();
  const container = document.getElementById("ke-groups-list");
  if (!container) return;

  if (!kexamGroups.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">등록된 공통 지문 그룹이 없습니다.</p>`;
    return;
  }

  container.innerHTML = kexamGroups
    .map(
      g => `
      <div class="word-card" style="background:#faf5ff; margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <span class="pos-badge">${g.level} · ${g.category}</span>
            <strong style="margin-left:6px;">${formatExamRichText(g.title)}</strong>
            <span class="tag" style="margin-left:6px;">
              ${g.sample_count > 0 ? `그룹 내 ${g.sample_count}문항 랜덤 추출` : "그룹 전체 출제"}
            </span>
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" style="padding:4px 9px; font-size:12px;" onclick="startEditExamGroup('${g.id}')">수정</button>
            <button type="button" class="danger" style="padding:4px 9px; font-size:12px;" onclick="deleteExamGroup('${g.id}')">삭제</button>
          </div>
        </div>
        <div style="font-size:13px; color:#475569; margin-top:6px;">지시문: ${formatExamRichText(g.instruction)}</div>
        ${
          g.passage_text
            ? `<div style="font-size:12.5px; color:#334155; background:#fff; border:1px solid #e9d5ff; border-radius:6px; padding:8px; margin-top:6px; white-space:pre-line;">${formatExamRichText(g.passage_text)}</div>`
            : ""
        }
      </div>
    `
    )
    .join("");
}

function startEditExamGroup(gid) {
  const g = kexamGroups.find(item => String(item.id) === String(gid));
  if (!g) return;

  editingGroupId = g.id;
  document.getElementById("kg-title").value = g.title || "";
  document.getElementById("kg-level").value = g.level || "초급";
  document.getElementById("kg-category").value = g.category || "읽기";
  document.getElementById("kg-sample").value = g.sample_count || 0;
  document.getElementById("kg-instruction").value = g.instruction || "";
  document.getElementById("kg-passage").value = g.passage_text || "";
  document.getElementById("kg-image").value = g.image_url || "";
  document.getElementById("kg-audio").value = g.audio_url || "";
  document.getElementById("kg-tts").value = g.tts_text || "";
  const tagsEl = document.getElementById("kg-tags");
  if (tagsEl) tagsEl.value = (g.tags || []).join(", ");

  document.getElementById("ke-grp-form-title").textContent = "공통 지문 그룹 수정 중";
  document.getElementById("kg-submit-btn").textContent = "그룹 수정 저장";
  document.getElementById("kg-cancel-btn").classList.remove("hidden");
  document.getElementById("ke-grp-form-title").scrollIntoView({ behavior: "smooth" });
}

function cancelEditExamGroup() {
  editingGroupId = null;
  const submitBtn = document.getElementById("kg-submit-btn");
  if (submitBtn && submitBtn.form) submitBtn.form.reset();

  document.getElementById("ke-grp-form-title").textContent = "새 공통 지문 그룹 등록";
  if (submitBtn) submitBtn.textContent = "그룹 저장하기";
  document.getElementById("kg-cancel-btn").classList.add("hidden");
}

async function saveExamGroup(e) {
  e.preventDefault();
  clearMsg();

  const tagsRaw = document.getElementById("kg-tags")?.value || "";
  const body = {
    title: document.getElementById("kg-title").value.trim(),
    level: document.getElementById("kg-level").value,
    category: document.getElementById("kg-category").value,
    sample_count: parseInt(document.getElementById("kg-sample").value, 10) || 0,
    instruction: document.getElementById("kg-instruction").value.trim(),
    passage_text: document.getElementById("kg-passage").value.trim(),
    image_url: document.getElementById("kg-image").value.trim(),
    audio_url: document.getElementById("kg-audio").value.trim(),
    tts_text: document.getElementById("kg-tts").value.trim(),
    tags: tagsRaw
      .split(",")
      .map(t => t.trim())
      .filter(Boolean),
  };

  const url = editingGroupId
    ? `/api/v1/modules/korean_exam/groups/${editingGroupId}`
    : "/api/v1/modules/korean_exam/groups";

  const res = await fetch(url, {
    method: editingGroupId ? "PUT" : "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return showMsg(data.detail || "문제 그룹 저장에 실패했습니다.", true);
  }

  cancelEditExamGroup();
  showMsg("문제 그룹이 저장되었습니다.");
  await loadExamGroupsList();
}

async function deleteExamGroup(gid) {
  if (!confirm("그룹을 삭제하면 소속된 문항도 함께 삭제될 수 있습니다. 계속할까요?")) return;
  const res = await fetch(`/api/v1/modules/korean_exam/groups/${gid}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("그룹 삭제 실패", true);
  showMsg("문제 그룹이 삭제되었습니다.");
  await loadExamGroupsList();
}