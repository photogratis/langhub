/* =========================================================
 * ko_grammar_dict/ui/widget.js
 * 한국어 문법사전 초기화 · 목록/등록 탭 전환 · 공통 유틸리티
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

function isGrammarDictAdmin() {
  return Boolean(currentUser && String(currentUser.grade || "").trim().toUpperCase() === "ADMIN");
}

function switchGrammarDictTab(tab) {
  const isList = tab === "LIST";
  const isAdminTab = tab === "ADMIN";
  const userIsAdmin = isGrammarDictAdmin();

  const listView = document.getElementById("g-view-list");
  const adminView = document.getElementById("g-view-admin");

  if (listView) {
    listView.classList.toggle("hidden", !isList);
    listView.style.display = isList ? "block" : "none";
  }
  if (adminView) {
    const showAdmin = isAdminTab && userIsAdmin;
    adminView.classList.toggle("hidden", !showAdmin);
    adminView.style.display = showAdmin ? "block" : "none";
  }

  const listBtn = document.getElementById("g-tab-list-btn");
  if (listBtn) {
    listBtn.className = isList ? "" : "secondary";
    listBtn.style.background = isList ? "#2563eb" : "";
  }

  const adminBtn = document.getElementById("g-tab-admin-btn");
  if (adminBtn) {
    adminBtn.classList.toggle("hidden", !userIsAdmin);
    adminBtn.style.display = userIsAdmin ? "inline-block" : "none";
    if (userIsAdmin) {
      adminBtn.className = isAdminTab ? "" : "secondary";
      adminBtn.style.background = isAdminTab ? "#0f172a" : "";
      adminBtn.textContent = editingGrammarId ? "✏️ 문법 수정 중" : "➕ 새 문법 등록";
    }
  }
}

function openNewGrammarAdminTab() {
  if (typeof cancelEditGrammarItem === "function") {
    cancelEditGrammarItem(false);
  }
  switchGrammarDictTab("ADMIN");
}

async function initGrammarModule() {
  editingGrammarId = null;
  currentGrammarPage = 1;

  // currentUser 정보가 늦게 로드된 경우 보정
  const token = localStorage.getItem("access_token");
  if (!currentUser && token) {
    try {
      const res = await fetch("/api/v1/auth/me", { headers: getAuthHeaders(false) });
      if (res.ok) currentUser = await res.json();
    } catch (e) {
      console.error(e);
    }
  }

  if (typeof cancelEditGrammarItem === "function") {
    cancelEditGrammarItem(false);
  }
  switchGrammarDictTab("LIST");
  await searchGrammar(null, 1);
}