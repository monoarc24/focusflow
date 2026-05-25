// ============================================================
//  FocusFlow – dashboard.js  (Supabase version)
// ============================================================

// ── In-memory cache (loaded once on init, updated on changes) ─
let cachedHabits      = [];
let cachedProgressMap = {};   // { "2025-05-24": { "habit-uuid": true } }
let cachedSettings    = null;
let currentUser       = null;
let dayOffset         = 0;    // 0 = today; positive = scrolling backwards

const EMOJIS_MODAL = [
  '📚','🏃','💪','🧘','💧','🥗','😴','✍️','🎯','📖',
  '🎵','🎨','🌿','☀️','🚴','🏊','🍎','🧠','💼','🔥',
  '⚽','🎮','🛌','💊','🧹','🌙','⏰','📝','🚫','🏋️',
  '🤸','🧩','🌱','🐾','❤️','🎤','🖥️','🧪','🚿','🫁',
];

let modalSelectedEmoji = '😊';
let editingHabitId     = null;

// ── Boot ──────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  // Auth + setup guard
  const result = await FF.requireSetup();
  if (!result) return;
  currentUser    = result.user;
  cachedSettings = result.settings;

  // Load all data then paint
  await loadData();
  initUI();
  buildModalEmojiGrid();
  render();

  // Close modal emoji picker on outside click
  document.addEventListener('click', ev => {
    if (!ev.target.closest('#modal-emoji-btn') && !ev.target.closest('#modal-emoji-picker'))
      document.getElementById('modal-emoji-picker').classList.add('hidden');
  });

  // Enter on modal habit input
  document.getElementById('modal-habit-input').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); addModalHabit(); }
  });

  // Redraw area chart on resize
  window.addEventListener('resize', () => drawCompletionChart());
});

// ── Load all data from Supabase ───────────────────────────────
async function loadData() {
  const days = FF.getLastNDays(90); // load last 90 days of progress
  const [habits, progressRows] = await Promise.all([
    FF.getHabits(),
    FF.getProgressForDates(days),
  ]);
  cachedHabits      = habits;
  cachedProgressMap = FF.buildProgressMap(progressRows);
}

// ── UI init (once) ────────────────────────────────────────────
function initUI() {
  const hour  = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name  = cachedSettings?.name || currentUser?.email?.split('@')[0] || 'there';
  document.getElementById('greeting-title').textContent = `${greet}, ${name.split(' ')[0]} 👋`;

  const now = new Date();
  document.getElementById('date-text').textContent =
    now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  document.getElementById('user-name-sidebar').textContent = name;
  document.getElementById('user-avatar').textContent = name[0].toUpperCase();

  // Motivation based on streak
  const streak = FF.getCurrentStreak(cachedHabits, cachedProgressMap);
  if (streak >= 7) {
    document.getElementById('motivation-text').innerHTML = `${streak} day streak!<br/>You're on fire! 🔥`;
  } else if (streak >= 3) {
    document.getElementById('motivation-text').innerHTML = `${streak} days strong!<br/>Don't break the chain.`;
  }
}

// ── Main render (sync — uses cached data) ─────────────────────
function render() {
  const has = cachedHabits.length > 0;
  document.getElementById('no-habits-state').style.display    = has ? 'none'  : 'flex';
  document.getElementById('habits-table-wrapper').style.display = has ? 'block' : 'none';

  updateStatCards();
  renderHabitsTable();
  renderWeeklyBars();
  drawDonut();
  drawMiniChart();
  drawCompletionChart();
}

