/*
 * EngBoo - records every completed game attempt in Supabase (table: game_attempts).
 *
 * Needs (loaded earlier): the supabase-js CDN script, supabase.js, storage.js.
 *
 * Identity: EngBoo's own login lives in localStorage, so Supabase can't tell users apart by
 * it. Each browser therefore gets a Supabase *anonymous* session; Row Level Security ties
 * every row to that session's auth.uid(). The local username is stored as a label.
 *
 * Isolation: this file uses its OWN Supabase client with its own storage key. The site's
 * existing `supabaseClient` (leaderboard) never sees this session and keeps calling Supabase
 * exactly as it did before (role "anon"), so nothing about the leaderboard can change.
 *
 * Reliability: an attempt is written to a local queue FIRST and removed only once Supabase
 * confirms it. Leaving the page right after "game over", being offline, or a Supabase outage
 * can't lose it - the queue is retried on the next page load / when the network returns.
 * Each attempt carries a unique attempt_id, and the database ignores repeats of the same id,
 * so retries and double-fired game-over handlers never create duplicates.
 */
(function () {
  "use strict";

  var PENDING_KEY = "engboo:pendingAttempts";
  var CHANGED_KEY = "engboo:attemptsChanged";
  var MAX_PENDING = 50;
  var GAMES = { spellbee: true, spot: true };

  function newAttemptId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  function currentUsername() {
    try { return typeof getData === "function" ? getData().currentUser || null : null; }
    catch (e) { return null; }
  }

  // ---- Supabase client + anonymous session -----------------------------------------------
  var sb = null;
  function client() {
    if (!sb) {
      // `supabase` (CDN library), `supabaseUrl` and `supabaseKey` (the public anon key) come from supabase.js
      if (typeof supabase === "undefined" || typeof supabaseUrl === "undefined") {
        throw new Error("Supabase client not loaded");
      }
      sb = supabase.createClient(supabaseUrl, supabaseKey, {
        auth: {
          storageKey: "engboo-attempts-auth",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
    }
    return sb;
  }

  var sessionPromise = null;
  function ensureSession() {
    if (!sessionPromise) {
      sessionPromise = (async function () {
        var auth = client().auth;
        var got = await auth.getSession();                      // refreshes an expiring token itself
        if (got.data && got.data.session) return got.data.session;
        var res = await auth.signInAnonymously();
        if (res.error) throw res.error;                         // e.g. anonymous sign-ins disabled
        return res.data.session;
      })();
      sessionPromise.then(clear, clear);
    }
    return sessionPromise;
    function clear() { sessionPromise = null; }
  }

  async function getAccessToken() {
    var s = await ensureSession();
    return s.access_token;
  }

  async function refreshSession() {
    var res = await client().auth.refreshSession();
    if (res.error) throw res.error;
    return res.data.session;
  }

  // ---- Local queue ---------------------------------------------------------------------------
  function readQueue() {
    try {
      var q = JSON.parse(localStorage.getItem(PENDING_KEY) || "[]");
      return Array.isArray(q) ? q : [];
    } catch (e) { return []; }
  }
  function writeQueue(q) {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(q.slice(-MAX_PENDING))); } catch (e) { /* storage full/blocked */ }
  }

  function notifyChanged() {
    try { localStorage.setItem(CHANGED_KEY, String(Date.now())); } catch (e) {}   // wakes other tabs
    window.dispatchEvent(new CustomEvent("engboo:attempts-changed"));              // this tab
  }

  // 'ok' | 'drop' (will never succeed) | 'retry' (try again later)
  async function sendRow(row) {
    try {
      var res = await client().from("game_attempts").upsert(row, {
        onConflict: "user_id,attempt_id",
        ignoreDuplicates: true
      });
      if (!res.error) return "ok";
      console.warn("[EngBoo] attempt not saved yet:", res.error.message || res.error);
      return /^(22|23)/.test(res.error.code || "") ? "drop" : "retry";   // data / constraint errors are permanent
    } catch (e) {
      return "retry";                                                     // network failure
    }
  }

  async function drainQueue() {
    try { await ensureSession(); }
    catch (e) { console.warn("[EngBoo] no Supabase session yet:", e && e.message); return false; }
    var sent = false;
    for (;;) {
      var q = readQueue();
      if (!q.length) break;
      var row = q[0];
      var outcome = await sendRow(row);
      if (outcome === "retry") return false;
      writeQueue(readQueue().filter(function (r) { return r.attempt_id !== row.attempt_id; }));
      if (outcome === "ok") sent = true;
    }
    if (sent) notifyChanged();
    return true;
  }

  var flushing = null;
  function flushPendingAttempts() {
    if (!flushing) {
      flushing = drainQueue();
      flushing.then(function () { flushing = null; }, function () { flushing = null; });
      return flushing;
    }
    // a row queued after the running drain's last look must not be stranded
    return flushing.then(function () { return readQueue().length ? flushPendingAttempts() : true; });
  }

  /**
   * Call once when a game ends.
   *   attemptId - the id created when this play-through started (makes saving idempotent)
   *   game      - "spellbee" | "spot"
   *   score     - the points the game shows the player
   *   correct   - questions answered correctly
   *   total     - questions answered (correct + wrong, including the one that ended the game)
   */
  function recordAttempt(a) {
    var username = currentUsername();
    var correct = Math.floor(Number(a.correct));
    var total = Math.floor(Number(a.total));
    var score = Math.floor(Number(a.score));
    if (!username || !GAMES[a.game]) return Promise.resolve(false);
    if (!(total > 0) || !(correct >= 0) || correct > total || !(score >= 0)) {
      console.warn("[EngBoo] ignoring incomplete/invalid attempt", a);
      return Promise.resolve(false);
    }
    var row = {
      attempt_id: a.attemptId || newAttemptId(),
      username: String(username).slice(0, 64),
      game: a.game,
      score: score,
      correct_answers: correct,
      total_questions: total
    };
    var q = readQueue();
    if (!q.some(function (r) { return r.attempt_id === row.attempt_id; })) {
      q.push(row);
      writeQueue(q);
    }
    return flushPendingAttempts();
  }

  window.addEventListener("online", function () { flushPendingAttempts(); });
  window.addEventListener("DOMContentLoaded", function () {
    if (!currentUsername()) return;            // don't create sessions for logged-out visitors
    ensureSession().then(flushPendingAttempts).catch(function () {});
  });

  // Used by other modules (stats.js) that need to read game_attempts rows. Reuses this
  // same client/session rather than creating a second one, so it sees the same account.
  async function getClient() {
    await ensureSession();
    return client();
  }

  window.EngBooAttempts = {
    newAttemptId: newAttemptId,
    recordAttempt: recordAttempt,
    flushPendingAttempts: flushPendingAttempts,
    ensureSession: ensureSession,
    getAccessToken: getAccessToken,
    refreshSession: refreshSession,
    getClient: getClient,
    currentUsername: currentUsername,
    CHANGED_KEY: CHANGED_KEY
  };
})();
