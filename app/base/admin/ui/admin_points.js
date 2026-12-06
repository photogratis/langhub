var adminPointWalletsCache = [];
var adminPointLedgerCache = [];
var adminPointRulesCache = [];
var currentAdminPtWalletPage = 1;
var currentAdminPtLedgerPage = 1;

function fmtAdmPtDelta(val) {
  const n = Number(val || 0);
  if (n > 0) return `<span style="color:#16a34a; font-weight:700;">+${n.toLocaleString("ko-KR")} P</span>`;
  if (n < 0) return `<span style="color:#dc2626; font-weight:700;">${n.toLocaleString("ko-KR")} P</span>`;
  return `<span style="color:#94a3b8;">0</span>`;
}

async function initAdminPointsTab() {
  if (!currentUser || currentUser.grade !== "ADMIN") return;

  populateAdminPointRuleDropdowns();

  const [walletRes, rulesRes] = await Promise.all([
    fetch("/api/v1/admin/points/wallets", { headers: getAuthHeaders(false) }),
    fetch("/api/v1/admin/points/rules", { headers: getAuthHeaders(false) }),
  ]);

  adminPointWalletsCache = walletRes.ok ? await walletRes.json() : [];
  adminPointRulesCache = rulesRes.ok ? await rulesRes.json() : [];

  populateAdminPointUserSelects();
  renderAdminPointRulesTable();
  renderAdminPointWalletsPage(1);
  await loadAdminPointLedger();
}

function populateAdminPointRuleDropdowns() {
  const modSel = document.getElementById("adm-rule-module");
  if (modSel && Array.isArray(adminCachedModules)) {
    const prev = modSel.value;
    modSel.innerHTML = adminCachedModules
      .map(m => `<option value="${m.module_id}">${m.name} (${m.module_id})</option>`)
      .join("");
    if (prev) modSel.value = prev;
  }

  const gradeSel = document.getElementById("adm-rule-grade");
  if (gradeSel) {
    const prevG = gradeSel.value;
    const gradeOpts = Array.isArray(adminCachedGrades)
      ? adminCachedGrades.map(g => `<option value="${g.code}">${g.name} (${g.code})</option>`).join("")
      : "";
    gradeSel.innerHTML = `<option value="ALL">전체 등급 공통 (ALL)</option>` + gradeOpts;
    if (prevG) gradeSel.value = prevG;
  }

  onAdminRuleModuleChange();
}

function onAdminRuleModuleChange() {
  const modId = document.getElementById("adm-rule-module")?.value || "";
  const actSel = document.getElementById("adm-rule-action-select");
  if (!actSel) return;

  const modObj = (adminCachedModules || []).find(m => m.module_id === modId);
  const actions = Array.isArray(modObj?.point_actions) ? modObj.point_actions : [];

  let opts = actions
    .map(a => `<option value="${a.action_key}">${a.label} (${a.action_key})</option>`)
    .join("");

  opts += `<option value="DEFAULT">도구 기본 동작 공통 (DEFAULT)</option>`;
  opts += `<option value="__CUSTOM__">✏️ 직접 액션 키 입력...</option>`;

  actSel.innerHTML = opts;
  onAdminRuleActionSelectChange();
}

function onAdminRuleActionSelectChange() {
  const modId = document.getElementById("adm-rule-module")?.value || "";
  const actSel = document.getElementById("adm-rule-action-select");
  const customInput = document.getElementById("adm-rule-action-custom");
  const labelInput = document.getElementById("adm-rule-label");
  const helpBox = document.getElementById("adm-rule-action-help");
  if (!actSel) return;

  const selectedVal = actSel.value;
  const modObj = (adminCachedModules || []).find(m => m.module_id === modId);
  const actions = Array.isArray(modObj?.point_actions) ? modObj.point_actions : [];
  const matched = actions.find(a => a.action_key === selectedVal);

  if (selectedVal === "__CUSTOM__") {
    if (customInput) {
      customInput.classList.remove("hidden");
      customInput.focus();
    }
    if (labelInput) labelInput.value = "";
    if (helpBox) {
      helpBox.innerHTML = `💡 <b>직접 입력 모드:</b> 모듈 코드에서 <code>action_key="..."</code>로 연결한 키 이름을 대문자로 입력해 주세요.`;
    }
  } else {
    if (customInput) {
      customInput.classList.add("hidden");
      customInput.value = "";
    }
    if (matched) {
      if (labelInput) labelInput.value = matched.label || "";
      if (helpBox) {
        helpBox.innerHTML = `📌 <b>[${matched.action_key}] ${matched.label}:</b> ${matched.description || ""}`;
      }
    } else {
      if (labelInput) labelInput.value = "도구 기본 정책";
      if (helpBox) {
        helpBox.innerHTML = `📌 <b>[DEFAULT] 도구 기본 정책:</b> 별도 세부 액션 키가 지정되지 않은 기본 동작 시 이 등급에 적용할 요금/보상입니다.`;
      }
    }
  }
}

