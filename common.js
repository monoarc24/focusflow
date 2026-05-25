// ── Safety check ──────────────────────────────
if (typeof window.supabase === 'undefined') {
  console.error('❌ Supabase SDK not loaded! Check your script tag.');
}

const SUPA_URL = 'https://xhigmdakfjhfqhkdvaqn.supabase.co';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhoaWdtZGFrZmpoZnFoa2R2YXFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2MzcwNTksImV4cCI6MjA5NTIxMzA1OX0.e3WiS2sLRrHqIdIo5e2UPwCzmHAsLo7NiKd91sEI-84';

const _db = window.supabase.createClient(SUPA_URL, SUPA_KEY);

const FF = {
  db: _db,

  async signup(name, email, password) {
    try {
      const { data, error } = await _db.auth.signUp({ email, password });
      if (error) return { ok: false, msg: error.message };
      if (data.user) {
        await _db.from('user_settings').insert({
          user_id: data.user.id,
          name: name.trim(),
          setup_done: false,
          goal_days: 0,
          start_date: new Date().toISOString().split('T')[0],
        });
      }
      return { ok: true };
    } catch(e) {
      console.error('Signup error:', e);
      return { ok: false, msg: 'Network error. Please try again.' };
    }
  },

  async login(email, password) {
    try {
      const { error } = await _db.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, msg: error.message };
      return { ok: true };
    } catch(e) {
      console.error('Login error:', e);
      return { ok: false, msg: 'Network error. Please try again.' };
    }
  },

  async logout() {
    await _db.auth.signOut();
    window.location.href = 'index.html';
  },

  async getUser() {
    try {
      const { data: { user } } = await _db.auth.getUser();
      return user || null;
    } catch(e) { return null; }
  },

  async requireAuth() {
    const user = await this.getUser();
    if (!user) { window.location.href = 'index.html'; return null; }
    return user;
  },

  async requireSetup() {
    const user = await this.getUser();
    if (!user) { window.location.href = 'index.html'; return null; }
    const settings = await this.getSettings(user.id);
    if (!settings || !settings.setup_done) { window.location.href = 'setup.html'; return null; }
    return { user, settings };
  },

  async getSettings(userId) {
    try {
      const uid = userId || (await this.getUser())?.id;
      if (!uid) return null;
      const { data } = await _db.from('user_settings').select('*').eq('user_id', uid).maybeSingle();
      return data;
    } catch(e) { return null; }
  },

  async updateSettings(updates) {
    try {
      const user = await this.getUser();
      if (!user) return;
      await _db.from('user_settings').update(updates).eq('user_id', user.id);
    } catch(e) { console.error('updateSettings error:', e); }
  },

  async markSetupDone(goalDays) {
    await this.updateSettings({
      setup_done: true,
      goal_days: goalDays || 0,
      start_date: new Date().toISOString().split('T')[0],
    });
  },

  async getHabits() {
    try {
      const user = await this.getUser();
      if (!user) return [];
      const { data } = await _db.from('habits').select('*').eq('user_id', user.id).order('created_at', { ascending: true });
      return data || [];
    } catch(e) { return []; }
  },

  async addHabit(name, icon) {
    try {
      const user = await this.getUser();
      if (!user) return null;
      const { data } = await _db.from('habits').insert({ user_id: user.id, name, icon: icon || '📌' }).select().single();
      return data;
    } catch(e) { return null; }
  },

  async addHabits(habitsArray) {
    try {
      const user = await this.getUser();
      if (!user || !habitsArray.length) return [];
      const rows = habitsArray.map(h => ({ user_id: user.id, name: h.name, icon: h.icon || '📌' }));
      const { data } = await _db.from('habits').insert(rows).select();
      return data || [];
    } catch(e) { return []; }
  },

  async updateHabit(id, updates) {
    try { await _db.from('habits').update(updates).eq('id', id); } catch(e) {}
  },

  async deleteHabit(id) {
    try { await _db.from('habits').delete().eq('id', id); } catch(e) {}
  },

  async getProgressForDates(dates) {
    try {
      const user = await this.getUser();
      if (!user || !dates.length) return [];
      const { data } = await _db.from('progress').select('habit_id, date, done').eq('user_id', user.id).in('date', dates);
      return data || [];
    } catch(e) { return []; }
  },

  async setHabitDone(date, habitId, done) {
    try {
      const user = await this.getUser();
      if (!user) return;
      await _db.from('progress').upsert(
        { user_id: user.id, habit_id: habitId, date, done },
        { onConflict: 'user_id,habit_id,date' }
      );
    } catch(e) { console.error('setHabitDone error:', e); }
  },

  buildProgressMap(progressRows) {
    const map = {};
    (progressRows || []).forEach(r => {
      if (!map[r.date]) map[r.date] = {};
      map[r.date][r.habit_id] = r.done;
    });
    return map;
  },

  getDayCompletion(dateStr, habits, progressMap) {
    if (!habits || habits.length === 0) return 0;
    const dayProg = (progressMap || {})[dateStr] || {};
    const done = habits.filter(h => dayProg[h.id]).length;
    return Math.round((done / habits.length) * 100);
  },

  getCurrentStreak(habits, progressMap) {
    if (!habits || habits.length === 0) return 0;
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const ds = d.toISOString().split('T')[0];
      if (this.getDayCompletion(ds, habits, progressMap) > 0) streak++;
      else if (i > 0) break;
    }
    return streak;
  },

  getBestStreak(habits, progressMap) {
    if (!habits || habits.length === 0) return 0;
    const dates = Object.keys(progressMap || {}).sort();
    if (!dates.length) return 0;
    let best = 0, cur = 0, prev = null;
    dates.forEach(ds => {
      if (this.getDayCompletion(ds, habits, progressMap) > 0) {
        if (prev) { const diff = (new Date(ds) - new Date(prev)) / 86400000; cur = diff === 1 ? cur + 1 : 1; }
        else cur = 1;
        if (cur > best) best = cur;
        prev = ds;
      } else { cur = 0; prev = null; }
    });
    return best;
  },

  getLastNDays(n) {
    const days = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      days.push(d.toISOString().split('T')[0]);
    }
    return days;
  },

  fmtDate(ds) { return new Date(ds + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
  fmtDay(ds)  { return new Date(ds + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' }); },
  todayStr()  { return new Date().toISOString().split('T')[0]; },
};