/* =========================================================
 * korean_reading/ui/js/tab_test.js
 * 메뉴 1: 읽기 테스트 (공유 링크 복사, TTS 배속조절, VAD 녹음, 비회원 귀속 안내, 지문별 응시자 목록)
 * ========================================================= */

async function loadReadingPassages(page = 1) {
  const container = document.getElementById("kr-passage-list");
  const groupId = document.getElementById("kr-filter-group")?.value || "";
  const level = document.getElementById("kr-filter-level")?.value || "";
  const tag = document.getElementById("kr-filter-tag")?.value.trim() || "";
  const q = document.getElementById("kr-filter-q")?.value.trim() || "";

  const resetBtn = document.getElementById("kr-btn-reset-group");
  if (resetBtn) resetBtn.classList.toggle("hidden", !groupId);

  const copyGrpBtn = document.getElementById("kr-btn-copy-group-link");
  if (copyGrpBtn) copyGrpBtn.classList.toggle("hidden", !groupId || groupId === "UNGROUPED");

  const params = new URLSearchParams();
  if (groupId) params.append("group_id", groupId);
  if (level) params.append("level", level);
  if (tag) params.append("tag", tag);
  if (q) params.append("q", q);

  const res = await fetch(`/api/v1/modules/korean_reading/passages?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    if (container) {
      container.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:20px;">지문 목록을 불러오지 못했습니다. (${errData.detail || `HTTP ${res.status}`})</p>`;
    }
    return;
  }

  const items = await res.json();
  items.sort((a, b) => (a.group_order || 1) - (b.group_order || 1));
  kreadingPassagesCache = items;

  syncPassageFilterDropdowns();
  renderReadingPassagesPage(page);
}

function syncPassageFilterDropdowns() {
  const targets = [
    { id: "kr-pub-filter-passage", defaultText: tKr("opt_all_public") },
    { id: "kr-staff-filter-passage", defaultText: tKr("opt_staff_all_passages") },
  ];

  targets.forEach(({ id, defaultText }) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">${defaultText}</option>`;
    kreadingPassagesCache.forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title;
      sel.appendChild(opt);
    });
    sel.value = prev;
  });
}

function onKreadingGroupChange() {
  loadReadingPassages(1);
}

function resetKreadingGroupFilter() {
  const sel = document.getElementById("kr-filter-group");
  if (sel) sel.value = "";
  loadReadingPassages(1);
}

function copySelectedKreadingGroupLink() {
  const groupId = document.getElementById("kr-filter-group")?.value || "";
  if (!groupId || groupId === "UNGROUPED") return;
  copyKreadingShareLink({ group_id: groupId });
}

function copyCurrentPassageShareLink() {
  if (!selectedReadingPassage) return;
  copyKreadingShareLink({ passage_id: selectedReadingPassage.id });
}

function goToAuthToSaveGuestReading() {
  if (typeof openBaseView === "function") {
    openBaseView("auth");
  } else if (typeof showView === "function") {
    showView("auth");
  } else {
    showMsg("상단 메뉴의 [로그인 / 회원가입] 버튼을 눌러 가입 또는 로그인해 주세요.");
  }
}

function renderReadingPassagesPage(page = 1) {
  krTestPage = page;
  const pageSize = parseInt(document.getElementById("kr-test-pagesize")?.value || "10", 10);
  const total = kreadingPassagesCache.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (krTestPage > totalPages) krTestPage = totalPages;

  const summaryEl = document.getElementById("kr-test-summary");
  if (summaryEl) {
    summaryEl.innerHTML = tKr("summary_fmt")(total, krTestPage, totalPages);
  }

  const container = document.getElementById("kr-passage-list");
  const pagEl = document.getElementById("kr-test-pagination");

  if (!total) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:24px;">${tKr("empty_passages")}</p>`;
    if (pagEl) pagEl.innerHTML = "";
    return;
  }

  const start = (krTestPage - 1) * pageSize;
  const pagedItems = kreadingPassagesCache.slice(start, start + pageSize);

  container.innerHTML = pagedItems
    .map(p => {
      const grpName = getGroupDisplayName(p.reading_passage_groups);
      const tagsHtml = (p.tags || [])
        .map(tag => `<span class="tag" style="margin-left:4px;">#${tag}</span>`)
        .join("");

      return `
        <div class="word-card" style="background:#fff; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:8px;">
          <div style="flex:1; min-width:220px;">
            <div>
              <span class="pos-badge">${formatKrLevel(p.level)}</span>
              ${grpName ? `<span class="tag" style="background:#f3e8ff; color:#6b21a8; margin-left:4px;">📁 ${grpName} (${tKr("order_badge_fmt")(p.group_order || 1)})</span>` : ""}
              <strong style="margin-left:6px; font-size:15px;">${p.title}</strong>
              ${tagsHtml}
            </div>
            <div style="font-size:12px; color:#64748b; margin-top:4px;">
              ${tKr("meta_fmt")(p.char_count || 0, p.word_count || 0, p.author_name || "선생님")}
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="secondary" style="padding:6px 10px; font-size:12px;" onclick="copyKreadingShareLink({ passage_id: '${p.id}' })">${tKr("btn_copy_link")}</button>
            <button type="button" onclick="selectReadingPassage('${p.id}')">${tKr("btn_read_this")}</button>
          </div>
        </div>
      `;
    })
    .join("");

  if (pagEl && typeof renderPaginationBar === "function") {
    pagEl.innerHTML = renderPaginationBar(krTestPage, totalPages, "renderReadingPassagesPage");
  }
}

