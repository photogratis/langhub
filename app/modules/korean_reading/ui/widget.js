/* =========================================================
 * korean_reading/ui/widget.js
 * 코어 상태 관리, 권한 판별, 공유 링크 딥링크 진입 및 비회원 녹음 자동 귀속
 * ========================================================= */

var kreadingGroupsCache = [];
var kreadingPassagesCache = [];
var kreadingAdminPassagesCache = [];
var selectedReadingPassage = null;

var krTestPage = 1;
var krAdminPage = 1;
var krActiveTab = "test";

var krMediaStream = null;
var krMediaRecorder = null;
var krRecordedChunks = [];
var krAudioContext = null;
var krAnalyser = null;
var krVadAnimId = null;

var krSpeechRecognition = null;
var krFinalTranscript = "";
var krInterimTranscript = "";

var krIsRecording = false;
var krSpeechStarted = false;
var krActualStartMs = 0;
var krLastSpeechMs = 0;
var krSilenceAutoStopTimer = null;

var KR_GUEST_STORAGE_KEY = "kr_guest_attempt_records_v1";
var _krAuthHookInstalled = false;

function isReadingStaffUser() {
  if (!currentUser) return false;
  const g = String(currentUser.grade || "").trim().toUpperCase();
  return g === "ADMIN" || g === "TEACHER";
}

function isReadingAdminUser() {
  if (!currentUser) return false;
  return String(currentUser.grade || "").trim().toUpperCase() === "ADMIN";
}

/* =========================================================
   공유 링크 생성 및 복사 유틸리티
   ========================================================= */
function buildKreadingShareUrl(paramsObj = {}) {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set("module", "korean_reading");
  Object.entries(paramsObj).forEach(([k, v]) => {
    if (v !== null && v !== undefined && String(v).trim() !== "") {
      url.searchParams.set(k, String(v).trim());
    }
  });
  return url.toString();
}

async function copyKreadingShareLink(paramsObj = {}, successMsg = null) {
  const shareUrl = buildKreadingShareUrl(paramsObj);
  const doneText =
    successMsg ||
    (getKrLang() === "id"
      ? "Tautan berbagi berhasil disalin! Kirimkan ke pelajar."
      : "공유 링크가 클립보드에 복사되었습니다! 비회원에게도 바로 보낼 수 있습니다.");

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      showMsg(doneText);
      return;
    }
  } catch (e) {}

  window.prompt(
    getKrLang() === "id" ? "Salin tautan di bawah ini:" : "아래 공유 링크를 복사해 전달하세요:",
    shareUrl
  );
}

/* =========================================================
   비회원 임시 녹음 저장 및 로그인 시 자동 귀속(Claim)
   ========================================================= */
