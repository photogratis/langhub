/* =========================================================
   korean_conversation/ui/widget.js
   - 역할(남성/여성)별 Web Speech API 다중 화자 TTS 순차 재생
   - 브라우저 내장 한국어 음성 자동 매핑 + Pitch 보정
   - 역할극(Role-play) 모드 (상대방만 TTS 재생 / 내 차례 대기)
========================================================= */

var kconvGroupsCache = [];
var kconvDialoguesCache = [];
var activeConvDialogue = null;
var kcSelectedMyRole = "";
var kcIsPlayingSequence = false;
var kcCurrentLineIdx = -1;
var kcKoVoices = [];

function isKconvStaffUser() {
  if (!currentUser) return false;
  const g = String(currentUser.grade || "").trim().toUpperCase();
  return g === "ADMIN" || g === "TEACHER";
}

function loadKoreanBrowserVoices() {
  if (!("speechSynthesis" in window)) return [];
  const all = window.speechSynthesis.getVoices() || [];
  kcKoVoices = all.filter(v => v.lang && v.lang.toLowerCase().includes("ko"));
  return kcKoVoices;
}

if ("speechSynthesis" in window) {
  loadKoreanBrowserVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    loadKoreanBrowserVoices();
  };
}

async function initKoreanConversationModule() {
  stopKconvTts();
  loadKoreanBrowserVoices();

  const token = localStorage.getItem("access_token");
  if (!currentUser && token) {
    try {
      const res = await fetch("/api/v1/auth/me", { headers: getAuthHeaders(false) });
      if (res.ok) currentUser = await res.json();
    } catch (e) {}
  }

  const isStaff = isKconvStaffUser();
  document.querySelectorAll(".kconv-staff-only").forEach(el => {
    el.classList.toggle("hidden", !isStaff);
  });

  await loadKconvGroups();
  switchKconvTab("practice");
}

function switchKconvTab(tabName) {
  clearMsg();
  stopKconvTts();

  ["practice", "admin"].forEach(t => {
    const btn = document.getElementById(`kc-tab-${t}`);
    const view = document.getElementById(`kc-view-${t}`);
    if (btn) {
      btn.className = t === tabName
        ? (t === "admin" ? "kconv-staff-only" : "")
        : (t === "admin" ? "secondary kconv-staff-only" : "secondary");
    }
    if (view) view.classList.toggle("hidden", t !== tabName);
  });

  if (tabName === "practice") {
    loadKconvDialogues();
  } else if (tabName === "admin") {
    resetKconvForm();
    loadAdminKconvDialogues();
  }
}

/* =========================================================
   그룹 조회 및 생성
========================================================= */
async function loadKconvGroups() {
  const res = await fetch("/api/v1/modules/korean_conversation/groups", {
    headers: getAuthHeaders(false),
  });
  kconvGroupsCache = res.ok ? await res.json() : [];

  const opts = kconvGroupsCache
    .map(g => `<option value="${g.id}">[${g.level}] ${g.title}</option>`)
    .join("");

  const filterSel = document.getElementById("kc-filter-group");
  if (filterSel) {
    filterSel.innerHTML = `<option value="">전체 그룹</option>${opts}<option value="UNGROUPED">그룹 미지정</option>`;
  }

  const formSel = document.getElementById("kc-form-group");
  if (formSel) {
    formSel.innerHTML = `<option value="">그룹 없음</option>${opts}`;
  }

  const adminList = document.getElementById("kc-admin-group-list");
  if (adminList) {
    adminList.innerHTML = kconvGroupsCache.map(g => `
      <div style="background:#fff; border:1px solid #e9d5ff; border-radius:6px; padding:6px 10px; display:flex; justify-content:space-between; align-items:center;">
        <span><span class="pos-badge">${g.level}</span> <b>${g.title}</b> ${g.title_id ? `(${g.title_id})` : ""}</span>
        <button type="button" style="background:#dc2626; padding:3px 8px; font-size:11.5px;" onclick="deleteKconvGroup('${g.id}')">삭제</button>
      </div>
    `).join("");
  }
}

