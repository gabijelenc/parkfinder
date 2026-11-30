document.addEventListener('DOMContentLoaded', function () {
(function () {
  let currentSession = JSON.parse(sessionStorage.getItem('parkfinder.academic.session') || 'null');
  const listeners = [];
  async function post(ep, payload) {
    const res = await fetch('/__mock_sb__/' + ep, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ uid: currentSession && currentSession.user ? currentSession.user.id : null }, payload || {}))
    });
    return res.json();
  }
  function makeQuery(table) {
    const q = { _op: 'select', _row: null, _patch: null, _id: null, _facId: null, _label: null };
    const api = {
      select() { return api; },
      order() { return api; },
      limit() { return api; },
      eq(col, val) {
        if (col === 'id') q._id = val;
        if (col === 'facility_id') q._facId = val;
        return api;
      },
      ilike(col, val) { if (col === 'label') q._label = val; return api; },
      insert(row) { q._op = 'insert'; q._row = row; return api; },
      update(patch) { q._op = 'update'; q._patch = patch; q._row = patch; return api; },
      upsert(row) { q._op = 'upsert'; q._row = row; return api; },
      delete() { q._op = 'delete'; return api; },
      maybeSingle() { return api._exec(); },
      single() { return api._exec(); },
      then(resolve, reject) { return api._exec().then(resolve, reject); },
      _exec() {
        return post('table', { table, op: q._op, row: q._row, patch: q._patch, id: q._id, facility_id: q._facId, label: q._label });
      }
    };
    return api;
  }
  const mockClient = {
    auth: {
      async getSession() { return { data: { session: currentSession }, error: null }; },
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      async signUp({ email, password, options }) {
        const r = await post('signup', { email, password, fullName: options && options.data ? options.data.full_name : '' });
        if (!r.error && r.data && r.data.session) {
          currentSession = r.data.session;
          sessionStorage.setItem('parkfinder.academic.session',JSON.stringify(currentSession));
          listeners.forEach(fn => fn('SIGNED_IN', currentSession));
        }
        return r;
      },
      async signInWithPassword({ email, password }) {
        const r = await post('signin', { email, password });
        if (!r.error && r.data && r.data.session) {
          currentSession = r.data.session;
          sessionStorage.setItem('parkfinder.academic.session',JSON.stringify(currentSession));
          listeners.forEach(fn => fn('SIGNED_IN', currentSession));
        }
        return r;
      },
      async signOut() {
        currentSession = null;
        sessionStorage.removeItem('parkfinder.academic.session');
        listeners.forEach(fn => fn('SIGNED_OUT', null));
        return { error: null };
      },
      async resetPasswordForEmail(email) {
        return post('reset_pw', { email });
      }
    },
    from: makeQuery,
    rpc(fn, args) { return post('rpc', { fn, args: args || {} }); }
  };
  return window.ParkFinderApp.setSupabaseClientOverride(mockClient, 'supabase');
})();
});
