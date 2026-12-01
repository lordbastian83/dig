# LordBastian Signal Generator — walk-forward research

Generated 2026-12-01T06:53:06.491Z · 3y of 4h candles via FMP · train = first 70% of each market's history, validate = last 30% (out-of-sample).

A variant only counts as an improvement if it beats its comparator in **both** periods — train-only wins are fitted noise.

Enrichment coverage: funding 4/4 · fng 3222 · econ 973 · usd ok · btc ok

## BTC / USD

6631 candles, 2023-11-22 → 2026-12-01, split at 2026-01-03

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 11 · 27% fav · avg -0.30% · PF 0.66 | 5 · 20% fav · avg -0.50% · PF 0.10 |
| Unfiltered baseline | 83 · 35% fav · avg -0.23% · PF 0.74 | 31 · 32% fav · avg -0.08% · PF 0.86 |
| Filtered + trailing exit | 11 · 45% fav · avg +0.33% · PF 1.29 | 5 · 20% fav · avg -0.47% · PF 0.22 |

## XAU / USD · Gold

4642 candles, 2023-11-22 → 2026-12-01, split at 2026-01-07

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 19 · 32% fav · avg +0.14% · PF 1.67 | 5 · 40% fav · avg -0.72% · PF 0.47 |
| Unfiltered baseline | 62 · 42% fav · avg +0.10% · PF 1.39 | 25 · 32% fav · avg -0.26% · PF 0.66 |
| Filtered + trailing exit | 19 · 32% fav · avg +0.05% · PF 1.12 | 5 · 40% fav · avg -1.03% · PF 0.26 |

## US30 · Dow (DIA proxy)

1506 candles, 2023-11-22 → 2026-11-30, split at 2026-01-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 3 · 67% fav · avg +0.17% · PF 1.38 | 2 · 0% fav · avg -0.76% · PF 0.00 |
| Unfiltered baseline | 9 · 56% fav · avg -0.04% · PF 0.89 | 7 · 57% fav · avg +0.51% · PF 3.37 |
| Filtered + trailing exit | 3 · 67% fav · avg +0.63% · PF 2.13 | 2 · 0% fav · avg -1.02% · PF 0.00 |

## NAS100 · Nasdaq (QQQ proxy)

1506 candles, 2023-11-22 → 2026-11-30, split at 2026-01-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 1 · 100% fav · avg +0.88% · PF ∞ | 1 · 100% fav · avg +0.58% · PF ∞ |
| Unfiltered baseline | 13 · 62% fav · avg +0.53% · PF 2.89 | 9 · 56% fav · avg +0.67% · PF 3.31 |
| Filtered + trailing exit | 1 · 100% fav · avg +3.55% · PF ∞ | 1 · 0% fav · avg -0.68% · PF 0.00 |

## SPX500 · S&P (SPY proxy)

1506 candles, 2023-11-22 → 2026-11-30, split at 2026-01-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 2 · 50% fav · avg -0.56% · PF 0.08 | 2 · 100% fav · avg +1.73% · PF ∞ |
| Unfiltered baseline | 9 · 44% fav · avg -0.09% · PF 0.81 | 11 · 45% fav · avg +0.26% · PF 1.90 |
| Filtered + trailing exit | 2 · 50% fav · avg -0.07% · PF 0.86 | 2 · 100% fav · avg +3.37% · PF ∞ |

## GBP / USD · Cable

4718 candles, 2023-11-22 → 2026-12-01, split at 2026-01-05

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 10 · 50% fav · avg +0.14% · PF 3.07 | 1 · 100% fav · avg +0.09% · PF ∞ |
| Unfiltered baseline | 57 · 33% fav · avg -0.00% · PF 0.97 | 26 · 42% fav · avg +0.01% · PF 1.05 |
| Filtered + trailing exit | 10 · 20% fav · avg -0.13% · PF 0.17 | 1 · 100% fav · avg +0.12% · PF ∞ |

## EUR / USD

4715 candles, 2023-11-22 → 2026-12-01, split at 2026-01-05

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 9 · 33% fav · avg -0.04% · PF 0.67 | 1 · 0% fav · avg -0.31% · PF 0.00 |
| Unfiltered baseline | 43 · 37% fav · avg +0.02% · PF 1.19 | 33 · 36% fav · avg +0.01% · PF 1.11 |
| Filtered + trailing exit | 9 · 33% fav · avg +0.09% · PF 1.45 | 1 · 0% fav · avg -0.31% · PF 0.00 |

## WTI Crude Oil

4637 candles, 2023-11-22 → 2026-12-01, split at 2026-01-07

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 13 · 38% fav · avg -0.06% · PF 0.90 | 4 · 50% fav · avg -0.27% · PF 0.72 |
| Unfiltered baseline | 70 · 41% fav · avg +0.16% · PF 1.40 | 20 · 45% fav · avg -0.15% · PF 0.87 |
| Filtered + trailing exit | 13 · 31% fav · avg -0.08% · PF 0.90 | 4 · 50% fav · avg +0.39% · PF 1.27 |

