// ── 파스텔 색상 팔레트 (카테고리용) ──────────
const PASTEL_COLORS = [
  '#ffd6d6', '#ffdcb8', '#fff5b0', '#d4f0c4',
  '#c4eef8', '#c4d4f8', '#dcc4f8', '#f8c4ec',
  '#e4e4e4', '#c8e8c8',
];

// ── 전역 상태 ─────────────────────────────────
let currentUser      = null;
let todos            = [];
let allTodosForDate  = [];   // 필터 무관 — 달성률 계산용
let categories       = [];
let calYear, calMonth;
let selectedDate     = null;
let editingTodoId    = null;
let movingTodoId     = null;
let todoDatesInMonth = new Set();

// ── API 헬퍼 ──────────────────────────────────
function getToken() { return localStorage.getItem('token'); }

async function apiFetch(url, options = {}) {
  const token = getToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (res.status === 401) {
    localStorage.removeItem('token');
    window.location.href = 'login.html';
    return null;
  }
  return res;
}

function logout() {
  localStorage.removeItem('token');
  window.location.href = 'login.html';
}

// ── 초기화 — 오늘 날짜로 시작 ─────────────────
async function init() {
  if (!getToken()) { window.location.href = 'login.html'; return; }

  const res = await apiFetch('/api/auth/me');
  if (!res || !res.ok) return;
  currentUser = await res.json();
  document.getElementById('user-email').textContent = currentUser.email;

  const now = new Date();
  calYear  = now.getFullYear();
  calMonth = now.getMonth();

  selectedDate = toDateStr(now);
  updateDateTitle();

  await loadCategories();
  await loadTodoDates();
  renderCalendar();
  await loadTodos();
}

// ── 날짜 유틸 ─────────────────────────────────
function toDateStr(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`;
}

function formatDateKo(dateStr) {
  const d   = new Date(dateStr + 'T00:00:00');
  const day = ['일','월','화','수','목','금','토'][d.getDay()];
  return `${d.getMonth()+1}월 ${d.getDate()}일 ${day}요일`;
}

function updateDateTitle() {
  const el = document.getElementById('current-date-title');
  const todayStr = toDateStr(new Date());
  if (selectedDate === todayStr) {
    el.textContent = `오늘 · ${formatDateKo(selectedDate)}`;
  } else if (selectedDate) {
    el.textContent = formatDateKo(selectedDate);
  }
}

// ── 할 일 로드 ────────────────────────────────
async function loadTodos() {
  const params = new URLSearchParams();
  if (selectedDate) params.append('due_date', selectedDate);
  const catFilter    = document.getElementById('category-filter').value;
  const statusFilter = document.getElementById('status-filter').value;
  if (catFilter)           params.append('category_id', catFilter);
  if (statusFilter !== '') params.append('is_completed', statusFilter);

  const res = await apiFetch('/api/todos?' + params.toString());
  if (!res || !res.ok) return;
  todos = await res.json();

  // 달성률용: 필터 없이 날짜별 전체 조회
  await updateDailyProgress();
  renderTodos();
}

// ── 하루 달성률 ───────────────────────────────
async function updateDailyProgress() {
  if (selectedDate) {
    const res = await apiFetch(`/api/todos?due_date=${selectedDate}`);
    if (res && res.ok) allTodosForDate = await res.json();
  } else {
    allTodosForDate = [];
  }
  renderDailyProgress();
}

function renderDailyProgress() {
  const total     = allTodosForDate.length;
  const completed = allTodosForDate.filter(t => t.is_completed).length;
  const pct       = total > 0 ? Math.round(completed / total * 100) : 0;
  const isDone    = pct === 100 && total > 0;

  document.getElementById('progress-count').textContent = `${completed} / ${total}`;

  const pctEl  = document.getElementById('progress-pct');
  const fillEl = document.getElementById('progress-fill');
  pctEl.textContent  = pct + '%';
  pctEl.className    = 'progress-pct'  + (isDone ? ' done' : '');
  fillEl.className   = 'progress-fill' + (isDone ? ' done' : '');

  // 애니메이션: 다음 프레임에 width 적용
  requestAnimationFrame(() => { fillEl.style.width = pct + '%'; });
}

function renderTodos() {
  const container = document.getElementById('todo-list');
  const inlineRow = document.getElementById('inline-input-row');

  if (todos.length === 0 && !inlineRow) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📋</div>
        <p>할 일이 없습니다. + 할 일 추가를 눌러보세요</p>
      </div>`;
    return;
  }

  const existing = document.getElementById('inline-input-row');
  container.innerHTML = '';
  if (existing) container.appendChild(existing);

  const today = toDateStr(new Date());

  todos.forEach((todo, idx) => {
    const isOverdue = todo.due_date && todo.due_date < today && !todo.is_completed;
    const isMoving  = todo.id === movingTodoId;
    const bgColor   = todo.category?.color ?? null;

    const div = document.createElement('div');
    div.className = `todo-item${todo.is_completed ? ' completed' : ''}${isMoving ? ' moving' : ''}`;
    div.dataset.todoId = todo.id;

    // 카테고리 색 → 전체 배경 적용
    if (bgColor) {
      div.style.background   = bgColor;
      div.style.borderColor  = 'rgba(0,0,0,0.08)';
    }

    div.innerHTML = `
      <div class="todo-checkbox ${todo.is_completed ? 'checked' : ''}"
           onclick="toggleTodo(${todo.id}, ${!todo.is_completed})"></div>
      <div class="todo-content">
        <div class="todo-title">${escHtml(todo.title)}</div>
        <div class="todo-meta">
          ${todo.category ? `<span class="todo-cat-label">${escHtml(todo.category.name)}</span>` : ''}
          ${todo.due_date ? `<span class="todo-date-badge ${isOverdue ? 'overdue' : ''}">
            ${isOverdue ? '⚠ ' : ''}${formatDate(todo.due_date)}
          </span>` : ''}
        </div>
      </div>
      ${isMoving ? `
        <div class="move-controls">
          <button class="btn-move" onclick="moveUp(${todo.id})" ${idx === 0 ? 'disabled' : ''} title="위로">▲</button>
          <button class="btn-move" onclick="moveDown(${todo.id})" ${idx === todos.length - 1 ? 'disabled' : ''} title="아래로">▼</button>
        </div>` : ''}
      <div class="todo-actions">
        <button class="btn-icon btn-edit" onclick="openEditModal(${todo.id})" title="수정">
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>
          </svg>
        </button>
        <button class="btn-icon btn-delete" onclick="deleteTodo(${todo.id})"   title="삭제">✕</button>
      </div>`;

    // 더블클릭: 순서 이동 모드 진입/해제
    div.addEventListener('dblclick', (e) => {
      if (e.target.closest('.todo-checkbox') ||
          e.target.closest('.todo-actions') ||
          e.target.closest('.move-controls')) return;
      startMoving(todo.id);
    });

    container.appendChild(div);
  });
}

