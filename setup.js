const EMOJIS = ['📚','🏃','💪','🧘','💧','🥗','😴','✍️','🎯','📖','🎵','🎨','🌿','☀️','🚴','🏊','🍎','🧠','💼','🔥','⚽','🎮','🛌','💊','🧹','🌙','⏰','📝','🚫','🏋️','🤸','🧩','🌱','🐾','❤️','🎤','🖥️','🧪','🚿','🫁'];

let selectedEmoji = '📚';
let localHabits   = [];
let editingId     = null;

window.addEventListener('DOMContentLoaded', async () => {
  const user = await FF.requireAuth();
  if (!user) return;

  const settings = await FF.getSettings(user.id);
  if (settings && settings.setup_done) { window.location.href = 'dashboard.html'; return; }

  document.getElementById('user-welcome-name').textContent = (settings?.name || user.email).split(' ')[0];

  document.querySelectorAll('input[name="goal"]').forEach(r => {
    r.addEventListener('change', () => {
      document.getElementById('custom-days-wrapper').classList.toggle('hidden', r.value !== 'custom' || !r.checked);
    });
  });

  const grid = document.getElementById('emoji-grid');
  EMOJIS.forEach(e => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'emoji-opt'; btn.textContent = e;
    btn.onclick = () => selectEmoji(e);
    grid.appendChild(btn);
  });

  document.getElementById('habit-name-input').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); addHabitLocal(); }
  });

  document.addEventListener('click', ev => {
    if (!ev.target.closest('#emoji-btn') && !ev.target.closest('#emoji-picker'))
      document.getElementById('emoji-picker').classList.add('hidden');
  });
});

function selectEmoji(e) {
  selectedEmoji = e;
  document.getElementById('emoji-btn').textContent = e;
  document.getElementById('emoji-picker').classList.add('hidden');
}

function toggleEmojiPicker() { document.getElementById('emoji-picker').classList.toggle('hidden'); }

function goStep2() {
  document.getElementById('step-1').classList.add('hidden');
  document.getElementById('step-2').classList.remove('hidden');
  document.getElementById('step-dot-1').classList.remove('active');
  document.getElementById('step-dot-1').classList.add('done');
  document.getElementById('step-dot-1').textContent = '✓';
  document.getElementById('step-line-1').classList.add('done');
  document.getElementById('step-dot-2').classList.add('active');
  renderLocalHabits();
}

function goStep1() {
  document.getElementById('step-2').classList.add('hidden');
  document.getElementById('step-1').classList.remove('hidden');
  document.getElementById('step-dot-1').classList.add('active');
  document.getElementById('step-dot-1').classList.remove('done');
  document.getElementById('step-dot-1').textContent = '1';
  document.getElementById('step-line-1').classList.remove('done');
  document.getElementById('step-dot-2').classList.remove('active');
}

function addHabitLocal() {
  const input = document.getElementById('habit-name-input');
  const name  = input.value.trim();
  if (!name) { input.focus(); input.style.borderColor = '#f87171'; setTimeout(() => input.style.borderColor = '', 1000); return; }
  localHabits.push({ id: 'tmp_' + Date.now(), name, icon: selectedEmoji });
  input.value = ''; selectedEmoji = '📚';
  document.getElementById('emoji-btn').textContent = '😊';
  renderLocalHabits(); input.focus();
}

function deleteLocalHabit(id) { localHabits = localHabits.filter(h => h.id !== id); renderLocalHabits(); }

function startEdit(id) { editingId = id; renderLocalHabits(); }

function saveEdit(id) {
  const inp = document.getElementById(`edit-input-${id}`);
  if (inp && inp.value.trim()) localHabits = localHabits.map(h => h.id === id ? { ...h, name: inp.value.trim() } : h);
  editingId = null; renderLocalHabits();
}

function renderLocalHabits() {
  const list = document.getElementById('habits-list');
  const empty = document.getElementById('habits-empty');
  list.innerHTML = '';
  if (localHabits.length === 0) { list.appendChild(empty); empty.classList.remove('hidden'); return; }
  empty.classList.add('hidden');
  localHabits.forEach(h => {
    const isEditing = editingId === h.id;
    const div = document.createElement('div');
    div.className = 'habit-item';
    div.innerHTML = `
      <span style="font-size:20px;width:30px;text-align:center;flex-shrink:0">${h.icon}</span>
      <span class="habit-item-name" style="${isEditing ? 'display:none' : ''}">${h.name}</span>
      <div style="${isEditing ? 'flex:1' : 'display:none'}">
        <input id="edit-input-${h.id}" class="habit-item-edit-input" value="${h.name}"
          onkeydown="if(event.key==='Enter') saveEdit('${h.id}')"
          onblur="saveEdit('${h.id}')" style="display:block;width:100%" />
      </div>
      <div class="habit-item-actions">
        ${isEditing
          ? `<button class="habit-action-btn" onclick="saveEdit('${h.id}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg></button>`
          : `<button class="habit-action-btn" onclick="startEdit('${h.id}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>`}
        <button class="habit-action-btn delete" onclick="deleteLocalHabit('${h.id}')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button>
      </div>`;
    list.appendChild(div);
    if (isEditing) setTimeout(() => { const inp = document.getElementById(`edit-input-${h.id}`); if (inp) { inp.focus(); inp.select(); } }, 30);
  });
}

async function launchDashboard() {
  if (localHabits.length === 0) {
    const btn = document.getElementById('btn-launch');
    btn.textContent = '⚠️ Add at least 1 habit!';
    setTimeout(() => btn.textContent = 'Launch Dashboard 🚀', 2000); return;
  }
  const btn = document.getElementById('btn-launch');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    const goalType = document.querySelector('input[name="goal"]:checked').value;
    const goalDays = goalType === 'custom' ? (parseInt(document.getElementById('custom-days').value) || 30) : 0;
    await FF.addHabits(localHabits);
    await FF.markSetupDone(goalDays);
    window.location.href = 'dashboard.html';
  } catch(err) {
    console.error(err);
    btn.disabled = false; btn.textContent = '❌ Error — try again';
    setTimeout(() => btn.textContent = 'Launch Dashboard 🚀', 3000);
  }
}