## Alternative entry families (pooled)

| Strategy | Train | Validate | Verdict |
|---|---|---|---|
| Donchian-55 breakout, fixed exits | 597 · 39% fav · avg +0.04% · PF 1.08 | 237 · 38% fav · avg +0.16% · PF 1.32 | ✅ positive in BOTH periods |
| Donchian-55 breakout, trailing exits | 597 · 36% fav · avg -0.04% · PF 0.92 | 237 · 37% fav · avg +0.45% · PF 1.74 | ❌ no out-of-sample edge |
| Funding-extreme mean reversion, fixed | 0 signals | 15 · 33% fav · avg -0.18% · PF 0.72 | ❌ no out-of-sample edge |
| Funding-extreme mean reversion, trailing | 0 signals | 15 · 33% fav · avg -0.03% · PF 0.96 | ❌ no out-of-sample edge |
| **Breakout trailing, NET of per-market costs** | 597 · 35% fav · avg -0.09% · PF 0.85 | 237 · 37% fav · avg +0.41% · PF 1.63 | ❌ costs eat the edge |

## Breakout + trailing, per market (net of that market's cost)

| Market | Cost | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| BTC / USD | 0.10% | 119 · 30% fav · avg -0.25% · PF 0.78 | 45 · 33% fav · avg +0.25% · PF 1.28 | ❌ no net edge |
| XAU / USD · Gold | 0.05% | 102 · 46% fav · avg +0.16% · PF 1.45 | 33 · 58% fav · avg +0.96% · PF 2.96 | ✅ net edge |
| US30 · Dow (DIA proxy) | 0.02% | 32 · 31% fav · avg -0.08% · PF 0.86 | 15 · 13% fav · avg -0.43% · PF 0.46 | ❌ no net edge |
| NAS100 · Nasdaq (QQQ proxy) | 0.02% | 33 · 48% fav · avg +0.23% · PF 1.40 | 15 · 40% fav · avg +0.97% · PF 3.04 | ✅ net edge |
| SPX500 · S&P (SPY proxy) | 0.02% | 38 · 42% fav · avg +0.21% · PF 1.50 | 15 · 33% fav · avg +0.24% · PF 1.46 | ✅ net edge |
| GBP / USD · Cable | 0.03% | 92 · 35% fav · avg -0.06% · PF 0.71 | 37 · 27% fav · avg -0.02% · PF 0.86 | ❌ no net edge |
| EUR / USD | 0.03% | 88 · 31% fav · avg -0.03% · PF 0.87 | 35 · 46% fav · avg +0.02% · PF 1.11 | ❌ no net edge |
| WTI Crude Oil | 0.05% | 93 · 24% fav · avg -0.50% · PF 0.49 | 42 · 33% fav · avg +1.00% · PF 1.72 | ❌ no net edge |

Per-market edge status published to edge-status.json — alerts for ❌ markets carry an informational-only warning.

## Donchian lookback grid (breakout + trailing, net of costs)

| Lookback | All markets: train | validate | Non-crypto only: train | validate |
|---|---|---|---|---|
| 20 | 983 · 38% fav · avg -0.02% · PF 0.97 | 409 · 37% fav · avg +0.16% · PF 1.23 | 791 · 37% fav · avg -0.01% · PF 0.99 | 320 · 40% fav · avg +0.27% · PF 1.48 |
| 55 | 597 · 35% fav · avg -0.09% · PF 0.85 | 237 · 37% fav · avg +0.41% · PF 1.63 | 478 · 36% fav · avg -0.05% · PF 0.89 | 192 · 38% fav · avg +0.44% · PF 1.76 |
| 100 | 423 · 36% fav · avg -0.05% · PF 0.92 | 193 · 38% fav · avg +0.44% · PF 1.72 | 337 · 37% fav · avg -0.02% · PF 0.96 | 157 · 39% fav · avg +0.49% · PF 1.95 |

## Candidate markets (4h breakout + trailing, net of own cost)

New markets audition with the exact live rule set — a candidate is added to the app only if net-positive in both periods.

| Candidate | Cost | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| XAG / USD · Silver | 0.05% | 97 · 34% fav · avg +0.02% · PF 1.02 | 44 · 34% fav · avg -0.33% · PF 0.81 | ❌ no net edge |
| USD / JPY | 0.03% | 92 · 42% fav · avg +0.09% · PF 1.37 | 38 · 29% fav · avg -0.08% · PF 0.48 | ❌ no net edge |
| AUD / USD | 0.03% | 92 · 25% fav · avg -0.15% · PF 0.55 | 47 · 30% fav · avg -0.05% · PF 0.81 | ❌ no net edge |
| USD / CAD | 0.03% | 88 · 32% fav · avg +0.01% · PF 1.03 | 52 · 52% fav · avg +0.09% · PF 2.07 | ✅ net edge — add |
| EUR / GBP | 0.03% | 71 · 34% fav · avg -0.05% · PF 0.78 | 41 · 22% fav · avg -0.09% · PF 0.37 | ❌ no net edge |
| Natural Gas | 0.08% | 108 · 39% fav · avg +0.16% · PF 1.10 | 36 · 31% fav · avg +0.22% · PF 1.13 | ✅ net edge — add |