// ── 더블클릭 순서 이동 ────────────────────────
function startMoving(id) {
  movingTodoId = movingTodoId === id ? null : id;
  renderTodos();
}

async function moveUp(id) {
  const idx = todos.findIndex(t => t.id === id);
  if (idx <= 0) return;
  await swapSortOrder(idx, idx - 1);
}

async function moveDown(id) {
  const idx = todos.findIndex(t => t.id === id);
  if (idx >= todos.length - 1) return;
  await swapSortOrder(idx, idx + 1);
}

async function swapSortOrder(idxA, idxB) {
  // 중복 sort_order가 있으면 전체 정규화 먼저
  const orders = todos.map(t => t.sort_order);
  const hasDups = new Set(orders).size < orders.length || orders.every(o => o === 0);
  if (hasDups) {
    await Promise.all(
      todos.map((t, i) =>
        apiFetch(`/api/todos/${t.id}`, {
          method: 'PUT',
          body: JSON.stringify({ sort_order: (i + 1) * 10 }),
        })
      )
    );
    todos.forEach((t, i) => { t.sort_order = (i + 1) * 10; });
  }

  const a = todos[idxA];
  const b = todos[idxB];
  await Promise.all([
    apiFetch(`/api/todos/${a.id}`, { method: 'PUT', body: JSON.stringify({ sort_order: b.sort_order }) }),
    apiFetch(`/api/todos/${b.id}`, { method: 'PUT', body: JSON.stringify({ sort_order: a.sort_order }) }),
  ]);

  // 로컬에서도 즉시 교체해서 깜빡임 방지
  [todos[idxA], todos[idxB]] = [todos[idxB], todos[idxA]];
  renderTodos();
}

// 다른 곳 클릭 시 이동 모드 해제
document.addEventListener('click', (e) => {
  if (movingTodoId && !e.target.closest('.todo-item')) {
    movingTodoId = null;
    renderTodos();
  }
});

