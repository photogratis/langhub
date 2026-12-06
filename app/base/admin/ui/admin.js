var adminCachedModules = [];
var adminCachedUsers = [];
var adminCachedGrades = [];
var adminCachedForbidden = [];
var adminCachedWallets = [];
var currentAdminModPage = 1;
var currentAdminUserPage = 1;
var currentAdminGradePage = 1;
var currentAdminFnPage = 1;

async function initAdminView(initialTab = "profile") {
  if (!currentUser) return openBaseView("auth");

  renderMyProfileSummary();
  await loadMyPointWalletAndLedger();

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
    fetch("/api/v1/admin/forbidden-nicknames", { headers: getAuthHeaders(false) })
  ]);

  adminCachedModules = modRes.ok ? await modRes.json() : [];
  adminCachedGrades = gradeRes.ok ? await gradeRes.json() : [];
  adminCachedUsers = userRes.ok ? await userRes.json() : [];
  adminCachedForbidden = fnRes.ok ? await fnRes.json() : [];

  const gradeFilterEl = document.getElementById("admin-user-grade-filter");
  if (gradeFilterEl) {
    const prevVal = gradeFilterEl.value;
    gradeFilterEl.innerHTML = `<option value="ALL">전체 등급</option>` +
      adminCachedGrades.map(g => `<option value="${g.code}">${g.name} (${g.code})</option>`).join("");
    if ([...gradeFilterEl.options].some(o => o.value === prevVal)) {
      gradeFilterEl.value = prevVal;
    }
  }

  await loadAdminPointsData();
  switchAdminTab(initialTab);
}

function renderMyProfileSummary() {
  const target = document.getElementById("my-profile-summary") || document.getElementById("my-profile-card");
  if (target) {
    target.innerHTML = `
      <div style="font-size:14px; line-height:1.8;">
        <div><b>닉네임:</b> ${currentUser.nickname}</div>
        <div><b>이메일:</b> ${currentUser.email}</div>
        <div><b>현재 등급:</b> <span class="tag">${currentUser.grade}</span></div>
      </div>
    `;
  }
  const nickInput = document.getElementById("profile-new-nickname");
  if (nickInput) nickInput.value = currentUser.nickname;
}

function switchAdminTab(tabName) {
  clearMsg();
  ["profile", "modules", "users", "grades", "forbidden", "points"].forEach(t => {
    const sec = document.getElementById(`admin-sec-${t}`);
    const btn = document.getElementById(`btn-subtab-${t}`);
    if (sec) sec.classList.toggle("hidden", t !== tabName);
    if (btn) btn.classList.toggle("active", t === tabName);
  });

  if (tabName === "profile") loadMyPointWalletAndLedger();
  if (tabName === "modules") renderAdminModulesPage(currentAdminModPage);
  if (tabName === "users") renderAdminUsersPage(currentAdminUserPage);
  if (tabName === "grades") renderAdminGradesPage(currentAdminGradePage);
  if (tabName === "forbidden") renderForbiddenNicknamesPage(currentAdminFnPage);
  if (tabName === "points") loadAdminPointsData();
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
    body: JSON.stringify({ nickname })
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "닉네임 변경 실패", true);

  currentUser.nickname = data.nickname;
  renderMyProfileSummary();
  await checkCurrentUser();
  showMsg(data.message);
}

async function handleChangeMyPassword(e) {
  e.preventDefault();
  const current_password = document.getElementById("profile-cur-pw").value;
  const new_password = document.getElementById("profile-new-pw").value;
  const new_password_confirm = document.getElementById("profile-new-pw-confirm").value;

  if (new_password !== new_password_confirm) {
    return showMsg("새 비밀번호와 비밀번호 확인이 일치하지 않습니다.", true);
  }

  const res = await fetch("/api/v1/users/me/password", {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ current_password, new_password, new_password_confirm })
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "비밀번호 변경 실패", true);

  e.target.reset();
  showMsg(data.message);
}

