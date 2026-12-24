/*
 * EngBoo - shared real-data stats module, used by index.html (Dashboard), Games.html and
 * Profile.html so all three show the same numbers, computed the same way, in one place.
 *
 * Every number here comes from Supabase: `leaderboard` (best score per game) and
 * `game_attempts` (every attempt, used for accuracy / play counts / streak / XP). Nothing is
 * invented: a brand-new player gets honest "not played yet" values, not fake sample data.
 *
 * XP, Level and Streak are not stored anywhere - they are calculated fresh each time, directly
 * from real attempts, using a simple, documented formula:
 *   XP    = 10 x (every correct answer, across all three games, ever)
 *   Level = floor(XP / 100) + 1
 *   Streak= number of consecutive days, counting back from today, with at least one attempt
 *           (at any game) recorded. Playing today OR yesterday keeps a streak alive; skipping
 *           a full day resets it.
 * This is a deliberate, simple choice so the numbers are truthful and reproducible. A real
 * persisted XP/coins "economy" (things to spend XP on, etc.) would need its own new table -
 * see the note at the end of stats.js's accompanying documentation.
 */
(function () {
  "use strict";

  var GAMES = ["spellbee", "spot", "hangman"];
  var GAME_META = {
    spellbee: { label: "Spell Bee", skill: "Spelling" },
    spot: { label: "Spot the Error", skill: "Grammar" },
    hangman: { label: "Hangman", skill: "Vocabulary" }
  };
  var ATTEMPTS_PER_GAME = 200; // plenty for accuracy + a multi-week streak; keeps the query light

  function emptyGameStats(game) {
    return {
      game: game, label: GAME_META[game].label, skill: GAME_META[game].skill,
      played: false, best: 0, attempts: 0, correct: 0, questions: 0,
      accuracy: null, lastPlayedAt: null
    };
  }

  function summariseRows(game, rows) {
    var s = emptyGameStats(game);
    if (!rows || !rows.length) return s;
    s.played = true;
    s.attempts = rows.length;
    s.lastPlayedAt = rows[0].played_at; // rows are newest-first
    for (var i = 0; i < rows.length; i++) {
      var c = Number(rows[i].correct_answers), t = Number(rows[i].total_questions);
      if (t > 0 && c >= 0 && c <= t) { s.correct += c; s.questions += t; }
    }
    if (s.questions > 0) s.accuracy = Math.round((s.correct * 1000) / s.questions) / 10;
    return s;
  }

  function computeStreak(allDatesDesc) {
    if (!allDatesDesc.length) return 0;
    var todayUTC = new Date(); todayUTC.setUTCHours(0, 0, 0, 0);
    var oneDay = 86400000;
    var mostRecent = new Date(allDatesDesc[0] + "T00:00:00Z");
    var gapFromToday = Math.round((todayUTC - mostRecent) / oneDay);
    if (gapFromToday > 1) return 0;              // most recent play was 2+ days ago: streak is over
    var streak = 1;
    for (var i = 1; i < allDatesDesc.length; i++) {
      var prev = new Date(allDatesDesc[i - 1] + "T00:00:00Z");
      var cur = new Date(allDatesDesc[i] + "T00:00:00Z");
      if (Math.round((prev - cur) / oneDay) === 1) { streak++; }
      else if (Math.round((prev - cur) / oneDay) === 0) { /* same day, already counted */ }
      else break;
    }
    return streak;
  }

  var cache = null; // one fetch per page view is enough; callers can force a refresh
  async function getSummary(forceRefresh) {
    if (cache && !forceRefresh) return cache;
    var username = EngBooAttempts.currentUsername();
    var result = {
      username: username,
      games: {}, xp: 0, level: 1, streak: 0, totalGamesPlayed: 0,
      overallAccuracy: null, // pooled across Spelling + Grammar only (the two skills that
                             // feed recommendations); Hangman/vocabulary is shown separately.
      lastPlayed: null,
      error: null
    };
    GAMES.forEach(function (g) { result.games[g] = emptyGameStats(g); });
    if (!username) { result.error = "not_signed_in"; cache = result; return result; }

    try {
      // `leaderboard` has no RLS and is only granted to the public anon role (the same way
      // index.html's own leaderboard tab already reads it) - use that client, not the
      // authenticated attempt-tracking session, which has no grant on this table.
      var bestScores = await supabaseClient.from("leaderboard").select("game,score").eq("username", username);
      if (bestScores.error) throw bestScores.error;
      (bestScores.data || []).forEach(function (row) {
        if (result.games[row.game]) result.games[row.game].best = row.score;
      });

      var sb = await EngBooAttempts.getClient();

      var allDates = {};
      var lastPlayed = null;
      for (var i = 0; i < GAMES.length; i++) {
        var g = GAMES[i];
        var res = await sb.from("game_attempts")
          .select("correct_answers,total_questions,played_at")
          .eq("username", username).eq("game", g)
          .order("played_at", { ascending: false }).limit(ATTEMPTS_PER_GAME);
        if (res.error) throw res.error;
        var rows = res.data || [];
        var best = result.games[g].best;
        result.games[g] = summariseRows(g, rows);
        result.games[g].best = best;
        rows.forEach(function (r) { allDates[r.played_at.slice(0, 10)] = true; });
        if (rows.length && (!lastPlayed || rows[0].played_at > lastPlayed.played_at)) {
          lastPlayed = { game: g, label: GAME_META[g].label, played_at: rows[0].played_at,
                        score: result.games[g].best };
        }
      }
      result.lastPlayed = lastPlayed;

      var totalCorrect = 0;
      GAMES.forEach(function (g) {
        totalCorrect += result.games[g].correct;
        if (result.games[g].played) result.totalGamesPlayed += result.games[g].attempts;
      });
      result.xp = totalCorrect * 10;
      result.level = Math.floor(result.xp / 100) + 1;

      var sc = result.games.spellbee.correct + result.games.spot.correct;
      var sq = result.games.spellbee.questions + result.games.spot.questions;
      if (sq > 0) result.overallAccuracy = Math.round((sc * 1000) / sq) / 10;

      var dateList = Object.keys(allDates).sort().reverse();
      result.streak = computeStreak(dateList);
    } catch (e) {
      console.error("[EngBoo] stats:", e);
      result.error = "load_failed";
    }
    cache = result;
    return result;
  }

  window.EngBooStats = { getSummary: getSummary, GAME_META: GAME_META };
})();
