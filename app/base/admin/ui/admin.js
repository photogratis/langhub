var adminCachedModules = [];
var adminCachedUsers = [];
var adminCachedGrades = [];
var adminCachedForbidden = [];

var currentAdminModPage = 1;
var currentAdminUserPage = 1;
var currentAdminGradePage = 1;
var currentAdminFnPage = 1;

var profilePointsAssetsLoaded = false;
var adminPointsAssetsLoaded = false;

function loadExternalScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const cleanKey = src.split("?")[0];
    if (document.querySelector(`script[data-dynamic-src="${cleanKey}"]`)) {
      return resolve();
    }
    const s = document.createElement("script");
    s.src = src;
    s.dataset.dynamicSrc = cleanKey;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`스크립트 로드 실패: ${src}`));
    document.body.appendChild(s);
  });
}

async function ensureProfilePointsAssets() {
  if (profilePointsAssetsLoaded) return;
  const slot = document.getElementById("profile-points-slot");
  if (slot && !slot.innerHTML.trim()) {
    const htmlRes = await fetch("/static/base/admin/profile_points.html?v=" + Date.now());
    if (htmlRes.ok) {
      slot.innerHTML = await htmlRes.text();
    } else {
      console.error("profile_points.html 로드 실패:", htmlRes.status);
    }
  }
  await loadExternalScriptOnce("/static/base/admin/profile_points.js?v=" + Date.now());
  profilePointsAssetsLoaded = true;
}

async function ensureAdminPointsAssets() {
  if (adminPointsAssetsLoaded) return;
  const slot = document.getElementById("admin-points-slot");
  if (slot && !slot.innerHTML.trim()) {
    const htmlRes = await fetch("/static/base/admin/admin_points.html?v=" + Date.now());
    if (htmlRes.ok) {
      slot.innerHTML = await htmlRes.text();
    } else {
      console.error("admin_points.html 로드 실패:", htmlRes.status);
    }
  }
  await loadExternalScriptOnce("/static/base/admin/admin_points.js?v=" + Date.now());
  adminPointsAssetsLoaded = true;
}