function selectReadingPassage(passageId) {
  const p = kreadingPassagesCache.find(item => String(item.id) === String(passageId));
  if (!p) return;

  cleanupReadingAudioEngine();
  stopReadingTts();
  selectedReadingPassage = p;

  document.getElementById("kr-active-level").textContent = formatKrLevel(p.level);
  const grpBadge = document.getElementById("kr-active-group-badge");
  const grpName = getGroupDisplayName(p.reading_passage_groups);
  if (grpName) {
    grpBadge.textContent = `📁 ${grpName} (${tKr("order_badge_fmt")(p.group_order || 1)})`;
    grpBadge.classList.remove("hidden");
  } else {
    grpBadge.classList.add("hidden");
  }

  document.getElementById("kr-active-title").textContent = p.title;
  document.getElementById("kr-active-meta").innerHTML = tKr("active_meta_fmt")(
    p.char_count || 0,
    p.word_count || 0,
    p.author_name || "선생님"
  );
  document.getElementById("kr-active-content").textContent = p.content;

  const siblings = p.group_id
    ? kreadingPassagesCache
        .filter(item => String(item.group_id) === String(p.group_id))
        .sort((a, b) => (a.group_order || 1) - (b.group_order || 1))
    : [];
  const idx = siblings.findIndex(item => String(item.id) === String(p.id));
  document.getElementById("kr-btn-prev-passage").classList.toggle("hidden", idx <= 0);
  document
    .getElementById("kr-btn-next-passage")
    .classList.toggle("hidden", idx < 0 || idx >= siblings.length - 1);

  document.getElementById("kr-vad-status").textContent = tKr("vad_ready");
  document.getElementById("kr-vad-status").style.color = "#38bdf8";
  document.getElementById("kr-live-timer").textContent = `0.00${tKr("sec_unit")}`;
  document.getElementById("kr-volume-bar").style.width = "0%";
  document.getElementById("kr-live-transcript").textContent = "";
  document.getElementById("kr-result-box").classList.add("hidden");
  document.getElementById("kr-guest-claim-banner").classList.add("hidden");
  document.getElementById("kr-btn-start").classList.remove("hidden");
  document.getElementById("kr-btn-stop").classList.add("hidden");
  document.getElementById("kr-btn-cancel").classList.add("hidden");

  const panel = document.getElementById("kr-active-panel");
  panel.classList.remove("hidden");
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });

  loadPassageDetailAttempts();
}

function navigateInGroup(delta) {
  if (!selectedReadingPassage || !selectedReadingPassage.group_id) return;
  const siblings = kreadingPassagesCache
    .filter(item => String(item.group_id) === String(selectedReadingPassage.group_id))
    .sort((a, b) => (a.group_order || 1) - (b.group_order || 1));
  const idx = siblings.findIndex(item => String(item.id) === String(selectedReadingPassage.id));
  const next = siblings[idx + delta];
  if (next) selectReadingPassage(next.id);
}

function closeReadingPanel() {
  cleanupReadingAudioEngine();
  stopReadingTts();
  selectedReadingPassage = null;
  document.getElementById("kr-active-panel").classList.add("hidden");
}

function retryCurrentReading() {
  if (selectedReadingPassage) {
    selectReadingPassage(selectedReadingPassage.id);
  }
}

/* =========================================================
   상세페이지 내 해당 지문 응시자 데이터 조회 및 삭제
   ========================================================= */
