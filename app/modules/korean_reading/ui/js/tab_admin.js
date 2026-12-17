/* =========================================================
 * korean_reading/ui/js/tab_admin.js
 * 메뉴 5: 지문·그룹 관리 (선생님·관리자 전용, 그룹/지문 공유 링크 복사 포함)
 * ========================================================= */

async function loadReadingGroups() {
  const res = await fetch("/api/v1/modules/korean_reading/groups", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error("그룹 목록 조회 실패:", res.status, err);
    return;
  }
  kreadingGroupsCache = await res.json();
  renderGroupDropdowns();
  renderAdminGroupList();
}

function renderGroupDropdowns() {
  const filterSel = document.getElementById("kr-filter-group");
  if (filterSel) {
    const prev = filterSel.value;
    filterSel.innerHTML = `
      <option value="">${tKr("all_groups")}</option>
      <option value="UNGROUPED">${tKr("ungrouped")}</option>
    `;
    kreadingGroupsCache.forEach(g => {
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = `📁 ${getGroupDisplayName(g)} (${formatKrLevel(g.level)})`;
      filterSel.appendChild(opt);
    });
    if ([...filterSel.options].some(o => o.value === prev)) {
      filterSel.value = prev;
    }
  }

  const adminFilterSel = document.getElementById("kr-admin-filter-group");
  if (adminFilterSel) {
    const prev = adminFilterSel.value;
    adminFilterSel.innerHTML = `
      <option value="">${tKr("all_groups_admin")}</option>
      <option value="UNGROUPED">${tKr("ungrouped")}</option>
    `;
    kreadingGroupsCache.forEach(g => {
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = `📁 ${getGroupDisplayName(g)} (${formatKrLevel(g.level)})`;
      adminFilterSel.appendChild(opt);
    });
    if ([...adminFilterSel.options].some(o => o.value === prev)) {
      adminFilterSel.value = prev;
    }
  }

  ["kr-new-group", "kr-edit-group"].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">${tKr("opt_no_group")}</option>`;
    kreadingGroupsCache.forEach(g => {
      const opt = document.createElement("option");
      opt.value = g.id;
      opt.textContent = `${g.title} (${g.level})`;
      sel.appendChild(opt);
    });
    if ([...sel.options].some(o => o.value === prev)) {
      sel.value = prev;
    }
  });
}

function toggleKreadingGroupBox() {
  const body = document.getElementById("kr-group-manager-body");
  if (body) body.classList.toggle("hidden");
}

function resetGroupForm() {
  document.getElementById("kr-grp-edit-id").value = "";
  document.getElementById("kr-grp-title").value = "";
  document.getElementById("kr-grp-title-id").value = "";
  document.getElementById("kr-grp-level").value = "초급";
  document.getElementById("kr-grp-desc").value = "";
  document.getElementById("kr-grp-tags").value = "";
  document.getElementById("kr-btn-grp-cancel").classList.add("hidden");
}

function startEditReadingGroup(groupId) {
  const g = kreadingGroupsCache.find(item => String(item.id) === String(groupId));
  if (!g) return;
  document.getElementById("kr-grp-edit-id").value = g.id;
  document.getElementById("kr-grp-title").value = g.title || "";
  document.getElementById("kr-grp-title-id").value = g.title_id || "";
  document.getElementById("kr-grp-level").value = g.level || "초급";
  document.getElementById("kr-grp-desc").value = g.description || "";
  document.getElementById("kr-grp-tags").value = (g.tags || []).join(", ");
  document.getElementById("kr-btn-grp-cancel").classList.remove("hidden");
}

