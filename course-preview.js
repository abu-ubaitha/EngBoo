/*
 * Small, independent preview of the recommendation for the Home dashboard card. Deliberately
 * NOT reusing recommendations.js's render code (that module is built around the full,
 * detailed #recoBody widget on the Courses page) - this hits the same backend endpoint and
 * renders a 2-3 line summary with a "View in Courses" button. The full detail lives only on
 * Courses.html, per the brief: recommendations must not live on the homepage.
 */
(function () {
  "use strict";
  var el = document.getElementById("coursePreviewBody");
  if (!el) return;

  function apiBase() {
    var u = (window.ENGBOO_CONFIG && window.ENGBOO_CONFIG.recommendationApiUrl) || "";
    return u.replace(/\/+$/, "");
  }

  function render(data) {
    if (data.status === "incomplete") {
      el.innerHTML =
        '<p>Play both Spell Bee and Spot the Error to unlock your recommendation.</p>' +
        '<a class="dash-link-btn" href="Courses.html">Go to Courses</a>';
      return;
    }
    var line = data.status === "all_good"
      ? "You're doing great in both spelling and grammar!"
      : (data.recommended_courses || []).map(function (c) { return c.title; }).join(" + ") +
        " recommended for you.";
    el.innerHTML =
      '<p>' + line + '</p>' +
      '<a class="dash-link-btn" href="Courses.html">View in Courses</a>';
  }

  async function load() {
    var base = apiBase();
    var username = window.EngBooAttempts && EngBooAttempts.currentUsername();
    if (!base || /YOUR-ENGBOO-API/.test(base) || !username) {
      el.innerHTML = '<p>Play a game to see your recommendation here.</p>';
      return;
    }
    try {
      await EngBooAttempts.ensureSession();
      var token = await EngBooAttempts.getAccessToken();
      var res = await fetch(base + "/api/recommendations?username=" + encodeURIComponent(username),
        { headers: { Authorization: "Bearer " + token } });
      if (!res.ok) throw new Error("bad status " + res.status);
      render(await res.json());
    } catch (e) {
      console.error("[EngBoo] course preview:", e);
      el.innerHTML = '<p>Couldn\u2019t load your recommendation right now.</p>' +
        '<a class="dash-link-btn" href="Courses.html">Open Courses</a>';
    }
  }
  document.addEventListener("DOMContentLoaded", load);
})();