async function initAdminView(initialTab = "profile") {
  if (!currentUser) return openBaseView("auth");

  renderMyProfileSummary();
  await ensureProfilePointsAssets();
  if (typeof loadMyProfilePoints === "function") {
    loadMyProfilePoints();
  }

  const isAdmin = currentUser.grade === "ADMIN";
  document.querySelectorAll(".admin-tab-only").forEach(el => {
    el.classList.toggle("hidden", !isAdmin);
  });

  if (!isAdmin) {
    switchAdminTab("profile");
    return;
  }

  const [modRes, gradeRes, userRes, fnRes] = await Promise.all([
    fetch("/api/v1/admin/modules", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/admin/grades", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/admin/users", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/admin/forbidden-nicknames", { headers: getAuthHeaders(false) }),
  ]);

  adminCachedModules = modRes.ok ? await modRes.json() : [];
  adminCachedGrades = gradeRes.ok ? await gradeRes.json() : [];
  adminCachedUsers = userRes.ok ? await userRes.json() : [];
  adminCachedForbidden = fnRes.ok ? await fnRes.json() : [];

  const gradeFilter = document.getElementById("admin-user-grade-filter");
  if (gradeFilter) {
    gradeFilter.innerHTML =
      `<option value="">전체 등급</option>` +
      adminCachedGrades.map(g => `<option value="${g.code}">${g.name} (${g.code})</option>`).join("");
  }

  switchAdminTab(initialTab);
}

function renderMyProfileSummary() {
  document.getElementById("my-profile-card").innerHTML = `
    <div style="font-size:14px; line-height:1.8;">
      <div><b>닉네임:</b> ${currentUser.nickname}</div>
      <div><b>이메일:</b> ${currentUser.email}</div>
      <div><b>현재 등급:</b> <span class="tag">${currentUser.grade}</span></div>
    </div>
  `;
  const nickInput = document.getElementById("profile-new-nickname");
  if (nickInput) nickInput.value = currentUser.nickname;
}

async function switchAdminTab(tabName) {
  clearMsg();
  ["profile", "modules", "users", "grades", "forbidden", "points"].forEach(t => {
    const sec = document.getElementById(`admin-sec-${t}`);
    const btn = document.getElementById(`btn-subtab-${t}`);
    if (sec) sec.classList.toggle("hidden", t !== tabName);
    if (btn) btn.classList.toggle("active", t === tabName);
  });

  if (tabName === "profile") {
    await ensureProfilePointsAssets();
    if (typeof loadMyProfilePoints === "function") loadMyProfilePoints();
  } else if (tabName === "modules") {
    renderAdminModulesPage(currentAdminModPage);
  } else if (tabName === "users") {
    renderAdminUsersPage(currentAdminUserPage);
  } else if (tabName === "grades") {
    renderAdminGradesPage(currentAdminGradePage);
  } else if (tabName === "forbidden") {
    renderForbiddenNicknamesPage(currentAdminFnPage);
  } else if (tabName === "points") {
    await ensureAdminPointsAssets();
    if (typeof initAdminPointsTab === "function") initAdminPointsTab();
  }
}

/* =========================================================
   [내 정보: 닉네임 변경 및 비밀번호 변경]
========================================================= */
async function handleUpdateMyNickname(e) {
  e.preventDefault();
  const nickname = document.getElementById("profile-new-nickname").value;
  const res = await fetch("/api/v1/users/me/nickname", {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ nickname }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "닉네임 변경 실패", true);

  currentUser.nickname = data.nickname;
  renderMyProfileSummary();
  if (typeof checkCurrentUser === "function") await checkCurrentUser();
  showMsg("닉네임이 변경되었습니다.");
}

async function handleChangeMyPassword(e) {
  e.preventDefault();
  const current_password = document.getElementById("profile-cur-pw").value;
  const new_password = document.getElementById("profile-new-pw").value;
  const new_password_confirm = document.getElementById("profile-new-pw-confirm").value;

  const res = await fetch("/api/v1/users/me/password", {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ current_password, new_password, new_password_confirm }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "비밀번호 변경 실패", true);

  e.target.reset();
  showMsg("비밀번호가 변경되었습니다.");
}

/* =========================================================
   [도구 관리]
========================================================= */
function renderAdminModulesPage(page = 1) {
  currentAdminModPage = page;
  const pageSize = 15;
  const total = adminCachedModules.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const paged = adminCachedModules.slice(start, start + pageSize);

  const summary = document.getElementById("admin-mod-summary");
  if (summary) summary.innerHTML = `전체 <b>${total}</b>개 도구 (${page} / ${totalPages} 페이지)`;

  const tbody = document.getElementById("admin-module-list");
  if (!tbody) return;

  tbody.innerHTML = paged
    .map(m => `
      <tr>
        <td>
          <div style="font-size:11px; color:#64748b; margin-bottom:2px;">ID: ${m.module_id}</div>
          <input type="text" id="mod-name-${m.module_id}" value="${(m.name || "").replace(/"/g, "&quot;")}" placeholder="한국어 제목" style="margin-bottom:4px;" />
          <input type="text" id="mod-name-id-${m.module_id}" value="${(m.name_id || "").replace(/"/g, "&quot;")}" placeholder="인도네시아어 제목" />
        </td>
        <td>
          <input type="text" id="mod-desc-${m.module_id}" value="${(m.description || "").replace(/"/g, "&quot;")}" placeholder="한국어 설명" style="margin-bottom:4px;" />
          <input type="text" id="mod-desc-id-${m.module_id}" value="${(m.description_id || "").replace(/"/g, "&quot;")}" placeholder="인도네시아어 설명" />
        </td>
        <td style="text-align:center;">
          <input type="checkbox" id="mod-en-${m.module_id}" ${m.is_enabled ? "checked" : ""} style="width:auto;" />
        </td>
        <td>
          <select id="mod-acc-${m.module_id}">
            <option value="PUBLIC" ${m.access_type === "PUBLIC" ? "selected" : ""}>전체 공개</option>
            <option value="MEMBER" ${m.access_type === "MEMBER" ? "selected" : ""}>로그인 회원</option>
            <option value="GRADE" ${m.access_type === "GRADE" ? "selected" : ""}>회원 (등급지정)</option>
          </select>
        </td>
        <td>
          <input type="text" id="mod-gr-${m.module_id}" value="${(m.allowed_grades || []).join(", ")}" placeholder="예: VIP, ADMIN" />
        </td>
        <td style="font-size:11.5px;">
          <div style="margin-bottom:4px;">
            <span style="color:#dc2626; font-weight:700;">이용료(P):</span>
            <input type="number" id="mod-cost-${m.module_id}" min="0" value="${Number(m.cost_points || 0)}" style="padding:3px 6px; margin-top:2px;" />
          </div>
          <div style="margin-bottom:4px;">
            <label style="display:inline-flex; align-items:center; gap:4px; margin:0; font-weight:400; cursor:pointer;">
              <input type="checkbox" id="mod-allow-free-${m.module_id}" ${m.allow_free_points !== false ? "checked" : ""} style="width:auto;" />
              무료P 차감 허용
            </label>
          </div>
          <div>
            <span style="color:#16a34a; font-weight:700;">완료보상(P):</span>
            <input type="number" id="mod-reward-${m.module_id}" min="0" value="${Number(m.reward_points || 0)}" style="padding:3px 6px; margin-top:2px;" />
          </div>
        </td>
        <td>
          <button type="button" onclick="saveModulePolicy('${m.module_id}')">저장</button>
        </td>
      </tr>
    `)
    .join("");

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("admin-mod-pagination", page, totalPages, "renderAdminModulesPage");
  }
}