// ── Stat cards ────────────────────────────────────────────────
function updateStatCards() {
  const today     = FF.todayStr();
  const todayProg = cachedProgressMap[today] || {};
  const todayDone = cachedHabits.filter(h => todayProg[h.id]).length;

  // Completed Today
  document.getElementById('stat-today').innerHTML =
    `${todayDone} <span class="stat-fraction">/ ${cachedHabits.length}</span>`;
  const sub = document.getElementById('stat-today-sub');
  if (!cachedHabits.length) sub.textContent = 'Add a habit!';
  else if (todayDone === cachedHabits.length && todayDone > 0) sub.textContent = '🎉 All done today!';
  else if (todayDone === 0) sub.textContent = 'Get started!';
  else sub.textContent = `${cachedHabits.length - todayDone} remaining`;

  // Streak
  const streak = FF.getCurrentStreak(cachedHabits, cachedProgressMap);
  const best   = FF.getBestStreak(cachedHabits, cachedProgressMap);
  document.getElementById('stat-streak').innerHTML = `${streak} <span class="stat-unit">days</span>`;
  document.getElementById('stat-streak-best').textContent = `Best: ${best} days`;

  // Overall (avg last 14 days)
  const last14  = FF.getLastNDays(14);
  const pcts    = last14.map(d => FF.getDayCompletion(d, cachedHabits, cachedProgressMap));
  const overall = cachedHabits.length === 0 ? 0 : Math.round(pcts.reduce((a,b)=>a+b,0) / pcts.length);
  document.getElementById('stat-overall').textContent = overall + '%';

  // Compare vs prev 14
  const prev14 = [];
  for (let i = 28; i > 14; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    prev14.push(d.toISOString().split('T')[0]);
  }
  const prevPct = cachedHabits.length === 0 ? 0 :
    Math.round(prev14.map(d => FF.getDayCompletion(d, cachedHabits, cachedProgressMap)).reduce((a,b)=>a+b,0) / prev14.length);
  const diff    = overall - prevPct;
  const chEl    = document.getElementById('stat-overall-change');
  if (diff > 0)      { chEl.textContent = `+${diff}% from last period`; chEl.className = 'stat-change positive'; }
  else if (diff < 0) { chEl.textContent = `${diff}% from last period`;  chEl.className = 'stat-change negative'; }
  else               { chEl.textContent = 'Same as last period';         chEl.className = 'stat-change'; }

  // All-time avg
  const allDates = Object.keys(cachedProgressMap);
  const avgPct   = allDates.length && cachedHabits.length
    ? Math.round(allDates.map(d => FF.getDayCompletion(d, cachedHabits, cachedProgressMap)).reduce((a,b)=>a+b,0) / allDates.length)
    : 0;
  document.getElementById('stat-avg').textContent = avgPct + '%';
  document.getElementById('stat-avg-sub').textContent =
    allDates.length ? `Over ${allDates.length} tracked days` : 'No data yet';
}