async function loadPassageDetailAttempts() {
  const container = document.getElementById("kr-passage-attempts-list");
  if (!container || !selectedReadingPassage) return;

  const sort = document.getElementById("kr-detail-attempts-sort")?.value || "recent";
  const params = new URLSearchParams();
  if (sort) params.append("sort", sort);

  const res = await fetch(
    `/api/v1/modules/korean_reading/passages/${selectedReadingPassage.id}/attempts?${params.toString()}`,
    { headers: getAuthHeaders(false) }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    container.innerHTML = `<p style="color:#b91c1c; font-size:13px;">기록을 불러오지 못했습니다. (${err.detail || `HTTP ${res.status}`})</p>`;
    return;
  }

  const items = await res.json();
  if (!items.length) {
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px; font-size:13px;">${tKr("empty_passage_attempts")}</p>`;
    return;
  }

  const isAdmin = isReadingAdminUser();

  container.innerHTML = items
    .map((item, idx) => {
      const isOwner = currentUser && item.user_id && String(item.user_id) === String(currentUser.id);
      const canDelete = isAdmin || isOwner;

      const visBadge = isAdmin
        ? item.is_public
          ? `<span class="tag" style="background:#dcfce7; color:#166534; margin-left:6px;">${tKr("badge_vis_pub")}</span>`
          : `<span class="tag" style="background:#f1f5f9; color:#475569; margin-left:6px;">${tKr("badge_vis_priv")}</span>`
        : "";

      const deleteBtnHtml = canDelete
        ? `<button type="button" style="background:#dc2626; padding:4px 10px; font-size:12px;" onclick="deletePassageDetailAttempt('${item.id}')">${tKr("btn_delete")}</button>`
        : "";

      return `
        <div class="word-card" style="background:#f8fafc; margin-bottom:8px; padding:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <div>
              <span class="tag" style="background:${idx === 0 ? "#f59e0b" : "#334155"}; color:#fff;">#${idx + 1}</span>
              <strong style="margin-left:6px;">${item.user_nickname}</strong>
              ${visBadge}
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

async function deletePassageDetailAttempt(attemptId) {
  if (!confirm("이 녹음 기록을 영구 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_reading/attempts/${attemptId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "녹음 삭제에 실패했습니다.", true);

  showMsg("녹음 기록이 삭제되었습니다.");
  loadPassageDetailAttempts();
}

/* =========================================================
   TTS 지문 미리듣기 (사용자 배속 선택 + 프리셋 버튼)
   ========================================================= */
function speakReadingPassage(explicitRate = null) {
  if (!selectedReadingPassage || !("speechSynthesis" in window)) return;
  stopReadingTts();

  const rateSel = document.getElementById("kr-tts-rate");
  let rate = 1.0;

  if (typeof explicitRate === "number" && !Number.isNaN(explicitRate)) {
    rate = explicitRate;
    if (rateSel) {
      const rateStr = rate.toFixed(1);
      if ([...rateSel.options].some(o => o.value === rateStr)) {
        rateSel.value = rateStr;
      }
    }
  } else if (rateSel) {
    rate = parseFloat(rateSel.value || "1.0") || 1.0;
  }

  const utter = new SpeechSynthesisUtterance(selectedReadingPassage.content);
  utter.lang = "ko-KR";
  utter.rate = rate;
  window.speechSynthesis.speak(utter);
}

function onKrTtsRateChange() {
  if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking) {
    speakReadingPassage();
  }
}

function stopReadingTts() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/* =========================================================
   Web Audio VAD + SpeechRecognition 녹음 엔진
   ========================================================= */
function cleanupReadingAudioEngine() {
  krIsRecording = false;
  if (krVadAnimId) {
    cancelAnimationFrame(krVadAnimId);
    krVadAnimId = null;
  }
  if (krSilenceAutoStopTimer) {
    clearTimeout(krSilenceAutoStopTimer);
    krSilenceAutoStopTimer = null;
  }
  if (krSpeechRecognition) {
    try {
      krSpeechRecognition.onresult = null;
      krSpeechRecognition.onerror = null;
      krSpeechRecognition.onend = null;
      krSpeechRecognition.stop();
    } catch (e) {}
    krSpeechRecognition = null;
  }
  if (krMediaRecorder && krMediaRecorder.state !== "inactive") {
    try {
      krMediaRecorder.stop();
    } catch (e) {}
  }
  if (krMediaStream) {
    krMediaStream.getTracks().forEach(track => track.stop());
    krMediaStream = null;
  }
  if (krAudioContext) {
    try {
      krAudioContext.close();
    } catch (e) {}
    krAudioContext = null;
  }
}

async function startReadingRecording() {
  if (!selectedReadingPassage) return;
  clearMsg();
  cleanupReadingAudioEngine();
  stopReadingTts();

  try {
    krMediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    return showMsg("마이크 접근 권한이 필요합니다. 브라우저 설정에서 마이크를 허용해 주세요.", true);
  }

  krRecordedChunks = [];
  krFinalTranscript = "";
  krInterimTranscript = "";
  krIsRecording = true;
  krSpeechStarted = false;
  krActualStartMs = 0;
  krLastSpeechMs = 0;

  const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
  krMediaRecorder = mimeType
    ? new MediaRecorder(krMediaStream, { mimeType })
    : new MediaRecorder(krMediaStream);

  krMediaRecorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) krRecordedChunks.push(e.data);
  };
  krMediaRecorder.start(200);

  krAudioContext = new (window.AudioContext || window.webkitAudioContext)();
  const source = krAudioContext.createMediaStreamSource(krMediaStream);
  krAnalyser = krAudioContext.createAnalyser();
  krAnalyser.fftSize = 512;
  source.connect(krAnalyser);

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRec) {
    krSpeechRecognition = new SpeechRec();
    krSpeechRecognition.lang = "ko-KR";
    krSpeechRecognition.continuous = true;
    krSpeechRecognition.interimResults = true;

    krSpeechRecognition.onresult = event => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          krFinalTranscript += transcript + " ";
        } else {
          interim += transcript;
        }
      }
      krInterimTranscript = interim;
      const preview = (krFinalTranscript + krInterimTranscript).trim();
      if (preview) {
        document.getElementById("kr-live-transcript").textContent = `${tKr("recognized_prefix")}: ${preview}`;
      }
    };
    krSpeechRecognition.onerror = () => {};
    krSpeechRecognition.onend = () => {
      if (krIsRecording && krSpeechRecognition) {
        try {
          krSpeechRecognition.start();
        } catch (e) {}
      }
    };
    try {
      krSpeechRecognition.start();
    } catch (e) {}
  }

  document.getElementById("kr-vad-status").textContent = tKr("vad_listening");
  document.getElementById("kr-vad-status").style.color = "#facc15";
  document.getElementById("kr-btn-start").classList.add("hidden");
  document.getElementById("kr-btn-stop").classList.remove("hidden");
  document.getElementById("kr-btn-cancel").classList.remove("hidden");
  document.getElementById("kr-result-box").classList.add("hidden");

  const dataArray = new Uint8Array(krAnalyser.frequencyBinCount);
  const SPEECH_THRESHOLD = 18;

  function monitorAudioLoop() {
    if (!krIsRecording || !krAnalyser) return;
    krAnalyser.getByteFrequencyData(dataArray);
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
    const avg = sum / dataArray.length;

    const pct = Math.min(100, Math.round((avg / 65) * 100));
    document.getElementById("kr-volume-bar").style.width = `${pct}%`;

    const now = performance.now();
    if (avg > SPEECH_THRESHOLD) {
      if (!krSpeechStarted) {
        krSpeechStarted = true;
        krActualStartMs = now;
        document.getElementById("kr-vad-status").textContent = tKr("vad_speaking");
        document.getElementById("kr-vad-status").style.color = "#f87171";
      }
      krLastSpeechMs = now;
    }

    if (krSpeechStarted) {
      const elapsedSec = Math.max(0, (krLastSpeechMs - krActualStartMs) / 1000);
      document.getElementById("kr-live-timer").textContent = `${elapsedSec.toFixed(2)}${tKr("sec_unit")}`;
    }

    krVadAnimId = requestAnimationFrame(monitorAudioLoop);
  }

  krVadAnimId = requestAnimationFrame(monitorAudioLoop);
}

function cancelReadingRecording() {
  cleanupReadingAudioEngine();
  document.getElementById("kr-vad-status").textContent = tKr("vad_cancelled");
  document.getElementById("kr-vad-status").style.color = "#94a3b8";
  document.getElementById("kr-live-timer").textContent = `0.00${tKr("sec_unit")}`;
  document.getElementById("kr-volume-bar").style.width = "0%";
  document.getElementById("kr-btn-start").classList.remove("hidden");
  document.getElementById("kr-btn-stop").classList.add("hidden");
  document.getElementById("kr-btn-cancel").classList.add("hidden");
}

async function stopAndSubmitReading() {
  if (!krIsRecording || !selectedReadingPassage) return;

  if (!krSpeechStarted || krLastSpeechMs <= krActualStartMs) {
    cleanupReadingAudioEngine();
    document.getElementById("kr-btn-start").classList.remove("hidden");
    document.getElementById("kr-btn-stop").classList.add("hidden");
    document.getElementById("kr-btn-cancel").classList.add("hidden");
    return showMsg("실제 음성이 감지되지 않았습니다. 마이크에 가까이 대고 다시 읽어주세요.", true);
  }

  const pureDurationSec = Math.max(0.3, (krLastSpeechMs - krActualStartMs) / 1000);
  const fullTranscript = (krFinalTranscript + " " + krInterimTranscript).trim();
  const isPublic = Boolean(document.getElementById("kr-submit-public")?.checked);

  const statusEl = document.getElementById("kr-vad-status");
  statusEl.textContent = tKr("vad_analyzing");
  statusEl.style.color = "#38bdf8";

  const audioBlob = await new Promise(resolve => {
    const rec = krMediaRecorder;
    if (!rec || rec.state === "inactive") {
      resolve(new Blob(krRecordedChunks, { type: "audio/webm" }));
      return;
    }
    rec.onstop = () => {
      resolve(new Blob(krRecordedChunks, { type: rec.mimeType || "audio/webm" }));
    };
    rec.stop();
  });

  cleanupReadingAudioEngine();

  document.getElementById("kr-btn-start").classList.remove("hidden");
  document.getElementById("kr-btn-stop").classList.add("hidden");
  document.getElementById("kr-btn-cancel").classList.add("hidden");

  const ext = audioBlob.type.includes("mp4") ? ".mp4" : ".webm";
  const formData = new FormData();
  formData.append("passage_id", selectedReadingPassage.id);
  formData.append("duration_seconds", pureDurationSec.toFixed(2));
  formData.append("recognized_text", fullTranscript);
  formData.append("is_public", String(isPublic));
  formData.append("audio_file", audioBlob, `reading_${Date.now()}${ext}`);

  const res = await fetch("/api/v1/modules/korean_reading/submit", {
    method: "POST",
    headers: getAuthHeaders(false),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) {
    statusEl.textContent = tKr("vad_fail");
    return showMsg(data.detail || "채점 저장 오류", true);
  }

  statusEl.textContent = tKr("vad_done");
  statusEl.style.color = "#4ade80";

  const visBadge = document.getElementById("kr-res-visibility-badge");
  const guestBanner = document.getElementById("kr-guest-claim-banner");

  if (!data.user_id) {
    // 비회원 임시 기록 저장(1시간 이내 회원가입·로그인 시 내 계정에 자동 귀속)
    saveGuestAttemptForClaim(data.id);

    visBadge.textContent =
      getKrLang() === "id"
        ? "Tamu (Otomatis dihapus setelah 1 jam)"
        : "비회원 임시 기록 (1시간 후 자동 삭제)";
    visBadge.style.background = "#fef3c7";
    visBadge.style.color = "#92400e";

    if (guestBanner) {
      guestBanner.classList.remove("hidden");
      guestBanner.style.display = "flex";
    }
  } else {
    visBadge.textContent = data.is_public ? tKr("badge_public") : tKr("badge_private");
    visBadge.style.background = data.is_public ? "#dcfce7" : "#f1f5f9";
    visBadge.style.color = data.is_public ? "#166534" : "#475569";

    if (guestBanner) {
      guestBanner.classList.add("hidden");
    }
  }

  document.getElementById("kr-res-accuracy").textContent = `${data.accuracy_score}%`;
  document.getElementById("kr-res-speed").textContent = `${data.cpm} CPM`;
  document.getElementById("kr-res-duration").textContent = `${data.duration_seconds}${tKr("sec_unit")}`;
  document.getElementById("kr-res-recognized").textContent = data.recognized_text || "-";
  document.getElementById("kr-res-audio").src = data.audio_url;

  const diffHtml = (data.diff_tokens || [])
    .map(tok => {
      const ok = tok.status === "ok";
      return `<span style="display:inline-block; padding:2px 6px; margin:2px; border-radius:4px; background:${ok ? "#dcfce7" : "#fee2e2"}; color:${ok ? "#166534" : "#b91c1c"}; font-weight:600;">${tok.word}</span>`;
    })
    .join(" ");
  document.getElementById("kr-res-diff").innerHTML = diffHtml;

  const resBox = document.getElementById("kr-result-box");
  resBox.classList.remove("hidden");
  resBox.scrollIntoView({ behavior: "smooth", block: "nearest" });

  loadPassageDetailAttempts();
}