async function handleCreateKconvGroup(e) {
  e.preventDefault();
  const payload = {
    title: document.getElementById("kc-grp-title").value.trim(),
    title_id: document.getElementById("kc-grp-title-id").value.trim() || null,
    level: document.getElementById("kc-grp-level").value,
  };
  const res = await fetch("/api/v1/modules/korean_conversation/groups", {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) return showMsg("그룹 저장 실패", true);
  e.target.reset();
  showMsg("새 회화 그룹이 저장되었습니다.");
  await loadKconvGroups();
}

async function deleteKconvGroup(groupId) {
  if (!confirm("이 그룹을 삭제하시겠습니까?")) return;
  await fetch(`/api/v1/modules/korean_conversation/groups/${groupId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  await loadKconvGroups();
}

/* =========================================================
   다중 화자(남성/여성) 음성 선택 및 TTS 재생 엔진
========================================================= */
function resolveVoiceForRole(roleObj) {
  const voices = loadKoreanBrowserVoices();
  if (!voices.length) return { voice: null, pitch: roleObj.pitch || 1.0, rate: roleObj.rate || 1.0 };

  // 1) 지정된 특정 음성 이름이 현재 기기에 있으면 우선 사용
  if (roleObj.voice_name) {
    const exact = voices.find(v => v.name === roleObj.voice_name);
    if (exact) {
      return { voice: exact, pitch: roleObj.pitch || 1.0, rate: roleObj.rate || 1.0 };
    }
  }

  // 2) 성별 키워드(InJoon, Hyunsu, Male, 남성 / SunHi, Heami, Yuna, Female, 여성)로 자동 매칭
  const isMale = roleObj.gender === "male";
  const maleKeywords = ["injoon", "hyunsu", "bongjin", "gookmin", "male", "남성", "man"];
  const femaleKeywords = ["sunhi", "heami", "yuna", "jimin", "seoyeon", "female", "여성", "woman"];

  let matched = voices.find(v => {
    const lower = v.name.toLowerCase();
    return isMale
      ? maleKeywords.some(k => lower.includes(k))
      : femaleKeywords.some(k => lower.includes(k));
  });

  // 3) 키워드 매칭이 안 될 경우 목록 인덱스 및 Pitch(음높이)로 남/여 명확히 구분
  let finalPitch = roleObj.pitch || (isMale ? 0.82 : 1.15);
  if (!matched) {
    matched = isMale && voices.length > 1 ? voices[1] : voices[0];
  }

  return {
    voice: matched,
    pitch: finalPitch,
    rate: roleObj.rate || 1.0,
  };
}

function speakSingleUtterance(text, roleObj, speedMultiplier = 1.0) {
  return new Promise(resolve => {
    if (!("speechSynthesis" in window)) return resolve();

    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = "ko-KR";

    const cfg = resolveVoiceForRole(roleObj || { gender: "female", pitch: 1.0, rate: 1.0 });
    if (cfg.voice) utt.voice = cfg.voice;
    utt.pitch = cfg.pitch;
    utt.rate = Math.max(0.5, Math.min(1.6, cfg.rate * speedMultiplier));

    utt.onend = () => resolve();
    utt.onerror = () => resolve();
    window.speechSynthesis.speak(utt);
  });
}

function stopKconvTts() {
  kcIsPlayingSequence = false;
  kcCurrentLineIdx = -1;
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
  const stopBtn = document.getElementById("kc-btn-stop-tts");
  if (stopBtn) stopBtn.classList.add("hidden");
  highlightActiveLine(-1);
}

async function playSingleConversationLine(lineIdx) {
  if (!activeConvDialogue || !activeConvDialogue.lines[lineIdx]) return;
  stopKconvTts();

  const line = activeConvDialogue.lines[lineIdx];
  const roleObj = (activeConvDialogue.roles || []).find(r => r.name === line.speaker_name) || { gender: "female" };

  const stopBtn = document.getElementById("kc-btn-stop-tts");
  if (stopBtn) stopBtn.classList.remove("hidden");
  highlightActiveLine(lineIdx);

  await speakSingleUtterance(line.text_ko, roleObj, 1.0);

  if (stopBtn) stopBtn.classList.add("hidden");
  highlightActiveLine(-1);
}

async function playFullConversation(speedMultiplier = 1.0) {
  if (!activeConvDialogue || !activeConvDialogue.lines?.length) return;
  stopKconvTts();

  kcIsPlayingSequence = true;
  const stopBtn = document.getElementById("kc-btn-stop-tts");
  const statusEl = document.getElementById("kc-player-status");
  if (stopBtn) stopBtn.classList.remove("hidden");

  const lines = activeConvDialogue.lines;
  const roles = activeConvDialogue.roles || [];

  for (let i = 0; i < lines.length; i++) {
    if (!kcIsPlayingSequence) break;

    const line = lines[i];
    highlightActiveLine(i);

    // 역할극 모드: 사용자가 선택한 역할 차례면 TTS 대신 읽을 시간(또는 안내) 제공
    if (kcSelectedMyRole && line.speaker_name === kcSelectedMyRole) {
      if (statusEl) {
        statusEl.innerHTML = `🎤 <b>[${line.speaker_name}]</b> 당신의 차례입니다! 소리 내어 읽어보세요...`;
        statusEl.style.color = "#fbbf24";
      }
      // 대사 길이에 비례해 사용자가 읽을 시간 대기 (최소 2.5초)
      const waitMs = Math.max(2500, line.text_ko.length * 260);
      await new Promise(r => setTimeout(r, waitMs));
      continue;
    }

    const roleObj = roles.find(r => r.name === line.speaker_name) || { gender: "female" };
    if (statusEl) {
      statusEl.innerHTML = `🔊 <b>${line.speaker_name}</b> (${roleObj.gender === "male" ? "남성" : "여성"}) 발화 중...`;
      statusEl.style.color = "#4ade80";
    }

    await speakSingleUtterance(line.text_ko, roleObj, speedMultiplier);
    if (!kcIsPlayingSequence) break;
    await new Promise(r => setTimeout(r, 350)); // 화자 전환 텀
  }

  if (kcIsPlayingSequence && statusEl) {
    statusEl.textContent = "✅ 전체 대화가 완료되었습니다.";
    statusEl.style.color = "#38bdf8";
  }
  kcIsPlayingSequence = false;
  if (stopBtn) stopBtn.classList.add("hidden");
  highlightActiveLine(-1);
}

function highlightActiveLine(idx) {
  kcCurrentLineIdx = idx;
  document.querySelectorAll(".kc-line-bubble").forEach((el, i) => {
    if (i === idx) {
      el.style.outline = "2px solid #2563eb";
      el.style.transform = "scale(1.01)";
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else {
      el.style.outline = "none";
      el.style.transform = "none";
    }
  });
}

/* =========================================================
   탭 1: 회화 목록 및 스튜디오 렌더링
========================================================= */
async function loadKconvDialogues() {
  const groupId = document.getElementById("kc-filter-group")?.value || "";
  const level = document.getElementById("kc-filter-level")?.value || "";
  const q = document.getElementById("kc-filter-q")?.value.trim() || "";

  const params = new URLSearchParams();
  if (groupId) params.append("group_id", groupId);
  if (level) params.append("level", level);
  if (q) params.append("q", q);

  const res = await fetch(`/api/v1/modules/korean_conversation/dialogues?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });
  const listEl = document.getElementById("kc-dialogue-list");
  if (!res.ok) {
    listEl.innerHTML = `<p style="color:#b91c1c;">회화 목록을 불러오지 못했습니다.</p>`;
    return;
  }

  kconvDialoguesCache = await res.json();
  if (!kconvDialoguesCache.length) {
    listEl.innerHTML = `<p style="color:#64748b; text-align:center; padding:16px;">등록된 회화 자료가 없습니다.</p>`;
    return;
  }

  listEl.innerHTML = kconvDialoguesCache.map(d => {
    const rolesText = (d.roles || [])
      .map(r => `${r.name}(${r.gender === "male" ? "남" : "여"})`)
      .join(" · ");
    return `
      <div class="word-card" style="background:#fff; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <div>
            <span class="pos-badge">${d.level}</span>
            ${d.conversation_groups ? `<span class="tag" style="background:#f3e8ff; color:#6b21a8; margin-left:4px;">📁 ${d.conversation_groups.title}</span>` : ""}
            <strong style="font-size:15px; margin-left:6px;">${d.title}</strong>
          </div>
          <div style="font-size:12.5px; color:#64748b; margin-top:4px;">
            등장인물: <b>${rolesText || "기본 화자"}</b>
          </div>
        </div>
        <button type="button" style="background:#2563eb; padding:8px 14px;" onclick="selectConversationForPractice('${d.id}')">
          💬 대화 연습하기
        </button>
      </div>
    `;
  }).join("");
}

