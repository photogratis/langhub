/* =========================================================
 * korean_exam/ui/widget.js
 * 공통 상태, 유틸리티 헬퍼(밑줄 포맷터 포함), 오디오/TTS 재생 엔진, 권한 및 탭 컨트롤러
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
var examPointPolicyCache = null;
var lastFocusedExamInput = null;

var GUEST_PENDING_RESULT_KEY = "kexam_guest_pending_result";

/* =========================================================
 * 공통 유틸리티 헬퍼 및 밑줄([u]...[/u]) 포맷터
 * ========================================================= */
function escapeHtmlAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatExamRichText(str) {
  const escaped = escapeHtmlAttr(str);
  return escaped
    .replace(
      /\[u\]([\s\S]*?)\[\/u\]/gi,
      '<u style="text-underline-offset:3px; text-decoration-thickness:1.5px;">$1</u>'
    )
    .replace(
      /&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi,
      '<u style="text-underline-offset:3px; text-decoration-thickness:1.5px;">$1</u>'
    );
}

function stripExamMarkupTags(str) {
  return String(str || "")
    .replace(/\[\/?u\]/gi, "")
    .replace(/<\/?u>/gi, "");
}

function wrapSelectionWithUnderlineTag(scopeSelector) {
  const scope = scopeSelector ? document.querySelector(scopeSelector) : document;
  let el = document.activeElement;

  if (
    !el ||
    (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA") ||
    (scope && !scope.contains(el))
  ) {
    el = lastFocusedExamInput;
  }

  if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) {
    showMsg("밑줄을 적용할 발문·지문·보기 입력칸을 먼저 클릭하거나 글자를 드래그해 주세요.", true);
    return;
  }

  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const replacement = selected ? `[u]${selected}[/u]` : `[u][/u]`;

  el.value = el.value.slice(0, start) + replacement + el.value.slice(end);
  el.focus();

  const cursorPos = selected ? start + replacement.length : start + 3;
  el.setSelectionRange(cursorPos, cursorPos);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

document.addEventListener("focusin", e => {
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
    if (
      t.id?.startsWith("kq-") ||
      t.id?.startsWith("kg-")
    ) {
      lastFocusedExamInput = t;
    }
  }
});

function getAttemptModeLabel(mode) {
  if (mode === "RETRY_WRONG") return "틀린 문항 다시보기";
  if (mode === "RETRY_ALL") return "전체 다시보기";
  return "본시험";
}

function formatMMSS(sec) {
  const sTotal = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(sTotal / 60);
  const s = sTotal % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* =========================================================
 * 오디오 파일 + TTS 읽어주기 순차 재생 엔진
 * ========================================================= */
function stopAllExamAudio() {
  audioQueueCancelled = true;
  if (currentAudioPlayer) {
    try {
      currentAudioPlayer.pause();
      currentAudioPlayer.currentTime = 0;
    } catch (e) {}
    currentAudioPlayer = null;
  }
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {}
  }
}

function playSingleMediaOrTTS(audioUrl, ttsText) {
  return new Promise(resolve => {
    if (audioQueueCancelled) return resolve();

    const cleanAudio = String(audioUrl || "").trim();
    const cleanTts = stripExamMarkupTags(ttsText).trim();

    if (cleanAudio) {
      const audio = new Audio(cleanAudio);
      currentAudioPlayer = audio;
      audio.onended = () => {
        currentAudioPlayer = null;
        resolve();
      };
      audio.onerror = () => {
        currentAudioPlayer = null;
        if (cleanTts && !audioQueueCancelled) {
          playSingleMediaOrTTS("", cleanTts).then(resolve);
        } else {
          resolve();
        }
      };
      audio.play().catch(() => {
        currentAudioPlayer = null;
        resolve();
      });
      return;
    }

    if (cleanTts && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(cleanTts);
      utter.lang = "ko-KR";
      utter.rate = 0.95;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
      return;
    }

    resolve();
  });
}

async function playQuestionSequence(sectionIdx, qIdx) {
  stopAllExamAudio();
  audioQueueCancelled = false;

  if (!currentExamPaper || !Array.isArray(currentExamPaper.sections)) return;
  const section = currentExamPaper.sections[sectionIdx];
  if (!section || !Array.isArray(section.questions)) return;
  const q = section.questions[qIdx];
  if (!q) return;

  const queue = [];
  if (section.group_info && (section.group_info.audio_url || section.group_info.tts_text)) {
    queue.push({
      audio: section.group_info.audio_url,
      tts: section.group_info.tts_text,
    });
  }
  if (q.audio_url || q.tts_text) {
    queue.push({
      audio: q.audio_url,
      tts: q.tts_text,
    });
  }
  (q.choices || []).forEach((ch, idx) => {
    if (ch.audio_url || ch.tts_text) {
      const prefixTts = ch.tts_text ? `${idx + 1}번. ${ch.tts_text}` : "";
      queue.push({
        audio: ch.audio_url,
        tts: prefixTts,
      });
    }
  });

  for (const item of queue) {
    if (audioQueueCancelled) break;
    await playSingleMediaOrTTS(item.audio, item.tts);
    if (audioQueueCancelled) break;
    await new Promise(r => setTimeout(r, 350));
  }
}

/* =========================================================
 * 권한 판별 및 모듈 초기화 · 탭 컨트롤러
 * ========================================================= */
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

  stopAllExamAudio();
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
  stopAllExamAudio();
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