function renderAdminPointRulesTable() {
  const tbody = document.getElementById("adm-rule-list");
  if (!tbody) return;

  if (!adminPointRulesCache.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:14px;">등록된 세부 기능·등급별 차등 규칙이 없습니다. (현재는 각 도구의 기본 포인트 정책이 적용됩니다)</td></tr>`;
    return;
  }

  tbody.innerHTML = adminPointRulesCache
    .map(r => {
      const modObj = (adminCachedModules || []).find(m => m.module_id === r.module_id);
      const modName = modObj ? modObj.name : r.module_id;
      const actMeta = (modObj?.point_actions || []).find(a => a.action_key === r.action_key);
      const descTip = actMeta?.description ? `<div style="font-size:11px; color:#64748b;">${actMeta.description}</div>` : "";
      return `
        <tr>
          <td>
            <b>${modName}</b>
            <div style="font-size:11px; color:#64748b;">${r.module_id}</div>
          </td>
          <td>
            <span class="tag">${r.action_key}</span>
            ${r.action_label ? `<div style="font-size:12px; font-weight:600; color:#1e293b; margin-top:2px;">${r.action_label}</div>` : ""}
            ${descTip}
          </td>
          <td><b>${r.target_grade}</b></td>
          <td style="color:#dc2626; font-weight:700;">${Number(r.cost_points || 0).toLocaleString("ko-KR")} P</td>
          <td>${r.allow_free_points ? "허용" : "<span style='color:#b45309;'>캐시전용</span>"}</td>
          <td style="color:#16a34a; font-weight:700;">+${Number(r.reward_points || 0).toLocaleString("ko-KR")} P</td>
          <td>${r.is_active ? "<span style='color:#16a34a;'>활성</span>" : "<span style='color:#94a3b8;'>비활성</span>"}</td>
          <td>
            <button type="button" class="danger" style="padding:4px 8px; font-size:12px;" onclick="deleteModulePointRule('${r.id}')">삭제</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function handleSaveModulePointRule(e) {
  e.preventDefault();
  const selVal = document.getElementById("adm-rule-action-select").value;
  const actionKey =
    selVal === "__CUSTOM__"
      ? document.getElementById("adm-rule-action-custom").value.trim().toUpperCase()
      : selVal.trim().toUpperCase();

  if (!actionKey) {
    return showMsg("세부 기능 액션 키를 입력해 주세요.", true);
  }

  const payload = {
    module_id: document.getElementById("adm-rule-module").value,
    action_key: actionKey,
    action_label: document.getElementById("adm-rule-label").value.trim(),
    target_grade: document.getElementById("adm-rule-grade").value.trim().toUpperCase() || "ALL",
    cost_points: parseInt(document.getElementById("adm-rule-cost").value || "0", 10),
    allow_free_points: document.getElementById("adm-rule-allow-free").checked,
    reward_points: parseInt(document.getElementById("adm-rule-reward").value || "0", 10),
    is_active: document.getElementById("adm-rule-active").checked,
  };

  const res = await fetch("/api/v1/admin/points/rules", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "규칙 저장 실패", true);

  showMsg(data.message || "세부 포인트 규칙이 저장되었습니다.");
  await initAdminPointsTab();
}

async function deleteModulePointRule(ruleId) {
  if (!confirm("이 세부 포인트 규칙을 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/admin/points/rules/${ruleId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "규칙 삭제 실패", true);

  showMsg("세부 포인트 규칙이 삭제되었습니다.");
  await initAdminPointsTab();
}

function populateAdminPointUserSelects() {
  const optionsHtml = adminPointWalletsCache
    .map(w => `<option value="${w.user_id}">${w.nickname} (${w.email}) — 총 ${Number(w.total_point || 0).toLocaleString()}P</option>`)
    .join("");

  const targetSel = document.getElementById("adm-pt-user");
  if (targetSel) {
    const prev = targetSel.value;
    targetSel.innerHTML = optionsHtml || `<option value="">등록된 회원이 없습니다</option>`;
    if (prev) targetSel.value = prev;
  }

  const filterSel = document.getElementById("adm-pt-ledger-user-filter");
  if (filterSel) {
    const prevFilter = filterSel.value;
    filterSel.innerHTML =
      `<option value="">전체 회원 원장 보기</option>` +
      adminPointWalletsCache.map(w => `<option value="${w.user_id}">${w.nickname} (${w.email})</option>`).join("");
    if (prevFilter) filterSel.value = prevFilter;
  }
}

function selectUserForPointAdjust(userId) {
  const sel = document.getElementById("adm-pt-user");
  if (sel) {
    sel.value = userId;
    sel.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function renderAdminPointWalletsPage(page = 1) {
  currentAdminPtWalletPage = page;
  const pageSize = 15;
  const kw = (document.getElementById("adm-pt-wallet-search")?.value || "").trim().toLowerCase();

  const filtered = adminPointWalletsCache.filter(w => {
    if (!kw) return true;
    return (w.nickname || "").toLowerCase().includes(kw) || (w.email || "").toLowerCase().includes(kw);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const sumEl = document.getElementById("adm-pt-wallet-summary");
  if (sumEl) sumEl.innerHTML = `전체 <b>${total}</b>명 회원 지갑 (${page} / ${totalPages} 페이지)`;

  const tbody = document.getElementById("adm-pt-wallet-list");
  if (!tbody) return;

  if (!paged.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding:16px;">검색된 회원이 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = paged
      .map(w => `
        <tr>
          <td>
            <b>${w.nickname}</b>
            <div style="font-size:11.5px; color:#64748b;">${w.email}</div>
          </td>
          <td><span class="tag">${w.grade}</span></td>
          <td style="color:#1d4ed8; font-weight:700;">${Number(w.free_point || 0).toLocaleString("ko-KR")} P</td>
          <td style="color:#15803d; font-weight:700;">${Number(w.cash_point || 0).toLocaleString("ko-KR")} P</td>
          <td><b>${Number(w.total_point || 0).toLocaleString("ko-KR")} P</b></td>
          <td>
            <button type="button" class="secondary" style="padding:4px 9px; font-size:12px;" onclick="selectUserForPointAdjust('${w.user_id}')">
              선택
            </button>
          </td>
        </tr>
      `)
      .join("");
  }

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("adm-pt-wallet-pagination", page, totalPages, "renderAdminPointWalletsPage");
  }
}

async function handleAdminAdjustPoints(e) {
  e.preventDefault();
  const payload = {
    user_id: document.getElementById("adm-pt-user").value,
    action: document.getElementById("adm-pt-action").value,
    point_type: document.getElementById("adm-pt-type").value,
    amount: parseInt(document.getElementById("adm-pt-amount").value, 10),
    description: document.getElementById("adm-pt-desc").value.trim(),
  };

  const res = await fetch("/api/v1/admin/points/adjust", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return showMsg(data.detail || "포인트 반영 실패", true);

  document.getElementById("adm-pt-amount").value = "";
  document.getElementById("adm-pt-desc").value = "";
  showMsg(data.message || "포인트가 반영되었습니다.");

  await initAdminPointsTab();
  if (typeof loadMyProfilePoints === "function") {
    await loadMyProfilePoints();
  }
}

async function loadAdminPointLedger() {
  const userId = document.getElementById("adm-pt-ledger-user-filter")?.value || "";
  const url = userId
    ? `/api/v1/admin/points/ledger?user_id=${encodeURIComponent(userId)}`
    : "/api/v1/admin/points/ledger";

  const res = await fetch(url, { headers: getAuthHeaders(false) });
  adminPointLedgerCache = res.ok ? await res.json() : [];
  renderAdminPointLedgerPage(1);
}

function renderAdminPointLedgerPage(page = 1) {
  currentAdminPtLedgerPage = page;
  const pageSize = 20;
  const total = adminPointLedgerCache.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const paged = adminPointLedgerCache.slice((page - 1) * pageSize, page * pageSize);

  const sumEl = document.getElementById("adm-pt-ledger-summary");
  if (sumEl) sumEl.innerHTML = `조회된 원장 <b>${total}</b>건 (${page} / ${totalPages} 페이지)`;

  const tbody = document.getElementById("adm-pt-ledger-list");
  if (!tbody) return;

  if (!paged.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#94a3b8; padding:16px;">포인트 거래 내역이 없습니다.</td></tr>`;
  } else {
    const txLabels = {
      EARN: "적립",
      SPEND: "사용",
      REFUND: "환불",
      ADMIN_ADJUST: "관리자조정",
      WITHDRAW: "출금",
    };

    tbody.innerHTML = paged
      .map(r => {
        const dt = r.created_at ? new Date(r.created_at).toLocaleString() : "-";
        const uInfo = r.users || {};
        const label = txLabels[r.tx_type] || r.tx_type || "-";
        const afterTotal = Number(r.free_balance_after || 0) + Number(r.cash_balance_after || 0);
        return `
          <tr>
            <td style="font-size:12px; color:#475569;">${dt}</td>
            <td>
              <b>${uInfo.nickname || "-"}</b>
              <div style="font-size:11px; color:#64748b;">${uInfo.email || r.user_id}</div>
            </td>
            <td><span class="tag">${label}</span></td>
            <td>${fmtAdmPtDelta(r.free_delta)}</td>
            <td>${fmtAdmPtDelta(r.cash_delta)}</td>
            <td style="font-size:12.5px;">
              <b>${afterTotal.toLocaleString("ko-KR")} P</b>
              <div style="font-size:11px; color:#64748b;">
                (무료 ${Number(r.free_balance_after || 0).toLocaleString()} / 캐시 ${Number(r.cash_balance_after || 0).toLocaleString()})
              </div>
            </td>
            <td style="font-size:12.5px;">${r.description || "-"}</td>
          </tr>
        `;
      })
      .join("");
  }

  if (typeof renderPaginationBar === "function") {
    renderPaginationBar("adm-pt-ledger-pagination", page, totalPages, "renderAdminPointLedgerPage");
  }
}