## Scalp feasibility: Donchian breakout on 1-hour candles

Same strategy, 4× faster timeframe, 7 markets over up to 2 years. The question is not accuracy — it is whether the per-trade move survives realistic per-market round-trip costs. Faster timeframes shrink the move; costs stay constant.

| Variant | Train (gross) | Validate (gross) | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|---|
| 1h breakout, fixed exits | 1267 · 39% fav · avg +0.03% · PF 1.16 | 530 · 34% fav · avg +0.01% · PF 1.04 | 1267 · 36% fav · avg -0.02% · PF 0.92 | 530 · 32% fav · avg -0.04% · PF 0.83 | ❌ not viable net of costs |
| 1h breakout, trailing exits | 1267 · 39% fav · avg +0.05% · PF 1.21 | 530 · 36% fav · avg -0.01% · PF 0.96 | 1267 · 36% fav · avg +0.00% · PF 1.01 | 530 · 33% fav · avg -0.06% · PF 0.79 | ❌ not viable net of costs |

### Scalp rescue filters (1h breakout + trailing, net of costs)

Each filter attacks the reason scalping failed: too-small moves against fixed costs. A filter only counts if it turns the NET result positive in both periods.

| Filter | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| Session only (07–16 UTC) | 736 · 37% fav · avg +0.03% · PF 1.10 | 320 · 33% fav · avg -0.09% · PF 0.71 | ❌ not viable net of costs |
| High volatility only (ATR% > trailing avg) | 625 · 36% fav · avg +0.00% · PF 1.01 | 298 · 34% fav · avg -0.05% · PF 0.86 | ❌ not viable net of costs |
| 4h-edge markets only (GOLD, NAS100, SPX500) | 405 · 40% fav · avg +0.10% · PF 1.33 | 164 · 39% fav · avg -0.00% · PF 0.99 | ❌ not viable net of costs |
| All three combined | 122 · 39% fav · avg +0.15% · PF 1.44 | 62 · 44% fav · avg +0.06% · PF 1.17 | ✅ survives costs on 1h |
| Combo at HALF costs (best-case raw spreads) | 122 · 39% fav · avg +0.17% · PF 1.50 | 62 · 45% fav · avg +0.07% · PF 1.22 | ✅ viable IF costs halve |
| Combo at 2× modeled costs (widened spreads) | 122 · 39% fav · avg +0.12% · PF 1.32 | 62 · 40% fav · avg +0.02% · PF 1.06 | ✅ edge survives |
| Combo at 3× modeled costs (widened spreads) | 122 · 35% fav · avg +0.09% · PF 1.22 | 62 · 40% fav · avg -0.01% · PF 0.97 | ❌ edge gone — skip trades when spreads look like this |
| _Break-even cost multiple (validate)_ | — | — | gross edge ≈ 2.6× the modeled cost |

## Daily-candle breakout (slower, not faster)

Daily candles aggregated from the same history. Fewer, bigger trades — the direction where cost drag shrinks instead of grows.

| Lookback | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 20 | 255 · 34% fav · avg -0.21% · PF 0.82 | 105 · 48% fav · avg +1.24% · PF 2.00 | ❌ no net edge on daily |
| 55 | 148 · 39% fav · avg +0.06% · PF 1.05 | 67 · 48% fav · avg +1.87% · PF 2.93 | ✅ survives costs on daily |

## Exit grid — 4h breakout (edge markets: GOLD, NAS100, SPX500)

