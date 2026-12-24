/*
 * EngBoo Home dashboard: the hero (brand-new players) vs. a single-screen, auto-advancing
 * carousel (returning players) with 4 slides - Game Modes, High Scores, Word of the Day,
 * Resume Last Game. No page scrolling; the carousel itself rotates on its own, and can also
 * be swiped or jumped to via the dots.
 */
(function () {
  "use strict";

  var GAME_PAGE = { spellbee: "SpellBee.html", spot: "SpotTheError.html", hangman: "Hangman.html" };
  var GAME_LABEL = { spellbee: "Spell Bee", spot: "Spot the Error", hangman: "Hangman" };
  var AUTOPLAY_MS = 6000;

  function renderScores(s) {
    var el = document.getElementById("homeScoresList");
    var rows = ["spellbee", "spot", "hangman"].map(function (g) {
      var best = s.games[g].best;
      return '<div class="home-score-row"><span>' + GAME_LABEL[g] + '</span><span>' +
        (best ? best.toLocaleString() : "\u2013") + '</span></div>';
    });
    el.innerHTML = rows.join("");
  }

  function renderWordOfDay() {
    var el = document.getElementById("homeWordCard");
    if (typeof words === "undefined" || !words.length) { el.innerHTML = "<p>Coming soon.</p>"; return; }
    var start = new Date(new Date().getFullYear(), 0, 0);
    var dayOfYear = Math.floor((Date.now() - start) / 86400000);
    var w = words[dayOfYear % words.length]; // same word for everyone, all day
    el.innerHTML =
      '<h3>' + w.word + '</h3>' +
      '<p>' + w.definition + '</p>' +
      '<p class="home-word-example">\u201c' + w.example + '\u201d</p>';
  }

  function renderContinuePlaying(s) {
    var el = document.getElementById("dashContinue");
    if (!s.lastPlayed) {
      el.innerHTML = '<div class="dash-continue-card"><p>No games played yet.</p>' +
        '<a class="play-btn dash-link-btn" href="Games.html">Pick a game</a></div>';
      return;
    }
    var g = s.lastPlayed.game;
    el.innerHTML =
      '<div class="dash-continue-card">' +
        '<div class="dash-continue-label">Continue Playing</div>' +
        '<div class="dash-continue-game">' + GAME_LABEL[g] + '</div>' +
        '<div class="dash-continue-score">Last score: ' + s.lastPlayed.score + '</div>' +
        '<a class="play-btn" href="' + GAME_PAGE[g] + '">Play Again</a>' +
      '</div>';
  }

  function setupCarousel() {
    var track = document.getElementById("homeCarouselTrack");
    var dotsWrap = document.getElementById("homeCarouselDots");
    var slides = Array.prototype.slice.call(track.children);
    var index = 0, timer = null;

    slides.forEach(function (_, i) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "home-carousel-dot" + (i === 0 ? " is-active" : "");
      dot.setAttribute("aria-label", "Go to slide " + (i + 1));
      dot.addEventListener("click", function () { goTo(i); restartAutoplay(); });
      dotsWrap.appendChild(dot);
    });

    function goTo(i) {
      index = (i + slides.length) % slides.length;
      track.style.transform = "translateX(-" + (index * 100) + "%)";
      dotsWrap.querySelectorAll(".home-carousel-dot").forEach(function (d, di) {
        d.classList.toggle("is-active", di === index);
      });
    }
    function next() { goTo(index + 1); }
    function restartAutoplay() {
      if (timer) clearInterval(timer);
      timer = setInterval(next, AUTOPLAY_MS);
    }

    // swipe support
    var startX = null;
    track.addEventListener("touchstart", function (e) { startX = e.touches[0].clientX; }, { passive: true });
    track.addEventListener("touchend", function (e) {
      if (startX == null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) { goTo(index + (dx < 0 ? 1 : -1)); restartAutoplay(); }
      startX = null;
    });

    restartAutoplay();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var username = typeof getData === "function" ? getData().currentUser : null;
    var welcomeEl = document.getElementById("dashWelcomeName");
    if (welcomeEl && username) welcomeEl.textContent = username;
    renderWordOfDay();

    if (!username || !window.EngBooStats) return;
    EngBooStats.getSummary().then(function (s) {
      var hero = document.getElementById("heroSection");
      var dash = document.getElementById("dashboardSection");
      if (s.error || s.totalGamesPlayed === 0) { hero.hidden = false; dash.hidden = true; return; }
      hero.hidden = true; dash.hidden = false;
      renderScores(s);
      renderContinuePlaying(s);
      setupCarousel();
    });
  });
})();
