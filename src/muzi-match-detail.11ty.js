const { DateTime } = require('luxon');
const relatedMatchLinks = require('./_includes/match-related.cjs');

// Match detail pages for Muži team
module.exports = class {
  data() {
    return {
      layout: "layouts/page.njk",
      pagination: {
        data: "matchesArray",
        size: 1,
        alias: "match",
        before: function(data) {
          return data.filter(m => m.team === 'muzi' && m.slug);
        }
      },
      permalink: data => `/muzi/zapasy/${data.match.slug}/index.html`,
      eleventyExcludeFromCollections: true
    };
  }

  render(data) {
    const m = data.match;
    const pathPrefix = process.env.ELEVENTY_PATH_PREFIX || '/';
    const fb = data.firebase || {};
    const players = (data.players && data.players.men) || [];
    const playerNames = players.map(p => p.name).filter(Boolean);
    const normalizePlayerName = (value) => String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    const playerNameAliases = {};
    players.forEach((player) => {
      const key = normalizePlayerName(player.name);
      if (key) playerNameAliases[key] = player.name;
    });
    players.forEach((player) => {
      (Array.isArray(player.aliases) ? player.aliases : []).forEach((alias) => {
        const key = normalizePlayerName(alias);
        if (key && !playerNameAliases[key]) playerNameAliases[key] = player.name;
      });
    });
    const hasScore = m.homeScore !== null && m.homeScore !== undefined && m.awayScore !== null && m.awayScore !== undefined;
    const mvpCandidates = (Array.isArray(m.mvpCandidates) ? m.mvpCandidates : [])
      .map((candidate) => {
        if (typeof candidate === 'string') return candidate.trim();
        if (candidate && typeof candidate === 'object') {
          const fromPlayer = String(candidate.player || '').trim();
          if (fromPlayer) return fromPlayer;
          const fromName = String(candidate.name || '').trim();
          if (fromName) return fromName;
        }
        return '';
      })
      .filter(Boolean)
      .slice(0, 5);
    const hasSelectedMvpCandidates = mvpCandidates.length > 0;
    // Legacy matches without selected candidates keep the original all-player,
    // permanently open voting. New matches close 5 days after the candidates
    // were published (mvpVotingStart); older ones fall back to Friday 23:59.
    const votingCandidates = hasSelectedMvpCandidates ? mvpCandidates : playerNames;
    const matchDate = DateTime.fromISO(String(m.date || '').slice(0, 10), { zone: 'Europe/Prague' });
    const votingStart = m.mvpVotingStart ? DateTime.fromISO(String(m.mvpVotingStart), { zone: 'Europe/Prague' }) : null;
    const daysUntilFriday = matchDate.isValid ? (5 - matchDate.weekday + 7) % 7 : 0;
    const votingDeadline = !hasSelectedMvpCandidates
      ? null
      : (votingStart && votingStart.isValid
          ? votingStart.plus({ days: 5 }).toMillis()
          : (matchDate.isValid
              ? matchDate.plus({ days: daysUntilFriday }).set({ hour: 23, minute: 59, second: 59, millisecond: 999 }).toMillis()
              : null));

    const escapeAttr = (value) => String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const normalizeUrl = (value) => String(value || '').trim();

    function renderMediaLink(urlRaw, heading, buttonLabel) {
      const url = normalizeUrl(urlRaw);
      if (!url) return '';

      return `
<h2>${heading}</h2>
<p><a href="${escapeAttr(url)}" target="_blank" rel="noopener" class="btn btn--secondary">${buttonLabel}</a></p>`;
    }
    
    const liveHtml = !hasScore && m.liveUrl
      ? renderMediaLink(m.liveUrl, 'Živý přenos', 'Otevřít na YouTube')
      : '';
    const videoHtml = m.videoUrl ? renderMediaLink(m.videoUrl, 'Video ze zápasu', 'Přehrát video zápasu') : '';

    // Build the original voting section for all scored matches. Only matches
    // with coach-selected candidates get the new Friday closing behavior.
    let votingHtml = '';
    if (hasScore && votingCandidates.length > 0 && fb.apiKey && fb.apiKey !== 'FIREBASE_API_KEY') {
      const optionsHtml = votingCandidates.map(n => {
        const escaped = String(n).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `<option value="${escaped}">${escaped}</option>`;
      }).join('');
      const slug = (m.slug || '').replace(/"/g, '');
      const deadlineMessage = votingDeadline
        ? `Hlasovat lze do ${DateTime.fromMillis(votingDeadline, { zone: 'Europe/Prague' }).setLocale('cs').toLocaleString({ day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
        : '';

      votingHtml = `
<section class="motm-section" id="motmSection">
  <h2>Hráč zápasu — hlasování</h2>
  ${votingDeadline ? `<p id="motmDeadline" class="muted">${deadlineMessage}</p><p id="motmClosedNotice" class="muted" style="display:none;"></p>` : ''}

  <div id="motmAuth">
    <button id="motmLogin" class="chat-google-btn">
      <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" width="18" height="18">
      Přihlásit se pro hlasování
    </button>
  </div>

  <div id="motmVoteForm" style="display:none;" class="motm-form">
    <select id="motmSelect" class="motm-select">
      <option value="">— Vyber hráče —</option>
      ${optionsHtml}
    </select>
    <button id="motmVoteBtn" class="btn btn--sm">Hlasovat</button>
    <span id="motmStatus" class="muted"></span>
  </div>

  <div id="motmResults" class="motm-results"></div>
</section>

<script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js"></script>
<script>
(function() {
  var cfg = ${JSON.stringify(fb)};
  firebase.initializeApp(cfg);
  var auth = firebase.auth();
  var db = firebase.firestore();
  var matchSlug = "${slug}";
  var votingDeadline = ${votingDeadline ? JSON.stringify(votingDeadline) : 'null'};
  var votingCandidates = ${JSON.stringify(votingCandidates)};
  var playerNameAliases = ${JSON.stringify(playerNameAliases)};
  var currentUser = null;

  var loginBtn = document.getElementById('motmLogin');
  var authEl = document.getElementById('motmAuth');
  var formEl = document.getElementById('motmVoteForm');
  var selectEl = document.getElementById('motmSelect');
  var voteBtn = document.getElementById('motmVoteBtn');
  var statusEl = document.getElementById('motmStatus');
  var resultsEl = document.getElementById('motmResults');
  var deadlineEl = document.getElementById('motmDeadline');
  var closedNoticeEl = document.getElementById('motmClosedNotice');
  var provider = new firebase.auth.GoogleAuthProvider();

  function isVotingClosed() {
    return votingDeadline !== null && Date.now() > votingDeadline;
  }

  function updateVotingAvailability() {
    var closed = isVotingClosed();
    if (closed) {
      authEl.style.display = 'none';
      formEl.style.display = 'none';
      if (deadlineEl) deadlineEl.style.display = 'none';
      if (closedNoticeEl) {
        closedNoticeEl.style.display = '';
        closedNoticeEl.textContent = 'Hlasování je uzavřeno. Výsledky jsou konečné.';
      }
    } else if (currentUser) {
      authEl.style.display = 'none';
      formEl.style.display = 'flex';
    } else {
      authEl.style.display = '';
      formEl.style.display = 'none';
    }
    return !closed;
  }

  function escapeHtml(s) {
    var d = document.createElement('div');
    d.appendChild(document.createTextNode(s || ''));
    return d.innerHTML;
  }

  function canonicalPlayerName(name) {
    var key = String(name || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
    return String(playerNameAliases[key] || name || '').trim();
  }

  loginBtn.addEventListener('click', function() {
    auth.signInWithPopup(provider).catch(function(err) {
      authEl.innerHTML = '<div style="color:#dc2626;">Chyba: ' + escapeHtml(err.message) + '</div>';
    });
  });

  auth.onAuthStateChanged(function(user) {
    currentUser = user;
    if (user) {
      updateVotingAvailability();
      // Check if already voted
      db.collection('matchVotes').doc(matchSlug)
        .collection('votes').doc(user.uid).get()
        .then(function(doc) {
          if (doc.exists) {
            statusEl.textContent = 'Hlasoval/a jsi za: ' + canonicalPlayerName(doc.data().player);
            selectEl.disabled = true;
            voteBtn.disabled = true;
            voteBtn.style.opacity = '0.5';
          }
        });
    } else {
      updateVotingAvailability();
    }
  });

  if (votingDeadline !== null) {
    updateVotingAvailability();
    window.setInterval(updateVotingAvailability, 15000);
  }

  voteBtn.addEventListener('click', function() {
    var player = selectEl.value;
    if (!player || !currentUser || !updateVotingAvailability()) return;
    voteBtn.disabled = true;
    db.collection('matchVotes').doc(matchSlug)
      .collection('votes').doc(currentUser.uid).set({
        player: player,
        userName: currentUser.displayName,
        ts: firebase.firestore.FieldValue.serverTimestamp()
      }).then(function() {
        statusEl.textContent = 'Hlasoval/a jsi za: ' + player;
        selectEl.disabled = true;
        voteBtn.style.opacity = '0.5';
      }).catch(function(err) {
        statusEl.textContent = 'Chyba: ' + err.message;
        voteBtn.disabled = false;
      });
  });

  // Live results
  db.collection('matchVotes').doc(matchSlug)
    .collection('votes').onSnapshot(function(snap) {
      var counts = {};
      var total = 0;
      if (votingDeadline !== null) {
        votingCandidates.forEach(function(player) { counts[canonicalPlayerName(player)] = 0; });
      }
      snap.forEach(function(doc) {
        var p = canonicalPlayerName(doc.data().player);
        counts[p] = (counts[p] || 0) + 1;
        total++;
      });
      if (total === 0) {
        resultsEl.innerHTML = '<p class="muted">Zatím nikdo nehlasoval.</p>';
        return;
      }
      var sorted = Object.entries(counts).sort(function(a, b) { return b[1] - a[1]; });
      if (isVotingClosed() && total > 0) {
        var winningVotes = sorted[0][1];
        var winners = sorted.filter(function(item) { return item[1] === winningVotes; }).map(function(item) { return item[0]; });
        var announcement = winners.length > 1
          ? 'Hráči zápasu jsou: ' + winners.map(escapeHtml).join(', ') + ' (remíza).'
          : 'Hráčem zápasu se stává ' + escapeHtml(winners[0]) + '!';
        resultsEl.innerHTML = '<p class="motm-winner"><strong>Vyhlášení MVP:</strong> ' + announcement + '</p>';
      }
      var html = '<div class="motm-bars">';
      sorted.forEach(function(item, i) {
        var pct = Math.round(item[1] / total * 100);
        html += '<div class="motm-bar-row">' +
          '<span class="motm-bar-name">' + escapeHtml(item[0]) + '</span>' +
          '<div class="motm-bar-track"><div class="motm-bar-fill' + (i === 0 ? ' motm-bar-fill--top' : '') + '" style="width:' + pct + '%"></div></div>' +
          '<span class="motm-bar-count">' + item[1] + ' (' + pct + '%)</span>' +
          '</div>';
      });
      html += '<p class="muted" style="margin-top:0.5rem;">Celkem hlasů: ' + total + '</p></div>';
      resultsEl.innerHTML = (isVotingClosed() && total > 0 ? resultsEl.innerHTML : '') + html;
    });
})();
</script>`;
    }

    return `
<div class="content-card">
<h1>${m.home} vs ${m.away}</h1>

<p class="muted">
  ${new Date(m.date).toLocaleDateString('cs-CZ')}${m.time ? ' · ' + m.time : ''}
  ${m.season ? ' · Sezóna ' + m.season : ''}
  ${m.competition ? ' · ' + m.competition : ''}
</p>

${m.venue ? `<p><strong>Místo:</strong> ${m.venue}</p>` : ''}

${hasScore ? `
<div class="card" style="margin: 2rem 0; padding: 1.5rem; text-align: center; background: var(--primary-light);">
  <h2 style="margin: 0; font-size: 2.5rem; color: var(--primary);">
    ${m.homeScore} : ${m.awayScore}
  </h2>
</div>` : '<p class="muted">Výsledek zatím není k dispozici</p>'}

${liveHtml}

${videoHtml}

${relatedMatchLinks(m, data.collections && data.collections.news, data.galleryComputed && data.galleryComputed.albums, pathPrefix)}

${m.report ? `<h2>Zpráva ze zápasu</h2><div class="content">${m.report || ''}</div>` : ''}

${m.lineup && m.lineup.length > 0 ? `
<h2>Sestava</h2>
<ul>
${m.lineup.map(p => `  <li>${p.player || p}</li>`).join('\n')}
</ul>` : ''}

${m.scorers && m.scorers.length > 0 ? `
<h2>Střelci</h2>
<ul>
${m.scorers.map(s => `  <li>${s.scorer || s}</li>`).join('\n')}
</ul>` : ''}

${m.cards && m.cards.length > 0 ? `
<h2>Karty</h2>
<ul>
${m.cards.map(c => {
  if (typeof c === 'string') return `  <li>${c}</li>`;
  const cardClass = c.cardType === 'red' ? 'card-icon--red' : 'card-icon--yellow';
  return `  <li><span class="card-icon ${cardClass}"></span> ${c.player}</li>`;
}).join('\n')}
</ul>` : ''}

${m.substitutions && m.substitutions.length > 0 ? `
<h2>Střídání</h2>
<ul>
${m.substitutions.map(s => {
  if (typeof s === 'string') return `  <li>${s}</li>`;
  return `  <li>${s.playerOut} ➜ ${s.playerIn}</li>`;
}).join('\n')}
</ul>` : ''}

${m.referee ? `<p class="muted"><strong>Rozhodčí:</strong> ${m.referee}</p>` : ''}

${votingHtml}
</div>
`;
  }
};