| stop / trail / window | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| **1.5 / 2 / 18 (live)** | 173 · 46% fav · avg +0.18% · PF 1.45 | 63 · 48% fav · avg +0.79% · PF 2.60 | baseline |
| 1.5 / 1.5 / 12 | 173 · 47% fav · avg +0.19% · PF 1.58 | 63 · 52% fav · avg +0.58% · PF 2.42 | · no improvement |
| 1.5 / 1.5 / 18 | 173 · 47% fav · avg +0.19% · PF 1.58 | 63 · 52% fav · avg +0.56% · PF 2.38 | · no improvement |
| 1.5 / 1.5 / 24 | 173 · 47% fav · avg +0.18% · PF 1.55 | 63 · 52% fav · avg +0.55% · PF 2.35 | · no improvement |
| 1.5 / 2 / 12 | 173 · 48% fav · avg +0.20% · PF 1.51 | 63 · 48% fav · avg +0.72% · PF 2.46 | · no improvement |
| 1.5 / 2 / 24 | 173 · 45% fav · avg +0.16% · PF 1.40 | 63 · 48% fav · avg +0.84% · PF 2.70 | · no improvement |
| 1.5 / 3 / 12 | 173 · 43% fav · avg +0.14% · PF 1.30 | 63 · 52% fav · avg +0.65% · PF 2.08 | · no improvement |
| 1.5 / 3 / 18 | 173 · 38% fav · avg +0.07% · PF 1.13 | 63 · 51% fav · avg +0.76% · PF 2.24 | · no improvement |
| 1.5 / 3 / 24 | 173 · 35% fav · avg -0.00% · PF 0.99 | 63 · 49% fav · avg +0.85% · PF 2.38 | ❌ not net-positive both periods |
| 2 / 1.5 / 12 | 173 · 47% fav · avg +0.19% · PF 1.58 | 63 · 52% fav · avg +0.56% · PF 2.34 | · no improvement |
| 2 / 1.5 / 18 | 173 · 47% fav · avg +0.19% · PF 1.58 | 63 · 52% fav · avg +0.54% · PF 2.30 | · no improvement |
| 2 / 1.5 / 24 | 173 · 47% fav · avg +0.18% · PF 1.55 | 63 · 52% fav · avg +0.53% · PF 2.27 | · no improvement |
| 2 / 2 / 12 | 173 · 50% fav · avg +0.21% · PF 1.50 | 63 · 48% fav · avg +0.66% · PF 2.20 | · no improvement |
| 2 / 2 / 18 | 173 · 47% fav · avg +0.19% · PF 1.45 | 63 · 48% fav · avg +0.72% · PF 2.29 | · no improvement |
| 2 / 2 / 24 | 173 · 46% fav · avg +0.16% · PF 1.39 | 63 · 48% fav · avg +0.77% · PF 2.38 | · no improvement |
| 2 / 3 / 12 | 173 · 46% fav · avg +0.12% · PF 1.23 | 63 · 52% fav · avg +0.53% · PF 1.72 | · no improvement |
| 2 / 3 / 18 | 173 · 40% fav · avg +0.03% · PF 1.06 | 63 · 51% fav · avg +0.61% · PF 1.80 | · no improvement |
| 2 / 3 / 24 | 173 · 38% fav · avg -0.05% · PF 0.92 | 63 · 49% fav · avg +0.70% · PF 1.92 | ❌ not net-positive both periods |

## Side split — 4h breakout (edge markets: GOLD, NAS100, SPX500) (live exits)

| Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| long | 136 · 50% fav · avg +0.28% · PF 1.83 | 36 · 50% fav · avg +0.84% · PF 2.71 | ✅ carries its weight |
| short | 37 · 30% fav · avg -0.17% · PF 0.74 | 27 · 44% fav · avg +0.72% · PF 2.46 | ❌ loses net in at least one period |

## Exit grid — daily swing-55 (pooled)

| stop / trail / window | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| **2 / 3 / 24 (live)** | 148 · 39% fav · avg +0.41% · PF 1.31 | 66 · 38% fav · avg +1.84% · PF 2.12 | baseline |
| 1.5 / 1.5 / 12 | 148 · 39% fav · avg -0.10% · PF 0.88 | 69 · 45% fav · avg +1.40% · PF 2.70 | ❌ not net-positive both periods |
| 1.5 / 1.5 / 18 | 148 · 39% fav · avg -0.07% · PF 0.91 | 69 · 45% fav · avg +1.38% · PF 2.68 | ❌ not net-positive both periods |
| 1.5 / 1.5 / 24 | 148 · 39% fav · avg -0.06% · PF 0.93 | 69 · 45% fav · avg +1.30% · PF 2.58 | ❌ not net-positive both periods |
| 1.5 / 2 / 12 | 148 · 40% fav · avg -0.11% · PF 0.90 | 68 · 49% fav · avg +1.81% · PF 2.94 | ❌ not net-positive both periods |
| 1.5 / 2 / 18 | 148 · 39% fav · avg +0.06% · PF 1.05 | 67 · 48% fav · avg +1.87% · PF 2.93 | · no improvement |
| 1.5 / 2 / 24 | 148 · 39% fav · avg +0.14% · PF 1.13 | 66 · 45% fav · avg +1.69% · PF 2.62 | · no improvement |
| 1.5 / 3 / 12 | 148 · 39% fav · avg -0.08% · PF 0.93 | 68 · 43% fav · avg +1.29% · PF 2.07 | ❌ not net-positive both periods |
| 1.5 / 3 / 18 | 148 · 34% fav · avg +0.12% · PF 1.10 | 67 · 37% fav · avg +1.16% · PF 1.89 | · no improvement |
| 1.5 / 3 / 24 | 148 · 31% fav · avg +0.16% · PF 1.13 | 66 · 36% fav · avg +0.98% · PF 1.68 | · no improvement |
| 2 / 1.5 / 12 | 148 · 39% fav · avg -0.12% · PF 0.86 | 69 · 45% fav · avg +1.39% · PF 2.66 | ❌ not net-positive both periods |
| 2 / 1.5 / 18 | 148 · 39% fav · avg -0.09% · PF 0.89 | 69 · 45% fav · avg +1.37% · PF 2.64 | ❌ not net-positive both periods |
| 2 / 1.5 / 24 | 148 · 39% fav · avg -0.08% · PF 0.91 | 69 · 45% fav · avg +1.29% · PF 2.54 | ❌ not net-positive both periods |
| 2 / 2 / 12 | 148 · 41% fav · avg -0.16% · PF 0.86 | 68 · 49% fav · avg +1.70% · PF 2.61 | ❌ not net-positive both periods |
| 2 / 2 / 18 | 148 · 41% fav · avg -0.01% · PF 0.99 | 67 · 48% fav · avg +1.75% · PF 2.61 | ❌ not net-positive both periods |
| 2 / 2 / 24 | 148 · 40% fav · avg +0.08% · PF 1.07 | 66 · 45% fav · avg +1.57% · PF 2.35 | · no improvement |
| 2 / 3 / 12 | 148 · 44% fav · avg -0.05% · PF 0.96 | 68 · 44% fav · avg +1.46% · PF 2.09 | ❌ not net-positive both periods |
| 2 / 3 / 18 | 148 · 41% fav · avg +0.22% · PF 1.17 | 67 · 39% fav · avg +2.05% · PF 2.38 | · no improvement |