async function saveModulePolicy(moduleId) {
  const payload = {
    custom_name: document.getElementById(`mod-name-${moduleId}`).value,
    custom_name_id: document.getElementById(`mod-name-id-${moduleId}`).value,
    custom_description: document.getElementById(`mod-desc-${moduleId}`).value,
    custom_description_id: document.getElementById(`mod-desc-id-${moduleId}`).value,
    is_enabled: document.getElementById(`mod-en-${moduleId}`).checked,
    access_type: document.getElementById(`mod-acc-${moduleId}`).value,
    allowed_grades: document.getElementById(`mod-gr-${moduleId}`).value.split(",").map(s => s.trim()).filter(Boolean),
    cost_points: parseInt(document.getElementById(`mod-cost-${moduleId}`).value || "0", 10),
    allow_free_points: document.getElementById(`mod-allow-free-${moduleId}`).checked,
    reward_points: parseInt(document.getElementById(`mod-reward-${moduleId}`).value || "0", 10),
  };

  const res = await fetch(`/api/v1/admin/modules/${moduleId}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "도구 설정 저장 실패", true);

  const target = adminCachedModules.find(m => m.module_id === moduleId);
  if (target) {
    target.cost_points = payload.cost_points;
    target.allow_free_points = payload.allow_free_points;
    target.reward_points = payload.reward_points;
  }

  if (typeof fetchToolsList === "function") await fetchToolsList();
  showMsg("도구 및 포인트 정책이 저장되었습니다.");
}

/* =========================================================
   [회원 관리]
========================================================= */
function renderAdminUsersPage(page = 1) {
  currentAdminUserPage = page;
  const pageSize = 20;
  const kw = (document.getElementById("admin-user-search")?.value || "").trim().toLowerCase();
  const gf = document.getElementById("admin-user-grade-filter")?.value || "";

  const filtered = adminCachedUsers.filter(u => {
    if (gf && u.grade !== gf) return false;
    if (!kw) return true;
    return (u.email || "").toLowerCase().includes(kw) || (u.nickname || "").toLowerCase().includes(kw);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const pagedItems = filtered.slice(start, start + pageSize);

  const summary = document.getElementById("admin-user-summary");
  if (summary) summary.innerHTML = `전체 <b>${total}</b>명 회원 (${page} / ${totalPages} 페이지)`;

  const tbody = document.getElementById("admin-user-list");
  if (!tbody) return;

  if (!pagedItems.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b; padding:18px;">조건에 일치하는 회원이 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = pagedItems
      .map(u => `
        <tr>
          <td>${u.email}</td>
          <td><b>${u.nickname}</b></td>
          <td>
            <select id="u-gr-${u.id}">
              ${adminCachedGrades.map(g => `<option value="${g.code}" ${u.grade === g.code ? "selected" : ""}>${g.name} (${g.code})</option>`).join("")}
            </select>
          </td>
          <td>
            <select id="u-ac-${u.id}">
              <option value="true" ${u.is_active ? "selected" : ""}>활성</option>
              <option value="false" ${!u.is_active ? "selected" : ""}>정지</option>
            </select>
          </td>
          <td><button type="button" onclick="saveUserAdmin('${u.id}')">적용</button></td>
        </tr>
      `)
      .join("");
  }

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("admin-user-pagination", page, totalPages, "renderAdminUsersPage");
  }
}

async function saveUserAdmin(userId) {
  const grade = document.getElementById(`u-gr-${userId}`).value;
  const is_active = document.getElementById(`u-ac-${userId}`).value === "true";

  const res = await fetch(`/api/v1/admin/users/${userId}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ grade, is_active }),
  });
  if (!res.ok) return showMsg("회원 정보 저장 실패", true);

  const target = adminCachedUsers.find(u => u.id === userId);
  if (target) {
    target.grade = grade;
    target.is_active = is_active;
  }
  showMsg("회원 등급 및 상태가 저장되었습니다.");
  renderAdminUsersPage(currentAdminUserPage);
}

