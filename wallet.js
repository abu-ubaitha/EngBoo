/*
 * EngBoo Fish wallet. Hangman already earns and spends "fish" (+2/+5 on streaks, -5 to
 * reveal a letter) but it only ever lived in a page variable that reset to 0 on reload.
 * This makes that balance persist in Supabase and shows it in the header everywhere.
 *
 * Writes go through the `adjust_fish` Postgres function (not a plain update), so two
 * changes happening close together (e.g. a streak bonus and a hint purchase) can't race
 * and silently overwrite each other - the database does the add/subtract atomically.
 */
(function () {
  "use strict";
  var cache = null;

  async function getBalance(forceRefresh) {
    if (cache != null && !forceRefresh) return cache;
    var username = EngBooAttempts.currentUsername();
    if (!username) return 0;
    try {
      var sb = await EngBooAttempts.getClient();
      var res = await sb.from("player_wallet").select("fish").eq("user_id", (await sb.auth.getSession()).data.session.user.id).maybeSingle();
      if (res.error) throw res.error;
      cache = res.data ? res.data.fish : 0;
      return cache;
    } catch (e) {
      console.error("[EngBoo] wallet balance:", e);
      return cache || 0;
    }
  }

  // delta > 0 to earn, delta < 0 to spend. Returns the new balance, or null on failure.
  async function adjust(delta) {
    var username = EngBooAttempts.currentUsername();
    if (!username) return null;
    try {
      var sb = await EngBooAttempts.getClient();
      var res = await sb.rpc("adjust_fish", { delta: delta, p_username: username });
      if (res.error) throw res.error;
      cache = res.data;
      notifyChanged();
      return cache;
    } catch (e) {
      console.error("[EngBoo] wallet adjust:", e);
      return null;
    }
  }

  function notifyChanged() {
    window.dispatchEvent(new CustomEvent("engboo:fish-changed", { detail: { balance: cache } }));
  }

  window.EngBooWallet = { getBalance: getBalance, earn: function (n) { return adjust(Math.abs(n)); },
                         spend: function (n) { return adjust(-Math.abs(n)); } };
})();
