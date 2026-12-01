/* ========== RIX HOLD'EM PRO — 7-CARD POKER EVALUATOR (WHEEL STRAIGHT FIXED) ========== */
(function (root) {
  'use strict';

  const SUITS = ['♠', '♥', '♦', '♣'];
  const SUIT_CLASSES = { '♠': 'suit-s', '♥': 'suit-h', '♦': 'suit-d', '♣': 'suit-c' };
  const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  const RANK_LABELS = {
    2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7',
    8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A'
  };

  function buildDeck() {
    const d = [];
    let id = 0;
    for (let s = 0; s < SUITS.length; s++) {
      for (let r = 0; r < RANKS.length; r++) {
        const rk = RANKS[r];
        d.push({ id: id++, suit: SUITS[s], rank: rk, name: RANK_LABELS[rk] });
      }
    }
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = d[i];
      d[i] = d[j];
      d[j] = tmp;
    }
    return d;
  }

  function evaluate5Cards(cards) {
    const firstSuit = cards[0].suit;
    const isFlush =
      cards[1].suit === firstSuit &&
      cards[2].suit === firstSuit &&
      cards[3].suit === firstSuit &&
      cards[4].suit === firstSuit;

    const sorted = cards.slice().sort(function (a, b) { return b.rank - a.rank; });
    const ranks = [sorted[0].rank, sorted[1].rank, sorted[2].rank, sorted[3].rank, sorted[4].rank];

    let isStraight = false;
    let straightHigh = 0;
    const allDistinct =
      ranks[0] !== ranks[1] &&
      ranks[1] !== ranks[2] &&
      ranks[2] !== ranks[3] &&
      ranks[3] !== ranks[4];

    if (allDistinct) {
      if (ranks[0] - ranks[4] === 4) {
        isStraight = true;
        straightHigh = ranks[0];
      } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) {
        // Wheel straight A-2-3-4-5: Ace plays low as 1, straightHigh = 5!
        isStraight = true;
        straightHigh = 5;
      }
    }

    const counts = {};
    for (let i = 0; i < 5; i++) {
      counts[ranks[i]] = (counts[ranks[i]] || 0) + 1;
    }
    const uniqueRanks = Object.keys(counts)
      .map(Number)
      .sort(function (a, b) {
        if (counts[b] !== counts[a]) return counts[b] - counts[a];
        return b - a;
      });
    const freqs = uniqueRanks.map(function (r) { return counts[r]; });

    let category = 1;
    let name = 'Mậu Thầu';

    if (isFlush && isStraight) {
      category = straightHigh === 14 ? 10 : 9;
      name = category === 10 ? 'Royal Flush (Sảnh Rồng)' : 'Thùng Phá Sảnh';
    } else if (freqs[0] === 4) {
      category = 8;
      name = 'Tứ Quý';
    } else if (freqs[0] === 3 && freqs[1] === 2) {
      category = 7;
      name = 'Cù Lũ';
    } else if (isFlush) {
      category = 6;
      name = 'Thùng';
    } else if (isStraight) {
      category = 5;
      name = straightHigh === 5 ? 'Sảnh (5-high)' : 'Sảnh';
    } else if (freqs[0] === 3) {
      category = 4;
      name = 'Xám Cô';
    } else if (freqs[0] === 2 && freqs[1] === 2) {
      category = 3;
      name = 'Hai Đôi';
    } else if (freqs[0] === 2) {
      category = 2;
      name = 'Một Đôi';
    }

    // FIX: For Straights & Straight Flushes, score using straightHigh (so Wheel A-2-3-4-5 uses 5, NOT 14!)
    let score = category * Math.pow(15, 5);
    if (isStraight) {
      const tieVec = straightHigh === 5 ? [5, 4, 3, 2, 1] : [straightHigh, straightHigh - 1, straightHigh - 2, straightHigh - 3, straightHigh - 4];
      for (let k = 0; k < 5; k++) {
        score += tieVec[k] * Math.pow(15, 4 - k);
      }
    } else {
      for (let i = 0; i < uniqueRanks.length; i++) {
        score += uniqueRanks[i] * Math.pow(15, 4 - i);
      }
    }

    return {
      score: score,
      category: category,
      name: name,
      straightHigh: straightHigh,
      winningCards: sorted
    };
  }

  // Precomputed 21 index tuples for C(7,5), 6 tuples for C(6,5) -> fast zero-allocation evaluation!
  const COMBOS_7 = [];
  for (let a = 0; a < 7; a++) {
    for (let b = a + 1; b < 7; b++) {
      for (let c = b + 1; c < 7; c++) {
        for (let d = c + 1; d < 7; d++) {
          for (let e = d + 1; e < 7; e++) {
            COMBOS_7.push([a, b, c, d, e]);
          }
        }
      }
    }
  }
  const COMBOS_6 = [];
  for (let skip = 0; skip < 6; skip++) {
    const arr = [];
    for (let k = 0; k < 6; k++) if (k !== skip) arr.push(k);
    COMBOS_6.push(arr);
  }

  function evaluate7Cards(cards) {
    if (!cards || cards.length < 5) {
      return { score: 0, name: 'Chưa đủ bài', category: 0, winningCardIds: [] };
    }
    if (cards.length === 5) {
      const r5 = evaluate5Cards(cards);
      return Object.assign({}, r5, { winningCardIds: r5.winningCards.map(function (c) { return c.id; }) });
    }
    const tuples = cards.length === 6 ? COMBOS_6 : COMBOS_7;
    let best = null;
    for (let i = 0; i < tuples.length; i++) {
      const t = tuples[i];
      const five = [cards[t[0]], cards[t[1]], cards[t[2]], cards[t[3]], cards[t[4]]];
      const res = evaluate5Cards(five);
      if (!best || res.score > best.score) best = res;
    }
    return {
      score: best.score,
      category: best.category,
      name: best.name,
      straightHigh: best.straightHigh,
      winningCards: best.winningCards,
      winningCardIds: best.winningCards.map(function (c) { return c.id; })
    };
  }

  root.PokerHE = root.PokerHE || {};
  root.PokerHE.Evaluator = {
    SUITS: SUITS,
    SUIT_CLASSES: SUIT_CLASSES,
    RANKS: RANKS,
    RANK_LABELS: RANK_LABELS,
    buildDeck: buildDeck,
    evaluate5Cards: evaluate5Cards,
    evaluate7Cards: evaluate7Cards
  };
})(window);
