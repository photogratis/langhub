/* =========================================================
 * ko_grammar_dict/ui/js/dict_admin.js
 * 관리자 문법 항목 등록 · 수정 · 삭제
 * ========================================================= */

function startEditGrammarItem(id) {
  const item = loadedGrammarItems.find(g => String(g.id) === String(id));
  if (!item) return;

  editingGrammarId = item.id;
  document.getElementById("g-pattern").value = item.pattern || "";
  document.getElementById("g-meaning").value = item.meaning_id || "";
  document.getElementById("g-level").value = item.level || "초급";
  document.getElementById("g-rule").value = item.usage_rule || "";
  document.getElementById("g-tags").value = (item.tags || []).join(", ");

  const firstEx = (item.examples && item.examples[0]) || {};
  document.getElementById("g-ex-ko").value = firstEx.ko || "";
  document.getElementById("g-ex-id").value = firstEx.id || "";

  const formBox = document.getElementById("grammar-item-form");
  if (formBox) {
    formBox.style.background = "#eff6ff";
    formBox.style.borderColor = "#93c5fd";
    formBox.scrollIntoView({ behavior: "smooth" });
  }
  const titleEl = document.getElementById("grammar-form-title");
  if (titleEl) titleEl.textContent = "[관리자] 문법 항목 수정 중";

  const submitBtn = document.getElementById("grammar-submit-btn");
  if (submitBtn) submitBtn.textContent = "문법 수정 완료";

  const cancelBtn = document.getElementById("grammar-cancel-btn");
  if (cancelBtn) cancelBtn.classList.remove("hidden");
}

function cancelEditGrammarItem() {
  editingGrammarId = null;
  const formBox = document.getElementById("grammar-item-form");
  if (formBox) {
    formBox.reset();
    formBox.style.background = "#f8fafc";
    formBox.style.borderColor = "#cbd5e1";
  }
  const titleEl = document.getElementById("grammar-form-title");
  if (titleEl) titleEl.textContent = "[관리자] 새 한국어 문법 등록";

  const submitBtn = document.getElementById("grammar-submit-btn");
  if (submitBtn) submitBtn.textContent = "문법 등록하기";

  const cancelBtn = document.getElementById("grammar-cancel-btn");
  if (cancelBtn) cancelBtn.classList.add("hidden");
}

async function submitGrammarItem(e) {
  e.preventDefault();
  clearMsg();

  const exKo = document.getElementById("g-ex-ko").value.trim();
  const exId = document.getElementById("g-ex-id").value.trim();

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
      tags: document.getElementById("g-tags").value.split(","),
      examples: exKo || exId ? [{ ko: exKo, id: exId }] : [],
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showMsg(`저장 실패: ${data.detail || "오류"}`, true);

  const wasEditing = Boolean(editingGrammarId);
  cancelEditGrammarItem();
  showMsg(wasEditing ? "문법 항목이 수정되었습니다." : "새 문법 항목이 등록되었습니다.");
  await searchGrammar(null, currentGrammarPage);
}

async function deleteGrammarItem(id) {
  if (!confirm("이 문법 항목을 삭제하시겠습니까?")) return;
  if (String(editingGrammarId) === String(id)) cancelEditGrammarItem();

  const res = await fetch(`/api/v1/modules/ko_grammar_dict/items/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(false),
  });
  if (!res.ok) return showMsg("삭제 실패", true);
  showMsg("문법 항목이 삭제되었습니다.");
  await searchGrammar(null, currentGrammarPage);
}