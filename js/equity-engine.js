/* ========== RIX HOLD'EM PRO — MONTE CARLO WIN EQUITY & OUTS RADAR ENGINE ========== */
(function (root) {
  'use strict';

  const Eval = root.PokerHE.Evaluator;

  function buildRemainingDeck(usedCards) {
    const used = new Set(usedCards.map(function (c) { return c.suit + '_' + c.rank; }));
    const rem = [];
    for (let s = 0; s < Eval.SUITS.length; s++) {
      for (let r = 0; r < Eval.RANKS.length; r++) {
        const rk = Eval.RANKS[r];
        const su = Eval.SUITS[s];
        if (!used.has(su + '_' + rk)) {
          rem.push({ id: -1, suit: su, rank: rk, name: Eval.RANK_LABELS[rk] });
        }
      }
    }
    return rem;
  }

  /** Fast partial Fisher-Yates draw of `need` cards from `pool` without cloning whole array */
  function sampleCards(pool, need) {
    const arr = pool.slice();
    const out = [];
    for (let i = 0; i < need; i++) {
      const idx = i + Math.floor(Math.random() * (arr.length - i));
      const tmp = arr[i];
      arr[i] = arr[idx];
      arr[idx] = tmp;
      out.push(arr[i]);
    }
    return out;
  }

  /**
   * Real Monte Carlo equity simulation for Hero vs N unknown unfolded opponents.
   */
  function calculateMonteCarloEquity(holeCards, boardCards, opponentCount, iterations) {
    if (!holeCards || holeCards.length < 2) return 0;
    const opps = Math.max(1, opponentCount || 1);
    const iters = iterations || 420;
    const missingBoard = Math.max(0, 5 - (boardCards ? boardCards.length : 0));
    const remDeck = buildRemainingDeck(holeCards.concat(boardCards || []));
    const cardsPerTrial = missingBoard + opps * 2;
    if (remDeck.length < cardsPerTrial) return 50;

    let winWeight = 0;
    for (let t = 0; t < iters; t++) {
      const drawn = sampleCards(remDeck, cardsPerTrial);
      const fullBoard = (boardCards || []).concat(drawn.slice(0, missingBoard));
      const heroScore = Eval.evaluate7Cards(holeCards.concat(fullBoard)).score;

      let bestOpp = -1;
      let ties = 1;
      let beaten = false;
      for (let o = 0; o < opps; o++) {
        const idx = missingBoard + o * 2;
        const oppScore = Eval.evaluate7Cards([drawn[idx], drawn[idx + 1]].concat(fullBoard)).score;
        if (oppScore > heroScore) {
          beaten = true;
          break;
        }
        if (oppScore === heroScore) ties++;
        if (oppScore > bestOpp) bestOpp = oppScore;
      }
      if (!beaten) {
        winWeight += 1 / ties;
      }
    }
    return Math.round((winWeight / iters) * 100);
  }

  /**
   * All-In Broadcast Runout Equity (cards known for all unfolded players!)
   */
  function calculateShowdownRunoutEquities(activePlayers, boardCards) {
    const out = {};
    if (!activePlayers || activePlayers.length < 2) {
      if (activePlayers && activePlayers[0]) out[activePlayers[0].id] = 100;
      return out;
    }

    const used = (boardCards || []).slice();
    activePlayers.forEach(function (p) {
      if (p.hand) p.hand.forEach(function (c) { used.push(c); });
    });

    const missingBoard = Math.max(0, 5 - (boardCards ? boardCards.length : 0));
    if (missingBoard === 0) {
      const scores = activePlayers.map(function (p) {
        return { id: p.id, score: Eval.evaluate7Cards(p.hand.concat(boardCards)).score };
      });
      const maxS = Math.max.apply(null, scores.map(function (s) { return s.score; }));
      const winners = scores.filter(function (s) { return s.score === maxS; });
      scores.forEach(function (s) {
        out[s.id] = s.score === maxS ? Math.round(100 / winners.length) : 0;
      });
      return out;
    }

    const rem = buildRemainingDeck(used);
    const iters = 350;
    const wins = {};
    activePlayers.forEach(function (p) { wins[p.id] = 0; });

    for (let t = 0; t < iters; t++) {
      const drawn = sampleCards(rem, missingBoard);
      const board = (boardCards || []).concat(drawn);
      let top = -1;
      let winIds = [];
      for (let i = 0; i < activePlayers.length; i++) {
        const p = activePlayers[i];
        const sc = Eval.evaluate7Cards(p.hand.concat(board)).score;
        if (sc > top) {
          top = sc;
          winIds = [p.id];
        } else if (sc === top) {
          winIds.push(p.id);
        }
      }
      const frac = 1 / winIds.length;
      winIds.forEach(function (id) { wins[id] += frac; });
    }

    activePlayers.forEach(function (p) {
      out[p.id] = Math.round((wins[p.id] / iters) * 100);
    });
    return out;
  }

  /**
   * Accurate Outs Radar:
   * - Disabled pre-flop (< 3 board cards) and on River (5 board cards = 0 draws left!)
   * - Excludes straight draws if hero already has a made straight or flush!
   * - Accurately distinguishes Flush (9), OESD (8), Gutshot/Wheel/Broadway (4), Combo (15).
   */
  function analyzeDraws(holeCards, boardCards) {
    if (!holeCards || holeCards.length < 2 || !boardCards || boardCards.length < 3 || boardCards.length >= 5) {
      return { totalOuts: 0, flushDraw: false, oesd: false, gutshot: false, tip: '' };
    }

    const allCards = holeCards.concat(boardCards);
    const curEval = Eval.evaluate7Cards(allCards);

    // Check flush draw (4 cards of same suit with at least 1 in hero's hand)
    let flushDraw = false;
    if (curEval.category < 6) {
      const suitCounts = {};
      allCards.forEach(function (c) { suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1; });
      Object.keys(suitCounts).forEach(function (s) {
        if (suitCounts[s] === 4 && holeCards.some(function (h) { return h.suit === s; })) {
          flushDraw = true;
        }
      });
    }

    // Check straight draws only if hero does not already hold a straight
    let oesd = false;
    let gutshot = false;
    if (curEval.category < 5) {
      const rankSet = new Set(allCards.map(function (c) { return c.rank; }));
      if (rankSet.has(14)) rankSet.add(1); // Ace low for Wheel A-2-3-4-5!
      const boardSet = new Set(boardCards.map(function (c) { return c.rank; }));
      if (boardSet.has(14)) boardSet.add(1);

      let missingForStraight = 0;
      const straightCompletionRanks = new Set();
      for (let start = 1; start <= 10; start++) {
        let have = 0;
        let missingRank = 0;
        let usesHero = false;
        for (let offset = 0; offset < 5; offset++) {
          const r = start + offset;
          if (rankSet.has(r)) {
            have++;
            const normR = r === 1 ? 14 : r;
            if (holeCards.some(function (h) { return h.rank === normR; })) usesHero = true;
          } else {
            missingRank = r === 1 ? 14 : r;
          }
        }
        if (have === 4 && usesHero) {
          straightCompletionRanks.add(missingRank);
          missingForStraight++;
        }
      }
      if (straightCompletionRanks.size >= 2) oesd = true;
      else if (straightCompletionRanks.size === 1) gutshot = true;
    }

    const straightOuts = oesd ? 8 : (gutshot ? 4 : 0);
    const flushOuts = flushDraw ? 9 : 0;
    // Combo draw (Flush + OESD = 15 outs approx; Flush + Gutshot = 12 outs)
    let totalOuts = flushOuts + straightOuts;
    if (flushDraw && oesd) totalOuts = 15;
    else if (flushDraw && gutshot) totalOuts = 12;

    let tip = '';
    if (flushDraw && oesd) tip = 'Combo Thùng + Sảnh (15 outs)';
    else if (flushDraw && gutshot) tip = 'Combo Thùng + Khe (12 outs)';
    else if (flushDraw) tip = 'Đợi Thùng (9 outs)';
    else if (oesd) tip = 'Đợi Sảnh 2 đầu (8 outs)';
    else if (gutshot) tip = 'Đợi Sảnh khe (4 outs)';

    return {
      totalOuts: totalOuts,
      flushDraw: flushDraw,
      oesd: oesd,
      gutshot: gutshot,
      tip: tip
    };
  }

  root.PokerHE = root.PokerHE || {};
  root.PokerHE.Equity = {
    calculateMonteCarloEquity: calculateMonteCarloEquity,
    calculateShowdownRunoutEquities: calculateShowdownRunoutEquities,
    analyzeDraws: analyzeDraws
  };
})(window);
