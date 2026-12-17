/* =========================================================
 * korean_reading/ui/widget.js
 * 코어 상태 관리, 권한 판별, 메뉴/기능 단위 하위 JS 동적 로더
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

var _krWidgetBaseUrl = (function () {
  if (document.currentScript && document.currentScript.src) {
    return document.currentScript.src.replace(/\/[^/]*$/, "");
  }
  return "/api/v1/modules/korean_reading/assets";
})();

var _krSubModulesLoaded = false;

function loadKrSubModules() {
  if (_krSubModulesLoaded) return Promise.resolve();
  const files = [
    "js/i18n.js",
    "js/tab_test.js",
    "js/tab_public.js",
    "js/tab_my.js",
    "js/tab_staff_attempts.js",
    "js/tab_admin.js",
  ];
  return files
    .reduce((chain, file) => {
      return chain.then(
        () =>
          new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = `${_krWidgetBaseUrl}/${file}?v=20261217`;
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Failed to load ${file}`));
            document.head.appendChild(script);
          })
      );
    }, Promise.resolve())
    .then(() => {
      _krSubModulesLoaded = true;
    });
}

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
  await loadKrSubModules();
  cleanupReadingAudioEngine();
  stopReadingTts();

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

  await loadReadingGroups();
  applyKreadingLanguage();
  switchKreadingTab("test");
}

function switchKreadingTab(tabName) {
  krActiveTab = tabName;
  clearMsg();
  cleanupReadingAudioEngine();
  stopReadingTts();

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

  if (tabName === "test") loadReadingPassages(krTestPage);
  else if (tabName === "public") loadPublicReadingAttempts();
  else if (tabName === "my") loadMyReadingAttempts();
  else if (tabName === "staff-attempts") loadStaffReadingAttempts();
  else if (tabName === "admin") loadAdminReadingPassages(krAdminPage);
}