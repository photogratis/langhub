/* =========================================================
 * ko_grammar_dict/ui/widget.js
 * 한국어 문법사전 초기화 및 공통 유틸리티
 * ========================================================= */

var loadedGrammarItems = [];
var editingGrammarId = null;
var currentGrammarPage = 1;

function escapeGrammarHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function initGrammarModule() {
  editingGrammarId = null;
  currentGrammarPage = 1;

  const isAdmin = currentUser && String(currentUser.grade || "").toUpperCase() === "ADMIN";
  const adminArea = document.getElementById("grammar-admin-area");
  if (adminArea) adminArea.classList.toggle("hidden", !isAdmin);

  await searchGrammar(null, 1);
}