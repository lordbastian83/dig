/* BudSignal walk-forward research — pulls multi-year 4h history via FMP,
   splits it 70/30 into train/validate periods, and reports how the filtered
   rules, the unfiltered EMA-cross baseline, and the trailing-exit variant
   performed in EACH period per market.

   The point: a rule that only works in the train period is fitted noise. A
   rule worth keeping beats the baseline in BOTH periods. The report is
   committed to the budsignal-data branch as research-report.md.

   Environment:
     FMP_API_KEY  required
     YEARS        history depth (default 3)
     REPORT_FILE  output path (default research-report.md) */

import './engine.js';
import { ASSETS, demoCandles, fmpChart } from './feeds.mjs';
import { buildEnrichment, enrichSignal } from './enrich.mjs';
import { writeFileSync } from 'node:fs';

const E = globalThis.BudSignalEngine;
const DEMO = process.env.DEMO === '1'; // offline pipeline test on synthetic data
const FMP_KEY = process.env.FMP_API_KEY;
if (!FMP_KEY && !DEMO) { console.error('FMP_API_KEY is required for research'); process.exit(1); }
const YEARS = +(process.env.YEARS || 3);
const REPORT_FILE = process.env.REPORT_FILE || 'research-report.md';
// Round-trip cost per trade (fees + spread + slippage), in %, by market
// class: crypto taker fees dominate; FX spreads are tight; ETFs tighter.
const COSTS = {
  BTC: 0.10, ETH: 0.10, SOL: 0.10, XRP: 0.10,
  GOLD: 0.05, OIL: 0.05,
  US30: 0.02, NAS100: 0.02, SPX500: 0.02,
  GBPUSD: 0.03, EURUSD: 0.03,
};
const costOf = (asset) => COSTS[asset] ?? 0.05;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = (t) => new Date(t).toISOString().slice(0, 10);

