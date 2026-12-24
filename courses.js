/*
 * EngBoo Courses page: lists every course (via the backend's all_courses field) under
 * "All Courses", regardless of whether it's currently recommended. The detailed
 * recommendation widget itself (accuracy meters, personalised message) is handled entirely
 * by recommendations.js / #recoBody, unchanged - this script only adds the course catalogue
 * section below it, reusing the same API call recommendations.js already makes.
 */
(function () {
  "use strict";
  var el = document.getElementById("allCoursesBody");
  if (!el) return;

  function apiBase() {
    var u = (window.ENGBOO_CONFIG && window.ENGBOO_CONFIG.recommendationApiUrl) || "";
    return u.replace(/\/+$/, "");
  }

  function card(c) {
    var tagHtml = c.recommended
      ? '<span class="course-tag course-tag-recommended">Recommended for you</span>'
      : (c.needs_improvement ? '' : '<span class="course-tag course-tag-ok">You\u2019re doing well here</span>');
    var actionHtml = c.url
      ? '<a class="play-btn reco-btn" href="' + c.url + '">Start Course</a>'
      : '<span class="reco-soon">Course opening soon</span>';
    return '<div class="reco-course">' + tagHtml +
      '<h4>' + c.title + '</h4><p>' + c.description + '</p>' + actionHtml + '</div>';
  }

  async function load() {
    var base = apiBase();
    var username = window.EngBooAttempts && EngBooAttempts.currentUsername();
    if (!base || /YOUR-ENGBOO-API/.test(base) || !username) {
      el.innerHTML = '<p class="reco-loading">Courses will appear once you\u2019re signed in.</p>';
      return;
    }
    try {
      await EngBooAttempts.ensureSession();
      var token = await EngBooAttempts.getAccessToken();
      var res = await fetch(base + "/api/recommendations?username=" + encodeURIComponent(username),
        { headers: { Authorization: "Bearer " + token } });
      if (!res.ok) throw new Error("bad status " + res.status);
      var data = await res.json();
      var courses = data.all_courses || [];
      el.innerHTML = courses.length
        ? '<div class="reco-courses">' + courses.map(card).join('') + '</div>'
        : '<p class="reco-loading">No courses are set up yet.</p>';
    } catch (e) {
      console.error("[EngBoo] courses:", e);
      el.innerHTML = '<p class="reco-loading">Couldn\u2019t load the course list right now.</p>';
    }
  }
  document.addEventListener("DOMContentLoaded", load);
  window.addEventListener("engboo:attempts-changed", load);
})();