function getStoredGuestAttempts() {
  try {
    const raw = localStorage.getItem(KR_GUEST_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const oneHourMs = 60 * 60 * 1000;
    const now = Date.now();
    const valid = Array.isArray(list)
      ? list.filter(item => item && item.id && now - (item.createdAt || 0) < oneHourMs)
      : [];
    localStorage.setItem(KR_GUEST_STORAGE_KEY, JSON.stringify(valid));
    return valid;
  } catch (e) {
    return [];
  }
}

function saveGuestAttemptForClaim(attemptId) {
  if (!attemptId) return;
  const list = getStoredGuestAttempts();
  if (!list.some(item => String(item.id) === String(attemptId))) {
    list.push({ id: String(attemptId), createdAt: Date.now() });
    try {
      localStorage.setItem(KR_GUEST_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }
}

async function claimPendingGuestAttempts(silent = false) {
  if (!currentUser) return 0;
  const pending = getStoredGuestAttempts();
  if (!pending.length) return 0;

  try {
    const res = await fetch("/api/v1/modules/korean_reading/attempts/claim", {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ attempt_ids: pending.map(item => item.id) }),
    });
    if (!res.ok) return 0;

    const data = await res.json();
    localStorage.removeItem(KR_GUEST_STORAGE_KEY);

    const banner = document.getElementById("kr-guest-claim-banner");
    if (banner) banner.classList.add("hidden");

    const count = Number(data.claimed_count || 0);
    if (count > 0 && !silent) {
      const msg =
        getKrLang() === "id"
          ? `${count} rekaman tamu Anda telah disimpan permanen ke akun Anda!`
          : `비회원 상태에서 녹음한 기록 ${count}건이 내 계정에 영구 저장되었습니다!`;
      showMsg(msg);
    }
    return count;
  } catch (e) {
    return 0;
  }
}

function installKrAuthClaimHook() {
  if (_krAuthHookInstalled) return;
  _krAuthHookInstalled = true;

  if (typeof window.checkCurrentUser === "function") {
    const origCheck = window.checkCurrentUser;
    window.checkCurrentUser = async function (...args) {
      const result = await origCheck.apply(this, args);
      if (currentUser) {
        await claimPendingGuestAttempts(false);
      }
      return result;
    };
  }
}

function checkMissingKrScripts() {
  const missing = [];
  if (typeof applyKreadingLanguage !== "function") missing.push("js/i18n.js");
  if (typeof loadReadingPassages !== "function") missing.push("js/tab_test.js");
  if (typeof loadPublicReadingAttempts !== "function") missing.push("js/tab_public.js");
  if (typeof loadMyReadingAttempts !== "function") missing.push("js/tab_my.js");
  if (typeof loadStaffReadingAttempts !== "function") missing.push("js/tab_staff_attempts.js");
  if (typeof loadReadingGroups !== "function" || typeof loadAdminReadingPassages !== "function") {
    missing.push("js/tab_admin.js");
  }
  if (missing.length > 0) {
    showMsg(
      `모듈 스크립트 일부가 로드되지 않았습니다: ${missing.join(", ")} (manifest.json 및 ui/js 경로를 확인해 주세요)`,
      true
    );
  }
}

async function initKoreanReadingModule() {
  checkMissingKrScripts();
  installKrAuthClaimHook();

  if (typeof cleanupReadingAudioEngine === "function") cleanupReadingAudioEngine();
  if (typeof stopReadingTts === "function") stopReadingTts();

  const token = localStorage.getItem("access_token");
  if (!currentUser && token) {
    try {
      const res = await fetch("/api/v1/auth/me", { headers: getAuthHeaders(false) });
      if (res.ok) currentUser = await res.json();
    } catch (e) {
      console.error(e);
    }
  }

  if (currentUser) {
    await claimPendingGuestAttempts(false);
  }

  const isStaff = isReadingStaffUser();
  document.querySelectorAll(".kreading-staff-only").forEach(el => {
    el.classList.toggle("hidden", !isStaff);
  });

  if (typeof loadReadingGroups === "function") {
    await loadReadingGroups();
  }
  if (typeof applyKreadingLanguage === "function") {
    applyKreadingLanguage();
  }

  // 공유 링크 쿼리 파라미터(?passage_id=... 또는 ?group_id=...) 처리
  const urlParams = new URLSearchParams(window.location.search);
  const sharedPassageId = urlParams.get("passage_id");
  const sharedGroupId = urlParams.get("group_id");

  if (sharedGroupId) {
    const grpSel = document.getElementById("kr-filter-group");
    if (grpSel && [...grpSel.options].some(o => String(o.value) === String(sharedGroupId))) {
      grpSel.value = sharedGroupId;
    }
  }

  await switchKreadingTab("test");

  if (sharedPassageId && typeof selectReadingPassage === "function") {
    const existsInCache = kreadingPassagesCache.some(
      p => String(p.id) === String(sharedPassageId)
    );
    if (!existsInCache) {
      const grpSel = document.getElementById("kr-filter-group");
      if (grpSel) grpSel.value = "";
      if (typeof loadReadingPassages === "function") {
        await loadReadingPassages(1);
      }
    }
    selectReadingPassage(sharedPassageId);
  }
}

async function switchKreadingTab(tabName) {
  krActiveTab = tabName;
  clearMsg();
  if (typeof cleanupReadingAudioEngine === "function") cleanupReadingAudioEngine();
  if (typeof stopReadingTts === "function") stopReadingTts();

  const tabs = ["test", "public", "my", "staff-attempts", "admin"];
  const staffTabs = new Set(["staff-attempts", "admin"]);

  tabs.forEach(t => {
    const btn = document.getElementById(`kr-tab-${t}`);
    const view = document.getElementById(`kr-view-${t}`);
    if (btn) {
      const staffCls = staffTabs.has(t) ? " kreading-staff-only" : "";
      btn.className = (t === tabName ? "" : "secondary") + staffCls;
    }
    if (view) view.classList.toggle("hidden", t !== tabName);
  });

  if (tabName === "test") {
    if (typeof loadReadingGroups === "function" && kreadingGroupsCache.length === 0) {
      await loadReadingGroups();
    }
    if (typeof loadReadingPassages === "function") {
      await loadReadingPassages(krTestPage);
    }
  } else if (tabName === "public") {
    if (typeof loadPublicReadingAttempts === "function") {
      await loadPublicReadingAttempts();
    }
  } else if (tabName === "my") {
    if (typeof loadMyReadingAttempts === "function") {
      await loadMyReadingAttempts();
    }
  } else if (tabName === "staff-attempts") {
    if (typeof loadStaffReadingAttempts === "function") {
      await loadStaffReadingAttempts();
    }
  } else if (tabName === "admin") {
    if (typeof loadReadingGroups === "function") {
      await loadReadingGroups();
    }
    if (typeof loadAdminReadingPassages === "function") {
      await loadAdminReadingPassages(krAdminPage);
    }
  }
}