async function handleSaveReadingGroup(e) {
  e.preventDefault();
  clearMsg();

  const editId = document.getElementById("kr-grp-edit-id").value;
  const payload = {
    title: document.getElementById("kr-grp-title").value.trim(),
    title_id: document.getElementById("kr-grp-title-id").value.trim() || null,
    level: document.getElementById("kr-grp-level").value,
    description: document.getElementById("kr-grp-desc").value.trim(),
    tags: document
      .getElementById("kr-grp-tags")
      .value.split(",")
      .map(t => t.trim())
      .filter(Boolean),
  };

  const url = editId
    ? `/api/v1/modules/korean_reading/groups/${editId}`
    : "/api/v1/modules/korean_reading/groups";
  const method = editId ? "PATCH" : "POST";

  const res = await fetch(url, {
    method,
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "그룹 저장 실패", true);

  resetGroupForm();
  showMsg(editId ? "그룹이 수정되었습니다." : "새 그룹이 생성되었습니다.");
  await loadReadingGroups();
}

function renderAdminGroupList() {
  const listEl = document.getElementById("kr-admin-group-list");
  if (!listEl) return;

  if (!kreadingGroupsCache.length) {
    listEl.innerHTML = `<div style="font-size:12px; color:#64748b;">등록된 그룹이 없습니다.</div>`;
    return;
  }

  listEl.innerHTML = kreadingGroupsCache
    .map(
      g => `
      <div style="background:#fff; border:1px solid #e9d5ff; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
        <div>
          <span class="pos-badge">${formatKrLevel(g.level)}</span>
          <strong style="margin-left:6px;">${g.title}</strong>
          ${g.title_id ? `<span style="font-size:12px; color:#64748b; margin-left:4px;">(${g.title_id})</span>` : ""}
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="secondary" style="padding:4px 8px; font-size:12px;" onclick="copyKreadingShareLink({ group_id: '${g.id}' })">${tKr("btn_copy_link")}</button>
          <button type="button" style="background:#0284c7; padding:4px 8px; font-size:12px;" onclick="startEditReadingGroup('${g.id}')">${tKr("btn_edit")}</button>
          <button type="button" style="background:#dc2626; padding:4px 8px; font-size:12px;" onclick="deleteReadingGroup('${g.id}')">${tKr("btn_delete")}</button>
        </div>
      </div>
    `
    )
    .join("");
}

async function deleteReadingGroup(groupId) {
  if (!confirm("이 그룹을 삭제하시겠습니까? (소속 지문은 단독 지문으로 전환됩니다)")) return;
  const res = await fetch(`/api/v1/modules/korean_reading/groups/${groupId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("그룹 삭제 실패", true);
  showMsg("그룹이 삭제되었습니다.");
  await loadReadingGroups();
  loadAdminReadingPassages(krAdminPage);
}

/* =========================================================
   지문 등록 · 수정 · 삭제
   ========================================================= */
async function handleCreateReadingPassage(e) {
  e.preventDefault();
  clearMsg();

  const group_id = document.getElementById("kr-new-group").value || null;
  const group_order = parseInt(document.getElementById("kr-new-order").value || "1", 10);
  const title = document.getElementById("kr-new-title").value.trim();
  const level = document.getElementById("kr-new-level").value;
  const tags = document
    .getElementById("kr-new-tags")
    .value.split(",")
    .map(t => t.trim())
    .filter(Boolean);
  const content = document.getElementById("kr-new-content").value.trim();

  const res = await fetch("/api/v1/modules/korean_reading/passages", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ group_id, group_order, title, level, tags, content }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "지문 등록 실패", true);

  e.target.reset();
  showMsg("새 읽기 지문이 등록되었습니다.");
  loadAdminReadingPassages(1);
}

function openEditReadingPassage(passageId) {
  const p = kreadingAdminPassagesCache.find(item => String(item.id) === String(passageId));
  if (!p) return;

  document.getElementById("kr-edit-id").value = p.id;
  document.getElementById("kr-edit-group").value = p.group_id || "";
  document.getElementById("kr-edit-order").value = p.group_order || 1;
  document.getElementById("kr-edit-title").value = p.title || "";
  document.getElementById("kr-edit-level").value = p.level || "초급";
  document.getElementById("kr-edit-tags").value = (p.tags || []).join(", ");
  document.getElementById("kr-edit-content").value = p.content || "";

  const box = document.getElementById("kr-edit-passage-box");
  box.classList.remove("hidden");
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeEditReadingPassage() {
  const box = document.getElementById("kr-edit-passage-box");
  if (box) box.classList.add("hidden");
}

async function handleUpdateReadingPassage(e) {
  e.preventDefault();
  clearMsg();

  const passageId = document.getElementById("kr-edit-id").value;
  const group_id = document.getElementById("kr-edit-group").value || null;
  const group_order = parseInt(document.getElementById("kr-edit-order").value || "1", 10);
  const title = document.getElementById("kr-edit-title").value.trim();
  const level = document.getElementById("kr-edit-level").value;
  const tags = document
    .getElementById("kr-edit-tags")
    .value.split(",")
    .map(t => t.trim())
    .filter(Boolean);
  const content = document.getElementById("kr-edit-content").value.trim();

  const res = await fetch(`/api/v1/modules/korean_reading/passages/${passageId}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ group_id, group_order, title, level, tags, content }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "지문 수정 실패", true);

  closeEditReadingPassage();
  showMsg("읽기 지문이 수정되었습니다.");
  loadAdminReadingPassages(krAdminPage);
}