// ── Habits Table (day-wise) ───────────────────────────────────
function renderHabitsTable() {
  if (!cachedHabits.length) return;

  const COL_COUNT = 14;
  const today     = FF.todayStr();
  const anchor    = new Date();
  anchor.setDate(anchor.getDate() - dayOffset);

  const days = [];
  for (let i = COL_COUNT - 1; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().split('T')[0]);
  }

  // Header
  const thead = document.getElementById('habits-thead');
  thead.innerHTML = '<tr><th class="col-habit">HABIT</th>' +
    days.map(ds => `
      <th class="${ds === today ? 'today-col' : ''}">
        <div style="display:flex;flex-direction:column;align-items:center;gap:2px">
          <span>${FF.fmtDay(ds)}</span>
          <span style="font-size:9px;font-weight:400">${FF.fmtDate(ds)}</span>
        </div>
      </th>`).join('') + '</tr>';

  // Body
  const tbody = document.getElementById('habits-tbody');
  tbody.innerHTML = '';

  cachedHabits.forEach(habit => {
    const tr      = document.createElement('tr');
    const startDs = habit.created_at
      ? habit.created_at.split('T')[0]
      : today;

    // Info cell
    const infoTd = document.createElement('td');
    infoTd.className = 'habit-info';
    infoTd.innerHTML = `
      <div class="habit-cell">
        <div class="habit-emoji-icon">${habit.icon || '📌'}</div>
        <div class="habit-name-group">
          <span class="habit-name">${habit.name}</span>
          <span class="habit-date-sub">Since ${FF.fmtDate(startDs)}</span>
        </div>
      </div>`;
    tr.appendChild(infoTd);

    // Day cells
    days.forEach(ds => {
      const td        = document.createElement('td');
      const isToday   = ds === today;
      const isFuture  = ds > today;
      const beforeStart = ds < startDs;
      if (isToday) td.className = 'today-td';

      const div = document.createElement('div');

      if (isFuture || beforeStart) {
        div.className = 'check-cell future';
      } else {
        const isDone  = !!(cachedProgressMap[ds] || {})[habit.id];
        div.className = 'check-cell ' + (isDone ? 'done' : 'missed');
        div.title     = isDone ? 'Done – click to undo' : 'Click to mark done';
        div.addEventListener('click', () => toggleHabit(ds, habit.id));
      }

      td.appendChild(div);
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  document.getElementById('today-nav-btn').classList.toggle('active-today', dayOffset === 0);
}

// Optimistic toggle → save to Supabase in background
function toggleHabit(dateStr, habitId) {
  const cur    = !!(cachedProgressMap[dateStr] || {})[habitId];
  const newVal = !cur;

  // Update cache immediately (optimistic)
  if (!cachedProgressMap[dateStr]) cachedProgressMap[dateStr] = {};
  cachedProgressMap[dateStr][habitId] = newVal;
  render();

  // Persist to Supabase (no await — fire and forget)
  FF.setHabitDone(dateStr, habitId, newVal)
    .catch(err => {
      console.error('Toggle save failed:', err);
      // Roll back on error
      cachedProgressMap[dateStr][habitId] = cur;
      render();
    });
}

function shiftOffset(dir) { dayOffset = Math.max(0, dayOffset + dir); render(); }
function resetOffset()    { dayOffset = 0; render(); }

// ── Weekly bars ───────────────────────────────────────────────
function renderWeeklyBars() {
  const today      = new Date();
  const dayNames   = ['S','M','T','W','T','F','S'];
  const container  = document.getElementById('weekly-bars');
  container.innerHTML = '';

  for (let i = 6; i >= 0; i--) {
    const d   = new Date(today);
    d.setDate(d.getDate() - i);
    const ds  = d.toISOString().split('T')[0];
    const pct = FF.getDayCompletion(ds, cachedHabits, cachedProgressMap);
    const dow = d.getDay();

    const grp = document.createElement('div');
    grp.className = 'week-bar-group';
    grp.innerHTML = `
      <div class="week-bar-track">
        <div class="week-bar-fill" style="height:${Math.max(pct,0)}%"></div>
      </div>
      <span class="week-day ${i === 0 ? 'today-day' : ''}">${dayNames[dow]}</span>`;
    container.appendChild(grp);
  }
}

// ── Area chart (14-day completion) ────────────────────────────
function drawCompletionChart() {
  const canvas  = document.getElementById('completion-chart');
  const emptyEl = document.getElementById('completion-empty');
  const hasData = Object.keys(cachedProgressMap).length > 0 && cachedHabits.length > 0;

  if (!hasData) {
    emptyEl.style.display = 'flex';
    canvas.style.display  = 'none';
    return;
  }

  emptyEl.style.display = 'none';
  canvas.style.display  = 'block';

  const container = canvas.parentElement;
  canvas.width  = container.clientWidth - 36;
  canvas.height = 160;

  const ctx    = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const padL = 36, padR = 12, padT = 10, padB = 30;
  const chartW = W - padL - padR, chartH = H - padT - padB;

  const days   = FF.getLastNDays(14);
  const values = days.map(d => FF.getDayCompletion(d, cachedHabits, cachedProgressMap));

  ctx.clearRect(0, 0, W, H);

  // Y grid
  ctx.font = '10px Inter, sans-serif';
  ctx.textAlign = 'right';
  [0, 25, 50, 75, 100].forEach(t => {
    const y = padT + chartH - (t / 100) * chartH;
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.fillStyle = '#535757';
    ctx.fillText(t + '%', padL - 5, y + 3.5);
  });

  const coords = values.map((v, i) => ({
    x: padL + (i / (values.length - 1)) * chartW,
    y: padT + chartH - (v / 100) * chartH,
  }));

  // Gradient fill
  const grad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
  grad.addColorStop(0, 'rgba(74,222,128,0.32)');
  grad.addColorStop(1, 'rgba(74,222,128,0.02)');

  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  for (let i = 1; i < coords.length; i++) {
    const cx = (coords[i-1].x + coords[i].x) / 2;
    ctx.bezierCurveTo(cx, coords[i-1].y, cx, coords[i].y, coords[i].x, coords[i].y);
  }
  ctx.lineTo(coords[coords.length-1].x, padT + chartH);
  ctx.lineTo(coords[0].x, padT + chartH);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  for (let i = 1; i < coords.length; i++) {
    const cx = (coords[i-1].x + coords[i].x) / 2;
    ctx.bezierCurveTo(cx, coords[i-1].y, cx, coords[i].y, coords[i].x, coords[i].y);
  }
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // End dot
  const last = coords[coords.length - 1];
  ctx.beginPath(); ctx.arc(last.x, last.y, 5, 0, Math.PI*2); ctx.fillStyle = '#4ade80'; ctx.fill();
  ctx.beginPath(); ctx.arc(last.x, last.y, 3, 0, Math.PI*2); ctx.fillStyle = '#0f1010'; ctx.fill();

  // X labels (every 2nd day)
  ctx.fillStyle = '#535757';
  ctx.textAlign = 'center';
  ctx.font = '9.5px Inter, sans-serif';
  days.forEach((ds, i) => {
    if (i % 2 !== 0) return;
    ctx.fillText(FF.fmtDate(ds), padL + (i / (days.length - 1)) * chartW, H - 6);
  });
}

// ── Donut chart ───────────────────────────────────────────────
function drawDonut() {
  const canvas = document.getElementById('donut-chart');
  const ctx    = canvas.getContext('2d');
  const cx = 65, cy = 65, r = 52, thick = 14;

  const pct  = FF.getDayCompletion(FF.todayStr(), cachedHabits, cachedProgressMap) / 100;
  const goal = cachedSettings?.goal_days || 0;

  document.getElementById('donut-pct').textContent  = Math.round(pct * 100) + '%';
  document.getElementById('donut-goal').textContent = goal > 0 ? `Goal: ${goal}d` : 'Today';

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Track
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#2a2d2d';
  ctx.lineWidth = thick;
  ctx.stroke();

  // Progress
  if (pct > 0) {
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#4ade80');
    grad.addColorStop(1, '#16a34a');
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.strokeStyle = grad;
    ctx.lineWidth   = thick;
    ctx.lineCap     = 'round';
    ctx.stroke();
  }
}

// ── Mini sparkline ────────────────────────────────────────────
function drawMiniChart() {
  const canvas = document.getElementById('chart-mini');
  const ctx    = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const days = FF.getLastNDays(8);
  const pts  = days.map(d => FF.getDayCompletion(d, cachedHabits, cachedProgressMap));
  if (pts.every(p => p === 0)) return;

  const maxV   = Math.max(...pts, 1);
  const scaleX = W / (pts.length - 1);
  const scaleY = (H - 6) / maxV;
  const coords = pts.map((v, i) => ({ x: i * scaleX, y: H - v * scaleY }));

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(74,222,128,0.3)');
  grad.addColorStop(1, 'rgba(74,222,128,0)');

  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  for (let i = 1; i < coords.length; i++) {
    const cx = (coords[i-1].x + coords[i].x) / 2;
    ctx.bezierCurveTo(cx, coords[i-1].y, cx, coords[i].y, coords[i].x, coords[i].y);
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();

  ctx.beginPath();
  ctx.moveTo(coords[0].x, coords[0].y);
  for (let i = 1; i < coords.length; i++) {
    const cx = (coords[i-1].x + coords[i].x) / 2;
    ctx.bezierCurveTo(cx, coords[i-1].y, cx, coords[i].y, coords[i].x, coords[i].y);
  }
  ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2; ctx.stroke();

  const last = coords[coords.length - 1];
  ctx.beginPath(); ctx.arc(last.x, last.y, 3.5, 0, Math.PI*2); ctx.fillStyle = '#4ade80'; ctx.fill();
}

// ── Manage Habits Modal ───────────────────────────────────────
function openManageHabits() {
  document.getElementById('modal-habits').classList.remove('hidden');
  renderModalHabitsList();
}

function closeManageHabits(e) {
  if (e && e.target !== document.getElementById('modal-habits')) return;
  document.getElementById('modal-habits').classList.add('hidden');
  editingHabitId = null;
}

function buildModalEmojiGrid() {
  const grid = document.getElementById('modal-emoji-grid');
  EMOJIS_MODAL.forEach(em => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'emoji-opt';
    btn.textContent = em;
    btn.onclick = () => {
      modalSelectedEmoji = em;
      document.getElementById('modal-emoji-btn').textContent = em;
      document.getElementById('modal-emoji-picker').classList.add('hidden');
    };
    grid.appendChild(btn);
  });
}

function toggleModalEmojiPicker() {
  document.getElementById('modal-emoji-picker').classList.toggle('hidden');
}

async function addModalHabit() {
  const input = document.getElementById('modal-habit-input');
  const name  = input.value.trim();
  if (!name) {
    input.focus();
    input.style.borderColor = '#f87171';
    setTimeout(() => input.style.borderColor = '', 1000);
    return;
  }
  const newHabit = await FF.addHabit(name, modalSelectedEmoji);
  if (newHabit) cachedHabits.push(newHabit);

  input.value    = '';
  modalSelectedEmoji = '😊';
  document.getElementById('modal-emoji-btn').textContent = '😊';

  renderModalHabitsList();
  render();
}

function renderModalHabitsList() {
  const list = document.getElementById('modal-habits-list');
  list.innerHTML = '';

  if (!cachedHabits.length) {
    list.innerHTML = '<p style="color:var(--text-muted);font-size:13px;text-align:center;padding:20px">No habits yet. Add one above!</p>';
    return;
  }

  cachedHabits.forEach(h => {
    const isEditing = editingHabitId === h.id;
    const div = document.createElement('div');
    div.className = 'habit-item';
    div.innerHTML = `
      <span class="habit-item-icon">${h.icon || '📌'}</span>
      <span class="habit-item-name" style="${isEditing ? 'display:none' : ''}">${h.name}</span>
      <input class="habit-item-edit-input" id="edit-${h.id}" value="${h.name}"
        style="${isEditing ? 'display:block;flex:1' : ''}"
        onkeydown="if(event.key==='Enter') saveHabitEdit('${h.id}')"
        onblur="saveHabitEdit('${h.id}')" />
      <div class="habit-item-actions">
        ${isEditing
          ? `<button class="habit-action-btn" onclick="saveHabitEdit('${h.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
             </button>`
          : `<button class="habit-action-btn" onclick="startHabitEdit('${h.id}')">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
             </button>`}
        <button class="habit-action-btn delete" onclick="deleteHabit('${h.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/>
          </svg>
        </button>
      </div>`;
    list.appendChild(div);

    if (isEditing) {
      setTimeout(() => {
        const inp = document.getElementById(`edit-${h.id}`);
        if (inp) { inp.focus(); inp.select(); }
      }, 30);
    }
  });
}

function startHabitEdit(id) {
  editingHabitId = id;
  renderModalHabitsList();
}

async function saveHabitEdit(id) {
  const inp = document.getElementById(`edit-${id}`);
  if (!inp) return;
  const val = inp.value.trim();
  if (val) {
    await FF.updateHabit(id, { name: val });
    cachedHabits = cachedHabits.map(h => h.id === id ? { ...h, name: val } : h);
  }
  editingHabitId = null;
  renderModalHabitsList();
  render();
}

async function deleteHabit(id) {
  if (!confirm('Delete this habit? Your past progress for it will also be removed.')) return;
  await FF.deleteHabit(id);
  cachedHabits = cachedHabits.filter(h => h.id !== id);
  // Remove from progress map too
  Object.keys(cachedProgressMap).forEach(ds => {
    delete cachedProgressMap[ds][id];
  });
  renderModalHabitsList();
  render();
}

// ── Settings Modal ────────────────────────────────────────────
function openSettings() {
  document.getElementById('settings-name').value = cachedSettings?.name || '';
  document.getElementById('settings-email-display').textContent = currentUser?.email || '';
  const sel = document.getElementById('settings-goal');
  const goal = cachedSettings?.goal_days || 0;
  const match = Array.from(sel.options).find(o => parseInt(o.value) === goal);
  sel.value = match ? match.value : '0';
  document.getElementById('modal-settings').classList.remove('hidden');
}

function closeSettings(e) {
  if (e && e.target !== document.getElementById('modal-settings')) return;
  document.getElementById('modal-settings').classList.add('hidden');
}

async function saveName() {
  const name = document.getElementById('settings-name').value.trim();
  if (!name) return;
  await FF.updateSettings({ name });
  cachedSettings = { ...cachedSettings, name };
  initUI();
  const el = document.getElementById('settings-name');
  el.style.borderColor = 'var(--green)';
  setTimeout(() => el.style.borderColor = '', 1500);
}

async function saveGoal() {
  const goal = parseInt(document.getElementById('settings-goal').value) || 0;
  await FF.updateSettings({ goal_days: goal });
  cachedSettings = { ...cachedSettings, goal_days: goal };
  drawDonut();
  const el = document.getElementById('settings-goal');
  el.style.borderColor = 'var(--green)';
  setTimeout(() => el.style.borderColor = '', 1500);
}

async function resetAllData() {
  if (!confirm('This will delete ALL your habits and progress data. This cannot be undone. Are you sure?')) return;
  // Delete all habits (cascades to progress via FK)
  for (const h of cachedHabits) await FF.deleteHabit(h.id);
  await FF.updateSettings({ setup_done: false });
  window.location.href = 'setup.html';
}

function scrollToStats() {
  document.getElementById('stat-cards').scrollIntoView({ behavior: 'smooth' });
}