/* =========================================================
   [관리자 탭 2~5: 모듈 / 회원 / 등급 / 금지 닉네임 관리]
   ========================================================= */

function renderAdminModulesPage(page = 1) {
  currentAdminModPage = page;
  const keyword = (document.getElementById("admin-mod-search")?.value || "").trim().toLowerCase();
  const statusFilter = document.getElementById("admin-mod-filter")?.value || "ALL";
  const pageSize = parseInt(document.getElementById("admin-mod-pagesize")?.value || "10", 10);

  let filtered = adminCachedModules.filter(m => {
    const matchText =
      !keyword ||
      (m.name || "").toLowerCase().includes(keyword) ||
      (m.description || "").toLowerCase().includes(keyword) ||
      (m.name_id || "").toLowerCase().includes(keyword) ||
      (m.description_id || "").toLowerCase().includes(keyword) ||
      m.module_id.toLowerCase().includes(keyword);
    const matchStatus = statusFilter === "ALL" || (statusFilter === "ON" ? m.is_enabled : !m.is_enabled);
    return matchText && matchStatus;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentAdminModPage > totalPages) currentAdminModPage = totalPages;

  const start = (currentAdminModPage - 1) * pageSize;
  const pagedItems = filtered.slice(start, start + pageSize);

  const summaryEl = document.getElementById("admin-mod-summary");
  if (summaryEl) {
    summaryEl.innerHTML = `전체 <b>${total}</b>개 도구 (${currentAdminModPage} / ${totalPages} 페이지)`;
  }

  const tbody = document.getElementById("admin-module-list");
  if (!tbody) return;

  if (!pagedItems.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#64748b; padding:18px;">조건에 일치하는 도구가 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = pagedItems.map(m => `
      <tr>
        <td>
          <div style="margin-bottom:6px;">
            <span class="tag" style="font-size:11px;">KO</span>
            <input type="text" id="mod-name-${m.module_id}" value="${(m.name || "").replace(/"/g, "&quot;")}" placeholder="${m.default_name}" style="margin-top:2px;" />
          </div>
          <div>
            <span class="tag" style="font-size:11px; background:#fef3c7; color:#92400e;">ID</span>
            <input type="text" id="mod-name-id-${m.module_id}" value="${(m.name_id || "").replace(/"/g, "&quot;")}" placeholder="Judul alat" style="margin-top:2px;" />
          </div>
          <small style="color:#64748b; display:block; margin-top:4px;">ID: ${m.module_id}</small>
        </td>
        <td>
          <div style="margin-bottom:6px;">
            <span class="tag" style="font-size:11px;">KO</span>
            <input type="text" id="mod-desc-${m.module_id}" value="${(m.description || "").replace(/"/g, "&quot;")}" placeholder="한국어 설명..." style="margin-top:2px;" />
          </div>
          <div>
            <span class="tag" style="font-size:11px; background:#fef3c7; color:#92400e;">ID</span>
            <input type="text" id="mod-desc-id-${m.module_id}" value="${(m.description_id || "").replace(/"/g, "&quot;")}" placeholder="Deskripsi alat..." style="margin-top:2px;" />
          </div>
        </td>
        <td>
          <select id="mod-en-${m.module_id}">
            <option value="true" ${m.is_enabled ? "selected" : ""}>ON</option>
            <option value="false" ${!m.is_enabled ? "selected" : ""}>OFF</option>
          </select>
        </td>
        <td>
          <select id="mod-acc-${m.module_id}">
            <option value="PUBLIC" ${m.access_type === "PUBLIC" ? "selected" : ""}>비회원 (누구나)</option>
            <option value="MEMBER" ${m.access_type === "MEMBER" ? "selected" : ""}>회원 (전체)</option>
            <option value="GRADE" ${m.access_type === "GRADE" ? "selected" : ""}>회원 (등급지정)</option>
          </select>
        </td>
        <td><input type="text" id="mod-gr-${m.module_id}" value="${(m.allowed_grades || []).join(", ")}" placeholder="예: PRO, VIP" /></td>
        <td>
          <select id="mod-vis-${m.module_id}">
            <option value="HIDE" ${(m.visibility_mode || "HIDE") === "HIDE" ? "selected" : ""}>권한자만 표시 (숨김)</option>
            <option value="LOCKED" ${m.visibility_mode === "LOCKED" ? "selected" : ""}>잠금 표시 (홍보용)</option>
          </select>
        </td>
        <td><button onclick="saveModulePolicy('${m.module_id}')">적용</button></td>
      </tr>
    `).join("");
  }

  const pagEl = document.getElementById("admin-mod-pagination");
  if (pagEl) {
    pagEl.innerHTML = renderPaginationBar(currentAdminModPage, totalPages, "renderAdminModulesPage");
  }
}

function renderAdminUsersPage(page = 1) {
  currentAdminUserPage = page;
  const keyword = (document.getElementById("admin-user-search")?.value || "").trim().toLowerCase();
  const gradeFilter = document.getElementById("admin-user-grade-filter")?.value || "ALL";
  const statusFilter = document.getElementById("admin-user-status-filter")?.value || "ALL";
  const pageSize = parseInt(document.getElementById("admin-user-pagesize")?.value || "10", 10);

  let filtered = adminCachedUsers.filter(u => {
    const matchText = !keyword || u.email.toLowerCase().includes(keyword) || u.nickname.toLowerCase().includes(keyword);
    const matchGrade = gradeFilter === "ALL" || u.grade === gradeFilter;
    const matchStatus = statusFilter === "ALL" || (statusFilter === "ACTIVE" ? u.is_active : !u.is_active);
    return matchText && matchGrade && matchStatus;
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentAdminUserPage > totalPages) currentAdminUserPage = totalPages;

  const start = (currentAdminUserPage - 1) * pageSize;
  const pagedItems = filtered.slice(start, start + pageSize);

  const summaryEl = document.getElementById("admin-user-summary");
  if (summaryEl) {
    summaryEl.innerHTML = `전체 <b>${total}</b>명 회원 (${currentAdminUserPage} / ${totalPages} 페이지)`;
  }

  const tbody = document.getElementById("admin-user-list");
  if (!tbody) return;

  if (!pagedItems.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b; padding:18px;">조건에 일치하는 회원이 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = pagedItems.map(u => `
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
        <td><button onclick="saveUserAdmin('${u.id}')">적용</button></td>
      </tr>
    `).join("");
  }

  const pagEl = document.getElementById("admin-user-pagination");
  if (pagEl) {
    pagEl.innerHTML = renderPaginationBar(currentAdminUserPage, totalPages, "renderAdminUsersPage");
  }
}

function renderAdminGradesPage(page = 1) {
  currentAdminGradePage = page;
  const pageSize = parseInt(document.getElementById("admin-grade-pagesize")?.value || "10", 10);

  const sortedGrades = [...adminCachedGrades].sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  const total = sortedGrades.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentAdminGradePage > totalPages) currentAdminGradePage = totalPages;

  const start = (currentAdminGradePage - 1) * pageSize;
  const pagedItems = sortedGrades.slice(start, start + pageSize);

  const summaryEl = document.getElementById("admin-grade-summary");
  if (summaryEl) {
    summaryEl.innerHTML = `전체 <b>${total}</b>개 등급 (${currentAdminGradePage} / ${totalPages} 페이지)`;
  }

  const tbody = document.getElementById("admin-grade-list");
  if (!tbody) return;
  const systemCodes = ["FREE", "ADMIN"];

  if (!pagedItems.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:18px;">등록된 등급이 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = pagedItems.map(g => `
      <tr>
        <td><span class="tag">${g.code}</span></td>
        <td><b>${g.name}</b></td>
        <td>Lv.${g.level}</td>
        <td>${systemCodes.includes(g.code) ? `<small style="color:#64748b;">시스템 기본 등급</small>` : `<small style="color:#2563eb;">사용자 정의 등급</small>`}</td>
      </tr>
    `).join("");
  }

  const pagEl = document.getElementById("admin-grade-pagination");
  if (pagEl) {
    pagEl.innerHTML = renderPaginationBar(currentAdminGradePage, totalPages, "renderAdminGradesPage");
  }
}

function renderForbiddenNicknamesPage(page = 1) {
  currentAdminFnPage = page;
  const keyword = (document.getElementById("admin-fn-search")?.value || "").trim().toLowerCase();
  const pageSize = 10;

  const filtered = adminCachedForbidden.filter(item =>
    !keyword ||
    (item.word || "").toLowerCase().includes(keyword) ||
    (item.reason || "").toLowerCase().includes(keyword)
  );

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (currentAdminFnPage > totalPages) currentAdminFnPage = totalPages;

  const start = (currentAdminFnPage - 1) * pageSize;
  const pagedItems = filtered.slice(start, start + pageSize);

  const summaryEl = document.getElementById("admin-fn-summary");
  if (summaryEl) {
    summaryEl.innerHTML = `전체 <b>${total}</b>개 금지어 (${currentAdminFnPage} / ${totalPages} 페이지)`;
  }

  const tbody = document.getElementById("admin-fn-list");
  if (!tbody) return;
  if (!pagedItems.length) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#64748b; padding:18px;">등록된 금지 닉네임 단어가 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = pagedItems.map(item => `
      <tr>
        <td><span class="tag" style="background:#fee2e2; color:#991b1b;">${item.word}</span></td>
        <td>${item.reason || "-"}</td>
        <td><button class="danger" onclick="handleDeleteForbiddenNickname('${item.id}')">삭제</button></td>
      </tr>
    `).join("");
  }

  const pagEl = document.getElementById("admin-fn-pagination");
  if (pagEl) {
    pagEl.innerHTML = renderPaginationBar(currentAdminFnPage, totalPages, "renderForbiddenNicknamesPage");
  }
}

async function handleAddForbiddenNickname(e) {
  e.preventDefault();
  const word = (document.getElementById("fn-word") || document.getElementById("new-fn-word")).value;
  const reason = (document.getElementById("fn-reason") || document.getElementById("new-fn-reason")).value;

  const res = await fetch("/api/v1/admin/forbidden-nicknames", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ word, reason })
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "금지어 등록 실패", true);

  e.target.reset();
  adminCachedForbidden.unshift(data);
  showMsg("금지 닉네임 단어가 등록되었습니다.");
  renderForbiddenNicknamesPage(1);
}

async function handleCreateForbiddenWord(e) {
  return handleAddForbiddenNickname(e);
}

async function handleDeleteForbiddenNickname(wordId) {
  const res = await fetch(`/api/v1/admin/forbidden-nicknames/${wordId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false)
  });
  if (!res.ok) return showMsg("금지어 삭제 실패", true);

  adminCachedForbidden = adminCachedForbidden.filter(item => item.id !== wordId);
  showMsg("금지어가 삭제되었습니다.");
  renderForbiddenNicknamesPage(currentAdminFnPage);
}