// ── 인라인 할 일 추가 ─────────────────────────
function openInlineTodo() {
  if (document.getElementById('inline-input-row')) {
    document.getElementById('inline-title').focus();
    return;
  }
  movingTodoId = null;

  const row = document.createElement('div');
  row.id = 'inline-input-row';
  row.className = 'todo-input-row';
  row.innerHTML = `
    <div class="inline-checkbox-placeholder"></div>
    <div class="inline-input-content">
      <input type="text" id="inline-title" class="inline-title-input"
             placeholder="할 일을 입력하세요..." maxlength="255" />
      <select id="inline-category" class="inline-select">
        <option value="">카테고리 없음</option>
        ${categories.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('')}
      </select>
      <input type="date" id="inline-date" class="inline-date-input"
             value="${selectedDate || toDateStr(new Date())}" />
    </div>
    <div class="inline-actions">
      <button class="btn-inline-save"   onclick="saveInlineTodo()">저장</button>
      <button class="btn-inline-cancel" onclick="cancelInlineTodo()">취소</button>
    </div>`;

  const container = document.getElementById('todo-list');
  container.querySelector('.empty-state')?.remove();
  container.insertBefore(row, container.firstChild);

  const input = document.getElementById('inline-title');
  input.focus();
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter')  saveInlineTodo();
    if (e.key === 'Escape') cancelInlineTodo();
  });
}

async function saveInlineTodo() {
  const titleEl = document.getElementById('inline-title');
  if (!titleEl) return;
  const title = titleEl.value.trim();
  if (!title) { titleEl.focus(); return; }

  await apiFetch('/api/todos', {
    method: 'POST',
    body: JSON.stringify({
      title,
      category_id: document.getElementById('inline-category').value
        ? parseInt(document.getElementById('inline-category').value) : null,
      due_date: document.getElementById('inline-date').value || null,
    }),
  });

  cancelInlineTodo();
  await loadTodos();
  await loadTodoDates();
  renderCalendar();
}

function cancelInlineTodo() {
  document.getElementById('inline-input-row')?.remove();
  if (todos.length === 0) renderTodos();
}

// ── 할 일 CRUD ────────────────────────────────
async function toggleTodo(id, completed) {
  await apiFetch(`/api/todos/${id}`, { method: 'PUT', body: JSON.stringify({ is_completed: completed }) });
  await loadTodos();  // loadTodos 내부에서 updateDailyProgress() 호출
}

async function deleteTodo(id) {
  if (!confirm('이 할 일을 삭제하시겠습니까?')) return;
  if (movingTodoId === id) movingTodoId = null;
  await apiFetch(`/api/todos/${id}`, { method: 'DELETE' });
  await loadTodos();
  await loadTodoDates();
  renderCalendar();
}

// ── 수정 모달 ─────────────────────────────────
function openEditModal(id) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return;
  editingTodoId = id;

  const catSelect = document.getElementById('edit-category');
  catSelect.innerHTML = '<option value="">없음</option>' +
    categories.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('');

  document.getElementById('edit-title').value = todo.title;
  catSelect.value = todo.category_id || '';
  document.getElementById('edit-date').value  = todo.due_date || '';
  document.getElementById('edit-modal').classList.remove('hidden');
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.add('hidden');
  editingTodoId = null;
}

async function saveEditTodo() {
  const title = document.getElementById('edit-title').value.trim();
  if (!title) { alert('제목을 입력해주세요'); return; }

  await apiFetch(`/api/todos/${editingTodoId}`, {
    method: 'PUT',
    body: JSON.stringify({
      title,
      category_id: document.getElementById('edit-category').value
        ? parseInt(document.getElementById('edit-category').value) : null,
      due_date: document.getElementById('edit-date').value || null,
    }),
  });

  closeEditModal();
  await loadTodos();
  await loadTodoDates();
  renderCalendar();
}

// ── 카테고리 ──────────────────────────────────
async function loadCategories() {
  const res = await apiFetch('/api/categories');
  if (!res || !res.ok) return;
  categories = await res.json();

  const catFilter = document.getElementById('category-filter');
  const prev = catFilter.value;
  catFilter.innerHTML = '<option value="">전체 카테고리</option>' +
    categories.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('');
  catFilter.value = prev;

  renderCategoryList();
}

