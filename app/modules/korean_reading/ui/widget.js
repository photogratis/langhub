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

async function initKoreanReadingModule() {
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

function switchKreadingTab(tabName) {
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

  if (tabName === "test" && typeof loadReadingPassages === "function") {
    loadReadingPassages(krTestPage);
  } else if (tabName === "public" && typeof loadPublicReadingAttempts === "function") {
    loadPublicReadingAttempts();
  } else if (tabName === "my" && typeof loadMyReadingAttempts === "function") {
    loadMyReadingAttempts();
  } else if (tabName === "staff-attempts" && typeof loadStaffReadingAttempts === "function") {
    loadStaffReadingAttempts();
  } else if (tabName === "admin" && typeof loadAdminReadingPassages === "function") {
    loadAdminReadingPassages(krAdminPage);
  }
}