async function saveModulePolicy(moduleId) {
  const custom_name = document.getElementById(`mod-name-${moduleId}`)?.value.trim() || "";
  const custom_description = document.getElementById(`mod-desc-${moduleId}`)?.value.trim() || "";
  const custom_name_id = document.getElementById(`mod-name-id-${moduleId}`)?.value.trim() || "";
  const custom_description_id = document.getElementById(`mod-desc-id-${moduleId}`)?.value.trim() || "";
  const is_enabled = document.getElementById(`mod-en-${moduleId}`).value === "true";
  const access_type = document.getElementById(`mod-acc-${moduleId}`).value;
  const allowed_grades = document.getElementById(`mod-gr-${moduleId}`).value.split(",");
  const visibility_mode = document.getElementById(`mod-vis-${moduleId}`)?.value || "HIDE";

  const res = await fetch(`/api/v1/admin/modules/${moduleId}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      custom_name,
      custom_description,
      custom_name_id,
      custom_description_id,
      is_enabled,
      access_type,
      allowed_grades,
      visibility_mode,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return showMsg(data.detail || "도구 설정 저장 실패", true);
  }

  const target = adminCachedModules.find(m => m.module_id === moduleId);
  if (target) {
    target.name = custom_name || target.default_name;
    target.description = custom_description || target.default_description;
    target.name_id = custom_name_id || target.default_name_id;
    target.description_id = custom_description_id || target.default_description_id;
    target.is_enabled = is_enabled;
    target.access_type = access_type;
    target.allowed_grades = allowed_grades.map(s => s.trim()).filter(Boolean);
    target.visibility_mode = visibility_mode;
  }
  showMsg("도구 설정이 저장되었습니다.");
  await fetchToolsList();
  renderAdminModulesPage(currentAdminModPage);
}

async function handleCreateGrade(e) {
  e.preventDefault();
  const codeEl = document.getElementById("grade-code") || document.getElementById("new-grade-code");
  const nameEl = document.getElementById("grade-name") || document.getElementById("new-grade-name");
  const levelEl = document.getElementById("grade-level") || document.getElementById("new-grade-level");

  const res = await fetch("/api/v1/admin/grades", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      code: codeEl.value.trim().toUpperCase(),
      name: nameEl.value.trim(),
      level: parseInt(levelEl.value, 10)
    })
  });
  if (!res.ok) return showMsg("등급 생성 실패", true);
  e.target.reset();
  showMsg("새 등급이 생성되었습니다.");
  await initAdminView("grades");
}

async function saveUserAdmin(userId) {
  const grade = document.getElementById(`u-gr-${userId}`).value;
  const is_active = document.getElementById(`u-ac-${userId}`).value === "true";
  const res = await fetch(`/api/v1/admin/users/${userId}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ grade, is_active })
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
   [포인트 유틸 및 개인페이지 지갑 · 영구 원장 조회]
   ========================================================= */