## Side split — daily swing-55 (pooled) (live exits)

| Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| long | 114 · 41% fav · avg +0.74% · PF 1.62 | 35 · 46% fav · avg +4.16% · PF 4.32 | ✅ carries its weight |
| short | 34 · 32% fav · avg -0.67% · PF 0.65 | 31 · 29% fav · avg -0.77% · PF 0.63 | ❌ loses net in at least one period |

## Pyramiding the daily swing-55 (add to winners?)

Pre-registered refinement of the validated swing stream: add-on units fill at the close that first reaches the trigger, share the trail, and exit together. Returns are net % on total deployed notional under one simulator (the baseline row is re-simulated the same way, so rows are directly comparable). Adoption rule: a variant becomes an execution rule ONLY if it beats the no-adds baseline in BOTH periods with ≥30 validate trades. Honest caveat: adds raise open risk precisely when a trade is winning — the % edge must beat the baseline to justify that.

| Variant | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no adds (live baseline, re-simulated) | both | 148 · 43% fav · avg +0.66% · PF 1.41 | 69 · 36% fav · avg +0.76% · PF 1.39 | baseline |
| add ½ unit at +1×ATR | both | 148 · 42% fav · avg +0.15% · PF 1.08 | 69 · 32% fav · avg -0.01% · PF 0.99 | ❌ no improvement |
| add 1 unit at +1×ATR | both | 148 · 41% fav · avg -0.11% · PF 0.94 | 69 · 32% fav · avg -0.40% · PF 0.84 | ❌ no improvement |
| add ½ + ½ at +1 and +2×ATR | both | 148 · 39% fav · avg -0.25% · PF 0.87 | 69 · 32% fav · avg -0.45% · PF 0.81 | ❌ no improvement |
| no adds (live baseline, re-simulated) | ▲ longs | 114 · 48% fav · avg +1.43% · PF 2.10 | 35 · 40% fav · avg +2.03% · PF 2.34 | baseline |
| add ½ unit at +1×ATR | ▲ longs | 114 · 47% fav · avg +0.95% · PF 1.68 | 35 · 37% fav · avg +1.30% · PF 1.77 | ❌ no improvement |
| add 1 unit at +1×ATR | ▲ longs | 114 · 46% fav · avg +0.71% · PF 1.49 | 35 · 37% fav · avg +0.94% · PF 1.53 | ❌ no improvement |
| add ½ + ½ at +1 and +2×ATR | ▲ longs | 114 · 46% fav · avg +0.59% · PF 1.40 | 35 · 37% fav · avg +0.87% · PF 1.49 | ❌ no improvement |

## Trend-quality gate on the daily swing-55 (regime filter?)

Pre-registered refinement: entries only when the signal candle sits in a trend regime (EMA200 side and/or an ADX floor), scored under the live swing exit and net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. Honest caveat: a filter only removes trades — a better average on far fewer trades can still earn less in total, so weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 148 · 43% fav · avg +0.66% · PF 1.41 | 69 · 36% fav · avg +0.76% · PF 1.39 | baseline |
| EMA200-aligned (with-trend only) | both | 107 · 45% fav · avg +0.70% · PF 1.50 | 60 · 38% fav · avg +1.00% · PF 1.54 | ✅ beats baseline both periods — adopt as execution rule |
| ADX ≥ 20 (trend regime) | both | 97 · 36% fav · avg -0.08% · PF 0.96 | 52 · 38% fav · avg +1.17% · PF 1.55 | ❌ no improvement |
| ADX ≥ 25 (strong trend) | both | 67 · 33% fav · avg -0.34% · PF 0.83 | 35 · 43% fav · avg +0.92% · PF 1.44 | ❌ no improvement |
| EMA200-aligned AND ADX ≥ 20 | both | 71 · 39% fav · avg -0.03% · PF 0.98 | 45 · 42% fav · avg +1.75% · PF 1.91 | ❌ no improvement |
| no gate (live baseline, re-simulated) | ▲ longs | 114 · 48% fav · avg +1.43% · PF 2.10 | 35 · 40% fav · avg +2.03% · PF 2.34 | baseline |
| EMA200-aligned (with-trend only) | ▲ longs | 86 · 48% fav · avg +1.10% · PF 1.86 | 31 · 39% fav · avg +2.15% · PF 2.64 | ❌ no improvement |
| ADX ≥ 20 (trend regime) | ▲ longs | 72 · 38% fav · avg +0.54% · PF 1.32 | 24 · 42% fav · avg +2.96% · PF 2.99 | ⚠️ too few trades |
| ADX ≥ 25 (strong trend) | ▲ longs | 47 · 34% fav · avg +0.37% · PF 1.20 | 15 · 47% fav · avg +3.70% · PF 3.07 | ⚠️ too few trades |
| EMA200-aligned AND ADX ≥ 20 | ▲ longs | 55 · 38% fav · avg +0.09% · PF 1.06 | 21 · 43% fav · avg +3.72% · PF 4.34 | ⚠️ too few trades |