async function loadAdminReadingPassages(page = 1) {
  const container = document.getElementById("kr-admin-passage-list");
  const groupId = document.getElementById("kr-admin-filter-group")?.value || "";
  const q = document.getElementById("kr-admin-filter-q")?.value.trim() || "";

  const params = new URLSearchParams();
  if (groupId) params.append("group_id", groupId);
  if (q) params.append("q", q);

  const res = await fetch(`/api/v1/modules/korean_reading/passages?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (container) {
      container.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:16px;">지문 목록 조회 실패 (${err.detail || `HTTP ${res.status}`})</p>`;
    }
    return;
  }

  const items = await res.json();
  items.sort((a, b) => (a.group_order || 1) - (b.group_order || 1));
  kreadingAdminPassagesCache = items;

  renderAdminReadingPassagesPage(page);
}

function renderAdminReadingPassagesPage(page = 1) {
  krAdminPage = page;
  const pageSize = parseInt(document.getElementById("kr-admin-pagesize")?.value || "10", 10);
  const total = kreadingAdminPassagesCache.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (krAdminPage > totalPages) krAdminPage = totalPages;

  const summaryEl = document.getElementById("kr-admin-summary");
  if (summaryEl) {
    summaryEl.innerHTML = tKr("summary_fmt")(total, krAdminPage, totalPages);
  }

  const container = document.getElementById("kr-admin-passage-list");
  const pagEl = document.getElementById("kr-admin-passage-pagination");

  if (!total) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">${tKr("empty_passages")}</p>`;
    if (pagEl) pagEl.innerHTML = "";
    return;
  }

  const start = (krAdminPage - 1) * pageSize;
  const pagedItems = kreadingAdminPassagesCache.slice(start, start + pageSize);

  container.innerHTML = pagedItems
    .map(p => {
      const grpName = getGroupDisplayName(p.reading_passage_groups);
      return `
        <div class="word-card" style="background:#fff; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:8px;">
          <div>
            <span class="pos-badge">${formatKrLevel(p.level)}</span>
            ${grpName ? `<span class="tag" style="background:#f3e8ff; color:#6b21a8; margin-left:4px;">📁 ${grpName} (#${p.group_order || 1})</span>` : ""}
            <strong style="margin-left:6px;">${p.title}</strong>
            <span style="font-size:12px; color:#64748b; margin-left:6px;">(${p.char_count}음절 · ${p.author_name || "선생님"})</span>
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="secondary" style="padding:6px 10px; font-size:12px;" onclick="copyKreadingShareLink({ passage_id: '${p.id}' })">${tKr("btn_copy_link")}</button>
            <button type="button" style="background:#0284c7; padding:6px 10px; font-size:12px;" onclick="openEditReadingPassage('${p.id}')">${tKr("btn_edit")}</button>
            <button type="button" style="background:#dc2626; padding:6px 10px; font-size:12px;" onclick="deleteReadingPassage('${p.id}')">${tKr("btn_delete")}</button>
          </div>
        </div>
      `;
    })
    .join("");

  if (pagEl && typeof renderPaginationBar === "function") {
    pagEl.innerHTML = renderPaginationBar(krAdminPage, totalPages, "renderAdminReadingPassagesPage");
  }
}

async function deleteReadingPassage(passageId) {
  if (!confirm("이 지문과 연결된 기록을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_reading/passages/${passageId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 권한이 없거나 실패했습니다.", true);
  showMsg("지문이 삭제되었습니다.");
  loadAdminReadingPassages(krAdminPage);
}