async function fetchHistory(symbol, { interval = '4hour', years = YEARS, chunkDays = 85 } = {}) {
  const byT = new Map();
  const end = Date.now();
  const CHUNK = chunkDays * 86400000;
  for (let hi = end; hi > end - years * 365 * 86400000; hi -= CHUNK) {
    try {
      for (const c of await fmpChart(symbol, hi - CHUNK, hi, FMP_KEY, interval)) byT.set(c.t, c);
    } catch (e) {
      console.log(`${symbol} ${interval} chunk ${day(hi - CHUNK)}..${day(hi)}: ${e.message}`);
    }
    await sleep(300); // stay friendly to rate limits
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

// rows are {m: movePct, c: cost}; gross ignores c, net subtracts it
const gross = (rows) => rows.map((r) => r.m);
const net = (rows) => rows.map((r) => r.m - r.c);

function stats(moves) {
  if (!moves.length) return null;
  const fav = moves.filter((m) => m > 0).length;
  const gw = moves.reduce((a, m) => a + Math.max(m, 0), 0);
  const gl = moves.reduce((a, m) => a + Math.max(-m, 0), 0);
  return {
    n: moves.length,
    favPct: (fav / moves.length) * 100,
    avg: moves.reduce((a, m) => a + m, 0) / moves.length,
    pf: gl > 0 ? gw / gl : Infinity,
  };
}

const fmtStats = (s) => s
  ? `${s.n} · ${s.favPct.toFixed(0)}% fav · avg ${s.avg >= 0 ? '+' : ''}${s.avg.toFixed(2)}% · PF ${s.pf === Infinity ? '∞' : s.pf.toFixed(2)}`
  : '0 signals';

async function main() {
  const lines = [
    '# LordBastian Signal Generator — walk-forward research',
    '',
    `Generated ${new Date().toISOString()} · ${YEARS}y of 4h candles via FMP · ` +
    'train = first 70% of each market\'s history, validate = last 30% (out-of-sample).',
    '',
    'A variant only counts as an improvement if it beats its comparator in **both** periods — ' +
    'train-only wins are fitted noise.',
    '',
  ];
  const overall = { train: { F: [], B: [], T: [] }, validate: { F: [], B: [], T: [] } };
  const mlRows = { train: [], validate: [] }; // baseline signals with features, for meta-labeling
  const edgeAssets = new Set(); // markets whose 4h breakout survived costs, filled below

  // fetch all histories first so cross-asset context (BTC trend) is available
  const histories = {};
  for (const [asset, cfg] of Object.entries(ASSETS)) {
    console.log(`fetching ${asset} (${cfg.fmp})...`);
    histories[asset] = DEMO ? demoCandles(100, asset.length * 7 + 1) : await fetchHistory(cfg.fmp);
  }

  // Tier-1 enrichment: funding, fear&greed, econ calendar, USD/BTC context
  const sinceT = Date.now() - YEARS * 365 * 86400000;
  const ctx = DEMO ? null : await buildEnrichment({ fmpKey: FMP_KEY, sinceT, btcCandles: histories.BTC });
  if (ctx) lines.push(`Enrichment coverage: ${ctx.coverage}`, '');

  for (const [asset, cfg] of Object.entries(ASSETS)) {
    const candles = histories[asset];
    if (candles.length < 800) {
      lines.push(`## ${cfg.pair}`, '', `Insufficient history (${candles.length} candles) — skipped.`, '');
      console.log(`${asset}: only ${candles.length} candles, skipped`);
      continue;
    }
    const ind = E.computeIndicators(candles);
    const filtered = E.closedOf(E.computeSignals(candles, ind, true));
    const baseline = E.closedOf(E.computeSignals(candles, ind, false));
    for (const s of baseline) enrichSignal(asset, s, ctx);
    const splitT = candles[Math.floor(candles.length * 0.7)].t;

    const bucket = {};
    for (const period of ['train', 'validate']) {
      const inP = (s) => (period === 'train' ? s.t < splitT : s.t >= splitT);
      const F = filtered.filter(inP).map((s) => s.movePct);
      const B = baseline.filter(inP).map((s) => s.movePct);
      const T = filtered.filter(inP)
        .map((s) => (ind.atr[s.i] != null ? E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]) : null))
        .filter((t) => t && t.closed).map((t) => t.movePct);
      bucket[period] = { F: stats(F), B: stats(B), T: stats(T) };
      overall[period].F.push(...F);
      overall[period].B.push(...B);
      overall[period].T.push(...T);
      mlRows[period].push(...baseline.filter(inP).map((s) => ({ sig: s, label: s.movePct > 0, movePct: s.movePct })));
    }

    lines.push(
      `## ${cfg.pair}`,
      '',
      `${candles.length} candles, ${day(candles[0].t)} → ${day(candles[candles.length - 1].t)}, split at ${day(splitT)}`,
      '',
      '| Variant | Train | Validate |',
      '|---|---|---|',
      `| Filtered rules (fixed exit) | ${fmtStats(bucket.train.F)} | ${fmtStats(bucket.validate.F)} |`,
      `| Unfiltered baseline | ${fmtStats(bucket.train.B)} | ${fmtStats(bucket.validate.B)} |`,
      `| Filtered + trailing exit | ${fmtStats(bucket.train.T)} | ${fmtStats(bucket.validate.T)} |`,
      '',
    );
    console.log(`${asset}: F ${filtered.length} / B ${baseline.length} signals over ${candles.length} candles`);
  }

  const verdict = (aKey, bKey, label) => {
    const better = (p) => {
      const a = stats(overall[p][aKey]), b = stats(overall[p][bKey]);
      return a && b ? a.avg > b.avg : null;
    };
    const tr = better('train'), va = better('validate');
    const mark = tr && va ? '✅ holds up out-of-sample' : tr === null || va === null ? '⚠️ not enough signals to judge' : va ? '⚠️ validate-only (weak evidence)' : '❌ does NOT hold up out-of-sample';
    return `- **${label}**: train ${tr == null ? 'n/a' : tr ? 'better' : 'worse'}, validate ${va == null ? 'n/a' : va ? 'better' : 'worse'} → ${mark}`;
  };

  // ---- Alternative entry families, same walk-forward split ----
  {
    const alt = {
      breakoutFixed: { train: [], validate: [] },
      breakoutTrail: { train: [], validate: [] },
      fundingFixed: { train: [], validate: [] },
      fundingTrail: { train: [], validate: [] },
    };
    const perMarket = {}; // breakout+trailing per asset
    for (const [asset] of Object.entries(ASSETS)) {
      const candles = histories[asset];
      if (!candles || candles.length < 800) continue;
      const c = costOf(asset);
      const ind = E.computeIndicators(candles);
      const splitT = candles[Math.floor(candles.length * 0.7)].t;
      const period = (s) => (s.t < splitT ? 'train' : 'validate');
      perMarket[asset] = { train: [], validate: [] };

      // Donchian breakout
      for (const s of E.closedOf(E.computeBreakoutSignals(candles, ind))) {
        alt.breakoutFixed[period(s)].push({ m: s.movePct, c });
        const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]);
        if (tr.closed) {
          alt.breakoutTrail[period(s)].push({ m: tr.movePct, c });
          perMarket[asset][period(s)].push({ m: tr.movePct, c });
        }
      }

      // Funding-extreme mean reversion (crypto with funding history only)
      const rates = ctx?.funding?.[asset];
      if (rates && rates.length > 200) {
        let last = -Infinity;
        for (let i = 210; i < candles.length; i++) {
          const a = ind.atr[i];
          if (!a) continue;
          let k = rates.length - 1;
          while (k >= 0 && rates[k].t > candles[i].t) k--;
          if (k < 90) continue;
          const win = rates.slice(k - 90, k + 1).map((r) => r.rate);
          const pctl = win.filter((v) => v <= rates[k].rate).length / win.length;
          let side = null;
          if (pctl >= 0.9) side = 'short';
          else if (pctl <= 0.1) side = 'long';
          if (!side || i - last <= 18) continue;
          last = i;
          const dir = side === 'long' ? 1 : -1;
          const entry = candles[i].c;
          const out = E.scoreOutcome(candles, i, side, entry, entry - dir * 1.5 * a, entry + dir * 2 * a, a);
          const sSig = { t: candles[i].t };
          if (out.outcome !== 'open') alt.fundingFixed[period(sSig)].push({ m: out.movePct, c });
          const tr = E.trailingScore(candles, i, side, entry, a);
          if (tr.closed) alt.fundingTrail[period(sSig)].push({ m: tr.movePct, c });
        }
      }
    }
    const altVerdict = (key) => {
      const tr = stats(gross(alt[key].train)), va = stats(gross(alt[key].validate));
      return tr && va && tr.avg > 0 && va.avg > 0 ? '✅ positive in BOTH periods' : '❌ no out-of-sample edge';
    };
    lines.push(
      '## Alternative entry families (pooled)',
      '',
      '| Strategy | Train | Validate | Verdict |',
      '|---|---|---|---|',
      `| Donchian-55 breakout, fixed exits | ${fmtStats(stats(gross(alt.breakoutFixed.train)))} | ${fmtStats(stats(gross(alt.breakoutFixed.validate)))} | ${altVerdict('breakoutFixed')} |`,
      `| Donchian-55 breakout, trailing exits | ${fmtStats(stats(gross(alt.breakoutTrail.train)))} | ${fmtStats(stats(gross(alt.breakoutTrail.validate)))} | ${altVerdict('breakoutTrail')} |`,
      `| Funding-extreme mean reversion, fixed | ${fmtStats(stats(gross(alt.fundingFixed.train)))} | ${fmtStats(stats(gross(alt.fundingFixed.validate)))} | ${altVerdict('fundingFixed')} |`,
      `| Funding-extreme mean reversion, trailing | ${fmtStats(stats(gross(alt.fundingTrail.train)))} | ${fmtStats(stats(gross(alt.fundingTrail.validate)))} | ${altVerdict('fundingTrail')} |`,
      `| **Breakout trailing, NET of per-market costs** | ${fmtStats(stats(net(alt.breakoutTrail.train)))} | ${fmtStats(stats(net(alt.breakoutTrail.validate)))} | ${(() => { const tr = stats(net(alt.breakoutTrail.train)), va = stats(net(alt.breakoutTrail.validate)); return tr && va && tr.avg > 0 && va.avg > 0 ? '✅ survives costs' : '❌ costs eat the edge'; })()} |`,
      '',
    );

    // per-market breakout verdicts (the "does MY market work" table) + edge status file
    const edgeStatus = { strategy: 'breakout-trailing', assets: {} };
    edgeAssets.clear();
    lines.push(
      '## Breakout + trailing, per market (net of that market\'s cost)',
      '',
      '| Market | Cost | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const [asset, cfg] of Object.entries(ASSETS)) {
      const pm = perMarket[asset];
      if (!pm) continue;
      const tr = stats(net(pm.train)), va = stats(net(pm.validate));
      const edge = !!(tr && va && tr.avg > 0 && va.avg > 0);
      edgeStatus.assets[asset] = {
        edge,
        netValidateAvg: va ? Math.round(va.avg * 100) / 100 : null,
        n: (pm.train.length + pm.validate.length),
      };
      if (edge) edgeAssets.add(asset);
      lines.push(`| ${cfg.pair} | ${costOf(asset).toFixed(2)}% | ${fmtStats(tr)} | ${fmtStats(va)} | ${edge ? '✅ net edge' : '❌ no net edge'} |`);
    }
    writeFileSync('edge-status.json', JSON.stringify(edgeStatus, null, 2));
    lines.push('', 'Per-market edge status published to edge-status.json — alerts for ❌ markets carry an informational-only warning.', '');

    // lookback grid — asset-class level (pooled vs non-crypto), predefined
    // values only; per-single-market tuning is deliberately NOT done (overfitting)
    lines.push(
      '## Donchian lookback grid (breakout + trailing, net of costs)',
      '',
      '| Lookback | All markets: train | validate | Non-crypto only: train | validate |',
      '|---|---|---|---|---|',
    );
    for (const L of [20, 55, 100]) {
      const pool = { train: [], validate: [] }, nc = { train: [], validate: [] };
      for (const [asset] of Object.entries(ASSETS)) {
        const candles = histories[asset];
        if (!candles || candles.length < 800) continue;
        const c = costOf(asset);
        const ind = E.computeIndicators(candles);
        const splitT = candles[Math.floor(candles.length * 0.7)].t;
        const isCrypto = ASSETS[asset].kind === 'crypto';
        for (const s of E.closedOf(E.computeBreakoutSignals(candles, ind, { lookback: L }))) {
          const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]);
          if (!tr.closed) continue;
          const p = s.t < splitT ? 'train' : 'validate';
          pool[p].push({ m: tr.movePct, c });
          if (!isCrypto) nc[p].push({ m: tr.movePct, c });
        }
      }
      lines.push(`| ${L} | ${fmtStats(stats(net(pool.train)))} | ${fmtStats(stats(net(pool.validate)))} | ${fmtStats(stats(net(nc.train)))} | ${fmtStats(stats(net(nc.validate)))} |`);
    }
    lines.push('');
    console.log('alternative entry families + per-market + grid evaluated');
  }

  // ---- Candidate markets: breadth is the honest profit lever ----
  // Trend-following returns scale with the number of independent validated
  // markets far more than with per-market tweaks. Candidates are tested with
  // the exact live rule set (Donchian-55 + trailing, net of a realistic
  // per-market cost) and earn a place only by passing both periods.
  {
    const CANDIDATES = {
      SILVER: { fmp: 'XAGUSD', pair: 'XAG / USD · Silver', cost: 0.05 },
      USDJPY: { fmp: 'USDJPY', pair: 'USD / JPY', cost: 0.03 },
      AUDUSD: { fmp: 'AUDUSD', pair: 'AUD / USD', cost: 0.03 },
      USDCAD: { fmp: 'USDCAD', pair: 'USD / CAD', cost: 0.03 },
      EURGBP: { fmp: 'EURGBP', pair: 'EUR / GBP', cost: 0.03 },
      NATGAS: { fmp: 'NGUSD', pair: 'Natural Gas', cost: 0.08 },
    };
    lines.push(
      '## Candidate markets (4h breakout + trailing, net of own cost)',
      '',
      'New markets audition with the exact live rule set — a candidate is added to the app only if net-positive in both periods.',
      '',
      '| Candidate | Cost | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const [key, cfg] of Object.entries(CANDIDATES)) {
      console.log(`fetching candidate ${key} (${cfg.fmp})...`);
      const candles = DEMO ? demoCandles(100, key.length * 13 + 5) : await fetchHistory(cfg.fmp);
      if (candles.length < 800) {
        lines.push(`| ${cfg.pair} | ${cfg.cost.toFixed(2)}% | insufficient history (${candles.length} candles) | — | ⚠️ no data |`);
        continue;
      }
      const ind = E.computeIndicators(candles);
      const splitT = candles[Math.floor(candles.length * 0.7)].t;
      const pool = { train: [], validate: [] };
      for (const s of E.closedOf(E.computeBreakoutSignals(candles, ind))) {
        const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]);
        if (!tr.closed) continue;
        pool[s.t < splitT ? 'train' : 'validate'].push({ m: tr.movePct, c: cfg.cost });
      }
      const tr = stats(net(pool.train)), va = stats(net(pool.validate));
      const pass = !!(tr && va && va.n >= 15 && tr.avg > 0 && va.avg > 0);
      lines.push(`| ${cfg.pair} | ${cfg.cost.toFixed(2)}% | ${fmtStats(tr)} | ${fmtStats(va)} | ${pass ? '✅ net edge — add' : '❌ no net edge'} |`);
    }
    lines.push('');
    console.log('candidate markets evaluated');
  }

  // ---- Faster timeframe: the winning strategy on 1h candles (scalp feasibility) ----
  // Plus the "scalp rescue" filters: the honest question isn't whether raw 1h
  // trading works (it doesn't — costs eat it) but whether any defensible
  // filter concentrates entries enough to clear the cost bar out-of-sample:
  //   session   — entries 07:00–15:59 UTC (London/NY hours: tightest spreads,
  //               biggest moves)
  //   high-vol  — entry ATR% above its own trailing 200-candle average
  //               (bigger expected move vs the same fixed cost)
  //   edge mkts — only markets whose 4h breakout survived costs (note: that
  //               list is derived from overlapping history, so treat a pass
  //               as suggestive, not proof)
  //   combo     — all three at once
  {
    const mk = () => ({ train: [], validate: [] });
    const fast = { fixed: mk(), trail: mk(), session: mk(), highVol: mk(), edgeOnly: mk(), combo: mk() };
    let fastMarkets = 0;
    for (const [asset, cfg] of Object.entries(ASSETS)) {
      console.log(`fetching ${asset} 1h...`);
      const candles = DEMO
        ? demoCandles(100, asset.length * 11 + 3)
        : await fetchHistory(cfg.fmp, { interval: '1hour', years: Math.min(YEARS, 2), chunkDays: 25 });
      if (candles.length < (DEMO ? 500 : 2000)) { console.log(`${asset} 1h: only ${candles.length} candles — skipped`); continue; }
      fastMarkets++;
      const ind = E.computeIndicators(candles);
      const splitT = candles[Math.floor(candles.length * 0.7)].t;
      const period = (s) => (s.t < splitT ? 'train' : 'validate');
      const c = costOf(asset);
      // trailing average of ATR% via prefix sums, for the high-vol gate
      const atrPct = candles.map((k, i) => (ind.atr[i] != null ? ind.atr[i] / k.c : null));
      const pre = [0];
      let cnt = [0];
      for (let i = 0; i < atrPct.length; i++) {
        pre.push(pre[i] + (atrPct[i] ?? 0));
        cnt.push(cnt[i] + (atrPct[i] != null ? 1 : 0));
      }
      const avgAtrPct = (i) => {
        const lo = Math.max(0, i - 200);
        const n = cnt[i] - cnt[lo];
        return n > 50 ? (pre[i] - pre[lo]) / n : null;
      };
      for (const s of E.closedOf(E.computeBreakoutSignals(candles, ind))) {
        fast.fixed[period(s)].push({ m: s.movePct, c });
        const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]);
        if (!tr.closed) continue;
        const p = period(s);
        const row = { m: tr.movePct, c };
        fast.trail[p].push(row);
        const hour = new Date(s.t).getUTCHours();
        const inSession = hour >= 7 && hour < 16;
        const base = avgAtrPct(s.i);
        const highVol = base != null && atrPct[s.i] != null && atrPct[s.i] > base;
        const onEdge = edgeAssets.has(asset);
        if (inSession) fast.session[p].push(row);
        if (highVol) fast.highVol[p].push(row);
        if (onEdge) fast.edgeOnly[p].push(row);
        if (inSession && highVol && onEdge) fast.combo[p].push(row);
      }
    }
    const fastVerdict = (rows) => {
      const tr = stats(net(rows.train)), va = stats(net(rows.validate));
      if (!tr || !va || va.n < 15) return '⚠️ too few signals to judge';
      return tr.avg > 0 && va.avg > 0 ? '✅ survives costs on 1h' : '❌ not viable net of costs';
    };
    const halfCost = (rows) => rows.map((r) => r.m - r.c / 2);
    const g = gross;
    const fastRow = (label, rows) =>
      `| ${label} | ${fmtStats(stats(net(rows.train)))} | ${fmtStats(stats(net(rows.validate)))} | ${fastVerdict(rows)} |`;
    lines.push(
      '## Scalp feasibility: Donchian breakout on 1-hour candles',
      '',
      `Same strategy, 4× faster timeframe, ${fastMarkets} markets over up to 2 years. ` +
      `The question is not accuracy — it is whether the per-trade move survives realistic per-market round-trip costs. ` +
      'Faster timeframes shrink the move; costs stay constant.',
      '',
      '| Variant | Train (gross) | Validate (gross) | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|---|',
      `| 1h breakout, fixed exits | ${fmtStats(stats(g(fast.fixed.train)))} | ${fmtStats(stats(g(fast.fixed.validate)))} | ${fmtStats(stats(net(fast.fixed.train)))} | ${fmtStats(stats(net(fast.fixed.validate)))} | ${fastVerdict(fast.fixed)} |`,
      `| 1h breakout, trailing exits | ${fmtStats(stats(g(fast.trail.train)))} | ${fmtStats(stats(g(fast.trail.validate)))} | ${fmtStats(stats(net(fast.trail.train)))} | ${fmtStats(stats(net(fast.trail.validate)))} | ${fastVerdict(fast.trail)} |`,
      '',
      '### Scalp rescue filters (1h breakout + trailing, net of costs)',
      '',
      'Each filter attacks the reason scalping failed: too-small moves against fixed costs. ' +
      'A filter only counts if it turns the NET result positive in both periods.',
      '',
      '| Filter | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|',
      fastRow('Session only (07–16 UTC)', fast.session),
      fastRow('High volatility only (ATR% > trailing avg)', fast.highVol),
      fastRow(`4h-edge markets only (${[...edgeAssets].join(', ') || 'none'})`, fast.edgeOnly),
      fastRow('All three combined', fast.combo),
      `| Combo at HALF costs (best-case raw spreads) | ${fmtStats(stats(halfCost(fast.combo.train)))} | ${fmtStats(stats(halfCost(fast.combo.validate)))} | ${(() => { const tr = stats(halfCost(fast.combo.train)), va = stats(halfCost(fast.combo.validate)); if (!tr || !va || va.n < 15) return '⚠️ too few signals to judge'; return tr.avg > 0 && va.avg > 0 ? '✅ viable IF costs halve' : '❌ fails even at half costs'; })()} |`,
      // cost ROBUSTNESS, the other direction: live spreads widen at news
      // times and thin sessions — how many multiples of the modeled cost
      // does the combo edge absorb before validation goes negative?
      // Pre-registered as a fragility report: no rule changes from this,
      // it informs execution discipline only.
      ...(() => {
        const at = (rows, k) => rows.map((r) => r.m - r.c * k);
        const row = (k) => {
          const tr = stats(at(fast.combo.train, k)), va = stats(at(fast.combo.validate, k));
          const v = !tr || !va || va.n < 15 ? '⚠️ too few signals to judge'
            : tr.avg > 0 && va.avg > 0 ? '✅ edge survives' : '❌ edge gone — skip trades when spreads look like this';
          return `| Combo at ${k}× modeled costs (widened spreads) | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`;
        };
        const gv = stats(g(fast.combo.validate));
        const avgC = fast.combo.validate.length ? fast.combo.validate.reduce((a, r) => a + r.c, 0) / fast.combo.validate.length : 0;
        const be = gv && gv.n >= 15 && gv.avg > 0 && avgC > 0 ? (gv.avg / avgC).toFixed(1) : '—';
        return [row(2), row(3), `| _Break-even cost multiple (validate)_ | — | — | gross edge ≈ ${be}× the modeled cost |`];
      })(),
      '',
    );
    console.log('1h scalp-feasibility + rescue filters evaluated');
  }

  // ---- Slower timeframe: daily candles (aggregated from the 4h history) ----
  // The mirror image of the scalp question: per-trade moves grow with the
  // timeframe while costs stay fixed, so if anything clears the cost bar
  // by a wide margin it should be here.
  {
    const toDaily = (candles) => {
      const by = new Map();
      for (const k of candles) {
        const d = Math.floor(k.t / 86400000);
        const cur = by.get(d);
        if (!cur) by.set(d, { t: d * 86400000, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v });
        else { cur.h = Math.max(cur.h, k.h); cur.l = Math.min(cur.l, k.l); cur.c = k.c; cur.v += k.v; }
      }
      return [...by.values()].sort((a, b) => a.t - b.t);
    };
    lines.push(
      '## Daily-candle breakout (slower, not faster)',
      '',
      'Daily candles aggregated from the same history. Fewer, bigger trades — the direction where cost drag shrinks instead of grows.',
      '',
      '| Lookback | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|',
    );
    for (const L of [20, 55]) {
      const pool = { train: [], validate: [] };
      for (const [asset] of Object.entries(ASSETS)) {
        const daily = histories[asset] ? toDaily(histories[asset]) : [];
        if (daily.length < 400) continue;
        const c = costOf(asset);
        const ind = E.computeIndicators(daily);
        const splitT = daily[Math.floor(daily.length * 0.7)].t;
        for (const s of E.closedOf(E.computeBreakoutSignals(daily, ind, { lookback: L }))) {
          const tr = E.trailingScore(daily, s.i, s.side, s.entry, ind.atr[s.i]);
          if (!tr.closed) continue;
          pool[s.t < splitT ? 'train' : 'validate'].push({ m: tr.movePct, c });
        }
      }
      const tr = stats(net(pool.train)), va = stats(net(pool.validate));
      const v = !tr || !va || va.n < 15 ? '⚠️ too few signals to judge' : tr.avg > 0 && va.avg > 0 ? '✅ survives costs on daily' : '❌ no net edge on daily';
      lines.push(`| ${L} | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`);
    }
    lines.push('');
    console.log('daily-candle study evaluated');
  }

  // ---- Exit & side refinement on the validated streams ----
  // The live exits (initial stop 1.5xATR, 2xATR chandelier, 18-candle
  // window) were chosen a priori and never grid-tested; shorts have looked
  // weaker than longs everywhere. Both are tested here on the exact
  // validated entries. Pre-registered adoption rule: a variant replaces the
  // live config only if net-positive in BOTH periods, >=30 validate trades,
  // and it beats the current config's net average in BOTH periods.
  {
    const evalCombo = (which, opts, side) => {
      const pool = { train: [], validate: [] };
      for (const [asset] of Object.entries(ASSETS)) {
        const c4 = histories[asset];
        if (!c4 || c4.length < 800) continue;
        const cost = costOf(asset);
        const candles = which === 'bk4h' ? c4 : E.toDailyCandles(c4);
        if (which === 'bk4h' && !edgeAssets.has(asset)) continue;
        if (which !== 'bk4h' && candles.length < 400) continue;
        const ind = E.computeIndicators(candles);
        const splitT = candles[Math.floor(candles.length * 0.7)].t;
        for (const s of E.computeBreakoutSignals(candles, ind, which === 'bk4h' ? {} : { lookback: 55 })) {
          if (side && s.side !== side) continue;
          const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i], opts);
          if (!tr.closed) continue;
          pool[s.t < splitT ? 'train' : 'validate'].push({ m: tr.movePct, c: cost });
        }
      }
      return { tr: stats(net(pool.train)), va: stats(net(pool.validate)) };
    };
    // live exit config per stream, straight from the engine so the "(live)"
    // baseline row can never drift from what actually trades
    const CURS = {
      bk4h: { stopAtr: E.CFG.STOP_ATR, trailAtr: E.CFG.TRAIL_ATR, evalN: E.CFG.TRAIL_EVAL },
      swingD: { stopAtr: E.SWING.STOP_ATR, trailAtr: E.SWING.TRAIL_ATR, evalN: E.SWING.EVAL },
    };
    for (const [which, label] of [['bk4h', `4h breakout (edge markets: ${[...edgeAssets].join(', ') || 'none'})`], ['swingD', 'daily swing-55 (pooled)']]) {
      const CUR = CURS[which];
      const cur = evalCombo(which, CUR, null);
      const verdict = (r) => {
        if (!r.tr || !r.va || r.va.n < 30) return '⚠️ sample too small';
        if (!(r.tr.avg > 0 && r.va.avg > 0)) return '❌ not net-positive both periods';
        if (r.tr.avg > (cur.tr?.avg ?? -99) && r.va.avg > (cur.va?.avg ?? -99)) return '✅ beats live config both periods';
        return '· no improvement';
      };
      lines.push(
        `## Exit grid — ${label}`,
        '',
        '| stop / trail / window | Train (net) | Validate (net) | Verdict |',
        '|---|---|---|---|',
        `| **${CUR.stopAtr} / ${CUR.trailAtr} / ${CUR.evalN} (live)** | ${fmtStats(cur.tr)} | ${fmtStats(cur.va)} | baseline |`,
      );
      for (const stopAtr of [1.5, 2])
        for (const trailAtr of [1.5, 2, 3])
          for (const evalN of [12, 18, 24]) {
            if (stopAtr === CUR.stopAtr && trailAtr === CUR.trailAtr && evalN === CUR.evalN) continue;
            const r = evalCombo(which, { stopAtr, trailAtr, evalN }, null);
            lines.push(`| ${stopAtr} / ${trailAtr} / ${evalN} | ${fmtStats(r.tr)} | ${fmtStats(r.va)} | ${verdict(r)} |`);
          }
      lines.push(
        '',
        `## Side split — ${label} (live exits)`,
        '',
        '| Side | Train (net) | Validate (net) | Verdict |',
        '|---|---|---|---|',
      );
      for (const side of ['long', 'short']) {
        const r = evalCombo(which, CUR, side);
        const v = !r.tr || !r.va || r.va.n < 15 ? '⚠️ sample too small'
          : r.tr.avg > 0 && r.va.avg > 0 ? '✅ carries its weight' : '❌ loses net in at least one period';
        lines.push(`| ${side} | ${fmtStats(r.tr)} | ${fmtStats(r.va)} | ${v} |`);
      }
      lines.push('');
      console.log(`exit/side refinement evaluated: ${which}`);
    }
  }

  // ---- Pyramiding the daily swing-55: add to winners? ----
  // The classic trend-following claim: adding units as a trend proves itself
  // captures more of the move. Tested here as a pre-registered refinement of
  // the validated swing stream. One self-contained simulator scores every
  // variant (including the no-add baseline) so comparisons are internally
  // consistent: SWING exits (2xATR stop from entry, 3xATR trail on daily
  // closes, 24-day window, close-evaluated), add-on units fill at the close
  // that first reaches the trigger, all units share the trail and exit
  // together. Returns are net % on total deployed notional; note honestly
  // that adds RAISE open risk after a trend starts paying.
  {
    const swingSim = (arr, i, side, atr, adds) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      const units = [{ e: entry, w: 1 }];
      const pend = adds.map((a) => ({ ...a }));
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        while (pend.length && dir * (c - entry) >= pend[0].trigAtr * atr) {
          units.push({ e: c, w: pend[0].size });
          pend.shift();
        }
        exitP = c;
      }
      const W = units.reduce((a, u) => a + u.w, 0);
      return units.reduce((a, u) => a + u.w * ((dir * (exitP - u.e)) / u.e) * 100, 0) / W;
    };
    const variants = [
      ['no adds (live baseline, re-simulated)', []],
      ['add ½ unit at +1×ATR', [{ trigAtr: 1, size: 0.5 }]],
      ['add 1 unit at +1×ATR', [{ trigAtr: 1, size: 1 }]],
      ['add ½ + ½ at +1 and +2×ATR', [{ trigAtr: 1, size: 0.5 }, { trigAtr: 2, size: 0.5 }]],
    ];
    const pools = new Map(); // `${vi}|${sideKey}|${period}` -> moves[]
    const put = (vi, sideKey, period, m) => {
      const k = `${vi}|${sideKey}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        for (let vi = 0; vi < variants.length; vi++) {
          const m = swingSim(daily, s.i, s.side, atr, variants[vi][1]) - cost;
          put(vi, 'both', period, m);
          if (s.side === 'long') put(vi, 'long', period, m);
        }
      }
    }
    lines.push(
      '## Pyramiding the daily swing-55 (add to winners?)',
      '',
      'Pre-registered refinement of the validated swing stream: add-on units fill at the close that first reaches the trigger, share the trail, and exit together. ' +
      'Returns are net % on total deployed notional under one simulator (the baseline row is re-simulated the same way, so rows are directly comparable). ' +
      'Adoption rule: a variant becomes an execution rule ONLY if it beats the no-adds baseline in BOTH periods with ≥30 validate trades. ' +
      'Honest caveat: adds raise open risk precisely when a trade is winning — the % edge must beat the baseline to justify that.',
      '',
      '| Variant | Side | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const sideKey of ['both', 'long']) {
      const base = {
        tr: stats(pools.get(`0|${sideKey}|train`) || []),
        va: stats(pools.get(`0|${sideKey}|validate`) || []),
      };
      for (let vi = 0; vi < variants.length; vi++) {
        const tr = stats(pools.get(`${vi}|${sideKey}|train`) || []);
        const va = stats(pools.get(`${vi}|${sideKey}|validate`) || []);
        const v = vi === 0 ? 'baseline'
          : !tr || !va || va.n < 30 ? '⚠️ too few trades'
          : tr.avg > (base.tr?.avg ?? -99) && va.avg > (base.va?.avg ?? -99)
            ? '✅ beats baseline both periods — adopt as execution rule'
            : '❌ no improvement';
        lines.push(`| ${variants[vi][0]} | ${sideKey === 'both' ? 'both' : '▲ longs'} | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`);
      }
    }
    lines.push('');
    console.log('pyramiding study evaluated');
  }

  // ---- Trend-quality gate on the daily swing-55 ----
  // Pre-registered refinement: does taking swing entries ONLY in a trend
  // regime (price on the right side of EMA200, and/or ADX above a floor,
  // measured at the signal candle) beat taking them all? A filter cannot
  // add trades, only drop them — so the honest comparison is avg %/trade
  // AND the trade count it costs: a higher average on far fewer trades can
  // still earn less in total, which the n column exposes.
  {
    const simOne = (arr, i, side, atr) => {
      // the live swing exit, one unit: 2xATR stop from entry, 3xATR trail
      // on daily closes, 24-day window, close-evaluated (matches swingSim
      // above with no adds)
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const aligned = (daily, i, ind, side) =>
      ind.emaTrend[i] != null && (side === 'long' ? daily[i].c > ind.emaTrend[i] : daily[i].c < ind.emaTrend[i]);
    const gates = [
      ['no gate (live baseline, re-simulated)', () => true],
      ['EMA200-aligned (with-trend only)', (d, i, ind, side) => aligned(d, i, ind, side)],
      ['ADX ≥ 20 (trend regime)', (d, i, ind) => ind.adx[i] != null && ind.adx[i] >= 20],
      ['ADX ≥ 25 (strong trend)', (d, i, ind) => ind.adx[i] != null && ind.adx[i] >= 25],
      ['EMA200-aligned AND ADX ≥ 20', (d, i, ind, side) => aligned(d, i, ind, side) && ind.adx[i] != null && ind.adx[i] >= 20],
    ];
    const pools = new Map(); // `${gi}|${sideKey}|${period}` -> moves[]
    const put = (gi, sideKey, period, m) => {
      const k = `${gi}|${sideKey}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        const m = simOne(daily, s.i, s.side, atr) - cost;
        for (let gi = 0; gi < gates.length; gi++) {
          if (!gates[gi][1](daily, s.i, ind, s.side)) continue;
          put(gi, 'both', period, m);
          if (s.side === 'long') put(gi, 'long', period, m);
        }
      }
    }
    lines.push(
      '## Trend-quality gate on the daily swing-55 (regime filter?)',
      '',
      'Pre-registered refinement: entries only when the signal candle sits in a trend regime (EMA200 side and/or an ADX floor), scored under the live swing exit and net of modeled cost. ' +
      'Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. ' +
      'Honest caveat: a filter only removes trades — a better average on far fewer trades can still earn less in total, so weigh n as well as avg.',
      '',
      '| Gate | Side | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const sideKey of ['both', 'long']) {
      const base = {
        tr: stats(pools.get(`0|${sideKey}|train`) || []),
        va: stats(pools.get(`0|${sideKey}|validate`) || []),
      };
      for (let gi = 0; gi < gates.length; gi++) {
        const tr = stats(pools.get(`${gi}|${sideKey}|train`) || []);
        const va = stats(pools.get(`${gi}|${sideKey}|validate`) || []);
        const v = gi === 0 ? 'baseline'
          : !tr || !va || va.n < 30 ? '⚠️ too few trades'
          : tr.avg > (base.tr?.avg ?? -99) && va.avg > (base.va?.avg ?? -99)
            ? '✅ beats baseline both periods — adopt as execution rule'
            : '❌ no improvement';
        lines.push(`| ${gates[gi][0]} | ${sideKey === 'both' ? 'both' : '▲ longs'} | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`);
      }
    }
    lines.push('');
    console.log('trend-gate study evaluated');
  }

  // ---- Volume-confirmation gate on the daily swing-55 ----
  // Pre-registered (2026-11-06): the live ledger buckets split closed
  // trades by volConfirm and the two halves look different, but ledger
  // buckets are a peek, not a test. This asks the walk-forward question
  // with the LIVE definition (signal-candle volume above its SMA, the
  // same test engine.js uses for the confidence score), under the live
  // swing exit, net of modeled cost. Same adoption rule as the trend
  // gate: a variant ships ONLY if it beats the no-gate baseline in BOTH
  // periods with >=30 validate trades. The inverse row is a diagnostic
  // only — "below average volume" can never ship as a rule from here.
  {
    const simOne = (arr, i, side, atr) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const ratio = (d, i, ind) => (ind.volSma[i] ? d[i].v / ind.volSma[i] : null);
    const gates = [
      ['no gate (live baseline, re-simulated)', () => true],
      ['volume confirmed (candle vol > SMA — live definition)', (d, i, ind) => { const r = ratio(d, i, ind); return r != null && r > 1; }],
      ['strong volume (ratio ≥ 1.5)', (d, i, ind) => { const r = ratio(d, i, ind); return r != null && r >= 1.5; }],
      ['below-average volume (diagnostic only, never a rule)', (d, i, ind) => { const r = ratio(d, i, ind); return r != null && r <= 1; }],
    ];
    const pools = new Map();
    const put = (gi, sideKey, period, m) => {
      const k = `${gi}|${sideKey}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        const m = simOne(daily, s.i, s.side, atr) - cost;
        for (let gi = 0; gi < gates.length; gi++) {
          if (!gates[gi][1](daily, s.i, ind)) continue;
          put(gi, 'both', period, m);
          if (s.side === 'long') put(gi, 'long', period, m);
        }
      }
    }
    lines.push(
      '## Volume-confirmation gate on the daily swing-55',
      '',
      'Pre-registered: the ledger buckets split live trades by volume confirmation, but buckets are a peek, not a test. ' +
      'This scores the walk-forward question with the live definition (signal-candle volume above its SMA), under the live swing exit, net of modeled cost. ' +
      'Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. ' +
      'The below-average row is a diagnostic only. A filter only removes trades — weigh n as well as avg.',
      '',
      '| Gate | Side | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const sideKey of ['both', 'long']) {
      const base = {
        tr: stats(pools.get(`0|${sideKey}|train`) || []),
        va: stats(pools.get(`0|${sideKey}|validate`) || []),
      };
      for (let gi = 0; gi < gates.length; gi++) {
        const tr = stats(pools.get(`${gi}|${sideKey}|train`) || []);
        const va = stats(pools.get(`${gi}|${sideKey}|validate`) || []);
        const v = gi === 0 ? 'baseline'
          : gi === 3 ? 'diagnostic'
          : !tr || !va || va.n < 30 ? '⚠️ too few trades'
          : tr.avg > (base.tr?.avg ?? -99) && va.avg > (base.va?.avg ?? -99)
            ? '✅ beats baseline both periods — adopt as execution rule'
            : '❌ no improvement';
        lines.push(`| ${gates[gi][0]} | ${sideKey === 'both' ? 'both' : '▲ longs'} | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`);
      }
    }
    lines.push('');
    console.log('volume-gate study evaluated');
  }

  // ---- Entry-extension gate on the daily swing-55 ----
  // Pre-registered (2026-11-16): a 55-candle breakout can fire when price
  // is already stretched far beyond its 20-day EMA — entering there means
  // chasing a move that has largely run, with the trail anchored far
  // behind. Extension is measured in the trade's direction at the signal
  // candle: dir * (close - EMA20) / ATR14 — every input the live engine
  // already computes. Same exits, cost model, 70/30 split and adoption
  // rule as the other gate studies: a gate becomes an execution rule ONLY
  // if it beats the no-gate baseline in BOTH periods with >=30 validate
  // trades. The highly-extended row is a diagnostic only, never a rule.
  {
    const simOne = (arr, i, side, atr) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const ext = (d, i, ind, side) => {
      const e = ind.emaFast[i], a = ind.atr[i];
      if (e == null || !a) return null;
      return ((side === 'long' ? 1 : -1) * (d[i].c - e)) / a;
    };
    const gates = [
      ['no gate (live baseline, re-simulated)', () => true],
      ['extension ≤ 2×ATR beyond the 20-day EMA', (d, i, ind, side) => { const x = ext(d, i, ind, side); return x != null && x <= 2; }],
      ['extension ≤ 3×ATR beyond the 20-day EMA', (d, i, ind, side) => { const x = ext(d, i, ind, side); return x != null && x <= 3; }],
      ['highly extended, > 3×ATR (diagnostic only, never a rule)', (d, i, ind, side) => { const x = ext(d, i, ind, side); return x != null && x > 3; }],
    ];
    const pools = new Map();
    const put = (gi, sideKey, period, m) => {
      const k = `${gi}|${sideKey}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        const m = simOne(daily, s.i, s.side, atr) - cost;
        for (let gi = 0; gi < gates.length; gi++) {
          if (!gates[gi][1](daily, s.i, ind, s.side)) continue;
          put(gi, 'both', period, m);
          if (s.side === 'long') put(gi, 'long', period, m);
        }
      }
    }
    lines.push(
      '## Entry-extension gate on the daily swing-55',
      '',
      'Pre-registered: a 55-candle breakout can fire when price is already stretched far beyond its 20-day EMA — entering there chases a move that has largely run. ' +
      'Extension is measured in the trade\'s direction at the signal candle (dir × (close − EMA20) ÷ ATR14), under the live swing exit, net of modeled cost. ' +
      'Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. ' +
      'The highly-extended row is a diagnostic only. A filter only removes trades — weigh n as well as avg.',
      '',
      '| Gate | Side | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|---|',
    );
    for (const sideKey of ['both', 'long']) {
      const base = {
        tr: stats(pools.get(`0|${sideKey}|train`) || []),
        va: stats(pools.get(`0|${sideKey}|validate`) || []),
      };
      for (let gi = 0; gi < gates.length; gi++) {
        const tr = stats(pools.get(`${gi}|${sideKey}|train`) || []);
        const va = stats(pools.get(`${gi}|${sideKey}|validate`) || []);
        const v = gi === 0 ? 'baseline'
          : gi === 3 ? 'diagnostic'
          : !tr || !va || va.n < 30 ? '⚠️ too few trades'
          : tr.avg > (base.tr?.avg ?? -99) && va.avg > (base.va?.avg ?? -99)
            ? '✅ beats baseline both periods — adopt as execution rule'
            : '❌ no improvement';
        lines.push(`| ${gates[gi][0]} | ${sideKey === 'both' ? 'both' : '▲ longs'} | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`);
      }
    }
    lines.push('');
    console.log('extension-gate study evaluated');
  }

  // ---- Trail-multiplier robustness of the daily swing-55 ----
  // Pre-registered (2026-11-29) as a ROBUSTNESS report, not an adoption
  // decision: no rule change can come from it. The live swing exit trails
  // at 3×ATR behind the best close. If that 3 sits on a plateau —
  // neighboring multipliers performing about as well — the exit is a
  // robust choice; if 3× is a lone spike and 2.5×/4× degrade sharply,
  // the validated edge leans on one tuned knob and should be treated as
  // fragile. Same entries, initial 2×ATR stop, 24-day window, cost model
  // and 70/30 split as the gate studies; only the trail multiplier moves.
  {
    const mults = [2, 2.5, 3, 4];
    const simTrail = (arr, i, side, atr, tm) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * tm * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const pools = new Map();
    const put = (mi, period, m) => {
      const k = `${mi}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        for (let mi = 0; mi < mults.length; mi++) {
          put(mi, period, simTrail(daily, s.i, s.side, atr, mults[mi]) - cost);
        }
      }
    }
    lines.push(
      '## Trail-multiplier robustness of the daily swing-55',
      '',
      'Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. ' +
      'The live swing exit trails at 3×ATR behind the best close; the same trades are re-run with only that multiplier moved. ' +
      'Read-out rule, fixed in advance: if the 3× row and its neighbours (2.5×, 4×) perform broadly alike in the validate period, the exit choice is robust; ' +
      'if 3× alone stands far above sharply worse neighbours, the validated edge leans on one tuned knob and is flagged fragile. The trade count is the same in every row — only exits differ.',
      '',
      '| Trail | Train (net) | Validate (net) | Note |',
      '|---|---|---|---|',
    );
    for (let mi = 0; mi < mults.length; mi++) {
      const tr = stats(pools.get(`${mi}|train`) || []);
      const va = stats(pools.get(`${mi}|validate`) || []);
      lines.push(`| ${mults[mi]}×ATR | ${fmtStats(tr)} | ${fmtStats(va)} | ${mults[mi] === 3 ? 'live rule' : ''} |`);
    }
    lines.push('');
    console.log('trail-robustness study evaluated');
  }

  // ---- Trail-multiplier robustness of the early-swing 20d ----
  // Pre-registered (2026-12-13) as a ROBUSTNESS report, not an adoption
  // decision: no rule change can come from it. Mirrors the swing-55 study
  // above for the early-swing variant, whose live exit trails at 2×ATR
  // behind the best close (initial 1.5×ATR stop, 18-day window — the CFG
  // defaults the variant inherited). If the 2× row sits on a plateau next
  // to 1.5×/2.5×, the exit is robust; if 2× alone stands far above sharply
  // worse neighbours, the thinner early edge leans on a tuned knob and is
  // flagged fragile. Raw 20-day Donchian entries (no same-day-55
  // suppression, matching how the study above pools raw 55-day entries),
  // same cost model and 70/30 split; only the trail multiplier moves.
  {
    const mults = [1.5, 2, 2.5, 3];
    const simTrail = (arr, i, side, atr, tm) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 1.5 * atr;
      const end = Math.min(arr.length - 1, i + 18);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * tm * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const pools = new Map();
    const put = (mi, period, m) => {
      const k = `${mi}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, { lookback: 20 })) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1) continue;
        const period = s.t < splitT ? 'train' : 'validate';
        for (let mi = 0; mi < mults.length; mi++) {
          put(mi, period, simTrail(daily, s.i, s.side, atr, mults[mi]) - cost);
        }
      }
    }
    lines.push(
      '## Trail-multiplier robustness of the early-swing 20d',
      '',
      'Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. ' +
      'The live early-swing exit trails at 2×ATR behind the best close (initial 1.5×ATR stop, 18-day window); the same raw 20-day Donchian entries are re-run with only that multiplier moved. ' +
      'Read-out rule, fixed in advance: if the 2× row and its neighbours (1.5×, 2.5×) perform broadly alike in the validate period, the exit choice is robust; ' +
      'if 2× alone stands far above sharply worse neighbours, the thinner early edge leans on one tuned knob and is flagged fragile. The trade count is the same in every row — only exits differ.',
      '',
      '| Trail | Train (net) | Validate (net) | Note |',
      '|---|---|---|---|',
    );
    for (let mi = 0; mi < mults.length; mi++) {
      const tr = stats(pools.get(`${mi}|train`) || []);
      const va = stats(pools.get(`${mi}|validate`) || []);
      lines.push(`| ${mults[mi]}×ATR | ${fmtStats(tr)} | ${fmtStats(va)} | ${mults[mi] === 2 ? 'live rule' : ''} |`);
    }
    lines.push('');
    console.log('early-trail-robustness study evaluated');
  }

  // ---- Entry-lookback robustness of the daily swing-55 ----
  // Pre-registered (2026-12-27) as a ROBUSTNESS report, not an adoption
  // decision: no rule change can come from it. The two trail studies
  // above move the EXIT knob; this moves the ENTRY knob. The live swing
  // enters on a 55-day Donchian breakout. If neighbouring lookbacks
  // (45, 70) perform about as well in the validate period, 55 sits on a
  // plateau and the entry choice is robust; if 55 alone stands far above
  // sharply worse neighbours, the validated edge leans on one tuned knob
  // and is flagged fragile. Exits are held at the live rule (initial
  // 2×ATR stop, 3×ATR trail behind the best close, 24-day window), same
  // cost model and 70/30 split. Unlike the trail studies, each row has
  // its own trade set — a different lookback fires different entries —
  // so row counts differ by construction.
  {
    const lookbacks = [35, 45, 55, 70];
    const simTrail = (arr, i, side, atr) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const pools = new Map();
    const put = (li, period, m) => {
      const k = `${li}|${period}`;
      if (!pools.has(k)) pools.set(k, []);
      pools.get(k).push(m);
    };
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const cost = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (let li = 0; li < lookbacks.length; li++) {
        for (const s of E.computeBreakoutSignals(daily, ind, { lookback: lookbacks[li] })) {
          const atr = ind.atr[s.i];
          if (atr == null || s.i >= daily.length - 1) continue;
          put(li, s.t < splitT ? 'train' : 'validate', simTrail(daily, s.i, s.side, atr) - cost);
        }
      }
    }
    lines.push(
      '## Entry-lookback robustness of the daily swing-55',
      '',
      'Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. ' +
      'The live swing enters on a 55-day Donchian breakout; the same live exits (2×ATR stop, 3×ATR trail, 24-day window) are re-run with only the entry lookback moved. ' +
      'Read-out rule, fixed in advance: if the 55 row and its neighbours (45, 70) perform broadly alike in the validate period, the entry choice is robust; ' +
      'if 55 alone stands far above sharply worse neighbours, the validated edge leans on one tuned knob and is flagged fragile. ' +
      'Each row fires its own trade set, so counts differ by construction — compare per-trade nets, not totals. ' +
      '(The 4h lookback grid above asks the same question of the 4h stream with its generic trailing exit; this one is the funded daily stream with its grid-validated live exits.)',
      '',
      '| Lookback | Train (net) | Validate (net) | Note |',
      '|---|---|---|---|',
    );
    for (let li = 0; li < lookbacks.length; li++) {
      const tr = stats(pools.get(`${li}|train`) || []);
      const va = stats(pools.get(`${li}|validate`) || []);
      lines.push(`| ${lookbacks[li]}d | ${fmtStats(tr)} | ${fmtStats(va)} | ${lookbacks[li] === 55 ? 'live rule' : ''} |`);
    }
    lines.push('');
    console.log('lookback-robustness study evaluated');
  }

  // ---- Cost robustness of the funded daily swing-55 ----
  // Pre-registered as a FRAGILITY report, not an adoption decision: no
  // rule changes can come from it. Live spreads widen at news times, so
  // the question is how many multiples of the modeled per-market cost the
  // validated swing edge absorbs before the validation period goes
  // negative. Same one-unit live-exit simulator as the trend-gate study.
  {
    const simOne = (arr, i, side, atr) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 2 * atr;
      const end = Math.min(arr.length - 1, i + 24);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 3 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const rows = { train: [], validate: [] }; // {m: gross %, c: modeled cost}
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const c = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, {})) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1 || s.side !== 'long') continue; // funded = longs
        rows[s.t < splitT ? 'train' : 'validate'].push({ m: simOne(daily, s.i, s.side, atr), c });
      }
    }
    const at = (rs, k) => rs.map((r) => r.m - r.c * k);
    lines.push(
      '## Cost robustness — funded swing-55 longs (fragility report)',
      '',
      'How much spread-widening the validated edge absorbs. Pre-registered as a report only: no rule ships from it. ' +
      'Modeled per-market round-trip costs are the baseline (1×); live spreads at news times can run multiples of that.',
      '',
      '| Cost assumption | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|',
      ...[1, 2, 3, 5].map((k) => {
        const tr = stats(at(rows.train, k)), va = stats(at(rows.validate, k));
        const v = !tr || !va || va.n < 15 ? '⚠️ too few trades'
          : tr.avg > 0 && va.avg > 0 ? '✅ edge survives' : '❌ edge gone';
        return `| ${k}× modeled cost | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`;
      }),
      (() => {
        const gv = stats(rows.validate.map((r) => r.m));
        const avgC = rows.validate.length ? rows.validate.reduce((a, r) => a + r.c, 0) / rows.validate.length : 0;
        const ok = gv && gv.n >= 15 && gv.avg > 0 && avgC > 0;
        return `| _Break-even cost multiple (validate)_ | — | gross ${gv ? fmtStats(gv) : '—'} | edge ≈ ${ok ? (gv.avg / avgC).toFixed(0) : '—'}× the modeled cost |`;
      })(),
      '',
    );
    console.log('swing cost-robustness evaluated');
  }

  // ---- Cost robustness of the funded early-swing (20d) longs ----
  // Same pre-registered FRAGILITY-report rules as the swing-55 block above:
  // no rule change can come from it. The early-swing variant's edge is the
  // thinnest of the funded daily streams (+0.5%/trade, PF 1.25 in
  // validation), so its cost fragility is the open question — the swing-55
  // numbers above cannot be assumed to transfer. Entries are the live 20-day
  // Donchian; exits mirror the live early exits (1.5×ATR stop, 2×ATR trail,
  // 18-day window, close-evaluated), the same one-unit simulator family as
  // the other daily studies. Its alert only ever gets a measured discipline
  // line from numbers published here.
  {
    const simEarly = (arr, i, side, atr) => {
      const dir = side === 'long' ? 1 : -1;
      const entry = arr[i].c;
      let best = entry;
      const stop0 = entry - dir * 1.5 * atr;
      const end = Math.min(arr.length - 1, i + 18);
      let exitP = arr[end].c;
      for (let k = i + 1; k <= end; k++) {
        const c = arr[k].c;
        if (dir * (c - best) > 0) best = c;
        const trail = best - dir * 2 * atr;
        const s = dir === 1 ? Math.max(stop0, trail) : Math.min(stop0, trail);
        if (dir * (c - s) <= 0) { exitP = c; break; }
        exitP = c;
      }
      return ((dir * (exitP - entry)) / entry) * 100;
    };
    const rows = { train: [], validate: [] }; // {m: gross %, c: modeled cost}
    for (const [asset] of Object.entries(ASSETS)) {
      const c4 = histories[asset];
      if (!c4 || c4.length < 800) continue;
      const daily = E.toDailyCandles(c4);
      if (daily.length < 400) continue;
      const ind = E.computeIndicators(daily);
      const c = costOf(asset);
      const splitT = daily[Math.floor(daily.length * 0.7)].t;
      for (const s of E.computeBreakoutSignals(daily, ind, { lookback: 20 })) {
        const atr = ind.atr[s.i];
        if (atr == null || s.i >= daily.length - 1 || s.side !== 'long') continue; // funded = longs
        rows[s.t < splitT ? 'train' : 'validate'].push({ m: simEarly(daily, s.i, s.side, atr), c });
      }
    }
    const at = (rs, k) => rs.map((r) => r.m - r.c * k);
    lines.push(
      '## Cost robustness — funded early-swing (20d) longs (fragility report)',
      '',
      'The thinnest funded daily edge, under the same spread-widening sweep as the swing-55 block above. ' +
      'Pre-registered as a report only: no rule ships from it, and the early-swing alert only gains a measured ' +
      'discipline line from numbers published here.',
      '',
      '| Cost assumption | Train (net) | Validate (net) | Verdict |',
      '|---|---|---|---|',
      ...[1, 2, 3, 5].map((k) => {
        const tr = stats(at(rows.train, k)), va = stats(at(rows.validate, k));
        const v = !tr || !va || va.n < 15 ? '⚠️ too few trades'
          : tr.avg > 0 && va.avg > 0 ? '✅ edge survives' : '❌ edge gone';
        return `| ${k}× modeled cost | ${fmtStats(tr)} | ${fmtStats(va)} | ${v} |`;
      }),
      (() => {
        const gv = stats(rows.validate.map((r) => r.m));
        const avgC = rows.validate.length ? rows.validate.reduce((a, r) => a + r.c, 0) / rows.validate.length : 0;
        const ok = gv && gv.n >= 15 && gv.avg > 0 && avgC > 0;
        return `| _Break-even cost multiple (validate)_ | — | gross ${gv ? fmtStats(gv) : '—'} | edge ≈ ${ok ? (gv.avg / avgC).toFixed(0) : '—'}× the modeled cost |`;
      })(),
      '',
    );
    console.log('early-swing cost-robustness evaluated');
  }

  // ---- WTI deep-dive ----
  // Owner-requested single-market focus. Testing many variants on ONE market
  // is a multiple-comparisons trap, so the bar is stricter than the global
  // 70/30: a THREE-way split (tune 50% / select 25% / confirm 25%), and a
  // variant is only a candidate if net-positive in ALL THREE segments with
  // >=15 confirm trades. Even a pass is not funded directly — it would run
  // as a tracked paper stream first.
  {
    const cost = 0.05;
    const candles = DEMO ? demoCandles(78, 99) : await fetchHistory('CLUSD', { years: Math.max(YEARS, 5) });
    if (candles.length < (DEMO ? 500 : 2000)) {
      lines.push('## WTI deep-dive', '', `Insufficient history (${candles.length} candles) — skipped.`, '');
    } else {
      const daily = E.toDailyCandles(candles);
      const segFor = (arr) => {
        const tA = arr[Math.floor(arr.length * 0.5)].t;
        const tB = arr[Math.floor(arr.length * 0.75)].t;
        return (t) => (t < tA ? 'a' : t < tB ? 'b' : 'c');
      };
      const run = (arr, opts, side, exitOpts, session) => {
        const ind = E.computeIndicators(arr);
        const seg = segFor(arr);
        const pools = { a: [], b: [], c: [] };
        for (const s of E.computeBreakoutSignals(arr, ind, opts)) {
          if (side && s.side !== side) continue;
          if (session) {
            const hr = new Date(s.t).getUTCHours();
            if (hr < 12 || hr >= 20) continue; // NY energy hours
          }
          const tr = E.trailingScore(arr, s.i, s.side, s.entry, ind.atr[s.i], exitOpts);
          if (!tr.closed) continue;
          pools[seg(s.t)].push(tr.movePct - cost);
        }
        return pools;
      };
      const crossRun = (arr) => {
        const ind = E.computeIndicators(arr);
        const seg = segFor(arr);
        const pools = { a: [], b: [], c: [] };
        for (const s of E.closedOf(E.computeSignals(arr, ind, true))) pools[seg(s.t)].push(s.movePct - cost);
        return pools;
      };
      const swingExits = { stopAtr: E.SWING.STOP_ATR, trailAtr: E.SWING.TRAIL_ATR, evalN: E.SWING.EVAL };
      const variants = [
        ['4h breakout-20', () => run(candles, { lookback: 20 }, null)],
        ['4h breakout-20 longs', () => run(candles, { lookback: 20 }, 'long')],
        ['4h breakout-55', () => run(candles, {}, null)],
        ['4h breakout-55 longs', () => run(candles, {}, 'long')],
        ['4h breakout-55 shorts', () => run(candles, {}, 'short')],
        ['4h breakout-100', () => run(candles, { lookback: 100 }, null)],
        ['4h breakout-100 longs', () => run(candles, { lookback: 100 }, 'long')],
        ['4h breakout-55 NY session (12-20 UTC)', () => run(candles, {}, null, undefined, true)],
        ['4h filtered cross', () => crossRun(candles)],
        ['daily breakout-20', () => run(daily, { lookback: 20 }, null)],
        ['daily breakout-20 longs', () => run(daily, { lookback: 20 }, 'long')],
        ['daily breakout-55 (swing exits)', () => run(daily, {}, null, swingExits)],
        ['daily breakout-55 longs (swing exits)', () => run(daily, {}, 'long', swingExits)],
        ['daily breakout-100', () => run(daily, { lookback: 100 }, null)],
      ];
      lines.push(
        '## WTI deep-dive',
        '',
        `${candles.length} 4h candles (${day(candles[0].t)} → ${day(candles[candles.length - 1].t)}), ${daily.length} daily. ` +
        'Three-way split (tune / select / confirm); a candidate must be net-positive in ALL segments with ≥15 confirm trades. ' +
        `${variants.length} variants tested — with this many looks at one market, treat even a triple pass as a paper candidate, not a funded stream.`,
        '',
        '| Variant | Tune (net) | Select (net) | Confirm (net) | Verdict |',
        '|---|---|---|---|---|',
      );
      for (const [label, fn] of variants) {
        const p = fn();
        const A = stats(p.a), B = stats(p.b), C = stats(p.c);
        const pass = A && B && C && A.avg > 0 && B.avg > 0 && C.avg > 0 && C.n >= 15;
        const v = !A || !B || !C ? '⚠️ too few trades'
          : pass ? '✅ triple pass — paper candidate'
          : '❌ fails at least one segment';
        lines.push(`| ${label} | ${fmtStats(A)} | ${fmtStats(B)} | ${fmtStats(C)} | ${v} |`);
      }
      lines.push('');
      console.log('WTI deep-dive evaluated');
    }
  }

  // ---- WTI intraday scalp + EIA event conditioning ----
  // Owner-requested: intraday oil scalps, "using news". Headlines are not a
  // testable input (public news is in the price within seconds, and archived
  // headline feeds are survivorship-biased), but the SCHEDULED news event —
  // the EIA weekly petroleum print, Wednesdays 14:30 UTC — has a known
  // timestamp, so conditioning entries on event timing IS testable. Same
  // single-market discipline as the deep-dive: three-way split, net-positive
  // in ALL segments with >=15 confirm trades, and even a pass only earns a
  // tracked paper stream, never direct funding.
  {
    const cost = costOf('OIL');
    const candles = DEMO
      ? demoCandles(78, 123)
      : await fetchHistory('CLUSD', { interval: '1hour', years: Math.min(YEARS, 2), chunkDays: 25 });
    if (candles.length < (DEMO ? 500 : 2000)) {
      lines.push(
        '## WTI intraday scalp + EIA conditioning', '',
        `Insufficient 1h history (${candles.length} candles) — skipped. ` +
        'When the count is 0 this is usually a data-plan limit, not a market gap: FMP answers 1-hour CLUSD requests with HTTP 402/403 on plans without intraday commodity history (the job log shows the per-chunk errors). ' +
        'The study runs automatically on the next research pass once 1h WTI data is available.', '');
    } else {
      // most recent Wednesday 14:30 UTC at or before t (holiday weeks shift
      // the real print a day — accepted noise, called out in the copy)
      const lastEia = (t) => {
        const d = new Date(t);
        const back = (d.getUTCDay() - 3 + 7) % 7;
        let cand = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back, 14, 30);
        if (cand > t) cand -= 7 * 86400000;
        return cand;
      };
      const ind = E.computeIndicators(candles);
      const seg = (() => {
        const tA = candles[Math.floor(candles.length * 0.5)].t;
        const tB = candles[Math.floor(candles.length * 0.75)].t;
        return (t) => (t < tA ? 'a' : t < tB ? 'b' : 'c');
      })();
      // trailing 200-candle average of ATR%, for the high-vol gate
      const atrPct = candles.map((k, i) => (ind.atr[i] != null ? ind.atr[i] / k.c : null));
      const pre = [0], cnt = [0];
      for (let i = 0; i < atrPct.length; i++) {
        pre.push(pre[i] + (atrPct[i] ?? 0));
        cnt.push(cnt[i] + (atrPct[i] != null ? 1 : 0));
      }
      const avgAtrPct = (i) => {
        const lo = Math.max(0, i - 200);
        const n = cnt[i] - cnt[lo];
        return n > 50 ? (pre[i] - pre[lo]) / n : null;
      };
      const run = (lookback, side, keep) => {
        const pools = { a: [], b: [], c: [] };
        for (const s of E.computeBreakoutSignals(candles, ind, lookback ? { lookback } : {})) {
          if (side && s.side !== side) continue;
          if (keep && !keep(s)) continue;
          const tr = E.trailingScore(candles, s.i, s.side, s.entry, ind.atr[s.i]);
          if (!tr.closed) continue;
          pools[seg(s.t)].push(tr.movePct - cost);
        }
        return pools;
      };
      const inNySession = (s) => { const h = new Date(s.t).getUTCHours(); return h >= 12 && h < 20; };
      const highVol = (s) => { const b = avgAtrPct(s.i); return b != null && atrPct[s.i] != null && atrPct[s.i] > b; };
      const afterEia = (s) => (s.t - lastEia(s.t)) / 3600000 <= 24;
      const nearEia = (s) => {
        const last = lastEia(s.t);
        return Math.min(s.t - last, last + 7 * 86400000 - s.t) / 3600000 <= 4;
      };
      const variants = [
        ['1h breakout-55', () => run(0, null)],
        ['1h breakout-55 longs', () => run(0, 'long')],
        ['1h breakout-20 (faster)', () => run(20, null)],
        ['1h breakout-20 longs', () => run(20, 'long')],
        ['NY energy session only (12–20 UTC)', () => run(0, null, inNySession)],
        ['High volatility only (ATR% > trailing avg)', () => run(0, null, highVol)],
        ['Session + high-vol', () => run(0, null, (s) => inNySession(s) && highVol(s))],
        ['EIA-after: entries ≤24h after the print', () => run(0, null, afterEia)],
        ['EIA-after, longs only', () => run(0, 'long', afterEia)],
        ['EIA-after + NY session', () => run(0, null, (s) => afterEia(s) && inNySession(s))],
        ['EIA-avoid: skip entries within ±4h of the print', () => run(0, null, (s) => !nearEia(s))],
        ['Breakout-20 + session + high-vol', () => run(20, null, (s) => inNySession(s) && highVol(s))],
      ];
      lines.push(
        '## WTI intraday scalp + EIA conditioning',
        '',
        `${candles.length} 1h candles (${day(candles[0].t)} → ${day(candles[candles.length - 1].t)}), round-trip cost ${cost.toFixed(2)}%. ` +
        'Headlines cannot be a signal input — public news is priced in within seconds and archived feeds are survivorship-biased — ' +
        'but the EIA weekly petroleum print is scheduled (Wed 14:30 UTC, shifted a day on US-holiday weeks — accepted timing noise), ' +
        'so event-timing conditions are testable. Three-way split; a candidate must be net-positive in ALL segments with ≥15 confirm trades. ' +
        `${variants.length} variants on one market = a multiple-comparisons trap, so even a triple pass is a paper candidate only.`,
        '',
        '| Variant | Tune (net) | Select (net) | Confirm (net) | Verdict |',
        '|---|---|---|---|---|',
      );
      for (const [label, fn] of variants) {
        const p = fn();
        const A = stats(p.a), B = stats(p.b), C = stats(p.c);
        const pass = A && B && C && A.avg > 0 && B.avg > 0 && C.avg > 0 && C.n >= 15;
        const v = !A || !B || !C ? '⚠️ too few trades'
          : pass ? '✅ triple pass — paper candidate'
          : '❌ fails at least one segment';
        lines.push(`| ${label} | ${fmtStats(A)} | ${fmtStats(B)} | ${fmtStats(C)} | ${v} |`);
      }
      lines.push('');
      console.log('WTI intraday scalp + EIA conditioning evaluated');
    }
  }

  // ---- ML meta-labeling: train on train-period baseline signals, judge on validate ----
  let mlPassed = false;
  if (mlRows.train.length >= 100 && mlRows.validate.length >= 30) {
    const model = E.mlTrain(mlRows.train);
    const evalAt = (rows, thr) => stats(rows.filter((r) => E.mlScore(r.sig, model) >= thr).map((r) => r.movePct));
    lines.push(
      '## AI meta-label experiment',
      '',
      `A logistic model trained on the ${mlRows.train.length} train-period baseline signals ` +
      '(features: side, RSI, ADX, volume ratio, trend distance, ATR%) predicts the probability a signal ends favorable. ' +
      `Judged on the ${mlRows.validate.length} untouched validate-period signals.`,
      '',
      '| Threshold | Train (kept signals) | Validate (kept signals) |',
      '|---|---|---|',
    );
    let best = null;
    for (const thr of [0.5, 0.55, 0.6, 0.65]) {
      const tr = evalAt(mlRows.train, thr);
      const va = evalAt(mlRows.validate, thr);
      lines.push(`| p ≥ ${thr} | ${fmtStats(tr)} | ${fmtStats(va)} |`);
      if (tr && va && va.n >= 15 && (!best || va.avg > best.va.avg)) best = { thr, tr, va };
    }
    const baseVa = stats(mlRows.validate.map((r) => r.movePct));
    if (best && best.va.avg > 0 && baseVa && best.va.avg > baseVa.avg && best.tr.avg > 0) {
      mlPassed = true;
      const published = { ...model, threshold: best.thr, trainedRows: mlRows.train.length };
      writeFileSync('ml-model.json', JSON.stringify(published, null, 2));
      lines.push('', `**Verdict: ✅ passes out-of-sample at p ≥ ${best.thr}** — positive in both periods and beats the unfiltered baseline in validation. Model published (weights are public in ml-model.json on the budsignal-data branch).`);
    } else {
      lines.push('', '**Verdict: ❌ does not pass out-of-sample** — the model is NOT published or used. Train-period fit did not survive on unseen data.');
    }
    lines.push('');
  } else {
    lines.push('## AI meta-label experiment', '', 'Not enough signals to train and validate — skipped.', '');
  }
  console.log(`ML experiment: ${mlPassed ? 'PASSED — model published' : 'not published'}`);

  lines.push(
    '## Overall (all markets pooled)',
    '',
    '| Variant | Train | Validate |',
    '|---|---|---|',
    `| Filtered rules (fixed exit) | ${fmtStats(stats(overall.train.F))} | ${fmtStats(stats(overall.validate.F))} |`,
    `| Unfiltered baseline | ${fmtStats(stats(overall.train.B))} | ${fmtStats(stats(overall.validate.B))} |`,
    `| Filtered + trailing exit | ${fmtStats(stats(overall.train.T))} | ${fmtStats(stats(overall.validate.T))} |`,
    '',
    '### Verdicts (by average move per signal)',
    '',
    verdict('F', 'B', 'Filters vs baseline'),
    verdict('T', 'F', 'Trailing exit vs fixed exit'),
    '',
    '_Educational research, not financial advice. Past performance does not predict future results._',
    '',
  );

  writeFileSync(REPORT_FILE, lines.join('\n'));
  console.log('\n===== report =====\n');
  console.log(lines.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
