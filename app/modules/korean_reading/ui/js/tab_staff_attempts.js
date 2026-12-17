/* =========================================================
 * korean_reading/ui/js/tab_staff_attempts.js
 * 메뉴 4: 전체 녹음 관리 (교사·관리자 전용)
 * - 선생님(TEACHER): 공개 + 비공개 모든 녹음 청취 가능 (본인 녹음만 삭제 가능)
 * - 관리자(ADMIN): 공개 + 비공개 모든 녹음 청취 및 모든 녹음 삭제 가능
 * ========================================================= */

async function ensureStaffPassageDropdownPopulated() {
  const sel = document.getElementById("kr-staff-filter-passage");
  if (!sel) return;

  if (!Array.isArray(kreadingPassagesCache) || kreadingPassagesCache.length === 0) {
    try {
      const pRes = await fetch("/api/v1/modules/korean_reading/passages", {
        headers: getAuthHeaders(false),
      });
      if (pRes.ok) {
        kreadingPassagesCache = await pRes.json();
      }
    } catch (e) {
      console.error("지문 필터 로드 실패:", e);
    }
  }

  if (sel.options.length <= 1 && Array.isArray(kreadingPassagesCache) && kreadingPassagesCache.length > 0) {
    const prev = sel.value;
    sel.innerHTML = `<option value="">${tKr("opt_staff_all_passages")}</option>`;
    kreadingPassagesCache.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title;
      sel.appendChild(opt);
    });
    sel.value = prev;
  }
}

async function loadStaffReadingAttempts() {
  const container = document.getElementById("kr-staff-attempts-list");
  const summaryEl = document.getElementById("kr-staff-attempts-summary");

  if (!isReadingStaffUser()) {
    container.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:20px;">교사 또는 관리자 권한이 필요합니다.</p>`;
    return;
  }

  container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">녹음 목록을 불러오는 중...</p>`;
  await ensureStaffPassageDropdownPopulated();

  const passageId = document.getElementById("kr-staff-filter-passage")?.value || "";
  const visibility = document.getElementById("kr-staff-filter-visibility")?.value || "";
  const q = document.getElementById("kr-staff-filter-q")?.value.trim() || "";

  const params = new URLSearchParams();
  if (passageId) params.append("passage_id", passageId);
  if (visibility) params.append("visibility", visibility);
  if (q) params.append("q", q);

  let res;
  try {
    res = await fetch(`/api/v1/modules/korean_reading/staff/attempts?${params.toString()}`, {
      headers: getAuthHeaders(false),
    });
  } catch (err) {
    container.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:20px;">네트워크 오류: ${err.message}</p>`;
    return;
  }

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    const detail = errData.detail || `HTTP ${res.status}`;
    container.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:20px;">전체 녹음 목록을 불러오지 못했습니다. (${detail})</p>`;
    return;
  }

  const items = await res.json();
  if (summaryEl) {
    summaryEl.innerHTML = tKr("staff_summary_fmt")(items.length);
  }

  if (!items.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:24px;">${tKr("empty_staff_attempts")}</p>`;
    return;
  }

  const isAdmin = isReadingAdminUser();

  container.innerHTML = items
    .map(item => {
      const pTitle = item.reading_passages?.title || "지문";
      const visBadge = item.is_public
        ? `<span class="tag" style="background:#dcfce7; color:#166534; margin-left:6px;">${tKr("badge_vis_pub")}</span>`
        : `<span class="tag" style="background:#f1f5f9; color:#475569; margin-left:6px;">${tKr("badge_vis_priv")}</span>`;

      const isOwner = currentUser && String(item.user_id) === String(currentUser.id);
      const canDelete = isAdmin || isOwner;

      const deleteBtnHtml = canDelete
        ? `<button type="button" style="background:#dc2626; padding:4px 10px; font-size:12px;" onclick="deleteReadingAttemptByStaff('${item.id}')">${tKr("btn_delete")}</button>`
        : "";

      return `
        <div class="word-card" style="background:#fff; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <div>
              <strong>${item.user_nickname}</strong>
              ${visBadge}
              <span style="font-size:12px; color:#334155; margin-left:6px;">[📖 ${pTitle}]</span>
              <span style="font-size:12px; color:#64748b; margin-left:6px;">${new Date(item.created_at).toLocaleString()}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:13px;">
                ${tKr("acc_lbl")} <b style="color:#16a34a;">${item.accuracy_score}%</b> · 
                ${tKr("speed_lbl")} <b style="color:#2563eb;">${item.cpm} CPM</b> (${item.duration_seconds}${tKr("sec_unit")})
              </span>
              ${deleteBtnHtml}
            </div>
          </div>
          <audio controls src="${item.audio_url}" style="width:100%; height:36px;"></audio>
        </div>
      `;
    })
    .join("");
}

async function deleteReadingAttemptByStaff(attemptId) {
  if (!confirm("이 녹음 기록과 오디오 파일을 영구 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_reading/attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "녹음 삭제에 실패했습니다.", true);

  showMsg("녹음 기록이 삭제되었습니다.");
  loadStaffReadingAttempts();
}