const CATEGORY_META = {
  "大语言模型": {
    color: "#d8ff72",
    code: "LLM",
    description: "推理、智能体与高效架构，追踪基础模型能力的边界。",
  },
  "推荐系统": {
    color: "#ff9478",
    code: "REC",
    description: "生成式推荐、用户建模与工业排序，连接研究和真实场景。",
  },
  "多模态": {
    color: "#b9a1ff",
    code: "MM",
    description: "理解、生成与统一建模，探索不同模态的共同语言。",
  },
  "Scaling Up": {
    color: "#68c9ff",
    code: "SCALE",
    description: "模型、数据与系统协同扩展，寻找可持续的规模化路径。",
  },
};

const PAGE_SIZE = 12;
const MAX_NOTE_LENGTH = 10000;
const state = {
  papers: [],
  query: "",
  category: "all",
  year: "all",
  organization: "all",
  sort: "latest",
  favoritesOnly: false,
  favorites: readFavorites(),
  notesOnly: false,
  notes: readNotes(),
  noteDraft: null,
  view: "grid",
  visible: PAGE_SIZE,
  selectedId: null,
  map: { x: 0, y: 0, k: 1 },
};

const elements = {
  paperGrid: document.querySelector("#paper-grid"),
  resultsSummary: document.querySelector("#results-summary"),
  emptyState: document.querySelector("#empty-state"),
  loadMore: document.querySelector("#load-more"),
  search: document.querySelector("#search-input"),
  year: document.querySelector("#year-filter"),
  organization: document.querySelector("#org-filter"),
  sort: document.querySelector("#sort-order"),
  categoryFilters: document.querySelector("#category-filters"),
  favoritesFilter: document.querySelector("#favorites-filter"),
  favoritesCount: document.querySelector("#favorites-count"),
  notesFilter: document.querySelector("#notes-filter"),
  notesCount: document.querySelector("#notes-count"),
  exportNotes: document.querySelector("#export-notes"),
  clearFilters: document.querySelector("#clear-filters"),
  categoryGrid: document.querySelector("#category-grid"),
  atlasLegend: document.querySelector("#atlas-legend"),
  atlasCount: document.querySelector("#atlas-count"),
  map: document.querySelector("#atlas-map"),
  mapViewport: document.querySelector("#map-viewport"),
  mapNodes: document.querySelector("#map-nodes"),
  mapLinks: document.querySelector("#map-links"),
  mapHubs: document.querySelector("#map-hubs"),
  mapTooltip: document.querySelector("#map-tooltip"),
  mapStage: document.querySelector(".map-stage"),
  dialog: document.querySelector("#paper-dialog"),
  detail: document.querySelector("#paper-detail"),
  toast: document.querySelector("#toast"),
};

let toastTimer;
let noteSaveTimer;

function readFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem("paper-atlas-favorites") || "[]");
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function readNotes() {
  try {
    const value = JSON.parse(localStorage.getItem("paper-atlas-notes") || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, note]) => (
      note && typeof note.text === "string" && note.text.trim()
    )).map(([id, note]) => [id, {
      text: note.text.slice(0, MAX_NOTE_LENGTH),
      updatedAt: typeof note.updatedAt === "string" ? note.updatedAt : "",
    }]));
  } catch {
    return {};
  }
}

function saveFavorites() {
  try {
    localStorage.setItem("paper-atlas-favorites", JSON.stringify([...state.favorites]));
  } catch {
    showToast("浏览器未允许保存收藏，本次收藏仅暂时有效");
  }
}

function formatNoteTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "已保存";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function updateNoteStatus(id, message = "") {
  if (state.selectedId !== id) return;
  const status = document.querySelector("#note-save-status");
  if (status) status.textContent = message || (state.notes[id] ? `已自动保存 · ${formatNoteTime(state.notes[id].updatedAt)}` : "仅保存在此浏览器");
  const deleteButton = document.querySelector("[data-delete-note]");
  if (deleteButton) deleteButton.hidden = !state.notes[id];
}

function saveNote(id, text, notify = false) {
  const nextNotes = { ...state.notes };
  const cleanText = text.trim();
  if (cleanText) nextNotes[id] = { text: cleanText, updatedAt: new Date().toISOString() };
  else delete nextNotes[id];
  try {
    localStorage.setItem("paper-atlas-notes", JSON.stringify(nextNotes));
  } catch {
    updateNoteStatus(id, "保存失败，请导出笔记或检查浏览器存储权限");
    showToast("笔记未能写入浏览器存储");
    return false;
  }
  state.notes = nextNotes;
  if (state.noteDraft?.paperId === id) state.noteDraft.dirty = false;
  updateNoteStatus(id);
  renderAll();
  if (notify) showToast(cleanText ? "笔记已保存" : "空笔记已清除");
  return true;
}

function flushNoteDraft(notify = false) {
  window.clearTimeout(noteSaveTimer);
  if (!state.noteDraft?.dirty) {
    if (notify) showToast("笔记已自动保存");
    return true;
  }
  const { paperId, text } = state.noteDraft;
  return saveNote(paperId, text, notify);
}

