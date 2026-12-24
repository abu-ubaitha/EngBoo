/*
 * EngBoo Rankings page.
 *
 * Fix: the previous version of this code referenced a global `leaderboardData` when a
 * podium card was clicked, but that variable was never actually created anywhere - clicking
 * a podium card silently failed with "leaderboardData is not defined". leaderboardData is
 * now populated for real every time the board loads.
 *
 * Fix: the player-profile popup used to show invented numbers for OTHER players (XP = their
 * score x 3, a random-ish "accuracy", "country: India" for literally everyone, etc.) that have
 * no basis in anything real, because a player's own detailed stats are private (Row Level
 * Security) and can't legitimately be read for anyone but yourself. The popup now shows only
 * what is genuinely, publicly true: their username, their best score for this game, and a
 * level tier label computed the same way the rest of the app already computes it (from the
 * real score). Real per-player accuracy/XP for other players would need a new, separate
 * public-stats endpoint - not something to fake in the meantime.
 */

const leaderboardTabs = document.querySelectorAll('.leaderboard-tab');
const leaderboardContent = document.getElementById('leaderboardContent');
const rankBody = document.getElementById('yourRankBody');
const profileModalBackdrop = document.getElementById('profileModalBackdrop');
const profileModalClose = document.getElementById('profileModalClose');
const modalFields = {
  avatar: document.getElementById('modalAvatar'),
  title: document.getElementById('profileModalTitle'),
  subtitle: document.getElementById('modalSubtitle'),
  score: document.getElementById('modalScore')
};

let leaderboardData = {};

async function buildLeaderboard(mode = 'spellbee') {
  if (!leaderboardContent) return;
  leaderboardContent.innerHTML = '<p class="reco-loading">Loading leaderboard&hellip;</p>';

  const players = (await getLeaderboard(mode)).slice(0, 10);
  leaderboardData[mode] = players;
  const podiumPlayers = players.slice(0, 3);

  if (!podiumPlayers.length) {
    leaderboardContent.innerHTML = '<p class="reco-loading">No scores yet for this game. Be the first to play!</p>';
  } else {
    const podiumHtml = podiumPlayers.map((player, index) => {
      const rank = index + 1;
      const label = rank === 1 ? '\u{1F3C6}' : rank === 2 ? '\u{1F948}' : '\u{1F949}';
      const tier = rank === 1 ? 'first' : rank === 2 ? 'second' : 'third';
      return `
        <button type="button" class="podium-card ${tier}" data-mode="${mode}" data-player-id="${player.id}">
          <div class="podium-glow"></div>
          <div class="podium-avatar-frame">
            ${rank === 1 ? '<div class="podium-crown">\u{1F451}</div>' : ''}
            <img src="${player.avatar}" alt="${player.username} avatar" class="podium-avatar">
          </div>
          <div class="podium-rank"><span>${label}</span></div>
          <div class="podium-name">${player.username}</div>
          <div class="podium-score">${player.score.toLocaleString()} pts</div>
          <div class="podium-badge">${player.level || 'Rookie'}</div>
          <div class="podium-step"></div>
        </button>`;
    }).join('');

    const restHtml = players.slice(3).map((player, i) => `
      <div class="rank-row">
        <span class="rank-row-pos">#${i + 4}</span>
        <img src="${player.avatar}" alt="" class="rank-row-avatar">
        <span class="rank-row-name">${player.username}</span>
        <span class="rank-row-score">${player.score.toLocaleString()} pts</span>
      </div>`).join('');

    leaderboardContent.innerHTML = `
      <div class="leaderboard-panel active" data-mode="${mode}">
        <div class="leaderboard-podium">${podiumHtml}</div>
        ${restHtml ? `<div class="rank-list">${restHtml}</div>` : ''}
      </div>`;
  }

  setLeaderboardTheme(mode);
  attachLeaderboardActions();
  loadYourRank(mode);
}

function attachLeaderboardActions() {
  leaderboardContent.querySelectorAll('.podium-card').forEach(card => {
    card.addEventListener('click', () => {
      const player = findPlayerById(card.dataset.mode, card.dataset.playerId);
      if (player) openProfileModal(player);
    });
  });
}

function findPlayerById(mode, id) {
  return (leaderboardData[mode] || []).find(player => String(player.id) === String(id));
}

function setLeaderboardTheme(mode) {
  leaderboardTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
  const section = document.getElementById('leaderboard');
  if (!section) return;
  section.classList.remove('leaderboard-mode-spellbee', 'leaderboard-mode-spot', 'leaderboard-mode-hangman');
  section.classList.add(`leaderboard-mode-${mode}`);
}

leaderboardTabs.forEach(tab => {
  tab.addEventListener('click', () => buildLeaderboard(tab.dataset.mode));
});

function openProfileModal(player) {
  modalFields.avatar.src = player.avatar;
  modalFields.title.textContent = player.username;
  modalFields.subtitle.textContent = `${player.level || 'Rookie'} tier`;
  modalFields.score.textContent = player.score.toLocaleString();
  profileModalBackdrop.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeProfileModal() {
  profileModalBackdrop.classList.remove('active');
  document.body.style.overflow = '';
}

if (profileModalClose) profileModalClose.addEventListener('click', closeProfileModal);
profileModalBackdrop.addEventListener('click', e => { if (e.target === profileModalBackdrop) closeProfileModal(); });
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && profileModalBackdrop.classList.contains('active')) closeProfileModal();
});

// "Your rank": not in the podium/list above by default once you're past 10th place, so this
// looks it up directly - a real, computed position (count of players who outscored you + 1),
// never an invented number. Needs the public anon key only (leaderboard has no RLS), so this
// works even if the Supabase attempt-tracking session (RLS-protected) isn't available.
async function loadYourRank(mode) {
  if (!rankBody) return;
  const username = (typeof getData === "function" && getData().currentUser) || null;
  if (!username) { rankBody.innerHTML = ''; return; }
  rankBody.innerHTML = '<p class="reco-loading">Finding your rank&hellip;</p>';
  try {
    const { data: mine, error: e1 } = await supabaseClient
      .from('leaderboard').select('score').eq('username', username).eq('game', mode).maybeSingle();
    if (e1) throw e1;
    if (!mine) {
      rankBody.innerHTML = `<p class="reco-loading">You haven\u2019t played this game yet \u2014 play it to join the leaderboard!</p>`;
      return;
    }
    const { count, error: e2 } = await supabaseClient
      .from('leaderboard').select('*', { count: 'exact', head: true }).eq('game', mode).gt('score', mine.score);
    if (e2) throw e2;
    rankBody.innerHTML = `
      <div class="your-rank-card">
        <span class="your-rank-pos">#${(count || 0) + 1}</span>
        <div><div class="your-rank-label">Your rank</div><div class="your-rank-score">${mine.score.toLocaleString()} pts</div></div>
      </div>`;
  } catch (err) {
    console.error('[EngBoo] rank lookup failed:', err);
    rankBody.innerHTML = '';
  }
}

document.addEventListener('DOMContentLoaded', () => buildLeaderboard('spellbee'));