## Volume-confirmation gate on the daily swing-55

Pre-registered: the ledger buckets split live trades by volume confirmation, but buckets are a peek, not a test. This scores the walk-forward question with the live definition (signal-candle volume above its SMA), under the live swing exit, net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. The below-average row is a diagnostic only. A filter only removes trades — weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 148 · 43% fav · avg +0.66% · PF 1.41 | 69 · 36% fav · avg +0.76% · PF 1.39 | baseline |
| volume confirmed (candle vol > SMA — live definition) | both | 99 · 42% fav · avg +0.80% · PF 1.48 | 47 · 34% fav · avg +0.54% · PF 1.28 | ❌ no improvement |
| strong volume (ratio ≥ 1.5) | both | 45 · 49% fav · avg +1.57% · PF 1.73 | 19 · 32% fav · avg +2.83% · PF 2.61 | ⚠️ too few trades |
| below-average volume (diagnostic only, never a rule) | both | 48 · 42% fav · avg +0.20% · PF 1.14 | 22 · 41% fav · avg +1.25% · PF 1.59 | diagnostic |
| no gate (live baseline, re-simulated) | ▲ longs | 114 · 48% fav · avg +1.43% · PF 2.10 | 35 · 40% fav · avg +2.03% · PF 2.34 | baseline |
| volume confirmed (candle vol > SMA — live definition) | ▲ longs | 70 · 50% fav · avg +1.83% · PF 2.33 | 23 · 39% fav · avg +2.35% · PF 3.11 | ⚠️ too few trades |
| strong volume (ratio ≥ 1.5) | ▲ longs | 28 · 64% fav · avg +4.05% · PF 4.15 | 13 · 38% fav · avg +3.61% · PF 3.49 | ⚠️ too few trades |
| below-average volume (diagnostic only, never a rule) | ▲ longs | 43 · 44% fav · avg +0.60% · PF 1.50 | 12 · 42% fav · avg +1.42% · PF 1.62 | diagnostic |

## Entry-extension gate on the daily swing-55

Pre-registered: a 55-candle breakout can fire when price is already stretched far beyond its 20-day EMA — entering there chases a move that has largely run. Extension is measured in the trade's direction at the signal candle (dir × (close − EMA20) ÷ ATR14), under the live swing exit, net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. The highly-extended row is a diagnostic only. A filter only removes trades — weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 148 · 43% fav · avg +0.66% · PF 1.41 | 69 · 36% fav · avg +0.76% · PF 1.39 | baseline |
| extension ≤ 2×ATR beyond the 20-day EMA | both | 50 · 42% fav · avg -0.15% · PF 0.91 | 20 · 45% fav · avg +1.83% · PF 1.96 | ⚠️ too few trades |
| extension ≤ 3×ATR beyond the 20-day EMA | both | 131 · 43% fav · avg +0.53% · PF 1.34 | 56 · 32% fav · avg +0.43% · PF 1.21 | ❌ no improvement |
| highly extended, > 3×ATR (diagnostic only, never a rule) | both | 17 · 41% fav · avg +1.70% · PF 1.81 | 13 · 54% fav · avg +2.19% · PF 2.32 | diagnostic |
| no gate (live baseline, re-simulated) | ▲ longs | 114 · 48% fav · avg +1.43% · PF 2.10 | 35 · 40% fav · avg +2.03% · PF 2.34 | baseline |
| extension ≤ 2×ATR beyond the 20-day EMA | ▲ longs | 43 · 49% fav · avg +0.43% · PF 1.32 | 13 · 46% fav · avg +2.03% · PF 2.10 | ⚠️ too few trades |
| extension ≤ 3×ATR beyond the 20-day EMA | ▲ longs | 100 · 48% fav · avg +1.16% · PF 1.90 | 28 · 36% fav · avg +1.47% · PF 1.92 | ⚠️ too few trades |
| highly extended, > 3×ATR (diagnostic only, never a rule) | ▲ longs | 14 · 50% fav · avg +3.32% · PF 3.53 | 7 · 57% fav · avg +4.28% · PF 4.60 | diagnostic |

