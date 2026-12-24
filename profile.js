/*
 * EngBoo Profile page.
 *
 * Replaces the old profile stats (which read getData().users[user].stats - numbers saved
 * only in THIS browser's localStorage, so they reset to zero on a new device/browser) with
 * stats.js's numbers, which come from Supabase and are the same wherever the player signs in.
 */
(function () {
  "use strict";

  var SKILL_ROWS = [
    { key: "spelling", label: "Spelling", icon: "fa-spell-check" },
    { key: "grammar", label: "Grammar", icon: "fa-pen" },
    { key: "vocabulary", label: "Vocabulary", icon: "fa-book" },
    { key: "listening", label: "Listening", icon: "fa-headphones" },
    { key: "speaking", label: "Speaking", icon: "fa-microphone" },
    { key: "reading", label: "Reading", icon: "fa-book-open" },
    { key: "writing", label: "Writing", icon: "fa-pen-nib" }
  ];
  var GAME_BY_SKILL = { spelling: "spellbee", grammar: "spot", vocabulary: "hangman" };

  function pct(n) { return n == null ? "\u2013" : n + "%"; }

  function renderOverview(s) {
    document.getElementById("pfUsername").textContent = s.username || "Player";
    document.getElementById("pfLevel").textContent = "Level " + s.level;
    document.getElementById("pfXp").textContent = s.xp.toLocaleString();
    document.getElementById("pfStreak").textContent = s.streak;
    document.getElementById("pfGamesPlayed").textContent = s.totalGamesPlayed;
    document.getElementById("pfAccuracy").textContent = pct(s.overallAccuracy);

    var played = Object.keys(GAME_BY_SKILL)
      .map(function (skill) { return { skill: skill, g: s.games[GAME_BY_SKILL[skill]] }; })
      .filter(function (x) { return x.g.played && x.g.accuracy != null; });
    var strongEl = document.getElementById("pfStrongest"), weakEl = document.getElementById("pfWeakest");
    if (played.length) {
      played.sort(function (a, b) { return b.g.accuracy - a.g.accuracy; });
      strongEl.textContent = played[0].g.label + " (" + played[0].g.accuracy + "%)";
      weakEl.textContent = played[played.length - 1].g.label + " (" + played[played.length - 1].g.accuracy + "%)";
    } else {
      strongEl.textContent = weakEl.textContent = "Play a game to find out";
    }

    if (s.lastPlayed) {
      document.getElementById("pfLastPlayed").textContent =
        s.lastPlayed.label + " \u2014 " + new Date(s.lastPlayed.played_at).toLocaleDateString();
    } else {
      document.getElementById("pfLastPlayed").textContent = "No games played yet";
    }
  }

  function renderSkills(s) {
    var wrap = document.getElementById("pfSkillsList");
    wrap.innerHTML = SKILL_ROWS.map(function (row) {
      var g = GAME_BY_SKILL[row.key] ? s.games[GAME_BY_SKILL[row.key]] : null;
      var hasData = g && g.played && g.accuracy != null;
      var barWidth = hasData ? g.accuracy : 0;
      var valueText = hasData ? g.accuracy + "%" : (g ? "Not played yet" : "Not assessed yet");
      return '<div class="skill-row">' +
        '<div class="skill-row-top"><span><i class="fa-solid ' + row.icon + '"></i> ' + row.label + '</span>' +
        '<span class="skill-row-value">' + valueText + '</span></div>' +
        '<div class="skill-row-track"><div class="skill-row-fill" style="width:' + barWidth + '%"></div></div>' +
        '</div>';
    }).join("");
  }

  async function renderHistory(username) {
    var el = document.getElementById("pfHistoryList");
    if (!username) { el.innerHTML = "<p>Sign in to see your history.</p>"; return; }
    try {
      var sb = await EngBooAttempts.getClient();
      var res = await sb.from("game_attempts")
        .select("game,score,correct_answers,total_questions,accuracy,played_at")
        .eq("username", username).order("played_at", { ascending: false }).limit(15);
      if (res.error) throw res.error;
      var rows = res.data || [];
      if (!rows.length) { el.innerHTML = "<p>No games played yet.</p>"; return; }
      var labels = { spellbee: "Spell Bee", spot: "Spot the Error", hangman: "Hangman" };
      el.innerHTML = rows.map(function (r) {
        return '<div class="history-row">' +
          '<span class="history-game">' + (labels[r.game] || r.game) + '</span>' +
          '<span class="history-score">' + r.correct_answers + '/' + r.total_questions +
          ' (' + r.accuracy + '%)</span>' +
          '<span class="history-date">' + new Date(r.played_at).toLocaleDateString() + '</span>' +
          '</div>';
      }).join("");
    } catch (e) {
      console.error("[EngBoo] profile history:", e);
      el.innerHTML = "<p>Couldn\u2019t load your history right now.</p>";
    }
  }

  function wireTabs() {
    var tabs = document.querySelectorAll(".pf-tab");
    var panels = document.querySelectorAll(".pf-panel");
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        tabs.forEach(function (t) { t.classList.remove("is-active"); });
        panels.forEach(function (p) { p.hidden = true; });
        tab.classList.add("is-active");
        document.getElementById("pf-panel-" + tab.dataset.tab).hidden = false;
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireTabs();
    var username = typeof getData === "function" ? getData().currentUser : null;
    renderHistory(username);
    if (!username) return;
    EngBooStats.getSummary().then(function (s) {
      if (s.error) { document.getElementById("pfUsername").textContent = username; return; }
      renderOverview(s);
      renderSkills(s);
    });
  });

  window.logout = function () {
    if (typeof logoutUser === "function") logoutUser();
    window.location.href = "Login.html";
  };
})();