function renderCategoryList() {
  const el = document.getElementById('category-list');
  if (categories.length === 0) {
    el.innerHTML = '<p style="font-size:11px;color:var(--text-3);text-align:center;padding:8px 0;">카테고리 없음</p>';
    return;
  }
  el.innerHTML = categories.map(c => `
    <div class="category-item">
      <div class="category-dot" style="background:${c.color}"></div>
      <span class="category-name">${escHtml(c.name)}</span>
      <button class="btn-delete-cat" onclick="deleteCategory(${c.id})">×</button>
    </div>`).join('');
}

function renderColorSwatches(selectedColor) {
  document.getElementById('color-swatches').innerHTML = PASTEL_COLORS.map(color => `
    <div class="color-swatch ${color === selectedColor ? 'selected' : ''}"
         style="background:${color}"
         onclick="selectCatColor('${color}')"></div>`
  ).join('');
}

function selectCatColor(color) {
  document.getElementById('cat-color').value = color;
  renderColorSwatches(color);
}

function openCategoryModal() {
  const defaultColor = PASTEL_COLORS[5]; // 파스텔 블루
  document.getElementById('cat-name').value  = '';
  document.getElementById('cat-color').value = defaultColor;
  renderColorSwatches(defaultColor);
  document.getElementById('category-modal').classList.remove('hidden');
}

function closeCategoryModal() {
  document.getElementById('category-modal').classList.add('hidden');
}

async function saveCategory() {
  const name = document.getElementById('cat-name').value.trim();
  if (!name) { alert('카테고리 이름을 입력해주세요'); return; }

  await apiFetch('/api/categories', {
    method: 'POST',
    body: JSON.stringify({ name, color: document.getElementById('cat-color').value }),
  });
  closeCategoryModal();
  await loadCategories();
}

async function deleteCategory(id) {
  if (!confirm('카테고리를 삭제하시겠습니까?')) return;
  await apiFetch(`/api/categories/${id}`, { method: 'DELETE' });
  await loadCategories();
  await loadTodos();
}

// ── 필터 ──────────────────────────────────────
async function applyFilters() { await loadTodos(); }

// ── 달력 ──────────────────────────────────────
async function loadTodoDates() {
  const monthStr = `${calYear}-${String(calMonth+1).padStart(2,'0')}`;
  const res = await apiFetch(`/api/todos/dates?month=${monthStr}`);
  if (!res || !res.ok) return;
  todoDatesInMonth = new Set(await res.json());
}

function renderCalendar() {
  const months = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
  document.getElementById('cal-month-title').textContent = `${calYear}년 ${months[calMonth]}`;

  const todayStr = toDateStr(new Date());
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const lastDate = new Date(calYear, calMonth + 1, 0).getDate();
  const prevLast = new Date(calYear, calMonth, 0).getDate();

  let html = '', day = 1, next = 1;

  for (let i = 0; i < 42; i++) {
    const col = i % 7;
    if (i < firstDay) {
      html += `<div class="cal-day other-month">${prevLast - firstDay + i + 1}</div>`;
    } else if (day > lastDate) {
      html += `<div class="cal-day other-month">${next++}</div>`;
    } else {
      const ds  = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      const cls = [
        col === 0 ? 'sunday' : col === 6 ? 'saturday' : '',
        ds === todayStr    ? 'today'    : '',
        ds === selectedDate ? 'selected' : '',
        todoDatesInMonth.has(ds) ? 'has-todo' : '',
      ].filter(Boolean).join(' ');
      html += `<div class="cal-day ${cls}" onclick="selectDate('${ds}')">${day}</div>`;
      day++;
    }
  }
  document.getElementById('calendar-days').innerHTML = html;
}

function selectDate(dateStr) {
  selectedDate = dateStr;
  movingTodoId = null;
  updateDateTitle();
  renderCalendar();
  loadTodos();
}

async function prevMonth() {
  calMonth--;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  await loadTodoDates();
  renderCalendar();
}

async function nextMonth() {
  calMonth++;
  if (calMonth > 11) { calMonth = 0; calYear++; }
  await loadTodoDates();
  renderCalendar();
}

function goToday() {
  const now = new Date();
  calYear  = now.getFullYear();
  calMonth = now.getMonth();
  selectDate(toDateStr(now));
}

// ── 유틸 ──────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── 이벤트 리스너 ─────────────────────────────
document.addEventListener('DOMContentLoaded', () => { init(); });
