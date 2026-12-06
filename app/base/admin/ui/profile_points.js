function fmtPointNum(val) {
  return Number(val || 0).toLocaleString("ko-KR") + " P";
}

function fmtPointDelta(val) {
  const n = Number(val || 0);
  if (n > 0) return `<span style="color:#16a34a; font-weight:700;">+${n.toLocaleString("ko-KR")} P</span>`;
  if (n < 0) return `<span style="color:#dc2626; font-weight:700;">${n.toLocaleString("ko-KR")} P</span>`;
  return `<span style="color:#94a3b8;">0</span>`;
}

async function loadMyProfilePoints() {
  if (!currentUser) return;

  const filterVal = document.getElementById("my-pt-filter")?.value || "ALL";
  const [walletRes, ledgerRes] = await Promise.all([
    fetch("/api/v1/users/me/points/wallet", { headers: getAuthHeaders(false) }),
    fetch(`/api/v1/users/me/points/ledger?point_filter=${encodeURIComponent(filterVal)}&limit=50`, {
      headers: getAuthHeaders(false),
    }),
  ]);

  if (walletRes.ok) {
    const w = await walletRes.json();
    const totalEl = document.getElementById("my-pt-total");
    const freeEl = document.getElementById("my-pt-free");
    const cashEl = document.getElementById("my-pt-cash");
    if (totalEl) totalEl.textContent = fmtPointNum(w.total_point);
    if (freeEl) freeEl.textContent = fmtPointNum(w.free_point);
    if (cashEl) cashEl.textContent = fmtPointNum(w.cash_point);
  }

  const tbody = document.getElementById("my-pt-ledger-list");
  if (!tbody) return;

  if (!ledgerRes.ok) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#dc2626; padding:16px;">포인트 내역을 불러오지 못했습니다.</td></tr>`;
    return;
  }

  const rows = await ledgerRes.json();
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding:16px;">포인트 변동 내역이 없습니다.</td></tr>`;
    return;
  }

  const txLabels = {
    EARN: "적립",
    SPEND: "사용",
    REFUND: "환불",
    ADMIN_ADJUST: "관리자조정",
    WITHDRAW: "출금",
  };

  tbody.innerHTML = rows
    .map(r => {
      const dt = r.created_at ? new Date(r.created_at).toLocaleString() : "-";
      const label = txLabels[r.tx_type] || r.tx_type || "-";
      const afterTotal = Number(r.free_balance_after || 0) + Number(r.cash_balance_after || 0);
      return `
        <tr>
          <td style="font-size:12px; color:#475569;">${dt}</td>
          <td><span class="tag">${label}</span></td>
          <td>${fmtPointDelta(r.free_delta)}</td>
          <td>${fmtPointDelta(r.cash_delta)}</td>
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