## Trail-multiplier robustness of the daily swing-55

Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. The live swing exit trails at 3×ATR behind the best close; the same trades are re-run with only that multiplier moved. Read-out rule, fixed in advance: if the 3× row and its neighbours (2.5×, 4×) perform broadly alike in the validate period, the exit choice is robust; if 3× alone stands far above sharply worse neighbours, the validated edge leans on one tuned knob and is flagged fragile. The trade count is the same in every row — only exits differ.

| Trail | Train (net) | Validate (net) | Note |
|---|---|---|---|
| 2×ATR | 148 · 39% fav · avg +0.58% · PF 1.38 | 69 · 41% fav · avg +0.68% · PF 1.39 |  |
| 2.5×ATR | 148 · 41% fav · avg +0.67% · PF 1.42 | 69 · 42% fav · avg +0.92% · PF 1.52 |  |
| 3×ATR | 148 · 43% fav · avg +0.66% · PF 1.41 | 69 · 36% fav · avg +0.76% · PF 1.39 | live rule |
| 4×ATR | 148 · 47% fav · avg +0.77% · PF 1.49 | 69 · 36% fav · avg +0.61% · PF 1.29 |  |

## Cost robustness — funded swing-55 longs (fragility report)

How much spread-widening the validated edge absorbs. Pre-registered as a report only: no rule ships from it. Modeled per-market round-trip costs are the baseline (1×); live spreads at news times can run multiples of that.

| Cost assumption | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 1× modeled cost | 114 · 48% fav · avg +1.43% · PF 2.10 | 35 · 40% fav · avg +2.03% · PF 2.34 | ✅ edge survives |
| 2× modeled cost | 114 · 48% fav · avg +1.39% · PF 2.06 | 35 · 40% fav · avg +1.99% · PF 2.30 | ✅ edge survives |
| 3× modeled cost | 114 · 47% fav · avg +1.35% · PF 2.01 | 35 · 40% fav · avg +1.95% · PF 2.25 | ✅ edge survives |
| 5× modeled cost | 114 · 47% fav · avg +1.27% · PF 1.93 | 35 · 40% fav · avg +1.87% · PF 2.16 | ✅ edge survives |
| _Break-even cost multiple (validate)_ | — | gross 35 · 40% fav · avg +2.07% · PF 2.39 | edge ≈ 52× the modeled cost |

## Cost robustness — funded early-swing (20d) longs (fragility report)

The thinnest funded daily edge, under the same spread-widening sweep as the swing-55 block above. Pre-registered as a report only: no rule ships from it, and the early-swing alert only gains a measured discipline line from numbers published here.

| Cost assumption | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 1× modeled cost | 169 · 43% fav · avg +0.39% · PF 1.30 | 53 · 45% fav · avg +1.31% · PF 1.81 | ✅ edge survives |
| 2× modeled cost | 169 · 43% fav · avg +0.35% · PF 1.26 | 53 · 43% fav · avg +1.26% · PF 1.77 | ✅ edge survives |
| 3× modeled cost | 169 · 43% fav · avg +0.31% · PF 1.23 | 53 · 43% fav · avg +1.22% · PF 1.73 | ✅ edge survives |
| 5× modeled cost | 169 · 42% fav · avg +0.23% · PF 1.16 | 53 · 43% fav · avg +1.14% · PF 1.66 | ✅ edge survives |
| _Break-even cost multiple (validate)_ | — | gross 53 · 45% fav · avg +1.35% · PF 1.85 | edge ≈ 32× the modeled cost |

## WTI deep-dive

4849 4h candles (2023-10-01 → 2026-12-01), 985 daily. Three-way split (tune / select / confirm); a candidate must be net-positive in ALL segments with ≥15 confirm trades. 14 variants tested — with this many looks at one market, treat even a triple pass as a paper candidate, not a funded stream.

