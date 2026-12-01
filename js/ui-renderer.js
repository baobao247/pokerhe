/* ========== RIX HOLD'EM PRO — DOM-DIFFING UI RENDERER & DIALOGS ========== */
(function (root) {
  'use strict';

  const Eval = root.PokerHE.Evaluator;

  function $(id) { return document.getElementById(id); }

  function fmt(n) {
    return Math.floor(n).toLocaleString('en-US') + ' 🪙';
  }

  function createCardEl(card, reveal, isWin, isDim) {
    const wrap = document.createElement('div');
    wrap.className = 'card-3d' + (reveal ? ' flipped' : '') + (isWin ? ' win-card' : '') + (isDim ? ' dim-card' : '');
    wrap.dataset.cardKey = card.suit + '_' + card.rank;

    const inner = document.createElement('div');
    inner.className = 'card-inner';

    const back = document.createElement('div');
    back.className = 'card-face card-back-side';

    const front = document.createElement('div');
    front.className = 'card-face card-front-side ' + (Eval.SUIT_CLASSES[card.suit] || 'suit-s');
    const rEl = document.createElement('div');
    rEl.className = 'card-rank';
    rEl.textContent = card.name;
    const sEl = document.createElement('div');
    sEl.className = 'suit-symbol';
    sEl.textContent = card.suit;

    front.appendChild(rEl);
    front.appendChild(sEl);
    inner.appendChild(back);
    inner.appendChild(front);
    wrap.appendChild(inner);
    return wrap;
  }

  /** Diff cards in-place so CSS 3D flip animations NEVER restart or vanish! */
  function syncCardRow(container, cards, shouldRevealFn, winningIds) {
    if (!container) return;
    const winSet = new Set(winningIds || []);
    const hasWin = winSet.size > 0;

    if (!cards || !cards.length) {
      if (container.childElementCount > 0) container.textContent = '';
      container.classList.remove('has-cards');
      return;
    }
    container.classList.add('has-cards');

    const keysMatch =
      container.childElementCount === cards.length &&
      cards.every(function (c, i) {
        const ch = container.children[i];
        return ch && ch.dataset.cardKey === c.suit + '_' + c.rank;
      });

    if (!keysMatch) {
      container.textContent = '';
      cards.forEach(function (c) {
        const reveal = shouldRevealFn(c);
        const isWin = winSet.has(c.id);
        const isDim = hasWin && !isWin;
        container.appendChild(createCardEl(c, false, isWin, isDim));
        if (reveal) {
          requestAnimationFrame(function () {
            const el = container.querySelector('[data-card-key="' + c.suit + '_' + c.rank + '"]');
            if (el) el.classList.add('flipped');
          });
        }
      });
      return;
    }

    // Update classes in-place smoothly
    cards.forEach(function (c, idx) {
      const el = container.children[idx];
      if (!el) return;
      const reveal = shouldRevealFn(c);
      const isWin = winSet.has(c.id);
      const isDim = hasWin && !isWin;
      el.classList.toggle('flipped', reveal);
      el.classList.toggle('win-card', isWin);
      el.classList.toggle('dim-card', isDim);
    });
  }

  function renderSidePots(tiers) {
    const box = $('side-pot-container');
    if (!box) return;
    box.textContent = '';
    if (!tiers || tiers.length <= 1) return;
    tiers.forEach(function (t, idx) {
      const pill = document.createElement('span');
      pill.className = 'side-pot-pill';
      pill.textContent = (idx === 0 ? 'Main' : 'Side ' + idx) + ': ' + fmt(t.amount);
      box.appendChild(pill);
    });
  }

  function renderBroadcastEquities(eqMap) {
    for (let i = 0; i < 4; i++) {
      const tag = $('eq-badge-' + i);
      if (!tag) continue;
      if (eqMap && typeof eqMap[i] === 'number') {
        tag.textContent = eqMap[i] + '%';
        tag.hidden = false;
      } else {
        tag.hidden = true;
      }
    }
  }

  function appendLog(msg, type) {
    const box = $('game-log');
    if (!box) return;
    const row = document.createElement('div');
    row.className = 'log-item' + (type ? ' ' + type : '');
    row.textContent = String(msg || '');
    box.appendChild(row);
    while (box.childElementCount > 45) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function showToast(msg) {
    const anchor = $('toast-anchor');
    if (!anchor) return;
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.setAttribute('role', 'status');
    el.textContent = String(msg || '');
    anchor.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }

  function showSpeech(pIdx, text) {
    const el = $('bubble-' + pIdx);
    if (!el) return;
    el.textContent = String(text || '');
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.remove('show'); }, 1500);
  }

  function renderStatsDialog(stats, modeInfo) {
    const body = $('stats-render-body');
    if (!body) return;
    body.textContent = '';

    const wr = stats.gamesPlayed > 0 ? ((stats.wins / stats.gamesPlayed) * 100).toFixed(1) : '0.0';
    const grid = document.createElement('div');
    grid.className = 'stats-grid-modal';
    [
      { l: 'Ván đã đấu', v: String(stats.gamesPlayed) },
      { l: 'Tỉ lệ thắng', v: wr + '%', cls: 'ok' },
      { l: 'Thắng / Thua', v: stats.wins + ' / ' + stats.losses },
      { l: 'Chuỗi thắng Max', v: String(stats.bestStreak), cls: 'gold' },
      { l: 'Pot lớn nhất', v: fmt(stats.biggestPot || 0), cls: 'gold' },
      { l: 'Bài mạnh nhất', v: stats.bestHandName || 'Chưa có' }
    ].forEach(function (it) {
      const card = document.createElement('div');
      card.className = 'stat-box-modal';
      const lbl = document.createElement('div'); lbl.className = 's-lbl'; lbl.textContent = it.l;
      const val = document.createElement('div'); val.className = 's-val' + (it.cls ? ' ' + it.cls : ''); val.textContent = it.v;
      card.appendChild(lbl); card.appendChild(val);
      grid.appendChild(card);
    });
    body.appendChild(grid);

    const lvl = document.createElement('p');
    lvl.className = 'stats-level-line';
    lvl.textContent = 'Cấp bậc: Level ' + stats.level + ' (' + stats.xp + ' / ' + (stats.level * 80) + ' XP) · Chế độ: ' + modeInfo;
    body.appendChild(lvl);
  }

  function renderAchievementsDialog(achList, unlockedMap) {
    const grid = $('ach-render-grid');
    if (!grid) return;
    grid.textContent = '';
    achList.forEach(function (a) {
      const ok = Boolean(unlockedMap[a.id]);
      const card = document.createElement('div');
      card.className = 'ach-card-item' + (ok ? ' unlocked' : '');
      const ico = document.createElement('div'); ico.className = 'ach-ico'; ico.textContent = a.icon;
      const nm = document.createElement('div'); nm.className = 'ach-nm'; nm.textContent = a.name;
      const ds = document.createElement('div'); ds.className = 'ach-ds'; ds.textContent = a.desc;
      card.appendChild(ico); card.appendChild(nm); card.appendChild(ds);
      grid.appendChild(card);
    });
  }

  function renderHandHistoryDialog(historyList) {
    const box = $('history-render-body');
    if (!box) return;
    box.textContent = '';
    if (!historyList || !historyList.length) {
      const p = document.createElement('p');
      p.className = 'history-empty';
      p.textContent = 'Chưa có lịch sử ván đấu nào.';
      box.appendChild(p);
      return;
    }
    historyList.forEach(function (h) {
      const row = document.createElement('div');
      row.className = 'history-card-row ' + (h.profit > 0 ? 'win' : h.profit < 0 ? 'loss' : 'draw');
      const top = document.createElement('div');
      top.className = 'h-top';
      const title = document.createElement('strong');
      title.textContent = 'Ván #' + h.handNo + ' · ' + h.modeLabel;
      const res = document.createElement('span');
      res.textContent = (h.profit >= 0 ? '+' : '') + fmt(h.profit);
      top.appendChild(title); top.appendChild(res);

      const meta = document.createElement('div');
      meta.className = 'h-meta';
      meta.textContent = 'Bài bạn: ' + h.heroCards + ' · Board: ' + (h.board || '—') + ' · Kết quả: ' + h.summary;
      row.appendChild(top); row.appendChild(meta);
      box.appendChild(row);
    });
  }

  root.PokerHE = root.PokerHE || {};
  root.PokerHE.UI = {
    fmt: fmt,
    syncCardRow: syncCardRow,
    renderSidePots: renderSidePots,
    renderBroadcastEquities: renderBroadcastEquities,
    appendLog: appendLog,
    showToast: showToast,
    showSpeech: showSpeech,
    renderStatsDialog: renderStatsDialog,
    renderAchievementsDialog: renderAchievementsDialog,
    renderHandHistoryDialog: renderHandHistoryDialog
  };
})(window);