/* =========================================================
   [등급 관리]
========================================================= */
function renderAdminGradesPage(page = 1) {
  currentAdminGradePage = page;
  const pageSize = 20;
  const total = adminCachedGrades.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const paged = adminCachedGrades.slice((page - 1) * pageSize, page * pageSize);

  const summary = document.getElementById("admin-grade-summary");
  if (summary) summary.innerHTML = `전체 <b>${total}</b>개 등급`;

  const tbody = document.getElementById("admin-grade-list");
  if (!tbody) return;

  tbody.innerHTML = paged
    .map(g => `
      <tr>
        <td><b>${g.code}</b></td>
        <td>${g.name}</td>
        <td>${g.level}</td>
        <td>${g.description || "-"}</td>
        <td>
          ${["GUEST", "MEMBER", "ADMIN"].includes(g.code)
            ? `<span style="color:#94a3b8; font-size:12px;">기본등급</span>`
            : `<button type="button" class="danger" onclick="deleteGrade('${g.code}')">삭제</button>`}
        </td>
      </tr>
    `)
    .join("");

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("admin-grade-pagination", page, totalPages, "renderAdminGradesPage");
  }
}

async function handleCreateGrade(e) {
  e.preventDefault();
  const payload = {
    code: document.getElementById("new-grade-code").value.trim().toUpperCase(),
    name: document.getElementById("new-grade-name").value.trim(),
    level: parseInt(document.getElementById("new-grade-level").value, 10),
    description: document.getElementById("new-grade-desc").value.trim(),
  };

  const res = await fetch("/api/v1/admin/grades", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "등급 생성 실패", true);

  e.target.reset();
  showMsg("새 등급이 추가되었습니다.");
  initAdminView("grades");
}

async function deleteGrade(code) {
  if (!confirm(`'${code}' 등급을 삭제하시겠습니까?`)) return;
  const res = await fetch(`/api/v1/admin/grades/${code}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "등급 삭제 실패", true);

  showMsg("등급이 삭제되었습니다.");
  initAdminView("grades");
}

/* =========================================================
   [금지 닉네임 관리]
========================================================= */
function renderForbiddenNicknamesPage(page = 1) {
  currentAdminFnPage = page;
  const pageSize = 20;
  const total = adminCachedForbidden.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const paged = adminCachedForbidden.slice((page - 1) * pageSize, page * pageSize);

  const summary = document.getElementById("admin-fn-summary");
  if (summary) summary.innerHTML = `전체 <b>${total}</b>개 금지어`;

  const tbody = document.getElementById("admin-fn-list");
  if (!tbody) return;

  tbody.innerHTML = paged
    .map(f => `
      <tr>
        <td><b>${f.word}</b></td>
        <td>${f.created_at ? new Date(f.created_at).toLocaleDateString() : "-"}</td>
        <td><button type="button" class="danger" onclick="deleteForbiddenNickname('${f.id}')">삭제</button></td>
      </tr>
    `)
    .join("");

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("admin-fn-pagination", page, totalPages, "renderForbiddenNicknamesPage");
  }
}

async function handleAddForbiddenNickname(e) {
  e.preventDefault();
  const word = document.getElementById("new-forbidden-word").value.trim();
  const res = await fetch("/api/v1/admin/forbidden-nicknames", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ word }),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "금지어 등록 실패", true);

  e.target.reset();
  showMsg("금지어가 등록되었습니다.");
  initAdminView("forbidden");
}

async function deleteForbiddenNickname(id) {
  const res = await fetch(`/api/v1/admin/forbidden-nicknames/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("금지어 삭제 실패", true);

  showMsg("금지어가 삭제되었습니다.");
  initAdminView("forbidden");
}