| Variant | Tune (net) | Select (net) | Confirm (net) | Verdict |
|---|---|---|---|---|
| 4h breakout-20 | 124 · 31% fav · avg -0.24% · PF 0.73 | 61 · 31% fav · avg -0.21% · PF 0.77 | 54 · 37% fav · avg +0.79% · PF 1.55 | ❌ fails at least one segment |
| 4h breakout-20 longs | 66 · 26% fav · avg -0.40% · PF 0.55 | 36 · 33% fav · avg -0.07% · PF 0.93 | 31 · 39% fav · avg +1.58% · PF 2.21 | ❌ fails at least one segment |
| 4h breakout-55 | 75 · 25% fav · avg -0.52% · PF 0.49 | 27 · 22% fav · avg -0.26% · PF 0.70 | 38 · 34% fav · avg +1.09% · PF 1.75 | ❌ fails at least one segment |
| 4h breakout-55 longs | 36 · 22% fav · avg -0.49% · PF 0.47 | 15 · 20% fav · avg +0.26% · PF 1.38 | 23 · 39% fav · avg +2.11% · PF 2.91 | ❌ fails at least one segment |
| 4h breakout-55 shorts | 39 · 28% fav · avg -0.54% · PF 0.50 | 12 · 25% fav · avg -0.90% · PF 0.18 | 15 · 27% fav · avg -0.49% · PF 0.75 | ❌ fails at least one segment |
| 4h breakout-100 | 48 · 29% fav · avg -0.41% · PF 0.55 | 17 · 29% fav · avg +0.15% · PF 1.20 | 27 · 30% fav · avg +1.32% · PF 1.95 | ❌ fails at least one segment |
| 4h breakout-100 longs | 21 · 24% fav · avg -0.28% · PF 0.61 | 10 · 30% fav · avg +0.65% · PF 1.88 | 17 · 29% fav · avg +2.34% · PF 3.04 | ❌ fails at least one segment |
| 4h breakout-55 NY session (12-20 UTC) | 10 · 30% fav · avg -0.54% · PF 0.47 | 6 · 50% fav · avg +1.94% · PF 6.41 | 7 · 43% fav · avg +0.50% · PF 1.46 | ❌ fails at least one segment |
| 4h filtered cross | 11 · 18% fav · avg -0.38% · PF 0.51 | 3 · 100% fav · avg +0.91% · PF ∞ | 4 · 50% fav · avg -0.32% · PF 0.67 | ❌ fails at least one segment |
| daily breakout-20 | 21 · 33% fav · avg -0.95% · PF 0.48 | 11 · 36% fav · avg -0.22% · PF 0.89 | 10 · 50% fav · avg +4.52% · PF 2.20 | ❌ fails at least one segment |
| daily breakout-20 longs | 11 · 27% fav · avg -0.68% · PF 0.58 | 6 · 50% fav · avg +1.02% · PF 1.61 | 6 · 50% fav · avg +7.70% · PF 4.05 | ❌ fails at least one segment |
| daily breakout-55 (swing exits) | 10 · 40% fav · avg -0.09% · PF 0.95 | 4 · 50% fav · avg -0.05% · PF 0.97 | 6 · 50% fav · avg +14.49% · PF 4.35 | ❌ fails at least one segment |
| daily breakout-55 longs (swing exits) | 5 · 80% fav · avg +3.18% · PF 14.90 | 2 · 50% fav · avg +2.25% · PF 4.03 | 3 · 100% fav · avg +37.63% · PF ∞ | ❌ fails at least one segment |
| daily breakout-100 | 6 · 33% fav · avg -1.14% · PF 0.13 | 4 · 25% fav · avg -1.86% · PF 0.30 | 3 · 33% fav · avg +10.07% · PF 3.56 | ❌ fails at least one segment |

## WTI intraday scalp + EIA conditioning

Insufficient 1h history (0 candles) — skipped. When the count is 0 this is usually a data-plan limit, not a market gap: FMP answers 1-hour CLUSD requests with HTTP 402/403 on plans without intraday commodity history (the job log shows the per-chunk errors). The study runs automatically on the next research pass once 1h WTI data is available.

## AI meta-label experiment

A logistic model trained on the 346 train-period baseline signals (features: side, RSI, ADX, volume ratio, trend distance, ATR%) predicts the probability a signal ends favorable. Judged on the 162 untouched validate-period signals.

| Threshold | Train (kept signals) | Validate (kept signals) |
|---|---|---|
| p ≥ 0.5 | 45 · 51% fav · avg +0.21% · PF 1.45 | 26 · 42% fav · avg -0.29% · PF 0.71 |
| p ≥ 0.55 | 14 · 29% fav · avg -0.41% · PF 0.47 | 17 · 24% fav · avg -0.96% · PF 0.37 |
| p ≥ 0.6 | 5 · 20% fav · avg -1.67% · PF 0.05 | 14 · 21% fav · avg -1.39% · PF 0.14 |
| p ≥ 0.65 | 1 · 0% fav · avg -2.89% · PF 0.00 | 6 · 33% fav · avg -0.26% · PF 0.60 |

**Verdict: ❌ does not pass out-of-sample** — the model is NOT published or used. Train-period fit did not survive on unseen data.

## Overall (all markets pooled)

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 68 · 38% fav · avg -0.00% · PF 0.99 | 21 · 43% fav · avg -0.24% · PF 0.68 |
| Unfiltered baseline | 346 · 39% fav · avg +0.01% · PF 1.03 | 162 · 40% fav · avg +0.01% · PF 1.01 |
| Filtered + trailing exit | 68 · 35% fav · avg +0.12% · PF 1.23 | 21 · 38% fav · avg -0.10% · PF 0.89 |

### Verdicts (by average move per signal)

- **Filters vs baseline**: train worse, validate worse → ❌ does NOT hold up out-of-sample
- **Trailing exit vs fixed exit**: train better, validate better → ✅ holds up out-of-sample

_Educational research, not financial advice. Past performance does not predict future results._
