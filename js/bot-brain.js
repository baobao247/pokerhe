/* ========== RIX HOLD'EM PRO — GTO-INSPIRED BOT AI (POT ODDS, POSITION, SEMI-BLUFF) ========== */
(function (root) {
  'use strict';

  const Eval = root.PokerHE.Evaluator;
  const Equity = root.PokerHE.Equity;

  /**
   * Chen-inspired preflop hand score normalized to [0.08 .. 0.98]
   * Considers pocket pairs, suitedness, connectedness, high card & kickers!
   */
  function evaluatePreflopStrength(c1, c2, isLatePos) {
    const r1 = Math.max(c1.rank, c2.rank);
    const r2 = Math.min(c1.rank, c2.rank);
    const suited = c1.suit === c2.suit;
    const isPair = r1 === r2;
    const gap = r1 - r2;

    let pts = 0;
    if (isPair) {
      pts = Math.max(5, r1 * 1.15);
    } else {
      const highWeight = r1 === 14 ? 10 : r1 === 13 ? 8 : r1 === 12 ? 7 : r1 === 11 ? 6 : r1 * 0.5;
      const kickerBonus = r2 >= 10 ? 2.5 : r2 >= 7 ? 1.0 : -0.8;
      pts = highWeight + kickerBonus;
      if (suited) pts += 2.2;
      if (gap === 1) pts += 1.5;
      else if (gap === 2) pts += 0.6;
      else if (gap >= 5) pts -= 2.2;
    }

    if (isLatePos) pts += 1.0;
    // Normalize roughly from [2 .. 18] to [0.08 .. 0.96]
    return Math.max(0.08, Math.min(0.96, (pts - 1.5) / 16.5));
  }

  /**
   * Pure decision function (can also be unit-tested directly without timers/DOM!)
   * Returns { type: 'FOLD' | 'CHECK' | 'CALL' | 'RAISE', targetBet: number, isBluff: boolean }
   */
  function decideBotAction(bot, ctx) {
    const diff = Math.max(0, ctx.currentHighestBet - bot.currentBet);
    const pot = Math.max(1, ctx.pot);
    const bb = ctx.bigBlind || 20;
    const minRaiseDelta = ctx.minRaiseDelta || bb;
    const board = ctx.communityCards || [];
    const stage = ctx.gameStage || 'PREFLOP';
    const isLatePos = Boolean(ctx.isLatePos);

    let strength = 0.25;
    let drawOuts = 0;

    if (stage === 'PREFLOP' || board.length < 3) {
      strength = evaluatePreflopStrength(bot.hand[0], bot.hand[1], isLatePos);
    } else {
      const all = bot.hand.concat(board);
      const res = Eval.evaluate7Cards(all);
      const draws = Equity.analyzeDraws(bot.hand, board);
      drawOuts = draws.totalOuts;

      if (res.category >= 8) strength = 0.99;
      else if (res.category >= 6) strength = 0.93;
      else if (res.category === 5) strength = 0.86;
      else if (res.category === 4) strength = 0.78;
      else if (res.category === 3) strength = 0.68;
      else if (res.category === 2) {
        // Distinguish Top Pair vs Weak Bottom Pair
        const boardMax = Math.max.apply(null, board.map(function (c) { return c.rank; }));
        const hasTopPair = bot.hand.some(function (h) { return h.rank >= boardMax; });
        strength = hasTopPair ? 0.56 : 0.40;
      } else {
        strength = Math.max(0.12, Math.max(bot.hand[0].rank, bot.hand[1].rank) / 45);
      }

      // Add draw equity (~2% per out per remaining street)
      if (drawOuts > 0) {
        const streetsLeft = board.length === 3 ? 2 : 1;
        strength = Math.min(0.92, strength + (drawOuts * 0.019 * streetsLeft));
      }
    }

    // Personality tuning (controlled so Leo NEVER becomes un-foldable!)
    let tightness = 0;
    let bluffFreq = 0.08;
    if (bot.style === 'aggressive') {
      tightness = 0.04; // Slightly looser, NOT +0.40!
      bluffFreq = 0.22;
    } else if (bot.style === 'tight') {
      tightness = -0.07;
      bluffFreq = 0.03;
    } else {
      tightness = 0.0;
      bluffFreq = 0.11;
    }

    const effStrength = Math.max(0.05, Math.min(0.99, strength + tightness));
    const maxTotal = bot.chips + bot.currentBet;
    const minLegalRaiseTo = Math.min(maxTotal, ctx.currentHighestBet + minRaiseDelta);

    // Case 1: Checked to bot (diff === 0)
    if (diff === 0) {
      const wantsValueBet = effStrength >= 0.62 && Math.random() < 0.7;
      const wantsSemiBluff = drawOuts >= 8 && Math.random() < 0.45;
      const wantsPureBluff = effStrength < 0.35 && Math.random() < bluffFreq;

      if ((wantsValueBet || wantsSemiBluff || wantsPureBluff) && bot.chips >= minRaiseDelta) {
        const potFrac = effStrength >= 0.85 ? 0.75 : 0.5;
        const size = Math.max(minRaiseDelta, Math.round((pot * potFrac) / 5) * 5);
        const target = Math.min(maxTotal, Math.max(minLegalRaiseTo, ctx.currentHighestBet + size));
        return { type: 'RAISE', targetBet: target, isBluff: wantsPureBluff && !wantsValueBet };
      }
      return { type: 'CHECK', targetBet: bot.currentBet, isBluff: false };
    }

    // Case 2: Facing a bet / raise (diff > 0) -> compute true Pot Odds & Stack Risk!
    const potOdds = diff / Math.max(1, pot + diff);
    const stackCommitRatio = diff / Math.max(1, bot.chips);

    // Facing a massive bet / all-in with weak or mediocre hand -> MUST FOLD (fixes Leo exploit!)
    const requiredEquity = potOdds + (stackCommitRatio > 0.55 ? 0.14 : 0.04);

    if (effStrength >= 0.82 && bot.chips > diff + minRaiseDelta && Math.random() < 0.52) {
      const reRaiseSize = Math.max(minRaiseDelta, Math.round((pot * 0.75) / 5) * 5);
      const target = Math.min(maxTotal, Math.max(minLegalRaiseTo, ctx.currentHighestBet + reRaiseSize));
      return { type: 'RAISE', targetBet: target, isBluff: false };
    }

    if (effStrength >= requiredEquity) {
      return { type: 'CALL', targetBet: Math.min(bot.chips, diff), isBluff: false };
    }

    // Small cheap call preflop or semi-bluff shove on monster draw
    if (drawOuts >= 12 && stackCommitRatio <= 0.6 && Math.random() < 0.65) {
      return { type: 'CALL', targetBet: Math.min(bot.chips, diff), isBluff: false };
    }
    if (diff <= bb && effStrength >= 0.28 && stackCommitRatio < 0.08) {
      return { type: 'CALL', targetBet: Math.min(bot.chips, diff), isBluff: false };
    }

    return { type: 'FOLD', targetBet: 0, isBluff: false };
  }

  root.PokerHE = root.PokerHE || {};
  root.PokerHE.BotAI = {
    evaluatePreflopStrength: evaluatePreflopStrength,
    decideBotAction: decideBotAction
  };
})(window);