function formatPointTxLabel(txType) {
  const map = {
    EARN_FREE: "무료 적립",
    EARN_CASH: "캐시 적립",
    SPEND: "서비스 이용 차감",
    ADMIN_ADJUST: "관리자 조정",
    WITHDRAW_REQ: "출금 신청",
    WITHDRAW_DONE: "출금 완료",
    WITHDRAW_REJECT: "출금 반려 복구",
  };
  return map[txType] || txType;
}

function formatDeltaHtml(val) {
  const num = Number(val || 0);
  if (num > 0) return `<span style="color:#16a34a; font-weight:700;">+${num.toLocaleString()}P</span>`;
  if (num < 0) return `<span style="color:#dc2626; font-weight:700;">${num.toLocaleString()}P</span>`;
  return `<span style="color:#94a3b8;">0P</span>`;
}

async function loadMyPointWalletAndLedger() {
  const sumEl = document.getElementById("my-wallet-summary");
  const listEl = document.getElementById("my-point-ledger-list");
  if (!sumEl || !listEl) return;

  const [wRes, lRes] = await Promise.all([
    fetch("/api/v1/auth/me/wallet", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/auth/me/point-ledger", { headers: getAuthHeaders(false) }),
  ]);

  if (wRes.ok) {
    const w = await wRes.json();
    sumEl.innerHTML = `
      <div style="background:#fff; border:1px solid #bfdbfe; border-radius:8px; padding:12px;">
        <div style="font-size:12px; color:#1d4ed8; font-weight:700;">무료 포인트 (free_point)</div>
        <div style="font-size:20px; font-weight:900; color:#1e3a8a; margin-top:4px;">${Number(w.free_point || 0).toLocaleString()} P</div>
        <div style="font-size:11px; color:#64748b; margin-top:2px;">일반 서비스 우선 차감 · 현금화 불가</div>
      </div>
      <div style="background:#fff; border:1px solid #bbf7d0; border-radius:8px; padding:12px;">
        <div style="font-size:12px; color:#15803d; font-weight:700;">캐시 포인트 (cash_point)</div>
        <div style="font-size:20px; font-weight:900; color:#14532d; margin-top:4px;">${Number(w.cash_point || 0).toLocaleString()} CP</div>
        <div style="font-size:11px; color:#64748b; margin-top:2px;">전체 서비스 이용 및 출금 가능</div>
      </div>
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
        <div style="font-size:12px; color:#475569; font-weight:700;">총 합산 포인트</div>
        <div style="font-size:20px; font-weight:900; color:#0f172a; margin-top:4px;">${Number(w.total_point || 0).toLocaleString()} P</div>
        <div style="font-size:11px; color:#64748b; margin-top:2px;">Free + Cash 합계</div>
      </div>
    `;
  } else {
    sumEl.innerHTML = `<div style="color:#b91c1c; font-size:13px;">지갑 정보를 불러오지 못했습니다. (백엔드 API 및 DB 테이블 확인 필요)</div>`;
  }

  if (lRes.ok) {
    const logs = await lRes.json();
    if (!logs.length) {
      listEl.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#64748b; padding:16px;">아직 포인트 이용·적립 내역이 없습니다.</td></tr>`;
    } else {
      listEl.innerHTML = logs.map(l => `
        <tr>
          <td style="font-size:12px; color:#64748b;">${new Date(l.created_at).toLocaleString()}</td>
          <td><span class="tag">${formatPointTxLabel(l.tx_type)}</span></td>
          <td>${formatDeltaHtml(l.free_delta)}</td>
          <td>${formatDeltaHtml(l.cash_delta)}</td>
          <td style="font-size:13px;">${l.description || "-"}</td>
          <td style="font-size:12px; color:#334155;">
            Free <b>${Number(l.free_balance_after || 0).toLocaleString()}</b> /
            Cash <b>${Number(l.cash_balance_after || 0).toLocaleString()}</b>
          </td>
        </tr>
      `).join("");
    }
  }
}

/* =========================================================
   [관리자 탭 6: 회원 포인트 충전 · 차감 및 전체 원장 관리]
   ========================================================= */

async function loadAdminPointsData() {
  const [wRes, lRes] = await Promise.all([
    fetch("/api/v1/admin/points/wallets", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/admin/points/ledger", { headers: getAuthHeaders(false) }),
  ]);

  if (wRes.ok) {
    adminCachedWallets = await wRes.json();
    const userOptions = adminCachedWallets
      .map(u => `<option value="${u.user_id}">${u.nickname} (${u.email}) - Free:${u.free_point.toLocaleString()} / Cash:${u.cash_point.toLocaleString()}</option>`)
      .join("");

    const sel = document.getElementById("admin-pt-user-id");
    if (sel) {
      sel.innerHTML = `<option value="">회원을 선택하세요...</option>` + userOptions;
    }
    const filterSel = document.getElementById("admin-pt-ledger-user-filter");
    if (filterSel) {
      const curVal = filterSel.value;
      filterSel.innerHTML =
        `<option value="">전체 회원 내역</option>` +
        adminCachedWallets.map(u => `<option value="${u.user_id}">${u.nickname} (${u.email})</option>`).join("");
      filterSel.value = curVal;
    }
    renderAdminPointWallets();
  }

  if (lRes.ok) {
    renderAdminPointLedgerRows(await lRes.json());
  }
}

function selectUserForPointAdjust(userId) {
  const sel = document.getElementById("admin-pt-user-id");
  if (sel) {
    sel.value = userId;
    sel.scrollIntoView({ behavior: "smooth" });
  }
}

function renderAdminPointWallets() {
  const tbody = document.getElementById("admin-pt-wallet-list");
  if (!tbody) return;
  const kw = (document.getElementById("admin-pt-wallet-search")?.value || "").trim().toLowerCase();

  const filtered = adminCachedWallets.filter(u =>
    !kw ||
    (u.nickname || "").toLowerCase().includes(kw) ||
    (u.email || "").toLowerCase().includes(kw)
  );

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#64748b; padding:16px;">검색된 회원이 없습니다.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(u => `
    <tr>
      <td><b>${u.nickname}</b> <small style="color:#64748b;">(${u.email})</small></td>
      <td><span class="tag">${u.grade}</span></td>
      <td style="color:#1d4ed8; font-weight:700;">${Number(u.free_point || 0).toLocaleString()} P</td>
      <td style="color:#15803d; font-weight:700;">${Number(u.cash_point || 0).toLocaleString()} CP</td>
      <td><b>${Number(u.total_point || 0).toLocaleString()} P</b></td>
      <td><button type="button" class="secondary" style="padding:4px 9px; font-size:12px;" onclick="selectUserForPointAdjust('${u.user_id}')">충전/차감 선택</button></td>
    </tr>
  `).join("");
}

async function loadAdminPointLedgerOnly() {
  const uid = document.getElementById("admin-pt-ledger-user-filter")?.value || "";
  const url = uid
    ? `/api/v1/admin/points/ledger?user_id=${encodeURIComponent(uid)}`
    : "/api/v1/admin/points/ledger";
  const res = await fetch(url, { headers: getAuthHeaders(false) });
  if (res.ok) {
    renderAdminPointLedgerRows(await res.json());
  }
}

function renderAdminPointLedgerRows(logs) {
  const tbody = document.getElementById("admin-pt-ledger-list");
  if (!tbody) return;

  if (!logs || !logs.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#64748b; padding:16px;">기록된 포인트 원장이 없습니다.</td></tr>`;
    return;
  }

  tbody.innerHTML = logs.map(l => {
    const u = l.users || {};
    return `
      <tr>
        <td style="font-size:12px; color:#64748b;">${new Date(l.created_at).toLocaleString()}</td>
        <td><b>${u.nickname || "-"}</b><br/><small style="color:#64748b;">${u.email || ""}</small></td>
        <td><span class="tag">${formatPointTxLabel(l.tx_type)}</span></td>
        <td>${formatDeltaHtml(l.free_delta)}</td>
        <td>${formatDeltaHtml(l.cash_delta)}</td>
        <td style="font-size:13px;">${l.description || "-"}</td>
        <td style="font-size:12px;">
          Free <b>${Number(l.free_balance_after || 0).toLocaleString()}</b> /
          Cash <b>${Number(l.cash_balance_after || 0).toLocaleString()}</b>
        </td>
      </tr>
    `;
  }).join("");
}

async function handleAdminAdjustPoints(e) {
  e.preventDefault();
  clearMsg();

  const user_id = document.getElementById("admin-pt-user-id").value;
  const action = document.getElementById("admin-pt-action").value;
  const point_type = document.getElementById("admin-pt-type").value;
  const amount = parseInt(document.getElementById("admin-pt-amount").value, 10) || 0;
  const description = document.getElementById("admin-pt-desc").value.trim();

  if (action === "DEDUCT") {
    if (!confirm(`선택한 회원의 ${point_type}_point에서 ${amount.toLocaleString()}P를 차감하시겠습니까?\n(이 차감 기록은 원장에 영구 보존되며 관리자도 삭제할 수 없습니다.)`)) {
      return;
    }
  }

  const res = await fetch("/api/v1/admin/points/adjust", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ user_id, action, point_type, amount, description }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return showMsg(data.detail || "포인트 처리 실패", true);
  }

  document.getElementById("admin-pt-amount").value = "";
  document.getElementById("admin-pt-desc").value = "";
  showMsg(data.message || "포인트가 반영되었습니다.");
  await loadAdminPointsData();
  await loadMyPointWalletAndLedger();
}