/* ========== RIX HOLD'EM PRO — GAME ENGINE, SNG TOURNAMENT & SIDE POTS ========== */
(function (root) {
  'use strict';

  const Eval = root.PokerHE.Evaluator;
  const Equity = root.PokerHE.Equity;
  const BotAI = root.PokerHE.BotAI;
  const Audio = root.PokerHE.Audio;
  const UI = root.PokerHE.UI;

  const STATS_KEY = 'rix_poker_stats_v3';
  const ACH_KEY = 'rix_poker_ach_v3';
  const SETTINGS_KEY = 'rix_poker_prefs_v4';
  const HISTORY_KEY = 'rix_poker_history_v4';

  const ACHIEVEMENTS_MAP = [
    { id: 'first_win', icon: '🥇', name: 'Chiến Thắng Đầu Tay', desc: 'Thắng ván poker đầu tiên', check: function (s) { return s.wins >= 1; } },
    { id: 'pot_hunter', icon: '💰', name: 'Thợ Săn Pot', desc: 'Thắng pot từ 1,000 chip trở lên', check: function (s) { return (s.biggestPot || 0) >= 1000; } },
    { id: 'streak_3', icon: '🔥', name: 'Bất Bại 3 Ván', desc: 'Đạt chuỗi thắng 3 trận liên tiếp', check: function (s) { return s.bestStreak >= 3; } },
    { id: 'shark_lv5', icon: '⭐', name: 'Cao Thủ Level 5', desc: 'Tích lũy kinh nghiệm lên Lv 5', check: function (s) { return s.level >= 5; } },
    { id: 'poker_veteran', icon: '🎖️', name: 'Lão Làng Sòng Bạc', desc: 'Tham gia 50 ván đấu', check: function (s) { return s.gamesPlayed >= 50; } }
  ];

  const SNG_LEVELS = [
    { sb: 10, bb: 20 },
    { sb: 15, bb: 30 },
    { sb: 25, bb: 50 },
    { sb: 50, bb: 100 },
    { sb: 100, bb: 200 },
    { sb: 200, bb: 400 }
  ];

  let prefs = {
    mode: 'cash', // 'cash' | 'sng'
    felt: 'emerald',
    fourColor: true,
    speed: 1,
    sound: true,
    volume: 0.75,
    heroChips: 1000
  };

  let CareerStats = {
    gamesPlayed: 0, wins: 0, losses: 0, biggestPot: 0,
    bestHandName: 'Chưa có', streak: 0, bestStreak: 0, xp: 0, level: 1
  };
  let UnlockedAchievements = {};
  let HandHistory = [];

  let players = [
    { id: 0, name: 'Bạn (VIP)', style: 'human', chips: 1000, hand: [], isHuman: true, folded: false, busted: false, currentBet: 0, totalContributed: 0, hasActed: false },
    { id: 1, name: 'Leo (Aggressive)', style: 'aggressive', chips: 1000, hand: [], isHuman: false, folded: false, busted: false, currentBet: 0, totalContributed: 0, hasActed: false },
    { id: 2, name: 'Alex (Shark)', style: 'smart', chips: 1000, hand: [], isHuman: false, folded: false, busted: false, currentBet: 0, totalContributed: 0, hasActed: false },
    { id: 3, name: 'Taylor (Tight)', style: 'tight', chips: 1000, hand: [], isHuman: false, folded: false, busted: false, currentBet: 0, totalContributed: 0, hasActed: false }
  ];

  let deck = [];
  let communityCards = [];
  let pot = 0;
  let smallBlind = 10;
  let bigBlind = 20;
  let currentHighestBet = 0;
  let minRaiseDelta = 20;
  let dealerIdx = 0;
  let activeTurnIdx = 0;
  let gameStage = 'PREFLOP'; // PREFLOP, FLOP, TURN, RIVER, SHOWDOWN, END
  let isLoopRunning = false;
  let turnTimerInterval = null;
  let handToken = 0;
  let handNumber = 0;
  let sngHandCount = 0;
  let heroStartChips = 1000;
  let allInRunoutRevealed = false;
  let broadcastEquities = null;

  function $(id) { return document.getElementById(id); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms / (prefs.speed || 1)); }); }

  /* ========== STORAGE ========== */
  function loadAllPersistence() {
    try {
      const sRaw = localStorage.getItem(STATS_KEY);
      if (sRaw) CareerStats = Object.assign(CareerStats, JSON.parse(sRaw));
    } catch (e) {}
    try {
      const aRaw = localStorage.getItem(ACH_KEY);
      if (aRaw) UnlockedAchievements = JSON.parse(aRaw) || {};
    } catch (e) {}
    try {
      const pRaw = localStorage.getItem(SETTINGS_KEY);
      if (pRaw) prefs = Object.assign(prefs, JSON.parse(pRaw));
    } catch (e) {}
    try {
      const hRaw = localStorage.getItem(HISTORY_KEY);
      if (hRaw) {
        const parsed = JSON.parse(hRaw);
        if (Array.isArray(parsed)) HandHistory = parsed;
      }
    } catch (e) {}

    if (prefs.mode === 'cash') {
      players[0].chips = typeof prefs.heroChips === 'number' && prefs.heroChips > 0 ? prefs.heroChips : 1000;
    }
  }

  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(CareerStats)); } catch (e) {}
  }
  function saveAch() {
    try { localStorage.setItem(ACH_KEY, JSON.stringify(UnlockedAchievements)); } catch (e) {}
  }
  function savePrefs() {
    if (prefs.mode === 'cash') prefs.heroChips = players[0].chips;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }
  function saveHistory() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(HandHistory.slice(0, 20))); } catch (e) {}
  }

  function updateAchBadge() {
    const dot = $('ach-badge');
    if (dot) dot.hidden = Object.keys(UnlockedAchievements).length >= ACHIEVEMENTS_MAP.length;
  }

  function checkAchievements() {
    let unlockedNow = false;
    ACHIEVEMENTS_MAP.forEach(function (a) {
      if (!UnlockedAchievements[a.id] && a.check(CareerStats)) {
        UnlockedAchievements[a.id] = true;
        unlockedNow = true;
        UI.showToast('🏆 MỞ KHÓA: ' + a.name + '!');
        Audio.playWin();
      }
    });
    if (unlockedNow) saveAch();
    updateAchBadge();
  }

  function grantXP(pts) {
    CareerStats.xp += pts;
    const req = CareerStats.level * 80;
    if (CareerStats.xp >= req) {
      CareerStats.xp -= req;
      CareerStats.level++;
      UI.showToast('⭐ LÊN LEVEL ' + CareerStats.level + '!');
    }
    if ($('level-badge')) $('level-badge').textContent = '⭐ LV ' + CareerStats.level;
    saveStats();
    checkAchievements();
  }

  /* ========== SIDE POT CALCULATOR ========== */
  function computePotTiers() {
    const levels = Array.from(new Set(players.map(function (p) { return p.totalContributed; }).filter(function (v) { return v > 0; })))
      .sort(function (a, b) { return a - b; });
    const tiers = [];
    let prev = 0;

    levels.forEach(function (lvl) {
      let amt = 0;
      const eligible = [];
      players.forEach(function (p) {
        if (p.totalContributed >= lvl) {
          amt += (lvl - prev);
          if (!p.folded && !p.busted) eligible.push(p);
        } else if (p.totalContributed > prev) {
          amt += (p.totalContributed - prev);
        }
      });
      if (amt > 0) tiers.push({ amount: amt, eligible: eligible });
      prev = lvl;
    });
    return tiers;
  }

  /* ========== RENDER & EQUITY HUD ========== */
  function updateUI(winningIds) {
    const winArr = winningIds || [];
    const potEl = $('pot-amount');
    if (potEl) potEl.textContent = 'POT: ' + UI.fmt(pot);

    const tiers = computePotTiers();
    UI.renderSidePots(tiers);

    const modeBadge = $('blind-badge');
    if (modeBadge) {
      modeBadge.textContent = (prefs.mode === 'sng' ? '🏆 SNG ' : '💵 Cash ') + smallBlind + '/' + bigBlind;
    }

    players.forEach(function (p, i) {
      if ($('name-' + i)) $('name-' + i).textContent = p.name;
      if ($('chips-' + i)) $('chips-' + i).textContent = p.busted ? 'BỊ LOẠI' : UI.fmt(p.chips);

      const betTag = $('bet-' + i);
      if (betTag) {
        if (p.currentBet > 0) {
          betTag.textContent = 'Bet: ' + UI.fmt(p.currentBet);
          betTag.classList.add('show');
        } else {
          betTag.classList.remove('show');
        }
      }

      const puck = $('puck-' + i);
      if (puck) puck.hidden = dealerIdx !== i || p.busted;

      const seat = $('seat-' + i);
      if (seat) {
        const isTheirTurn = activeTurnIdx === i && gameStage !== 'SHOWDOWN' && gameStage !== 'END' && !p.folded && !p.busted && p.chips > 0;
        seat.classList.toggle('active-turn', isTheirTurn);
        seat.classList.toggle('folded', Boolean(p.folded || p.busted));
        seat.classList.toggle('busted', Boolean(p.busted));
      }

      // Reveal cards for Hero, OR during Showdown/End ONLY for NON-FOLDED players, OR during All-in Runout!
      const revealCard = p.isHuman || (!p.folded && !p.busted && (gameStage === 'SHOWDOWN' || gameStage === 'END' || allInRunoutRevealed));
      const row = $('cards-' + i);
      UI.syncCardRow(row, p.hand, function () { return revealCard; }, winArr);
    });

    // Board slots
    for (let b = 0; b < 5; b++) {
      const slot = $('board-' + b);
      const cardList = communityCards[b] ? [communityCards[b]] : [];
      UI.syncCardRow(slot, cardList, function () { return true; }, winArr);
    }

    UI.renderBroadcastEquities(broadcastEquities);

    // Live Analytics HUD (Real Monte Carlo Equity + Accurate Outs Radar)
    const human = players[0];
    const hsText = $('hud-hand-strength');
    const eqText = $('hud-equity-text');
    const eqBar = $('hud-equity-bar');

    if (human.busted) {
      hsText.textContent = 'Bạn đã bị loại khỏi giải';
      eqText.textContent = '0%';
      eqBar.style.width = '0%';
    } else if (human.folded) {
      hsText.textContent = 'Bạn đã Fold ván này';
      eqText.textContent = '0%';
      eqBar.style.width = '0%';
    } else if (human.hand.length === 2) {
      const all = human.hand.concat(communityCards);
      if (all.length >= 5) {
        hsText.textContent = Eval.evaluate7Cards(all).name;
      } else {
        const isPair = human.hand[0].rank === human.hand[1].rank;
        hsText.textContent = isPair ? 'Đôi ' + human.hand[0].name : 'Bài tẩy ' + human.hand[0].name + '-' + human.hand[1].name;
      }

      const activeOpps = players.filter(function (p) { return !p.isHuman && !p.folded && !p.busted; }).length;
      const mcEq = activeOpps === 0 ? 100 : Equity.calculateMonteCarloEquity(human.hand, communityCards, activeOpps, 300);
      const draws = Equity.analyzeDraws(human.hand, communityCards);
      eqText.textContent = 'Win: ' + mcEq + '%' + (draws.tip ? ' · ' + draws.tip : '');
      eqBar.style.width = mcEq + '%';
    }

    // Action controls
    const isHumanTurn = activeTurnIdx === 0 && !isLoopRunning && gameStage !== 'SHOWDOWN' && gameStage !== 'END' && !human.folded && !human.busted && human.chips > 0;
    const isEnd = gameStage === 'SHOWDOWN' || gameStage === 'END';
    const callCost = Math.max(0, currentHighestBet - human.currentBet);

    $('btn-fold').disabled = !isHumanTurn;
    $('btn-check').disabled = !isHumanTurn || callCost > 0;
    $('btn-call').disabled = !isHumanTurn || callCost <= 0;
    $('btn-raise').disabled = !isHumanTurn || human.chips <= callCost;
    $('btn-next').hidden = !isEnd;

    $('btn-call').textContent = callCost > 0 ? 'Call ' + UI.fmt(Math.min(callCost, human.chips)) : 'Call';

    // Slider & Exact All-in support
    const slider = $('bet-slider');
    const maxRaiseTo = human.chips + human.currentBet;
    const minRaiseTo = Math.min(maxRaiseTo, currentHighestBet + minRaiseDelta);

    slider.min = String(minRaiseTo);
    slider.max = String(Math.max(minRaiseTo, maxRaiseTo));
    let curVal = parseInt(slider.value, 10);
    if (Number.isNaN(curVal) || curVal < minRaiseTo) curVal = minRaiseTo;
    if (curVal > maxRaiseTo) curVal = maxRaiseTo;
    slider.value = String(curVal);
    $('bet-slider-val').textContent = UI.fmt(curVal);
    $('btn-raise').textContent = (curVal >= maxRaiseTo && maxRaiseTo > 0) ? 'ALL-IN 🔥' : 'Tố (R)';
  }

  /* ========== RADIAL TIMER (ONLY ON ACTIVE TURN SEAT) ========== */
  function stopRadialTimer() {
    if (turnTimerInterval) {
      clearInterval(turnTimerInterval);
      turnTimerInterval = null;
    }
    for (let i = 0; i < 4; i++) {
      const svg = $('timer-svg-' + i);
      const st = $('timer-stroke-' + i);
      if (svg) svg.classList.remove('visible');
      if (st) {
        st.style.strokeDashoffset = '0';
        st.style.stroke = '#10b981';
      }
    }
  }

  function startRadialTimer(seatIdx, token) {
    stopRadialTimer();
    const svg = $('timer-svg-' + seatIdx);
    const stroke = $('timer-stroke-' + seatIdx);
    if (!svg || !stroke) return;
    svg.classList.add('visible');

    const totalSec = 18 / (prefs.speed || 1);
    let rem = totalSec;
    const maxDash = 126;

    turnTimerInterval = setInterval(function () {
      if (token !== handToken) { stopRadialTimer(); return; }
      rem -= 0.1;
      const frac = Math.max(0, rem / totalSec);
      stroke.style.strokeDashoffset = String((1 - frac) * maxDash);
      if (frac <= 0.25) stroke.style.stroke = '#ef4444';
      else if (frac <= 0.55) stroke.style.stroke = '#f59e0b';
      else stroke.style.stroke = '#10b981';

      if (rem <= 0) {
        stopRadialTimer();
        if (seatIdx === 0 && activeTurnIdx === 0 && !isLoopRunning) {
          const cost = currentHighestBet - players[0].currentBet;
          handleUserAction(cost <= 0 ? 'check' : 'fold');
        }
      }
    }, 100);
  }

  /* ========== BETTING ACTIONS ========== */
  function postBet(pIdx, amount) {
    const p = players[pIdx];
    const actual = Math.max(0, Math.min(amount, p.chips));
    p.chips -= actual;
    p.currentBet += actual;
    p.totalContributed += actual;
    pot += actual;
    Audio.playChip();
    return actual;
  }

  function applyBetAction(player, targetValue, type) {
    if (type === 'RAISE') {
      const maxTotal = player.chips + player.currentBet;
      const clampedTarget = Math.min(maxTotal, Math.max(player.currentBet + 1, targetValue));
      const addAmt = clampedTarget - player.currentBet;
      postBet(player.id, addAmt);

      const raiseDelta = player.currentBet - currentHighestBet;
      if (player.currentBet > currentHighestBet) {
        currentHighestBet = player.currentBet;
        // Legal min-raise re-opens betting only if raiseDelta >= minRaiseDelta (or no one has acted yet)
        if (raiseDelta >= minRaiseDelta) {
          minRaiseDelta = raiseDelta;
          players.forEach(function (p) {
            if (p.id !== player.id && !p.folded && !p.busted && p.chips > 0) p.hasActed = false;
          });
        }
      }
      const isAllIn = player.chips === 0;
      UI.showSpeech(player.id, isAllIn ? 'ALL-IN ' + UI.fmt(player.currentBet) : 'Tố ' + UI.fmt(currentHighestBet));
      UI.appendLog(player.name + (isAllIn ? ' ALL-IN ' : ' Tố lên ') + UI.fmt(player.currentBet) + '!', 'gold');
    } else {
      const callAmt = Math.min(Math.max(0, targetValue), player.chips);
      postBet(player.id, callAmt);
      const isAllIn = player.chips === 0;
      UI.showSpeech(player.id, isAllIn ? 'All-in Call' : 'Call ' + UI.fmt(callAmt));
      UI.appendLog(player.name + ' Call ' + UI.fmt(callAmt) + '.');
    }
    player.hasActed = true;
  }

  /* ========== STREETS, SIDE POTS & SHOWDOWN ========== */
  async function advanceStreet(token) {
    if (token !== handToken) return false;
    players.forEach(function (p) {
      p.currentBet = 0;
      p.hasActed = false;
    });
    currentHighestBet = 0;
    minRaiseDelta = bigBlind;

    // Broadcast All-In Runout Equities if <= 1 player still has chips to act
    const active = players.filter(function (p) { return !p.folded && !p.busted; });
    const canActCount = active.filter(function (p) { return p.chips > 0; }).length;
    if (canActCount <= 1 && active.length >= 2 && gameStage !== 'RIVER') {
      allInRunoutRevealed = true;
      broadcastEquities = Equity.calculateShowdownRunoutEquities(active, communityCards);
    }

    if (gameStage === 'PREFLOP') {
      gameStage = 'FLOP';
      communityCards.push(deck.pop(), deck.pop(), deck.pop());
      UI.appendLog('--- VÒNG FLOP ---', 'gold');
      Audio.playCard();
    } else if (gameStage === 'FLOP') {
      gameStage = 'TURN';
      communityCards.push(deck.pop());
      UI.appendLog('--- VÒNG TURN ---', 'gold');
      Audio.playCard();
    } else if (gameStage === 'TURN') {
      gameStage = 'RIVER';
      communityCards.push(deck.pop());
      UI.appendLog('--- VÒNG RIVER ---', 'gold');
      Audio.playCard();
    } else if (gameStage === 'RIVER') {
      gameStage = 'SHOWDOWN';
      broadcastEquities = null;
      await handleShowdown(token);
      return false;
    }

    if (allInRunoutRevealed) {
      broadcastEquities = Equity.calculateShowdownRunoutEquities(active, communityCards);
    }

    let next = (dealerIdx + 1) % 4;
    for (let i = 0; i < 4; i++) {
      if (!players[next].folded && !players[next].busted && players[next].chips > 0) break;
      next = (next + 1) % 4;
    }
    activeTurnIdx = next;
    return true;
  }

  function recordHandHistory(profit, summary) {
    const hero = players[0];
    const hc = hero.hand.map(function (c) { return c.name + c.suit; }).join(' ');
    const bd = communityCards.map(function (c) { return c.name + c.suit; }).join(' ');
    HandHistory.unshift({
      handNo: handNumber,
      modeLabel: prefs.mode === 'sng' ? 'Sit & Go' : 'Cash',
      heroCards: hc,
      board: bd,
      profit: profit,
      summary: summary
    });
    if (HandHistory.length > 20) HandHistory.length = 20;
    saveHistory();
  }

  async function handleShowdown(token) {
    if (token !== handToken) return;
    stopRadialTimer();
    UI.appendLog('--- 🎴 SO BÀI (SHOWDOWN) 🎴 ---', 'gold');

    const activePlayers = players.filter(function (p) { return !p.folded && !p.busted; });
    const evalMap = {};
    const results = activePlayers.map(function (p) {
      const res = Eval.evaluate7Cards(p.hand.concat(communityCards));
      evalMap[p.id] = res;
      return { player: p, score: res.score, name: res.name, category: res.category, winningCardIds: res.winningCardIds };
    });

    results.sort(function (a, b) { return b.score - a.score; });
    results.forEach(function (r) { UI.appendLog(r.player.name + ': [' + r.name + ']'); });

    const totalPotAwarded = pot;
    const tiers = computePotTiers();
    const overallWinners = new Set();

    tiers.forEach(function (tier) {
      const contenders = results.filter(function (r) {
        return tier.eligible.some(function (ep) { return ep.id === r.player.id; });
      });
      const pool = contenders.length ? contenders : results;
      if (!pool.length) return;
      const topScore = Math.max.apply(null, pool.map(function (c) { return c.score; }));
      const tierWinners = pool.filter(function (c) { return c.score === topScore; });
      const share = Math.floor(tier.amount / tierWinners.length);
      const rem = tier.amount - share * tierWinners.length;
      tierWinners.forEach(function (w, idx) {
        w.player.chips += share + (idx === 0 ? rem : 0);
        overallWinners.add(w.player.id);
      });
    });

    pot = 0;

    // Highlight winning seat(s) and Hero's best hand if Hero won a pot
    overallWinners.forEach(function (pid) {
      const seat = $('seat-' + pid);
      if (seat) seat.classList.add('winner');
      UI.showSpeech(pid, 'THẮNG! 🎉');
    });

    const hero = players[0];
    const heroProfit = hero.chips - heroStartChips;
    const heroEval = evalMap[0];

    if (heroProfit > 0 || (heroProfit === 0 && overallWinners.has(0))) {
      UI.appendLog('🏆 Bạn thắng ròng +' + UI.fmt(heroProfit) + '!', 'win');
      Audio.playWin();
      UI.showToast('🎉 THẮNG +' + UI.fmt(heroProfit) + '!');
      CareerStats.wins++;
      CareerStats.streak++;
      if (CareerStats.streak > CareerStats.bestStreak) CareerStats.bestStreak = CareerStats.streak;
      if (totalPotAwarded > (CareerStats.biggestPot || 0)) CareerStats.biggestPot = totalPotAwarded;
      if (heroEval && (!CareerStats.bestHandName || CareerStats.bestHandName === 'Chưa có' || heroEval.category >= 5)) {
        CareerStats.bestHandName = heroEval.name;
      }
      grantXP(35);
    } else if (!hero.folded && heroProfit < 0) {
      CareerStats.losses++;
      CareerStats.streak = 0;
      UI.appendLog('🏆 ' + results[0].player.name + ' thắng pot (' + results[0].name + ').', 'win');
      grantXP(10);
    } else {
      CareerStats.losses++;
      CareerStats.streak = 0;
      grantXP(8);
    }

    CareerStats.gamesPlayed++;
    saveStats();
    savePrefs();
    recordHandHistory(heroProfit, results[0] ? results[0].player.name + ' (' + results[0].name + ')' : 'Showdown');

    // Check Sit & Go eliminations
    checkSngStatus();

    gameStage = 'END';
    updateUI(results[0] ? results[0].winningCardIds : []);
  }

  async function handleWinByFold(winner, token) {
    if (token !== handToken) return;
    stopRadialTimer();
    const wonPot = pot;
    winner.chips += pot;
    pot = 0;
    UI.appendLog('🏆 ' + winner.name + ' thắng ' + UI.fmt(wonPot) + ' vì đối thủ đều đã Fold!', 'win');
    const seat = $('seat-' + winner.id);
    if (seat) seat.classList.add('winner');
    UI.showSpeech(winner.id, 'THẮNG! 🎉');

    const heroProfit = players[0].chips - heroStartChips;
    if (winner.id === 0) {
      Audio.playWin();
      UI.showToast('🎉 ĐỐI THỦ FOLD — BẠN THẮNG +' + UI.fmt(heroProfit) + '!');
      CareerStats.wins++;
      CareerStats.streak++;
      if (CareerStats.streak > CareerStats.bestStreak) CareerStats.bestStreak = CareerStats.streak;
      if (wonPot > (CareerStats.biggestPot || 0)) CareerStats.biggestPot = wonPot;
      grantXP(25);
    } else {
      CareerStats.losses++;
      CareerStats.streak = 0;
      grantXP(8);
    }

    CareerStats.gamesPlayed++;
    saveStats();
    savePrefs();
    recordHandHistory(heroProfit, winner.name + ' thắng (Fold)');
    checkSngStatus();

    gameStage = 'END';
    updateUI();
  }

  function checkSngStatus() {
    if (prefs.mode !== 'sng') return;
    players.forEach(function (p) {
      if (p.chips <= 0 && !p.busted) {
        p.busted = true;
        UI.appendLog('💀 ' + p.name + ' bị loại khỏi Sit & Go!', 'gold');
      }
    });
    const alive = players.filter(function (p) { return !p.busted; });
    if (alive.length === 1) {
      const champ = alive[0];
      UI.appendLog('🏆 VÔ ĐỊCH SIT & GO: ' + champ.name + '!', 'win');
      UI.showToast(champ.isHuman ? '🏆 CHÚC MỪNG BẠN VÔ ĐỊCH SIT & GO!' : '🏆 ' + champ.name + ' vô địch Sit & Go!');
    } else if (players[0].busted) {
      UI.showToast('💀 Bạn đã bị loại ở vị trí #' + (alive.length + 1) + '!');
    }
  }

  /* ========== TURN LOOP (PRE-ACTION DEADLOCK FIXED) ========== */
  async function processTurnEngine(token) {
    if (isLoopRunning || token !== handToken) return;
    isLoopRunning = true;
    let triggerPreAction = null;

    try {
      while (token === handToken) {
        updateUI();
        if (gameStage === 'SHOWDOWN' || gameStage === 'END') break;

        const unfolded = players.filter(function (p) { return !p.folded && !p.busted; });
        if (unfolded.length === 1) {
          await handleWinByFold(unfolded[0], token);
          break;
        }

        const canAct = players.filter(function (p) { return !p.folded && !p.busted && p.chips > 0; });
        const allMatched = canAct.every(function (p) { return p.currentBet === currentHighestBet; });
        const allActed = canAct.every(function (p) { return p.hasActed; });

        if ((canAct.length <= 1 && allMatched) || (allMatched && allActed)) {
          await sleep(allInRunoutRevealed ? 950 : 480);
          if (token !== handToken) break;
          const cont = await advanceStreet(token);
          if (!cont) break;
          continue;
        }

        let targetIdx = -1;
        for (let s = 0; s < 4; s++) {
          const cand = (activeTurnIdx + s) % 4;
          const p = players[cand];
          if (!p.folded && !p.busted && p.chips > 0 && (!p.hasActed || p.currentBet < currentHighestBet)) {
            targetIdx = cand;
            break;
          }
        }

        if (targetIdx === -1) {
          await sleep(400);
          if (token !== handToken) break;
          const cont2 = await advanceStreet(token);
          if (!cont2) break;
          continue;
        }

        activeTurnIdx = targetIdx;
        updateUI();

        const curP = players[activeTurnIdx];
        if (curP.isHuman) {
          const pre = consumePreAction();
          if (pre) {
            triggerPreAction = pre;
          } else {
            startRadialTimer(0, token);
          }
          break;
        } else {
          stopRadialTimer();
          startRadialTimer(curP.id, token);
          await sleep(650 + Math.random() * 450);
          if (token !== handToken) break;

          const isLatePos = (curP.id === dealerIdx || curP.id === (dealerIdx + 3) % 4);
          const dec = BotAI.decideBotAction(curP, {
            currentHighestBet: currentHighestBet,
            pot: pot,
            bigBlind: bigBlind,
            minRaiseDelta: minRaiseDelta,
            communityCards: communityCards,
            gameStage: gameStage,
            isLatePos: isLatePos
          });

          if (dec.type === 'FOLD') {
            curP.folded = true;
            curP.hasActed = true;
            UI.showSpeech(curP.id, 'Fold 🏳️');
            Audio.playFold();
            UI.appendLog(curP.name + ' Fold.');
          } else if (dec.type === 'CHECK') {
            curP.hasActed = true;
            UI.showSpeech(curP.id, 'Check');
            Audio.playKnock();
            UI.appendLog(curP.name + ' Check.');
          } else if (dec.type === 'RAISE') {
            applyBetAction(curP, dec.targetBet, 'RAISE');
          } else {
            applyBetAction(curP, dec.targetBet, 'CALL');
          }

          stopRadialTimer();
          activeTurnIdx = (activeTurnIdx + 1) % 4;
        }
      }
    } finally {
      isLoopRunning = false;
      updateUI();
    }

    // Execute queued pre-action AFTER isLoopRunning = false (NO DEADLOCK!)
    if (triggerPreAction && token === handToken && activeTurnIdx === 0) {
      handleUserAction(triggerPreAction);
    }
  }

  function consumePreAction() {
    const chkFold = $('pre-check-fold');
    const autoChk = $('pre-auto-check');
    const callAny = $('pre-call-any');
    const diff = currentHighestBet - players[0].currentBet;

    if (chkFold && chkFold.checked) {
      chkFold.checked = false;
      return diff === 0 ? 'check' : 'fold';
    }
    if (autoChk && autoChk.checked && diff === 0) {
      autoChk.checked = false;
      return 'check';
    }
    if (callAny && callAny.checked && diff > 0) {
      callAny.checked = false;
      return 'call';
    }
    return null;
  }

  function handleUserAction(action) {
    if (activeTurnIdx !== 0 || isLoopRunning || gameStage === 'SHOWDOWN' || gameStage === 'END') return;
    stopRadialTimer();

    const human = players[0];
    const diff = currentHighestBet - human.currentBet;

    if (action === 'fold') {
      human.folded = true;
      human.hasActed = true;
      UI.showSpeech(0, 'Fold 🏳️');
      Audio.playFold();
      UI.appendLog('Bạn Fold.');
    } else if (action === 'check') {
      if (diff > 0) return;
      human.hasActed = true;
      UI.showSpeech(0, 'Check');
      Audio.playKnock();
      UI.appendLog('Bạn Check.');
    } else if (action === 'call') {
      if (diff <= 0) return;
      applyBetAction(human, diff, 'CALL');
    } else if (action === 'raise') {
      if ($('btn-raise').disabled) return;
      const target = parseInt($('bet-slider').value, 10);
      applyBetAction(human, target, 'RAISE');
    }

    activeTurnIdx = (activeTurnIdx + 1) % 4;
    updateUI();
    processTurnEngine(handToken);
  }

  /* ========== NEW HAND / TOURNAMENT ========== */
  function findNextAlive(fromIdx) {
    for (let step = 1; step <= 4; step++) {
      const idx = (fromIdx + step) % 4;
      if (!players[idx].busted) return idx;
    }
    return 0;
  }

  function startNewHand(forceNewTournament) {
    handToken++;
    stopRadialTimer();
    isLoopRunning = false;
    document.querySelectorAll('.seat').forEach(function (s) { s.classList.remove('winner', 'active-turn'); });

    if (prefs.mode === 'sng') {
      const aliveCount = players.filter(function (p) { return !p.busted; }).length;
      if (forceNewTournament || aliveCount <= 1 || players[0].busted) {
        sngHandCount = 0;
        players.forEach(function (p) {
          p.chips = 1500;
          p.busted = false;
        });
        UI.appendLog('🏆 BẮT ĐẦU GIẢI SIT & GO MỚI (1,500 chip/người)!', 'gold');
      }
      sngHandCount++;
      const lvlIdx = Math.min(SNG_LEVELS.length - 1, Math.floor((sngHandCount - 1) / 6));
      smallBlind = SNG_LEVELS[lvlIdx].sb;
      bigBlind = SNG_LEVELS[lvlIdx].bb;
      if (sngHandCount > 1 && (sngHandCount - 1) % 6 === 0) {
        UI.showToast('📈 TĂNG BLINDS: ' + smallBlind + '/' + bigBlind + '!');
      }
    } else {
      smallBlind = 10;
      bigBlind = 20;
      if (players[0].chips <= 0) {
        players[0].chips = 1000;
        UI.appendLog('💰 Tài trợ hồi sinh 1,000 chip cho bạn!', 'gold');
        UI.showToast('💰 Hồi sinh +1,000 🪙');
      }
      players.forEach(function (p) {
        p.busted = false;
        if (!p.isHuman && p.chips <= 0) p.chips = 1000;
      });
    }

    handNumber++;
    pot = 0;
    communityCards = [];
    gameStage = 'PREFLOP';
    currentHighestBet = 0;
    minRaiseDelta = bigBlind;
    allInRunoutRevealed = false;
    broadcastEquities = null;

    players.forEach(function (p) {
      p.hand = [];
      p.folded = p.busted;
      p.currentBet = 0;
      p.totalContributed = 0;
      p.hasActed = false;
    });

    heroStartChips = players[0].chips;
    dealerIdx = findNextAlive(dealerIdx);
    deck = Eval.buildDeck();

    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) {
        if (!players[i].busted) players[i].hand.push(deck.pop());
      }
    }

    const aliveList = players.filter(function (p) { return !p.busted; });
    const sb = aliveList.length === 2 ? dealerIdx : findNextAlive(dealerIdx); // Heads-Up: Button = SB!
    const bb = findNextAlive(sb);
    postBet(sb, smallBlind);
    postBet(bb, bigBlind);
    currentHighestBet = Math.max(players[sb].currentBet, players[bb].currentBet);
    activeTurnIdx = findNextAlive(bb);

    UI.appendLog('--- VÁN #' + handNumber + ' (' + smallBlind + '/' + bigBlind + ') ---', 'gold');
    savePrefs();
    updateUI();
    processTurnEngine(handToken);
  }

  /* ========== DIALOGS & SETTINGS ========== */
  function setupDialog(dlg) {
    if (!dlg || dlg._setup) return;
    dlg._setup = true;
    dlg.addEventListener('close', function () {
      setTimeout(function () { if (!dlg.open) dlg.returnValue = ''; }, 0);
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let out = false;
      const isOut = function (e) {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', function (e) { out = isOut(e); });
      dlg.addEventListener('pointerup', function (e) { if (out && isOut(e)) dlg.close(); });
    }
  }

  function openDialog(id) {
    const dlg = $(id);
    if (!dlg) return;
    setupDialog(dlg);
    if (!dlg.open) dlg.showModal();
  }

  function confirmAction(msg, onYes) {
    const dlg = $('modal-confirm');
    const txt = $('confirm-msg');
    if (!dlg || !txt) return;
    setupDialog(dlg);
    txt.textContent = msg;
    const onClose = function () {
      const val = dlg.returnValue;
      dlg.returnValue = '';
      dlg.removeEventListener('close', onClose);
      if (val === 'confirm' && onYes) onYes();
    };
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  }

  function applyPrefsToUI() {
    Audio.setEnabled(prefs.sound !== false);
    Audio.setVolume(prefs.volume ?? 0.75);
    if ($('setting-sound')) $('setting-sound').checked = Audio.isEnabled();
    if ($('btn-sound')) $('btn-sound').classList.toggle('muted', !Audio.isEnabled());
    if ($('setting-4color')) $('setting-4color').checked = prefs.fourColor !== false;
    document.body.classList.toggle('classic-deck', prefs.fourColor === false);
    if ($('setting-speed')) $('setting-speed').value = String(prefs.speed || 1);
    if ($('setting-mode')) $('setting-mode').value = prefs.mode || 'cash';
    if ($('level-badge')) $('level-badge').textContent = '⭐ LV ' + CareerStats.level;

    const table = $('table-felt');
    if (table) {
      table.dataset.felt = prefs.felt || 'emerald';
    }
    document.querySelectorAll('.swatch-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.felt === prefs.felt);
    });
  }

  function bindEvents() {
    const hubLink = $('hubBackLink');
    if (hubLink) {
      const isLocal = location.protocol === 'file:' || /\/github\//i.test(location.pathname) || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
      hubLink.href = isLocal ? '../in4/index.html' : 'https://baobao247.github.io/in4/';
    }

    document.querySelectorAll('dialog').forEach(setupDialog);

    $('btn-fold').addEventListener('click', function () { handleUserAction('fold'); });
    $('btn-check').addEventListener('click', function () { handleUserAction('check'); });
    $('btn-call').addEventListener('click', function () { handleUserAction('call'); });
    $('btn-raise').addEventListener('click', function () { handleUserAction('raise'); });
    $('btn-next').addEventListener('click', function () { startNewHand(false); });

    const slider = $('bet-slider');
    slider.addEventListener('input', function () {
      const val = parseInt(slider.value, 10) || 0;
      $('bet-slider-val').textContent = UI.fmt(val);
      const max = players[0].chips + players[0].currentBet;
      $('btn-raise').textContent = (val >= max && max > 0) ? 'ALL-IN 🔥' : 'Tố (R)';
    });

    document.querySelectorAll('.preset-tag').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const human = players[0];
        const diff = currentHighestBet - human.currentBet;
        const curPot = pot + diff;
        let target = currentHighestBet + minRaiseDelta;
        const pType = btn.dataset.preset;

        if (pType === 'min') target = currentHighestBet + minRaiseDelta;
        else if (pType === '2.5bb') target = Math.round(bigBlind * 2.5);
        else if (pType === 'half') target = currentHighestBet + Math.floor(curPot * 0.5);
        else if (pType === 'pot') target = currentHighestBet + curPot;
        else if (pType === 'allin') target = human.chips + human.currentBet;

        const maxR = human.chips + human.currentBet;
        const minR = Math.min(maxR, currentHighestBet + minRaiseDelta);
        slider.value = String(Math.max(minR, Math.min(maxR, target)));
        slider.dispatchEvent(new Event('input'));
      });
    });

    document.querySelectorAll('.swatch-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        prefs.felt = btn.dataset.felt;
        savePrefs();
        applyPrefsToUI();
      });
    });

    $('setting-4color').addEventListener('change', function (e) {
      prefs.fourColor = e.target.checked;
      savePrefs();
      applyPrefsToUI();
    });
    $('setting-speed').addEventListener('change', function (e) {
      prefs.speed = parseFloat(e.target.value) || 1;
      savePrefs();
    });
    $('setting-mode').addEventListener('change', function (e) {
      prefs.mode = e.target.value;
      savePrefs();
      $('modal-settings').close();
      startNewHand(true);
    });
    $('setting-sound').addEventListener('change', function (e) {
      prefs.sound = e.target.checked;
      savePrefs();
      applyPrefsToUI();
    });
    $('btn-sound').addEventListener('click', function () {
      prefs.sound = !Audio.isEnabled();
      savePrefs();
      applyPrefsToUI();
      UI.showToast(prefs.sound ? '🔊 Đã bật âm thanh' : '🔇 Đã tắt âm thanh');
    });

    $('btn-settings').addEventListener('click', function () { openDialog('modal-settings'); });
    $('btn-ranks').addEventListener('click', function () { openDialog('modal-ranks'); });
    $('btn-history').addEventListener('click', function () {
      UI.renderHandHistoryDialog(HandHistory);
      openDialog('modal-history');
    });
    $('btn-stats').addEventListener('click', function () {
      UI.renderStatsDialog(CareerStats, prefs.mode === 'sng' ? 'Sit & Go' : 'Cash Game');
      openDialog('modal-stats');
    });
    $('btn-ach').addEventListener('click', function () {
      UI.renderAchievementsDialog(ACHIEVEMENTS_MAP, UnlockedAchievements);
      openDialog('modal-ach');
    });

    $('btn-reset-game').addEventListener('click', function () {
      $('modal-settings').close();
      confirmAction('Khởi động lại toàn bộ số vốn (1,000 🪙) và thống kê?', function () {
        players[0].chips = 1000;
        prefs.heroChips = 1000;
        CareerStats = { gamesPlayed: 0, wins: 0, losses: 0, biggestPot: 0, bestHandName: 'Chưa có', streak: 0, bestStreak: 0, xp: 0, level: 1 };
        UnlockedAchievements = {};
        HandHistory = [];
        saveStats();
        saveAch();
        savePrefs();
        saveHistory();
        applyPrefsToUI();
        updateAchBadge();
        startNewHand(true);
      });
    });

    document.addEventListener('keydown', function (e) {
      if (document.querySelector('dialog[open]')) return;
      if (e.target && e.target.matches('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'f') handleUserAction('fold');
      else if (k === 'c') {
        const diff = currentHighestBet - players[0].currentBet;
        handleUserAction(diff <= 0 ? 'check' : 'call');
      } else if (k === 'r') handleUserAction('raise');
      else if (e.key === ' ' && (gameStage === 'SHOWDOWN' || gameStage === 'END')) {
        e.preventDefault();
        startNewHand(false);
      } else if (e.key === '?') {
        e.preventDefault();
        openDialog('modal-ranks');
      }
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const ok = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (ok) navigator.serviceWorker.register('./sw.js').catch(function () {});
  }

  function init() {
    loadAllPersistence();
    applyPrefsToUI();
    updateAchBadge();
    bindEvents();
    startNewHand(false);
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
