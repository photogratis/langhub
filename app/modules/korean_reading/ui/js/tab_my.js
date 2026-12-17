/* =========================================================
 * korean_reading/ui/js/tab_my.js
 * 메뉴 3: 내 녹음 관리 (비회원 임시 녹음 자동 귀속 연동, 공개/비공개 전환, 본인 녹음 삭제)
 * ========================================================= */

async function loadMyReadingAttempts() {
  const container = document.getElementById("kr-my-attempts-list");
  if (!currentUser) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:24px;">${tKr("my_login_req")}</p>`;
    return;
  }

  if (typeof claimPendingGuestAttempts === "function") {
    await claimPendingGuestAttempts(false);
  }

  const res = await fetch("/api/v1/modules/korean_reading/my-attempts", {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    container.innerHTML = `<p style="color:#b91c1c;">내 기록을 불러오지 못했습니다.</p>`;
    return;
  }

  const items = await res.json();
  if (!items.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:24px;">${tKr("empty_my")}</p>`;
    return;
  }

  container.innerHTML = items
    .map(item => {
      const pTitle = item.reading_passages?.title || "지문";
      return `
        <div class="word-card" style="background:#fff; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <div>
              <strong>${pTitle}</strong>
              <span style="font-size:12px; color:#64748b; margin-left:6px;">${new Date(item.created_at).toLocaleString()}</span>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span style="font-size:13px; margin-right:4px;">
                ${tKr("acc_lbl")} <b>${item.accuracy_score}%</b> · 
                <b>${item.cpm} CPM</b> (${item.duration_seconds}${tKr("sec_unit")})
              </span>
              <button type="button" class="${item.is_public ? "" : "secondary"}" style="padding:4px 10px; font-size:12px;" onclick="toggleMyReadingVisibility('${item.id}', ${!item.is_public})">
                ${item.is_public ? tKr("btn_make_private") : tKr("btn_make_public")}
              </button>
              <button type="button" style="background:#dc2626; padding:4px 10px; font-size:12px;" onclick="deleteMyReadingAttempt('${item.id}')">
                ${tKr("btn_delete")}
              </button>
            </div>
          </div>
          <audio controls src="${item.audio_url}" style="width:100%; height:36px;"></audio>
        </div>
      `;
    })
    .join("");
}

async function toggleMyReadingVisibility(attemptId, nextPublic) {
  const res = await fetch(`/api/v1/modules/korean_reading/attempts/${attemptId}/visibility`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ is_public: nextPublic }),
  });
  if (!res.ok) return showMsg("공개 설정 변경 실패", true);
  showMsg(nextPublic ? "기록이 공개되었습니다." : "기록이 비공개로 전환되었습니다.");
  loadMyReadingAttempts();
}

async function deleteMyReadingAttempt(attemptId) {
  if (!confirm("이 녹음 기록을 영구 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_reading/attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "녹음 삭제에 실패했습니다.", true);
  showMsg("녹음 기록이 삭제되었습니다.");
  loadMyReadingAttempts();
}