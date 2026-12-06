var adminPointWalletsCache = [];
var adminPointLedgerCache = [];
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

  const walletRes = await fetch("/api/v1/admin/points/wallets", {
    headers: getAuthHeaders(false),
  });
  adminPointWalletsCache = walletRes.ok ? await walletRes.json() : [];

  populateAdminPointUserSelects();
  renderAdminPointWalletsPage(1);
  await loadAdminPointLedger();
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