/*
 * EngBoo Games page: adds each player's real stats (high score, accuracy, attempts) onto
 * the existing game cards, and wires the skill filter chips. Uses stats.js, so every
 * number here is read straight from Supabase - a brand-new player correctly sees
 * "Not played yet" rather than a fake 0% or invented score.
 */
(function () {
  "use strict";

  var FILTER_SKILL = { spellbee: "spelling", spot: "grammar", hangman: "vocabulary" };

  function renderCardStats(game, s) {
    var el = document.getElementById("stats-" + game);
    if (!el) return;
    if (!s.played) {
      el.innerHTML = '<span class="game-stats-empty">Not played yet</span>';
      return;
    }
    el.innerHTML =
      '<div><strong>' + s.best.toLocaleString() + '</strong><span>High Score</span></div>' +
      '<div><strong>' + (s.accuracy == null ? '\u2013' : s.accuracy + '%') + '</strong><span>Accuracy</span></div>' +
      '<div><strong>' + s.attempts + '</strong><span>Games Played</span></div>';
  }

  function wireFilters() {
    // The carousel shows one game at a time and measures slide position as a
    // percentage, so a filter here jumps the carousel to the first matching
    // card rather than hiding slides (which would throw off that percentage math).
    var chips = document.querySelectorAll('.games-filter-chip[data-filter]');
    var slides = Array.prototype.slice.call(document.querySelectorAll('.game-slide'));
    chips.forEach(function (chip) {
      if (chip.disabled) return;
      chip.addEventListener('click', function () {
        chips.forEach(function (c) { c.classList.remove('is-active'); });
        chip.classList.add('is-active');
        var filter = chip.dataset.filter;
        if (filter === 'all') { window.currentIndex = 0; window.updateCarousel(); return; }
        var index = slides.findIndex(function (slide) {
          var card = slide.querySelector('.game-card[data-game]');
          return card && FILTER_SKILL[card.dataset.game] === filter;
        });
        if (index !== -1) { window.currentIndex = index; window.updateCarousel(); }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    wireFilters();
    if (!EngBooAttempts.currentUsername()) return;
    EngBooStats.getSummary().then(function (s) {
      if (s.error) return;
      Object.keys(EngBooStats.GAME_META).forEach(function (g) { renderCardStats(g, s.games[g]); });
    });
  });
})();
