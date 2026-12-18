/* =========================================================
 * ko_grammar_dict/ui/js/dict_list.js
 * 문법사전 검색 · 목록 렌더링 · 문법시험 연동(문항 수 및 0문제 비활성화)
 * ========================================================= */

function goGrammarPage(page) {
  searchGrammar(null, page);
  const titleEl = document.getElementById("grammar-title");
  if (titleEl) titleEl.scrollIntoView({ behavior: "smooth" });
}

function resetGrammarSearch() {
  const qEl = document.getElementById("g-search-q");
  const lvlEl = document.getElementById("g-search-level");
  const tagEl = document.getElementById("g-search-tag");
  if (qEl) qEl.value = "";
  if (lvlEl) lvlEl.value = "";
  if (tagEl) tagEl.value = "";
  searchGrammar(null, 1);
}

function openGrammarQuizModule(grammarId = "") {
  if (grammarId) {
    try {
      sessionStorage.setItem("ko_grammar_quiz_preset_grammar_id", String(grammarId));
    } catch (e) {
      console.warn(e);
    }
  }
  if (typeof openModule === "function") {
    openModule("ko_grammar_quiz");
  } else {
    showMsg("문법 시험 모듈(ko_grammar_quiz)을 열 수 없습니다.", true);
  }
}

function renderGrammarConjugationRulesHtml(rules) {
  if (!Array.isArray(rules) || !rules.length) return "";
  const rowsHtml = rules
    .map(
      r => `
      <div style="display:flex; flex-wrap:wrap; align-items:baseline; gap:6px; padding:5px 8px; background:#f8fafc; border-left:3px solid #0284c7; border-radius:4px; margin-top:4px; font-size:12.5px;">
        <span style="font-weight:700; color:#0369a1;">[${escapeGrammarHtml(r.condition)}]</span>
        <span style="color:#0f172a; font-weight:600;">${escapeGrammarHtml(r.rule)}</span>
        ${
          r.example
            ? `<span style="color:#64748b;">(예: <i>${escapeGrammarHtml(r.example)}</i>)</span>`
            : ""
        }
      </div>
    `
    )
    .join("");

  return `
    <div style="margin-top:8px;">
      <div style="font-size:12px; font-weight:700; color:#0369a1; margin-bottom:2px;">🧩 세부 결합 및 형태 변화 방식</div>
      ${rowsHtml}
    </div>
  `;
}

async function searchGrammar(e, page = 1) {
  if (e) e.preventDefault();
  currentGrammarPage = page;

  const q = (document.getElementById("g-search-q")?.value || "").trim();
  const level = (document.getElementById("g-search-level")?.value || "").trim();
  const tag = (document.getElementById("g-search-tag")?.value || "").trim();
  const pageSize = document.getElementById("grammar-page-size")?.value || "15";

  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (q) params.append("q", q);
  if (level) params.append("level", level);
  if (tag) params.append("tag", tag);

  const container = document.getElementById("grammar-results");
  const pagContainer = document.getElementById("grammar-pagination");
  const totalInfo = document.getElementById("grammar-total-info");
  if (!container) return;

  const res = await fetch(`/api/v1/modules/ko_grammar_dict/items?${params.toString()}`, {
    headers: getAuthHeaders(false),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (totalInfo) totalInfo.textContent = "";
    if (pagContainer) pagContainer.innerHTML = "";
    container.innerHTML = `
      <div style="padding:20px; text-align:center; color:#b91c1c; background:#fef2f2; border-radius:8px;">
        <b>접근 제한:</b> ${err.detail || "문법사전을 볼 권한이 없습니다."}
      </div>
    `;
    return;
  }

  const data = await res.json();
  loadedGrammarItems = data.items || [];
  if (totalInfo) {
    totalInfo.innerHTML = `전체 <b>${data.total}</b>개 문법 (${data.page} / ${data.total_pages} 페이지)`;
  }

  if (!loadedGrammarItems.length) {
    if (pagContainer) pagContainer.innerHTML = "";
    container.innerHTML = `<p style="color:#64748b; text-align:center; padding:20px;">등록되거나 검색된 문법 항목이 없습니다.</p>`;
    return;
  }

  const isAdmin = currentUser && String(currentUser.grade || "").toUpperCase() === "ADMIN";
  container.innerHTML = loadedGrammarItems
    .map(g => {
      const qCount = Number(g.quiz_count || 0);
      const hasQuiz = qCount > 0;
      const quizBtnHtml = hasQuiz
        ? `<button type="button" style="padding:4px 10px; font-size:12px; background:#7c3aed;" onclick="openGrammarQuizModule('${g.id}')">📝 문법 시험 (${qCount}문제)</button>`
        : `<button type="button" disabled title="등록된 문법 시험 문제가 없습니다." style="padding:4px 10px; font-size:12px; background:#cbd5e1; color:#64748b; cursor:not-allowed; opacity:0.75;">📝 문법 시험 (0문제)</button>`;

      return `
        <div class="word-card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <div>
              <strong style="font-size:18px; color:#0f172a;">${escapeGrammarHtml(g.pattern)}</strong>
              <span class="pos-badge">${escapeGrammarHtml(g.level)}</span>
              <span style="margin-left:8px; font-size:15px; font-weight:600; color:#2563eb;">${escapeGrammarHtml(g.meaning_id)}</span>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${quizBtnHtml}
              ${
                isAdmin
                  ? `
                    <button type="button" style="padding:4px 9px; font-size:12px;" onclick="startEditGrammarItem('${g.id}')">수정</button>
                    <button type="button" class="danger" onclick="deleteGrammarItem('${g.id}')">삭제</button>
                  `
                  : ""
              }
            </div>
          </div>
          ${
            g.usage_rule
              ? `<div style="font-size:13px; color:#334155; margin-top:8px; white-space:pre-line; line-height:1.55;"><b>규칙 및 설명:</b>\n${escapeGrammarHtml(g.usage_rule)}</div>`
              : ""
          }
          ${renderGrammarConjugationRulesHtml(g.conjugation_rules)}
          ${
            g.examples && g.examples.length
              ? `<div style="margin-top:8px; padding:8px; background:#fff; border-radius:6px; font-size:13px;">
                  ${g.examples
                    .map(
                      ex =>
                        `<div>• <b>${escapeGrammarHtml(ex.ko)}</b><br/><span style="color:#64748b;">&nbsp;&nbsp;${escapeGrammarHtml(ex.id)}</span></div>`
                    )
                    .join("")}
                </div>`
              : ""
          }
          <div style="margin-top:8px;">
            ${(g.tags || []).map(t => `<span class="tag">#${escapeGrammarHtml(t)}</span>`).join("")}
          </div>
        </div>
      `;
    })
    .join("");

  if (pagContainer && typeof renderPaginationBar === "function") {
    pagContainer.innerHTML = renderPaginationBar(data.page, data.total_pages, "goGrammarPage");
  }
}