/* =========================================================
 * ko_grammar_dict/ui/js/dict_admin.js
 * 관리자 문법 항목 등록 · 수정 · 삭제 & 세부 결합 규칙 빌더
 * ========================================================= */

var CONJUGATION_CONDITION_PRESETS = [
  "양성모음 결합 (ㅏ, ㅗ)",
  "음성모음 결합 (ㅓ, ㅜ, ㅡ, ㅣ 등)",
  "받침 있음 (자음 어간/체언)",
  "받침 없음 (모음 어간/체언)",
  "'하다' 결합 (하다 → 해/하여)",
  "받침 'ㄹ' 끝소리 (ㄹ 탈락/유지)",
  "동사와 결합",
  "형용사와 결합",
  "명사(체언)와 결합",
  "불규칙 활용 (ㅂ/ㄷ/ㅅ/르/ㅎ)",
  "직접 입력",
];

function addGrammarConjugationRow(conditionVal = "", ruleVal = "", exampleVal = "") {
  const listEl = document.getElementById("g-conj-list");
  if (!listEl) return;

  const isPreset = CONJUGATION_CONDITION_PRESETS.includes(conditionVal);
  const selectedPreset = conditionVal
    ? isPreset
      ? conditionVal
      : "직접 입력"
    : CONJUGATION_CONDITION_PRESETS[0];
  const customCondition = !isPreset && conditionVal ? conditionVal : "";

  const row = document.createElement("div");
  row.className = "g-conj-row";
  row.style.cssText =
    "display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:6px; padding:6px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px;";

  const optionsHtml = CONJUGATION_CONDITION_PRESETS.map(
    p => `<option value="${escapeGrammarHtml(p)}" ${p === selectedPreset ? "selected" : ""}>${escapeGrammarHtml(p)}</option>`
  ).join("");

  row.innerHTML = `
    <select class="g-conj-preset" onchange="toggleCustomConjCondition(this)" style="flex:1.2; min-width:170px;">
      ${optionsHtml}
    </select>
    <input type="text" class="g-conj-custom ${selectedPreset === "직접 입력" ? "" : "hidden"}"
      value="${escapeGrammarHtml(customCondition)}"
      placeholder="결합 조건 직접 입력 (예: ㄷ 불규칙 동사)"
      style="flex:1.2; min-width:160px;" />
    <input type="text" class="g-conj-rule"
      value="${escapeGrammarHtml(ruleVal)}"
      placeholder="형태 변화 방식 (예: 어간 + -아요)"
      style="flex:1.5; min-width:180px;" />
    <input type="text" class="g-conj-example"
      value="${escapeGrammarHtml(exampleVal)}"
      placeholder="예시 (예: 가다 → 가요, 보다 → 봐요)"
      style="flex:1.5; min-width:180px;" />
    <button type="button" class="danger" style="padding:5px 9px; font-size:12px;" onclick="this.closest('.g-conj-row').remove()">삭제</button>
  `;
  listEl.appendChild(row);
}

function toggleCustomConjCondition(selectEl) {
  const row = selectEl.closest(".g-conj-row");
  if (!row) return;
  const customInput = row.querySelector(".g-conj-custom");
  if (!customInput) return;
  const isCustom = selectEl.value === "직접 입력";
  customInput.classList.toggle("hidden", !isCustom);
  if (isCustom) customInput.focus();
}

function addPresetConjugationPair(type) {
  if (type === "VOWEL") {
    addGrammarConjugationRow("양성모음 결합 (ㅏ, ㅗ)", "", "");
    addGrammarConjugationRow("음성모음 결합 (ㅓ, ㅜ, ㅡ, ㅣ 등)", "", "");
  } else if (type === "BATCHIM") {
    addGrammarConjugationRow("받침 있음 (자음 어간/체언)", "", "");
    addGrammarConjugationRow("받침 없음 (모음 어간/체언)", "", "");
  }
}

function renderConjugationEditorRows(rules) {
  const listEl = document.getElementById("g-conj-list");
  if (!listEl) return;
  listEl.innerHTML = "";
  if (Array.isArray(rules) && rules.length > 0) {
    rules.forEach(r => {
      addGrammarConjugationRow(r.condition || "", r.rule || "", r.example || "");
    });
  }
}