function exportNotes() {
  const papers = state.papers.filter(paper => state.notes[paper.id]);
  if (!papers.length) {
    showToast("还没有可导出的笔记");
    return;
  }
  const lines = ["# Paper Atlas · 我的笔记", "", `导出时间：${new Date().toLocaleString("zh-CN")}`, `共 ${papers.length} 篇论文笔记`, ""];
  papers.forEach(paper => {
    const note = state.notes[paper.id];
    lines.push(`## ${paper.name}`, "", paper.titleZh, "");
    if (paper.paperUrl) lines.push(`论文链接：${paper.paperUrl}`, "");
    if (note.updatedAt) lines.push(`更新时间：${new Date(note.updatedAt).toLocaleString("zh-CN")}`, "");
    lines.push(note.text, "", "---", "");
  });
  const blob = new Blob(["\ufeff", lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `paper-atlas-notes-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`已导出 ${papers.length} 篇论文笔记`);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character]);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function normalize(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase();
}

function dateScore(paper) {
  const exact = paper.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (exact) return Number(exact[1]) * 10000 + Number(exact[2]) * 100 + Number(exact[3]);
  return (paper.year || 0) * 10000;
}

function starIcon(active = false) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z" fill="${active ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}

function externalIcon() {
  return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11 3h6v6m0-6-8 8M8 4H4v12h12v-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function shareIcon() {
  return `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 12V2m0 0L6 6m4-4 4 4M4 10v7h12v-7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function paperColor(paper) {
  return CATEGORY_META[paper.categories[0]]?.color || "#d8ff72";
}

function getFilteredPapers() {
  const terms = normalize(state.query).split(/\s+/).filter(Boolean);
  const filtered = state.papers.filter(paper => {
    if (state.category !== "all" && !paper.categories.includes(state.category)) return false;
    if (state.year !== "all" && String(paper.year) !== state.year) return false;
    if (state.organization !== "all" && paper.organizations !== state.organization) return false;
    if (state.favoritesOnly && !state.favorites.has(paper.id)) return false;
    if (state.notesOnly && !state.notes[paper.id]) return false;
    const personalNote = state.notes[paper.id] ? normalize(state.notes[paper.id].text) : "";
    return terms.every(term => paper.searchText.includes(term) || personalNote.includes(term));
  });

  return filtered.sort((a, b) => {
    if (state.sort === "name") return a.name.localeCompare(b.name, "zh-CN", { numeric: true });
    const difference = dateScore(b) - dateScore(a);
    if (state.sort === "oldest") return -difference || a.name.localeCompare(b.name);
    return difference || a.name.localeCompare(b.name);
  });
}

function hasActiveFilters() {
  return Boolean(state.query.trim()) || state.category !== "all" || state.year !== "all" || state.organization !== "all" || state.favoritesOnly || state.notesOnly;
}

function populateFilters() {
  const years = [...new Set(state.papers.map(paper => paper.year).filter(Boolean))].sort((a, b) => b - a);
  elements.year.insertAdjacentHTML("beforeend", years.map(year => `<option value="${year}">${year} 年</option>`).join(""));

  const organizations = [...new Set(state.papers.map(paper => paper.organizations))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  elements.organization.insertAdjacentHTML("beforeend", organizations.map(organization => `<option value="${escapeHtml(organization)}">${escapeHtml(organization)}</option>`).join(""));

  const categoryButtons = ["all", ...Object.keys(CATEGORY_META)].map(category => {
    const isAll = category === "all";
    const label = isAll ? "全部" : category;
    const count = isAll ? state.papers.length : state.papers.filter(paper => paper.categories.includes(category)).length;
    return `<button class="filter-chip${isAll ? " is-active" : ""}" type="button" data-filter-category="${escapeHtml(category)}" aria-pressed="${isAll}">${escapeHtml(label)} <span>${count}</span></button>`;
  });
  elements.categoryFilters.innerHTML = categoryButtons.join("");

  elements.atlasLegend.innerHTML = Object.entries(CATEGORY_META).map(([category, meta]) => `
    <button class="legend-item" type="button" data-legend-category="${escapeHtml(category)}" style="--category-color:${meta.color}" aria-pressed="false">
      <i></i>${escapeHtml(category)}
    </button>
  `).join("");
}

function renderOverview() {
  document.querySelector("#stat-papers").textContent = String(state.papers.length).padStart(3, "0");
  document.querySelector("#stat-arxiv").textContent = String(state.papers.filter(paper => paper.arxivUrl).length).padStart(3, "0");

  elements.categoryGrid.innerHTML = Object.entries(CATEGORY_META).map(([category, meta], index) => {
    const papers = state.papers.filter(paper => paper.categories.includes(category));
    const samples = [...papers].sort((a, b) => dateScore(b) - dateScore(a)).slice(0, 3);
    return `
      <article class="category-card" style="--category-color:${meta.color}">
        <div class="category-top"><span>0${index + 1} / ${meta.code}</span><span class="category-count">${String(papers.length).padStart(2, "0")} PAPERS</span></div>
        <h3>${escapeHtml(category)}</h3>
        <p>${escapeHtml(meta.description)}</p>
        <div class="category-samples">${samples.map(paper => `<span>↳ ${escapeHtml(paper.name)}</span>`).join("")}</div>
        <button class="category-enter" type="button" data-explore-category="${escapeHtml(category)}">探索这个领域 <span aria-hidden="true">↗</span></button>
      </article>
    `;
  }).join("");
}

function paperCard(paper) {
  const index = state.papers.findIndex(item => item.id === paper.id) + 1;
  const favorite = state.favorites.has(paper.id);
  const personalNote = state.notes[paper.id];
  const cardNote = state.notesOnly && personalNote ? personalNote.text : paper.notes;
  return `
    <article class="paper-card" style="--paper-color:${paperColor(paper)}">
      <div class="paper-card-top">
        <span class="paper-index">PA–${String(index).padStart(3, "0")}</span>
        <button class="favorite-button${favorite ? " is-favorite" : ""}" type="button" data-favorite="${escapeHtml(paper.id)}" aria-label="${favorite ? "取消收藏" : "收藏"} ${escapeHtml(paper.name)}" aria-pressed="${favorite}">${starIcon(favorite)}</button>
      </div>
      <div class="paper-categories">${paper.categories.map(category => `<span class="paper-category">${escapeHtml(category)}</span>`).join("")}${personalNote ? '<span class="personal-note-badge">我的笔记</span>' : ""}</div>
      <h3><button class="paper-title" type="button" data-open-paper="${escapeHtml(paper.id)}"><span class="card-name">${escapeHtml(paper.name)}</span><span class="card-title">${escapeHtml(paper.titleZh)}</span></button></h3>
      <p class="paper-notes${state.notesOnly && personalNote ? " is-personal" : ""}">${escapeHtml(cardNote)}</p>
      <div class="paper-card-footer">
        <div class="paper-meta"><span class="paper-org" title="${escapeHtml(paper.organizations)}">${escapeHtml(paper.organizations)}</span><span class="paper-date">${escapeHtml(paper.date)}</span></div>
        <button class="paper-open" type="button" data-open-paper="${escapeHtml(paper.id)}">阅读笔记 <span aria-hidden="true">↗</span></button>
      </div>
    </article>
  `;
}

function renderLibrary() {
  const filtered = getFilteredPapers();
  const visible = filtered.slice(0, state.visible);
  elements.paperGrid.classList.toggle("is-list", state.view === "list");
  elements.paperGrid.innerHTML = visible.map(paperCard).join("");
  elements.paperGrid.hidden = filtered.length === 0;
  elements.emptyState.hidden = filtered.length !== 0;
  elements.resultsSummary.innerHTML = hasActiveFilters()
    ? `从 ${state.papers.length} 篇中找到 <strong>${filtered.length}</strong> 篇 · 当前显示 ${visible.length} 篇`
    : `共 <strong>${state.papers.length}</strong> 篇论文 · 当前显示 ${visible.length} 篇`;
  elements.loadMore.hidden = state.visible >= filtered.length;
  elements.loadMore.innerHTML = `加载更多 · 剩余 ${Math.max(0, filtered.length - state.visible)} 篇 <span aria-hidden="true">↓</span>`;
}

function updateFilterControls() {
  document.querySelectorAll("[data-filter-category]").forEach(button => {
    const active = button.dataset.filterCategory === state.category;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-legend-category]").forEach(button => {
    const active = button.dataset.legendCategory === state.category;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  elements.year.value = state.year;
  elements.organization.value = state.organization;
  elements.sort.value = state.sort;
  elements.favoritesFilter.classList.toggle("is-active", state.favoritesOnly);
  elements.favoritesFilter.setAttribute("aria-pressed", String(state.favoritesOnly));
  elements.favoritesCount.textContent = state.favorites.size;
  const noteCount = state.papers.filter(paper => state.notes[paper.id]).length;
  elements.notesFilter.classList.toggle("is-active", state.notesOnly);
  elements.notesFilter.setAttribute("aria-pressed", String(state.notesOnly));
  elements.notesCount.textContent = noteCount;
  elements.exportNotes.disabled = noteCount === 0;
  elements.exportNotes.textContent = noteCount ? `导出我的笔记 (${noteCount}) ↓` : "暂无可导出笔记";
  elements.clearFilters.hidden = !hasActiveFilters();
  document.querySelector("#grid-view").classList.toggle("is-active", state.view === "grid");
  document.querySelector("#grid-view").setAttribute("aria-pressed", String(state.view === "grid"));
  document.querySelector("#list-view").classList.toggle("is-active", state.view === "list");
  document.querySelector("#list-view").setAttribute("aria-pressed", String(state.view === "list"));
}

function renderAll() {
  updateFilterControls();
  renderLibrary();
  updateAtlas();
}

function resetFilters() {
  state.query = "";
  state.category = "all";
  state.year = "all";
  state.organization = "all";
  state.favoritesOnly = false;
  state.notesOnly = false;
  state.visible = PAGE_SIZE;
  elements.search.value = "";
  renderAll();
}

function selectCategory(category, scroll = false) {
  state.category = state.category === category ? "all" : category;
  state.visible = PAGE_SIZE;
  renderAll();
  if (scroll) document.querySelector("#library").scrollIntoView({ behavior: "smooth" });
}

function seededValue(text) {
  let value = 2166136261;
  for (const character of text) {
    value ^= character.codePointAt(0);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value >>> 0);
}

function createAtlas() {
  const centers = {
    "大语言模型": { x: 230, y: 175, labelY: 52 },
    "推荐系统": { x: 670, y: 175, labelY: 52 },
    "多模态": { x: 240, y: 475, labelY: 594 },
    "Scaling Up": { x: 660, y: 475, labelY: 594 },
  };
  const groupIndexes = Object.fromEntries(Object.keys(CATEGORY_META).map(category => [category, 0]));
  const links = [];
  const hubs = [];
  const nodes = [];

  for (let index = 0; index < 52; index += 1) {
    const seed = seededValue(`star-${index}`);
    const x = 24 + (seed % 852);
    const y = 18 + (Math.floor(seed / 853) % 600);
    const radius = index % 7 === 0 ? 1.1 : .65;
    links.push(`<circle class="map-star" cx="${x}" cy="${y}" r="${radius}"/>`);
  }

  Object.entries(CATEGORY_META).forEach(([category, meta]) => {
    const center = centers[category];
    const count = state.papers.filter(paper => paper.categories.includes(category)).length;
    links.push(`<line class="map-link hub-link" data-hub-link="${escapeHtml(category)}" style="--category-color:${meta.color}" x1="450" y1="320" x2="${center.x}" y2="${center.y}"/>`);
    hubs.push(`
      <g class="map-hub" data-map-hub="${escapeHtml(category)}" style="--category-color:${meta.color}">
        <circle class="hub-orbit" cx="${center.x}" cy="${center.y}" r="17"/>
        <circle class="hub-core" cx="${center.x}" cy="${center.y}" r="3.5"/>
        <text x="${center.x}" y="${center.labelY}">${escapeHtml(category.toUpperCase())}</text>
        <text class="hub-count" x="${center.x}" y="${center.labelY + 15}">${String(count).padStart(2, "0")} PAPERS</text>
      </g>
    `);
  });

  state.papers.forEach(paper => {
    const primary = paper.categories[0];
    const center = centers[primary];
    const localIndex = groupIndexes[primary];
    groupIndexes[primary] += 1;
    const angle = localIndex * 2.399963229728653 + seededValue(primary) % 11;
    const radius = 30 + 12.7 * Math.sqrt(localIndex);
    const x = center.x + Math.cos(angle) * radius * 1.15;
    const y = center.y + Math.sin(angle) * radius * .72;
    const color = CATEGORY_META[primary].color;
    links.push(`<line class="map-link" data-node-link="${escapeHtml(paper.id)}" style="--category-color:${color}" x1="${center.x}" y1="${center.y}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}"/>`);
    paper.categories.slice(1).forEach(category => {
      const secondary = centers[category];
      links.push(`<line class="map-link" data-node-link="${escapeHtml(paper.id)}" style="--category-color:${CATEGORY_META[category].color}" x1="${secondary.x}" y1="${secondary.y}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" opacity=".4"/>`);
    });
    const crossCategory = paper.categories.length > 1;
    nodes.push(`
      <g class="paper-node" data-node-id="${escapeHtml(paper.id)}" data-open-paper="${escapeHtml(paper.id)}" data-category="${escapeHtml(primary)}" style="--category-color:${color}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})" tabindex="0" role="button" aria-label="阅读 ${escapeHtml(paper.name)}">
        <circle class="node-halo" r="13"/>
        ${crossCategory ? '<circle class="node-ring" r="8"/>' : ""}
        <circle class="node-core" r="${crossCategory ? 5 : 4}"/>
      </g>
    `);
  });

  elements.mapLinks.innerHTML = [...links, ...hubs].join("");
  elements.mapNodes.innerHTML = nodes.join("");
}

function updateAtlas() {
  if (!state.papers.length || !elements.mapNodes.children.length) return;
  const matching = new Set(getFilteredPapers().map(paper => paper.id));
  document.querySelectorAll("[data-node-id]").forEach(node => {
    const visible = matching.has(node.dataset.nodeId);
    node.classList.toggle("is-muted", !visible);
    node.classList.toggle("is-selected", node.dataset.nodeId === state.selectedId);
    node.setAttribute("tabindex", visible ? "0" : "-1");
    node.setAttribute("aria-hidden", String(!visible));
  });
  document.querySelectorAll("[data-node-link]").forEach(link => {
    link.classList.toggle("is-muted", !matching.has(link.dataset.nodeLink));
    link.style.opacity = matching.has(link.dataset.nodeLink) ? "" : ".015";
  });
  document.querySelectorAll("[data-map-hub]").forEach(hub => {
    hub.classList.toggle("is-muted", state.category !== "all" && hub.dataset.mapHub !== state.category);
  });
  elements.atlasCount.textContent = `${matching.size} 个研究坐标`;
}

function updateMapTransform() {
  const { x, y, k } = state.map;
  elements.mapViewport.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
}

function zoomMap(factor, point = { x: 450, y: 320 }) {
  const previous = state.map.k;
  const next = Math.min(2.8, Math.max(.65, previous * factor));
  state.map.x = point.x - (point.x - state.map.x) * (next / previous);
  state.map.y = point.y - (point.y - state.map.y) * (next / previous);
  state.map.k = next;
  updateMapTransform();
}

function mapPoint(event) {
  const matrix = elements.map.getScreenCTM();
  if (!matrix) return { x: 450, y: 320 };
  const point = elements.map.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(matrix.inverse());
}

function moveTooltip(event, paper) {
  const bounds = elements.mapStage.getBoundingClientRect();
  const tooltipWidth = 230;
  let x = event.clientX - bounds.left + 15;
  let y = event.clientY - bounds.top + 15;
  if (x + tooltipWidth > bounds.width - 10) x -= tooltipWidth + 30;
  if (y + 85 > bounds.height - 10) y -= 100;
  elements.mapTooltip.style.left = `${Math.max(8, x)}px`;
  elements.mapTooltip.style.top = `${Math.max(8, y)}px`;
  elements.mapTooltip.innerHTML = `<strong>${escapeHtml(paper.name)}</strong><span>${escapeHtml(paper.organizations)}</span><span>${escapeHtml(paper.date)} · ${escapeHtml(paper.categories.join(" / "))}</span>`;
  elements.mapTooltip.hidden = false;
}

function openPaper(id, updateHistory = true) {
  const paper = state.papers.find(item => item.id === id);
  if (!paper) return;
  flushNoteDraft();
  state.selectedId = id;
  state.noteDraft = { paperId: id, text: state.notes[id]?.text || "", dirty: false };
  elements.detail.innerHTML = paperDetail(paper);
  if (!elements.dialog.open) elements.dialog.showModal();
  document.body.classList.add("dialog-open");
  elements.dialog.scrollTop = 0;
  if (updateHistory && window.location.hash !== `#paper=${encodeURIComponent(id)}`) {
    history.pushState({ paper: id }, "", `${window.location.pathname}${window.location.search}#paper=${encodeURIComponent(id)}`);
  }
  updateAtlas();
}

function paperDetail(paper) {
  const favorite = state.favorites.has(paper.id);
  const personalNote = state.notes[paper.id];
  const paperUrl = safeUrl(paper.paperUrl);
  const sourceUrl = safeUrl(paper.sourcePage);
  return `
    <article class="paper-detail-inner" style="--detail-color:${paperColor(paper)}">
      <p class="detail-kicker"><i></i>${paper.categories.map(escapeHtml).join(" / ")} · ${escapeHtml(paper.date)}</p>
      <h2 id="detail-title">${escapeHtml(paper.name)}</h2>
      <p class="detail-title-zh">${escapeHtml(paper.titleZh)}</p>
      <p class="detail-title-en" lang="en">${escapeHtml(paper.titleEn)}</p>
      <div class="detail-actions">
        ${paperUrl ? `<a class="detail-action primary" href="${escapeHtml(paperUrl)}" target="_blank" rel="noopener noreferrer">${paper.arxivUrl ? "在 arXiv 阅读" : "打开官方链接"} ${externalIcon()}</a>` : '<button class="detail-action" type="button" disabled>论文链接待补充</button>'}
        <button class="detail-action${favorite ? " is-favorite" : ""}" type="button" data-favorite="${escapeHtml(paper.id)}" aria-pressed="${favorite}">${starIcon(favorite)} ${favorite ? "已收藏" : "收藏论文"}</button>
        <button class="detail-action" type="button" data-share-paper="${escapeHtml(paper.id)}">${shareIcon()} 分享论文</button>
      </div>
      <dl class="detail-meta">
        <div><dt>INSTITUTION</dt><dd>${escapeHtml(paper.organizations)}</dd></div>
        <div><dt>FIRST SUBMITTED</dt><dd>${escapeHtml(paper.date)}</dd></div>
        <div><dt>FIELD</dt><dd>${paper.categories.map(escapeHtml).join(" / ")}</dd></div>
      </dl>
      <section class="detail-section"><h3>研究笔记 / NOTES</h3><p>${escapeHtml(paper.notes)}</p></section>
      <section class="detail-section personal-notes">
        <div class="personal-notes-heading"><h3>我的笔记 / MY NOTES</h3><span>LOCAL ONLY</span></div>
        <label class="visually-hidden" for="personal-note">为 ${escapeHtml(paper.name)} 写个人笔记</label>
        <textarea id="personal-note" data-note-editor="${escapeHtml(paper.id)}" maxlength="${MAX_NOTE_LENGTH}" placeholder="记录你的理解、问题或下一步行动…&#10;输入后自动保存，⌘ / Ctrl + Enter 可立即保存。">${escapeHtml(personalNote?.text || "")}</textarea>
        <div class="note-editor-meta"><span id="note-save-status">${personalNote ? `已自动保存 · ${formatNoteTime(personalNote.updatedAt)}` : "仅保存在此浏览器"}</span><span id="note-character-count">${personalNote?.text.length || 0} / ${MAX_NOTE_LENGTH}</span></div>
        <div class="note-editor-actions">
          <button class="note-delete" type="button" data-delete-note="${escapeHtml(paper.id)}"${personalNote ? "" : " hidden"}>删除笔记</button>
          <div><button class="note-share" type="button" data-share-note="${escapeHtml(paper.id)}">${shareIcon()} 分享笔记</button><button class="note-save" type="button" data-save-note="${escapeHtml(paper.id)}">保存笔记 <kbd>⌘ ↵</kbd></button></div>
        </div>
      </section>
      ${paper.applicationNotes ? `<section class="detail-section application"><h3>可参考性 / APPLICATION</h3><p>${escapeHtml(paper.applicationNotes)}</p></section>` : ""}
      ${paper.summary ? `<details class="detail-details"><summary>English abstract · 英文摘要</summary><p lang="en">${escapeHtml(paper.summary)}</p></details>` : ""}
      ${paper.authors.length ? `<details class="detail-details"><summary>作者 · ${paper.authors.length} 位</summary><p>${paper.authors.map(escapeHtml).join(" · ")}</p></details>` : ""}
      ${paper.venue ? `<details class="detail-details"><summary>发表信息 / arXiv 备注</summary><p>${escapeHtml(paper.venue)}</p></details>` : ""}
      ${paper.hasDiagram ? `<div class="diagram-note">原知识库收录了这篇论文的结构图。受 iWiki 访问权限影响，本站不直接加载；可在有权限的环境中${sourceUrl ? `<a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">访问原始知识库</a>` : "访问原始知识库"}。</div>` : ""}
      <p class="detail-verification">${escapeHtml(paper.verification)}。中文标题为整理译名，笔记为原合集的结构化整理，不等同于逐篇全文精读。</p>
    </article>
  `;
}

function closePaper(updateHistory = true) {
  flushNoteDraft();
  if (elements.dialog.open) elements.dialog.close();
  document.body.classList.remove("dialog-open");
  state.selectedId = null;
  state.noteDraft = null;
  updateAtlas();
  if (updateHistory && window.location.hash.startsWith("#paper=")) {
    history.pushState({}, "", `${window.location.pathname}${window.location.search}#library`);
  }
}

function syncFromHash() {
  if (window.location.hash.startsWith("#paper=")) {
    const id = decodeURIComponent(window.location.hash.slice(7));
    if (id !== state.selectedId || !elements.dialog.open) openPaper(id, false);
  } else if (elements.dialog.open) {
    closePaper(false);
  }
}

function toggleFavorite(id) {
  const paper = state.papers.find(item => item.id === id);
  if (!paper) return;
  const favorite = !state.favorites.has(id);
  if (favorite) state.favorites.add(id);
  else state.favorites.delete(id);
  saveFavorites();
  showToast(favorite ? `已收藏 ${paper.name}` : `已取消收藏 ${paper.name}`);
  renderLibrary();
  updateFilterControls();
  updateFavoriteButtons();
  if (state.favoritesOnly) updateAtlas();
}

function updateFavoriteButtons() {
  document.querySelectorAll("[data-favorite]").forEach(button => {
    const active = state.favorites.has(button.dataset.favorite);
    button.classList.toggle("is-favorite", active);
    button.setAttribute("aria-pressed", String(active));
    if (button.classList.contains("detail-action")) {
      button.innerHTML = `${starIcon(active)} ${active ? "已收藏" : "收藏论文"}`;
    } else {
      const paper = state.papers.find(item => item.id === button.dataset.favorite);
      button.setAttribute("aria-label", `${active ? "取消收藏" : "收藏"} ${paper?.name || "论文"}`);
      button.innerHTML = starIcon(active);
    }
  });
  elements.favoritesCount.textContent = state.favorites.size;
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2400);
}

function paperShareUrl(id) {
  return `${window.location.origin}${window.location.pathname}${window.location.search}#paper=${encodeURIComponent(id)}`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const input = document.createElement("textarea");
    input.value = text;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.append(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("Clipboard unavailable");
  }
}

async function shareContent({ title, text, url = "" }, fallbackText, fallbackMessage) {
  if (typeof navigator.share === "function") {
    try {
      const data = { title, text };
      if (url) data.url = url;
      await navigator.share(data);
      showToast("分享已完成");
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await copyText(fallbackText);
    showToast(fallbackMessage);
  } catch {
    showToast("无法自动复制，请检查浏览器剪贴板权限");
  }
}

function sharePaper(id) {
  const paper = state.papers.find(item => item.id === id);
  if (!paper) return;
  const url = paperShareUrl(id);
  shareContent({
    title: `${paper.name} | Paper Atlas`,
    text: paper.titleZh,
    url,
  }, url, "论文链接已复制，可粘贴分享");
}

function shareNote(id) {
  if (!flushNoteDraft()) return;
  const paper = state.papers.find(item => item.id === id);
  const note = state.notes[id];
  if (!paper || !note) {
    showToast("先写点笔记，再分享吧");
    return;
  }
  const text = `${paper.name}\n${paper.titleZh}\n\n我的笔记：\n${note.text}\n\n论文链接：${paperShareUrl(id)}`;
  shareContent({ title: `${paper.name} · 我的笔记`, text }, text, "笔记内容已复制，可粘贴分享");
}

function focusSearch() {
  document.querySelector("#library").scrollIntoView({ behavior: "smooth" });
  elements.search.focus({ preventScroll: true });
}

function bindEvents() {
  elements.search.addEventListener("input", event => {
    state.query = event.target.value;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.year.addEventListener("change", event => {
    state.year = event.target.value;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.organization.addEventListener("change", event => {
    state.organization = event.target.value;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.sort.addEventListener("change", event => {
    state.sort = event.target.value;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.favoritesFilter.addEventListener("click", () => {
    state.favoritesOnly = !state.favoritesOnly;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.notesFilter.addEventListener("click", () => {
    state.notesOnly = !state.notesOnly;
    state.visible = PAGE_SIZE;
    renderAll();
  });
  elements.exportNotes.addEventListener("click", exportNotes);
  elements.loadMore.addEventListener("click", () => {
    state.visible += PAGE_SIZE;
    renderLibrary();
  });
  document.querySelector("#clear-filters").addEventListener("click", resetFilters);
  document.querySelector("#empty-clear").addEventListener("click", resetFilters);
  document.querySelector("#header-search").addEventListener("click", focusSearch);
  document.querySelector("#grid-view").addEventListener("click", () => {
    state.view = "grid";
    renderAll();
  });
  document.querySelector("#list-view").addEventListener("click", () => {
    state.view = "list";
    renderAll();
  });
  document.querySelector("#random-paper").addEventListener("click", () => {
    const papers = getFilteredPapers();
    if (!papers.length) {
      showToast("当前筛选下没有论文，试试清除筛选");
      return;
    }
    const candidates = papers.length > 1 ? papers.filter(paper => paper.id !== state.selectedId) : papers;
    openPaper(candidates[Math.floor(Math.random() * candidates.length)].id);
  });

  document.addEventListener("click", event => {
    const favorite = event.target.closest("[data-favorite]");
    if (favorite) {
      toggleFavorite(favorite.dataset.favorite);
      return;
    }
    const sharePaperButton = event.target.closest("[data-share-paper]");
    if (sharePaperButton) {
      sharePaper(sharePaperButton.dataset.sharePaper);
      return;
    }
    const shareNoteButton = event.target.closest("[data-share-note]");
    if (shareNoteButton) {
      shareNote(shareNoteButton.dataset.shareNote);
      return;
    }
    const saveNoteButton = event.target.closest("[data-save-note]");
    if (saveNoteButton) {
      flushNoteDraft(true);
      return;
    }
    const deleteNoteButton = event.target.closest("[data-delete-note]");
    if (deleteNoteButton) {
      const id = deleteNoteButton.dataset.deleteNote;
      if (!window.confirm("确定删除这篇论文的个人笔记吗？此操作无法撤销。")) return;
      window.clearTimeout(noteSaveTimer);
      if (saveNote(id, "")) {
        const editor = document.querySelector("#personal-note");
        if (editor) editor.value = "";
        state.noteDraft = { paperId: id, text: "", dirty: false };
        document.querySelector("#note-character-count").textContent = `0 / ${MAX_NOTE_LENGTH}`;
        showToast("笔记已删除");
      }
      return;
    }
    const opener = event.target.closest("[data-open-paper]");
    if (opener) {
      openPaper(opener.dataset.openPaper);
      return;
    }
    const filter = event.target.closest("[data-filter-category]");
    if (filter) {
      state.category = filter.dataset.filterCategory;
      state.visible = PAGE_SIZE;
      renderAll();
      return;
    }
    const legend = event.target.closest("[data-legend-category]");
    if (legend) {
      selectCategory(legend.dataset.legendCategory);
      return;
    }
    const explorer = event.target.closest("[data-explore-category]");
    if (explorer) selectCategory(explorer.dataset.exploreCategory, true);
  });

  elements.detail.addEventListener("input", event => {
    if (event.target.id !== "personal-note") return;
    const paperId = event.target.dataset.noteEditor;
    const text = event.target.value;
    state.noteDraft = { paperId, text, dirty: true };
    document.querySelector("#note-character-count").textContent = `${text.length} / ${MAX_NOTE_LENGTH}`;
    updateNoteStatus(paperId, "编辑中 · 将自动保存");
    window.clearTimeout(noteSaveTimer);
    noteSaveTimer = window.setTimeout(() => saveNote(paperId, text), 600);
  });
  elements.detail.addEventListener("keydown", event => {
    if (event.target.id === "personal-note" && (event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      flushNoteDraft(true);
    }
  });

  document.addEventListener("keydown", event => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
    if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") || (event.key === "/" && !typing)) {
      event.preventDefault();
      focusSearch();
    }
  });

  document.querySelector("#dialog-close").addEventListener("click", () => closePaper());
  elements.dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closePaper();
  });
  elements.dialog.addEventListener("click", event => {
    if (event.target !== elements.dialog) return;
    const bounds = elements.dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closePaper();
  });
  window.addEventListener("popstate", syncFromHash);
  window.addEventListener("hashchange", syncFromHash);
  window.addEventListener("beforeunload", () => flushNoteDraft());

  document.querySelector("#map-zoom-in").addEventListener("click", () => zoomMap(1.25));
  document.querySelector("#map-zoom-out").addEventListener("click", () => zoomMap(.8));
  document.querySelector("#map-reset").addEventListener("click", () => {
    state.map = { x: 0, y: 0, k: 1 };
    updateMapTransform();
  });

  let drag = null;
  elements.map.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest(".paper-node")) return;
    const point = mapPoint(event);
    drag = { point, x: state.map.x, y: state.map.y };
    elements.map.setPointerCapture(event.pointerId);
    elements.map.classList.add("is-dragging");
    elements.mapTooltip.hidden = true;
  });
  elements.map.addEventListener("pointermove", event => {
    if (drag) {
      const point = mapPoint(event);
      state.map.x = drag.x + point.x - drag.point.x;
      state.map.y = drag.y + point.y - drag.point.y;
      updateMapTransform();
      return;
    }
    const node = event.target.closest(".paper-node");
    if (!node || node.classList.contains("is-muted")) {
      elements.mapTooltip.hidden = true;
      return;
    }
    const paper = state.papers.find(item => item.id === node.dataset.nodeId);
    if (paper) moveTooltip(event, paper);
  });
  const endDrag = event => {
    if (!drag) return;
    drag = null;
    elements.map.classList.remove("is-dragging");
    if (elements.map.hasPointerCapture(event.pointerId)) elements.map.releasePointerCapture(event.pointerId);
  };
  elements.map.addEventListener("pointerup", endDrag);
  elements.map.addEventListener("pointercancel", endDrag);
  elements.map.addEventListener("pointerleave", () => {
    elements.mapTooltip.hidden = true;
  });
  elements.map.addEventListener("wheel", event => {
    event.preventDefault();
    zoomMap(event.deltaY > 0 ? .9 : 1.1, mapPoint(event));
  }, { passive: false });
  elements.map.addEventListener("keydown", event => {
    const node = event.target.closest(".paper-node");
    if (node && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openPaper(node.dataset.nodeId);
    }
  });
}

async function init() {
  bindEvents();
  try {
    const response = await fetch("data/papers.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Data request failed: ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.papers) || payload.papers.length !== payload.count) throw new Error("Invalid paper data");
    state.papers = payload.papers.map(paper => ({
      ...paper,
      searchText: normalize([
        paper.name,
        paper.titleZh,
        paper.titleEn,
        paper.organizations,
        paper.categories.join(" "),
        paper.notes,
        paper.applicationNotes,
        paper.summary,
        paper.authors.join(" "),
        paper.venue,
        paper.id,
      ].join(" ")),
    }));
    const validIds = new Set(state.papers.map(paper => paper.id));
    state.favorites = new Set([...state.favorites].filter(id => validIds.has(id)));
    populateFilters();
    renderOverview();
    createAtlas();
    renderAll();
    const generated = new Date(payload.generatedAt);
    document.querySelector("#data-generated").textContent = Number.isNaN(generated.getTime())
      ? "本地知识库数据快照"
      : `数据快照 · ${new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(generated)}`;
    syncFromHash();
  } catch (error) {
    console.error(error);
    elements.paperGrid.innerHTML = `
      <div class="load-error"><h3>论文数据暂时无法载入</h3><p>请通过本地 HTTP 服务打开网站，并确认 data/papers.json 存在。<br>可以先运行数据同步脚本，再刷新此页面。</p><button class="button button-dark" id="retry-load" type="button">重新载入</button></div>
    `;
    elements.resultsSummary.textContent = "数据载入失败";
    elements.atlasCount.textContent = "离线";
    document.querySelector("#retry-load").addEventListener("click", () => window.location.reload());
  }
}

init();
