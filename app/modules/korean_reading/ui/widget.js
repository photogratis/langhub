/* =========================================================
 * korean_reading/ui/widget.js
 * 코어 상태 관리, 권한 판별 및 탭 전환 컨트롤러
 * (js/i18n.js 및 js/tab_*.js 로드 후 마지막에 실행됨)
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

function isReadingStaffUser() {
  if (!currentUser) return false;
  const g = String(currentUser.grade || "").trim().toUpperCase();
  return g === "ADMIN" || g === "TEACHER";
}

function isReadingAdminUser() {
  if (!currentUser) return false;
  return String(currentUser.grade || "").trim().toUpperCase() === "ADMIN";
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
  switchKreadingTab("test");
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
    } else {
      const listEl = document.getElementById("kr-admin-passage-list");
      if (listEl) {
        listEl.innerHTML = `<p style="color:#b91c1c; text-align:center; padding:16px;">js/tab_admin.js 파일이 로드되지 않았습니다.</p>`;
      }
    }
  }
}