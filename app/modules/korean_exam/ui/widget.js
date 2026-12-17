/* =========================================================
 * korean_exam/ui/widget.js — 공통 상태, 권한 판별 및 탭 컨트롤러
 * (js/tab_take.js, js/tab_history.js, js/admin_*.js 로드 후 실행)
 * ========================================================= */

var kexamGroups = [];
var kexamBankQuestions = [];
var editingGroupId = null;
var editingQuestionId = null;
var currentBankPage = 1;

var editingPaperId = null;
var paperPickerQuestions = [];
var paperPickerPage = 1;
var paperSelectedItems = [];
var managedPapersCache = [];

var currentExamPaper = null;
var examUserAnswers = {};
var examTimerInterval = null;
var examTotalSeconds = 600;
var examRemainingSeconds = 600;
var lastExamGradeResult = null;

var currentAudioPlayer = null;
var audioQueueCancelled = false;

var GUEST_PENDING_RESULT_KEY = "kexam_guest_pending_result";

function isExamStaffUser() {
  if (!currentUser) return false;
  const userGrade = String(currentUser.grade || currentUser.role || "").trim().toUpperCase();
  return userGrade === "ADMIN" || userGrade === "TEACHER";
}

function checkMissingKexamScripts() {
  const missing = [];
  if (typeof loadPublishedExamPapersForStudent !== "function") missing.push("js/tab_take.js");
  if (typeof loadMyExamHistory !== "function") missing.push("js/tab_history.js");
  if (typeof loadExamGroupsList !== "function") missing.push("js/admin_groups.js");
  if (typeof loadBankQuestionsList !== "function") missing.push("js/admin_questions.js");
  if (typeof saveExamPaper !== "function" || typeof loadManagedExamPapers !== "function") {
    missing.push("js/admin_papers.js");
  }
  if (missing.length > 0) {
    showMsg(
      `시험 모듈 하위 스크립트가 로드되지 않았습니다: ${missing.join(", ")} (manifest.json 및 ui 경로 확인 필요)`,
      true
    );
  }
}

async function initKoreanExamModule() {
  checkMissingKexamScripts();

  if (typeof stopAllExamAudio === "function") {
    stopAllExamAudio();
  }
  if (typeof stopExamTimer === "function") {
    stopExamTimer();
  }

  const token = localStorage.getItem("access_token");
  if (!currentUser && token) {
    try {
      const meRes = await fetch("/api/v1/auth/me", { headers: getAuthHeaders(false) });
      if (meRes.ok) {
        currentUser = await meRes.json();
      }
    } catch (e) {
      console.error("사용자 권한 확인 실패:", e);
    }
  }

  const isStaff = isExamStaffUser();
  document.querySelectorAll(".kexam-staff-only").forEach(el => {
    el.classList.toggle("hidden", !isStaff);
  });

  const guestBanner = document.getElementById("ke-guest-notice-banner");
  if (guestBanner) {
    guestBanner.classList.toggle("hidden", Boolean(currentUser));
  }

  if (
    currentUser &&
    sessionStorage.getItem(GUEST_PENDING_RESULT_KEY) &&
    typeof claimPendingGuestResult === "function"
  ) {
    await claimPendingGuestResult();
  }

  if (typeof renderChoicesEditor === "function") {
    renderChoicesEditor([], "1");
  }

  switchKexamTab("take");

  const urlParams = new URLSearchParams(window.location.search);
  const sharedPaperId = urlParams.get("paper_id");
  if (sharedPaperId && typeof loadSharedPaperLanding === "function") {
    await loadSharedPaperLanding(sharedPaperId);
  }
}

function switchKexamTab(tabName) {
  if (typeof clearMsg === "function") clearMsg();
  if (typeof stopAllExamAudio === "function") stopAllExamAudio();
  if (typeof hidePaperItemHoverPreview === "function") hidePaperItemHoverPreview();

  ["take", "history", "papers", "paper-editor", "questions", "groups"].forEach(t => {
    const sec = document.getElementById(`kexam-sec-${t}`);
    const btn = document.getElementById(`kexam-tab-${t}`);
    if (sec) sec.classList.toggle("hidden", t !== tabName);
    if (btn) btn.classList.toggle("active", t === tabName);
  });

  if (tabName === "take" && typeof loadPublishedExamPapersForStudent === "function") {
    loadPublishedExamPapersForStudent();
  } else if (tabName === "history" && typeof loadMyExamHistory === "function") {
    loadMyExamHistory();
  } else if (tabName === "papers") {
    if (typeof loadManagedExamPapers === "function") {
      loadManagedExamPapers();
    } else {
      showMsg("js/admin_papers.js가 로드되지 않아 시험지 목록을 불러올 수 없습니다.", true);
    }
  } else if (tabName === "paper-editor") {
    if (typeof loadPaperPickerQuestions === "function") {
      loadPaperPickerQuestions(paperPickerPage || 1);
      renderPaperSelectedItems();
    } else {
      showMsg("js/admin_papers.js가 로드되지 않아 시험지 제작 기능을 실행할 수 없습니다.", true);
    }
  } else if (tabName === "questions") {
    if (typeof loadBankQuestionsList === "function") {
      loadExamGroupsForSelect();
      loadBankQuestionsList(1);
    } else {
      showMsg("js/admin_questions.js가 로드되지 않아 문제은행 기능을 실행할 수 없습니다.", true);
    }
  } else if (tabName === "groups") {
    if (typeof loadExamGroupsList === "function") {
      loadExamGroupsList();
    } else {
      showMsg("js/admin_groups.js가 로드되지 않아 지문 그룹 기능을 실행할 수 없습니다.", true);
    }
  }
}