async function selectConversationForPractice(dialogueId) {
  stopKconvTts();
  const res = await fetch(`/api/v1/modules/korean_conversation/dialogues/${dialogueId}`, {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("회화 상세 내용을 불러오지 못했습니다.", true);

  activeConvDialogue = await res.json();
  kcSelectedMyRole = "";

  document.getElementById("kc-active-level").textContent = activeConvDialogue.level;
  document.getElementById("kc-active-title").textContent = activeConvDialogue.title;

  const grpEl = document.getElementById("kc-active-group");
  if (activeConvDialogue.conversation_groups) {
    grpEl.textContent = `📁 ${activeConvDialogue.conversation_groups.title}`;
    grpEl.classList.remove("hidden");
  } else {
    grpEl.classList.add("hidden");
  }

  const roles = activeConvDialogue.roles || [];
  document.getElementById("kc-active-roles-badge").innerHTML = roles.map(r => `
    <span class="tag" style="background:${r.gender === "male" ? "#dbeafe; color:#1e40af" : "#fce7f3; color:#9d174d"};">
      ${r.gender === "male" ? "👨" : "👩"} ${r.name}
    </span>
  `).join("");

  const roleSel = document.getElementById("kc-my-role-select");
  roleSel.innerHTML = `<option value="">전체 듣기 모드</option>` +
    roles.map(r => `<option value="${r.name}">🎭 ${r.name} 역할 맡기</option>`).join("");

  renderConversationLines();

  const studio = document.getElementById("kc-studio-box");
  studio.classList.remove("hidden");
  studio.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function onChangeMyRole() {
  stopKconvTts();
  kcSelectedMyRole = document.getElementById("kc-my-role-select")?.value || "";
  renderConversationLines();
}

function renderConversationLines() {
  if (!activeConvDialogue) return;
  const container = document.getElementById("kc-chat-container");
  const showTrans = Boolean(document.getElementById("kc-show-translation")?.checked);
  const roles = activeConvDialogue.roles || [];

  container.innerHTML = (activeConvDialogue.lines || []).map((line, idx) => {
    const roleIdx = roles.findIndex(r => r.name === line.speaker_name);
    const roleObj = roleIdx >= 0 ? roles[roleIdx] : { gender: "female" };
    const isRightSide = kcSelectedMyRole
      ? line.speaker_name === kcSelectedMyRole
      : roleIdx % 2 === 1;

    const isMyTurn = kcSelectedMyRole && line.speaker_name === kcSelectedMyRole;
    const bubbleBg = isMyTurn
      ? "#fef9c3; border:1px solid #fde047;"
      : (roleObj.gender === "male" ? "#eff6ff; border:1px solid #bfdbfe;" : "#fdf2f8; border:1px solid #fbcfe8;");

    return `
      <div style="display:flex; flex-direction:column; align-items:${isRightSide ? "flex-end" : "flex-start"};">
        <div style="font-size:12px; font-weight:700; color:#475569; margin-bottom:3px;">
          ${roleObj.gender === "male" ? "👨" : "👩"} ${line.speaker_name} ${isMyTurn ? "(내 역할)" : ""}
        </div>
        <div class="kc-line-bubble" onclick="playSingleConversationLine(${idx})"
             style="max-width:82%; background:${bubbleBg} border-radius:12px; padding:10px 14px; cursor:pointer; transition:all 0.15s;">
          <div style="font-size:15.5px; font-weight:600; color:#0f172a; line-height:1.5;">
            ${line.text_ko} <span style="font-size:12px; color:#64748b;">🔊</span>
          </div>
          ${showTrans && line.text_id ? `<div style="font-size:13px; color:#475569; margin-top:4px;">${line.text_id}</div>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

/* =========================================================
   탭 2: 관리자/선생님 회화 & 역할 에디터
========================================================= */
function addKconvRoleRow(role = { name: "", gender: "female", voice_name: "", pitch: 1.15, rate: 1.0 }) {
  const editor = document.getElementById("kc-roles-editor");
  const voices = loadKoreanBrowserVoices();
  const voiceOptions = `<option value="">자동 (성별에 맞춰 자동 배정)</option>` +
    voices.map(v => `<option value="${v.name}" ${role.voice_name === v.name ? "selected" : ""}>${v.name}</option>`).join("");

  const row = document.createElement("div");
  row.className = "kc-role-row";
  row.style.cssText = "display:flex; gap:6px; flex-wrap:wrap; align-items:center; background:#fff; padding:8px; border-radius:6px; border:1px solid #cbd5e1;";
  row.innerHTML = `
    <input type="text" class="kc-role-name" placeholder="역할 이름 (예: 민수)" value="${role.name || ""}" required oninput="syncRoleOptionsInLines()" style="width:130px;" />
    <select class="kc-role-gender" onchange="onRoleGenderPresetChange(this)">
      <option value="male" ${role.gender === "male" ? "selected" : ""}>👨 남성 톤</option>
      <option value="female" ${role.gender !== "male" ? "selected" : ""}>👩 여성 톤</option>
    </select>
    <select class="kc-role-voice" style="max-width:200px;">${voiceOptions}</select>
    <label style="font-size:12px;">음높이:
      <input type="number" class="kc-role-pitch" step="0.05" min="0.5" max="1.6" value="${role.pitch ?? (role.gender === "male" ? 0.85 : 1.15)}" style="width:62px;" />
    </label>
    <button type="button" style="background:#0284c7; padding:4px 8px; font-size:12px;" onclick="previewRoleVoice(this)">🔊 미리듣기</button>
    <button type="button" style="background:#dc2626; padding:4px 8px; font-size:12px;" onclick="this.parentElement.remove(); syncRoleOptionsInLines();">삭제</button>
  `;
  editor.appendChild(row);
  syncRoleOptionsInLines();
}

function onRoleGenderPresetChange(sel) {
  const row = sel.closest(".kc-role-row");
  const pitchInput = row.querySelector(".kc-role-pitch");
  if (pitchInput) {
    pitchInput.value = sel.value === "male" ? "0.85" : "1.15";
  }
}

function previewRoleVoice(btn) {
  const row = btn.closest(".kc-role-row");
  const name = row.querySelector(".kc-role-name").value.trim() || "화자";
  const gender = row.querySelector(".kc-role-gender").value;
  const voice_name = row.querySelector(".kc-role-voice").value || null;
  const pitch = parseFloat(row.querySelector(".kc-role-pitch").value || "1.0");

  stopKconvTts();
  speakSingleUtterance(`안녕하세요, 저는 ${name}입니다. 반갑습니다.`, { name, gender, voice_name, pitch, rate: 1.0 });
}

function getDefinedRolesFromEditor() {
  const rows = document.querySelectorAll(".kc-role-row");
  const list = [];
  rows.forEach(r => {
    const name = r.querySelector(".kc-role-name").value.trim();
    if (!name) return;
    list.push({
      name,
      gender: r.querySelector(".kc-role-gender").value,
      voice_name: r.querySelector(".kc-role-voice").value || null,
      pitch: parseFloat(r.querySelector(".kc-role-pitch").value || "1.0"),
      rate: 1.0,
    });
  });
  return list;
}

function syncRoleOptionsInLines() {
  const roles = getDefinedRolesFromEditor();
  document.querySelectorAll(".kc-line-speaker").forEach(sel => {
    const prev = sel.value;
    sel.innerHTML = roles.length
      ? roles.map(r => `<option value="${r.name}">${r.name} (${r.gender === "male" ? "남" : "여"})</option>`).join("")
      : `<option value="">역할을 먼저 입력하세요</option>`;
    if (roles.some(r => r.name === prev)) sel.value = prev;
  });
}

function addKconvLineRow(line = { speaker_name: "", text_ko: "", text_id: "" }) {
  const editor = document.getElementById("kc-lines-editor");
  const roles = getDefinedRolesFromEditor();
  const speakerOpts = roles.length
    ? roles.map(r => `<option value="${r.name}" ${line.speaker_name === r.name ? "selected" : ""}>${r.name} (${r.gender === "male" ? "남" : "여"})</option>`).join("")
    : `<option value="">역할을 먼저 입력하세요</option>`;

  const row = document.createElement("div");
  row.className = "kc-line-row";
  row.style.cssText = "display:flex; gap:6px; flex-wrap:wrap; align-items:center; background:#fff; padding:8px; border-radius:6px; border:1px solid #e2e8f0;";
  row.innerHTML = `
    <select class="kc-line-speaker" style="width:130px;">${speakerOpts}</select>
    <input type="text" class="kc-line-ko" placeholder="한국어 대사 *" value="${line.text_ko || ""}" required style="flex:2; min-width:180px;" />
    <input type="text" class="kc-line-id" placeholder="인도네시아어 번역 (선택)" value="${line.text_id || ""}" style="flex:2; min-width:160px;" />
    <button type="button" style="background:#dc2626; padding:4px 8px; font-size:12px;" onclick="this.parentElement.remove()">삭제</button>
  `;
  editor.appendChild(row);
}

function resetKconvForm() {
  document.getElementById("kc-edit-id").value = "";
  document.getElementById("kc-form-heading").textContent = "➕ 새 회화 시나리오 등록";
  document.getElementById("kc-btn-reset-form").classList.add("hidden");
  document.getElementById("kc-form-title").value = "";
  document.getElementById("kc-form-title-id").value = "";

  document.getElementById("kc-roles-editor").innerHTML = "";
  document.getElementById("kc-lines-editor").innerHTML = "";

  // 기본 남/여 2인 역할 & 2줄 샘플 세팅
  addKconvRoleRow({ name: "민수", gender: "male", pitch: 0.85, rate: 1.0 });
  addKconvRoleRow({ name: "지수", gender: "female", pitch: 1.15, rate: 1.0 });
  addKconvLineRow({ speaker_name: "민수", text_ko: "", text_id: "" });
  addKconvLineRow({ speaker_name: "지수", text_ko: "", text_id: "" });
}

async function handleSaveKconvDialogue(e) {
  e.preventDefault();
  clearMsg();

  const roles = getDefinedRolesFromEditor();
  if (!roles.length) return showMsg("최소 1명 이상의 등장인물(역할)을 등록해 주세요.", true);

  const lineRows = document.querySelectorAll(".kc-line-row");
  const lines = [];
  lineRows.forEach((r, idx) => {
    const speaker_name = r.querySelector(".kc-line-speaker").value;
    const text_ko = r.querySelector(".kc-line-ko").value.trim();
    const text_id = r.querySelector(".kc-line-id").value.trim();
    if (speaker_name && text_ko) {
      lines.push({ line_order: idx + 1, speaker_name, text_ko, text_id });
    }
  });

  if (!lines.length) return showMsg("최소 1개 이상의 한국어 대사를 입력해 주세요.", true);

  const payload = {
    group_id: document.getElementById("kc-form-group").value || null,
    level: document.getElementById("kc-form-level").value,
    title: document.getElementById("kc-form-title").value.trim(),
    title_id: document.getElementById("kc-form-title-id").value.trim() || null,
    tags: [],
    roles,
    lines,
  };

  const editId = document.getElementById("kc-edit-id").value;
  const url = editId
    ? `/api/v1/modules/korean_conversation/dialogues/${editId}`
    : "/api/v1/modules/korean_conversation/dialogues";

  const res = await fetch(url, {
    method: editId ? "PUT" : "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(data.detail || "회화 저장 실패", true);

  showMsg(editId ? "회화가 수정되었습니다." : "새 회화 시나리오가 등록되었습니다!");
  resetKconvForm();
  loadAdminKconvDialogues();
}

async function loadAdminKconvDialogues() {
  const res = await fetch("/api/v1/modules/korean_conversation/dialogues", {
    headers: getAuthHeaders(false),
  });
  const container = document.getElementById("kc-admin-dialogue-list");
  if (!res.ok) return;

  const list = await res.json();
  container.innerHTML = list.map(d => `
    <div class="word-card" style="background:#fff; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <div>
        <span class="pos-badge">${d.level}</span>
        ${d.conversation_groups ? `<span class="tag" style="background:#f3e8ff; color:#6b21a8; margin-left:4px;">📁 ${d.conversation_groups.title}</span>` : ""}
        <strong style="margin-left:6px;">${d.title}</strong>
      </div>
      <div style="display:flex; gap:6px;">
        <button type="button" style="background:#0284c7; padding:5px 10px; font-size:12px;" onclick="editKconvDialogue('${d.id}')">✏️ 수정</button>
        <button type="button" style="background:#dc2626; padding:5px 10px; font-size:12px;" onclick="deleteKconvDialogue('${d.id}')">🗑️ 삭제</button>
      </div>
    </div>
  `).join("");
}

async function editKconvDialogue(dialogueId) {
  const res = await fetch(`/api/v1/modules/korean_conversation/dialogues/${dialogueId}`, {
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return;
  const d = await res.json();

  document.getElementById("kc-edit-id").value = d.id;
  document.getElementById("kc-form-heading").textContent = `✏️ 회화 수정 — ${d.title}`;
  document.getElementById("kc-btn-reset-form").classList.remove("hidden");
  document.getElementById("kc-form-group").value = d.group_id || "";
  document.getElementById("kc-form-level").value = d.level || "초급";
  document.getElementById("kc-form-title").value = d.title || "";
  document.getElementById("kc-form-title-id").value = d.title_id || "";

  document.getElementById("kc-roles-editor").innerHTML = "";
  (d.roles || []).forEach(r => addKconvRoleRow(r));

  document.getElementById("kc-lines-editor").innerHTML = "";
  (d.lines || []).forEach(l => addKconvLineRow(l));

  document.getElementById("kc-view-admin").scrollIntoView({ behavior: "smooth" });
}

async function deleteKconvDialogue(dialogueId) {
  if (!confirm("이 회화 시나리오를 삭제하시겠습니까?")) return;
  const res = await fetch(`/api/v1/modules/korean_conversation/dialogues/${dialogueId}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("삭제되었습니다.");
  loadAdminKconvDialogues();
}