function collectConjugationRulesFromForm() {
  const rows = document.querySelectorAll("#g-conj-list .g-conj-row");
  const result = [];
  rows.forEach(row => {
    const preset = row.querySelector(".g-conj-preset")?.value || "";
    const custom = (row.querySelector(".g-conj-custom")?.value || "").trim();
    const condition = preset === "직접 입력" ? custom : preset;
    const rule = (row.querySelector(".g-conj-rule")?.value || "").trim();
    const example = (row.querySelector(".g-conj-example")?.value || "").trim();
    if (condition || rule) {
      result.push({ condition, rule, example });
    }
  });
  return result;
}

function startEditGrammarItem(id) {
  const item = loadedGrammarItems.find(g => String(g.id) === String(id));
  if (!item) return;

  editingGrammarId = item.id;
  document.getElementById("g-pattern").value = item.pattern || "";
  document.getElementById("g-meaning").value = item.meaning_id || "";
  document.getElementById("g-level").value = item.level || "초급";
  document.getElementById("g-rule").value = item.usage_rule || "";
  document.getElementById("g-tags").value = (item.tags || []).join(", ");

  renderConjugationEditorRows(item.conjugation_rules || []);

  const firstEx = (item.examples && item.examples[0]) || {};
  document.getElementById("g-ex-ko").value = firstEx.ko || "";
  document.getElementById("g-ex-id").value = firstEx.id || "";

  const formBox = document.getElementById("grammar-item-form");
  if (formBox) {
    formBox.style.background = "#eff6ff";
    formBox.style.borderColor = "#93c5fd";
  }
  const titleEl = document.getElementById("grammar-form-title");
  if (titleEl) titleEl.textContent = `[관리자] 문법 항목 수정 중: ${item.pattern}`;

  const submitBtn = document.getElementById("grammar-submit-btn");
  if (submitBtn) submitBtn.textContent = "문법 수정 완료";

  const cancelBtn = document.getElementById("grammar-cancel-btn");
  if (cancelBtn) cancelBtn.classList.remove("hidden");

  switchGrammarDictTab("ADMIN");
  const titleTop = document.getElementById("grammar-title");
  if (titleTop) titleTop.scrollIntoView({ behavior: "smooth" });
}

function cancelEditGrammarItem(goList = false) {
  editingGrammarId = null;
  const formBox = document.getElementById("grammar-item-form");
  if (formBox) {
    formBox.reset();
    formBox.style.background = "#f8fafc";
    formBox.style.borderColor = "#cbd5e1";
  }
  renderConjugationEditorRows([]);

  const titleEl = document.getElementById("grammar-form-title");
  if (titleEl) titleEl.textContent = "[관리자] 새 한국어 문법 등록";

  const submitBtn = document.getElementById("grammar-submit-btn");
  if (submitBtn) submitBtn.textContent = "문법 등록하기";

  const cancelBtn = document.getElementById("grammar-cancel-btn");
  if (cancelBtn) cancelBtn.classList.add("hidden");

  if (goList) {
    switchGrammarDictTab("LIST");
  }
}

async function submitGrammarItem(e) {
  e.preventDefault();
  clearMsg();

  const exKo = document.getElementById("g-ex-ko").value.trim();
  const exId = document.getElementById("g-ex-id").value.trim();
  const conjugation_rules = collectConjugationRulesFromForm();

  const url = editingGrammarId
    ? `/api/v1/modules/ko_grammar_dict/items/${editingGrammarId}`
    : "/api/v1/modules/ko_grammar_dict/items";
  const method = editingGrammarId ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: getAuthHeaders(),
    body: JSON.stringify({
      pattern: document.getElementById("g-pattern").value,
      meaning_id: document.getElementById("g-meaning").value,
      level: document.getElementById("g-level").value,
      usage_rule: document.getElementById("g-rule").value,
      conjugation_rules,
      tags: document.getElementById("g-tags").value.split(","),
      examples: exKo || exId ? [{ ko: exKo, id: exId }] : [],
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(`저장 실패: ${data.detail || "오류"}`, true);

  const wasEditing = Boolean(editingGrammarId);
  cancelEditGrammarItem(true);
  showMsg(wasEditing ? "문법 항목이 수정되었습니다." : "새 문법 항목이 등록되었습니다.");
  await searchGrammar(null, currentGrammarPage);
}

async function deleteGrammarItem(id) {
  if (!confirm("이 문법 항목을 삭제하시겠습니까?")) return;
  if (String(editingGrammarId) === String(id)) cancelEditGrammarItem(false);

  const res = await fetch(`/api/v1/modules/ko_grammar_dict/items/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("문법 항목이 삭제되었습니다.");
  await searchGrammar(null, currentGrammarPage);
}