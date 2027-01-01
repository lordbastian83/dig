# LordBastian Signal Generator — walk-forward research

Generated 2027-01-01T06:41:19.648Z · 3y of 4h candles via FMP · train = first 70% of each market's history, validate = last 30% (out-of-sample).

A variant only counts as an improvement if it beats its comparator in **both** periods — train-only wins are fitted noise.

Enrichment coverage: funding 4/4 · fng 3253 · econ 1014 · usd ok · btc ok

## BTC / USD

6631 candles, 2023-12-23 → 2027-01-01, split at 2026-02-03

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 11 · 27% fav · avg -0.30% · PF 0.66 | 5 · 20% fav · avg -0.50% · PF 0.10 |
| Unfiltered baseline | 79 · 34% fav · avg -0.21% · PF 0.76 | 32 · 34% fav · avg +0.00% · PF 1.01 |
| Filtered + trailing exit | 11 · 45% fav · avg +0.33% · PF 1.29 | 5 · 20% fav · avg -0.47% · PF 0.22 |

## XAU / USD · Gold

4634 candles, 2023-12-25 → 2026-12-31, split at 2026-02-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 17 · 35% fav · avg -0.13% · PF 0.75 | 4 · 50% fav · avg +0.45% · PF 2.29 |
| Unfiltered baseline | 57 · 44% fav · avg +0.04% · PF 1.10 | 26 · 31% fav · avg -0.15% · PF 0.77 |
| Filtered + trailing exit | 17 · 35% fav · avg -0.20% · PF 0.72 | 4 · 50% fav · avg +0.07% · PF 1.19 |

## US30 · Dow (DIA proxy)

1506 candles, 2023-12-26 → 2026-12-31, split at 2026-02-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 2 · 50% fav · avg -0.35% · PF 0.48 | 2 · 0% fav · avg -0.76% · PF 0.00 |
| Unfiltered baseline | 8 · 50% fav · avg -0.20% · PF 0.55 | 7 · 57% fav · avg +0.51% · PF 3.37 |
| Filtered + trailing exit | 2 · 50% fav · avg -0.17% · PF 0.80 | 2 · 0% fav · avg -1.02% · PF 0.00 |

## NAS100 · Nasdaq (QQQ proxy)

1506 candles, 2023-12-26 → 2026-12-31, split at 2026-02-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 0 signals | 1 · 100% fav · avg +0.58% · PF ∞ |
| Unfiltered baseline | 15 · 53% fav · avg +0.40% · PF 2.20 | 7 · 57% fav · avg +0.67% · PF 2.98 |
| Filtered + trailing exit | 0 signals | 1 · 0% fav · avg -0.68% · PF 0.00 |

## SPX500 · S&P (SPY proxy)

1506 candles, 2023-12-26 → 2026-12-31, split at 2026-02-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 2 · 50% fav · avg -0.56% · PF 0.08 | 2 · 100% fav · avg +1.73% · PF ∞ |
| Unfiltered baseline | 9 · 33% fav · avg -0.31% · PF 0.50 | 11 · 45% fav · avg +0.27% · PF 1.96 |
| Filtered + trailing exit | 2 · 50% fav · avg -0.07% · PF 0.86 | 2 · 100% fav · avg +3.37% · PF ∞ |

## GBP / USD · Cable

4715 candles, 2023-12-24 → 2026-12-31, split at 2026-02-04

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 9 · 56% fav · avg +0.16% · PF 3.07 | 1 · 100% fav · avg +0.09% · PF ∞ |
| Unfiltered baseline | 51 · 37% fav · avg +0.02% · PF 1.21 | 23 · 43% fav · avg -0.01% · PF 0.92 |
| Filtered + trailing exit | 9 · 22% fav · avg -0.13% · PF 0.19 | 1 · 100% fav · avg +0.12% · PF ∞ |

## EUR / USD

4712 candles, 2023-12-24 → 2026-12-31, split at 2026-02-04

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 9 · 33% fav · avg -0.04% · PF 0.67 | 1 · 0% fav · avg -0.31% · PF 0.00 |
| Unfiltered baseline | 44 · 39% fav · avg +0.02% · PF 1.24 | 32 · 34% fav · avg +0.00% · PF 1.03 |
| Filtered + trailing exit | 9 · 33% fav · avg +0.09% · PF 1.45 | 1 · 0% fav · avg -0.31% · PF 0.00 |

## WTI Crude Oil

4641 candles, 2023-12-25 → 2026-12-31, split at 2026-02-06

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 12 · 33% fav · avg -0.27% · PF 0.60 | 4 · 50% fav · avg -0.27% · PF 0.72 |
| Unfiltered baseline | 66 · 42% fav · avg +0.16% · PF 1.39 | 23 · 48% fav · avg +0.08% · PF 1.08 |
| Filtered + trailing exit | 12 · 25% fav · avg -0.14% · PF 0.84 | 4 · 50% fav · avg +0.39% · PF 1.27 |

## Alternative entry families (pooled)

| Strategy | Train | Validate | Verdict |
|---|---|---|---|
| Donchian-55 breakout, fixed exits | 600 · 40% fav · avg +0.06% · PF 1.14 | 234 · 35% fav · avg +0.02% · PF 1.03 | ✅ positive in BOTH periods |
| Donchian-55 breakout, trailing exits | 600 · 37% fav · avg -0.01% · PF 0.98 | 234 · 33% fav · avg +0.30% · PF 1.42 | ❌ no out-of-sample edge |
| Funding-extreme mean reversion, fixed | 0 signals | 17 · 41% fav · avg +0.02% · PF 1.02 | ❌ no out-of-sample edge |
| Funding-extreme mean reversion, trailing | 0 signals | 17 · 29% fav · avg -0.22% · PF 0.82 | ❌ no out-of-sample edge |
| **Breakout trailing, NET of per-market costs** | 600 · 35% fav · avg -0.06% · PF 0.89 | 234 · 33% fav · avg +0.25% · PF 1.33 | ❌ costs eat the edge |

## Breakout + trailing, per market (net of that market's cost)

| Market | Cost | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| BTC / USD | 0.10% | 122 · 30% fav · avg -0.27% · PF 0.76 | 44 · 27% fav · avg -0.10% · PF 0.92 | ❌ no net edge |
| XAU / USD · Gold | 0.05% | 104 · 48% fav · avg +0.27% · PF 1.78 | 32 · 44% fav · avg +0.42% · PF 1.64 | ✅ net edge |
| US30 · Dow (DIA proxy) | 0.02% | 30 · 30% fav · avg -0.10% · PF 0.84 | 16 · 13% fav · avg -0.49% · PF 0.41 | ❌ no net edge |
| NAS100 · Nasdaq (QQQ proxy) | 0.02% | 34 · 44% fav · avg +0.12% · PF 1.20 | 13 · 46% fav · avg +1.23% · PF 3.77 | ✅ net edge |
| SPX500 · S&P (SPY proxy) | 0.02% | 37 · 41% fav · avg +0.20% · PF 1.49 | 14 · 36% fav · avg +0.29% · PF 1.55 | ✅ net edge |
| GBP / USD · Cable | 0.03% | 93 · 37% fav · avg -0.03% · PF 0.87 | 38 · 26% fav · avg -0.07% · PF 0.58 | ❌ no net edge |
| EUR / USD | 0.03% | 87 · 32% fav · avg -0.00% · PF 0.99 | 36 · 39% fav · avg -0.05% · PF 0.73 | ❌ no net edge |
| WTI Crude Oil | 0.05% | 93 · 25% fav · avg -0.42% · PF 0.56 | 41 · 34% fav · avg +1.00% · PF 1.71 | ❌ no net edge |

Per-market edge status published to edge-status.json — alerts for ❌ markets carry an informational-only warning.

## Donchian lookback grid (breakout + trailing, net of costs)

| Lookback | All markets: train | validate | Non-crypto only: train | validate |
|---|---|---|---|---|
| 20 | 981 · 38% fav · avg -0.00% · PF 1.00 | 406 · 35% fav · avg +0.05% · PF 1.07 | 787 · 37% fav · avg +0.01% · PF 1.02 | 317 · 39% fav · avg +0.20% · PF 1.34 |
| 55 | 600 · 35% fav · avg -0.06% · PF 0.89 | 234 · 33% fav · avg +0.25% · PF 1.33 | 478 · 36% fav · avg -0.01% · PF 0.98 | 190 · 34% fav · avg +0.33% · PF 1.53 |
| 100 | 435 · 38% fav · avg +0.01% · PF 1.02 | 183 · 34% fav · avg +0.28% · PF 1.42 | 344 · 39% fav · avg +0.04% · PF 1.10 | 151 · 37% fav · avg +0.41% · PF 1.78 |

## Candidate markets (4h breakout + trailing, net of own cost)

New markets audition with the exact live rule set — a candidate is added to the app only if net-positive in both periods.

| Candidate | Cost | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| XAG / USD · Silver | 0.05% | 102 · 33% fav · avg -0.06% · PF 0.94 | 42 · 31% fav · avg -0.55% · PF 0.62 | ❌ no net edge |
| USD / JPY | 0.03% | 93 · 41% fav · avg +0.07% · PF 1.30 | 38 · 29% fav · avg -0.10% · PF 0.36 | ❌ no net edge |
| AUD / USD | 0.03% | 91 · 29% fav · avg -0.07% · PF 0.76 | 46 · 26% fav · avg -0.13% · PF 0.50 | ❌ no net edge |
| USD / CAD | 0.03% | 91 · 31% fav · avg -0.08% · PF 0.59 | 48 · 54% fav · avg +0.09% · PF 2.29 | ❌ no net edge |
| EUR / GBP | 0.03% | 72 · 36% fav · avg -0.02% · PF 0.88 | 41 · 17% fav · avg -0.10% · PF 0.28 | ❌ no net edge |
| Natural Gas | 0.08% | 110 · 40% fav · avg +0.46% · PF 1.28 | 32 · 31% fav · avg -0.34% · PF 0.80 | ❌ no net edge |

## Scalp feasibility: Donchian breakout on 1-hour candles

Same strategy, 4× faster timeframe, 7 markets over up to 2 years. The question is not accuracy — it is whether the per-trade move survives realistic per-market round-trip costs. Faster timeframes shrink the move; costs stay constant.

| Variant | Train (gross) | Validate (gross) | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|---|
| 1h breakout, fixed exits | 1257 · 39% fav · avg +0.04% · PF 1.19 | 536 · 33% fav · avg -0.00% · PF 0.98 | 1257 · 36% fav · avg -0.01% · PF 0.94 | 536 · 32% fav · avg -0.05% · PF 0.81 | ❌ not viable net of costs |
| 1h breakout, trailing exits | 1257 · 38% fav · avg +0.05% · PF 1.21 | 535 · 36% fav · avg +0.01% · PF 1.03 | 1257 · 35% fav · avg +0.00% · PF 1.00 | 535 · 33% fav · avg -0.04% · PF 0.86 | ❌ not viable net of costs |

### Scalp rescue filters (1h breakout + trailing, net of costs)

Each filter attacks the reason scalping failed: too-small moves against fixed costs. A filter only counts if it turns the NET result positive in both periods.

| Filter | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| Session only (07–16 UTC) | 726 · 37% fav · avg +0.02% · PF 1.08 | 316 · 33% fav · avg -0.07% · PF 0.80 | ❌ not viable net of costs |
| High volatility only (ATR% > trailing avg) | 630 · 35% fav · avg -0.01% · PF 0.96 | 285 · 36% fav · avg +0.02% · PF 1.05 | ❌ not viable net of costs |
| 4h-edge markets only (GOLD, NAS100, SPX500) | 395 · 39% fav · avg +0.09% · PF 1.30 | 166 · 36% fav · avg -0.06% · PF 0.83 | ❌ not viable net of costs |
| All three combined | 117 · 36% fav · avg +0.13% · PF 1.35 | 63 · 46% fav · avg +0.09% · PF 1.27 | ✅ survives costs on 1h |
| Combo at HALF costs (best-case raw spreads) | 117 · 37% fav · avg +0.14% · PF 1.41 | 63 · 46% fav · avg +0.11% · PF 1.33 | ✅ viable IF costs halve |
| Combo at 2× modeled costs (widened spreads) | 117 · 36% fav · avg +0.09% · PF 1.24 | 63 · 43% fav · avg +0.06% · PF 1.16 | ✅ edge survives |
| Combo at 3× modeled costs (widened spreads) | 117 · 33% fav · avg +0.06% · PF 1.14 | 63 · 43% fav · avg +0.02% · PF 1.06 | ✅ edge survives |
| _Break-even cost multiple (validate)_ | — | — | gross edge ≈ 3.7× the modeled cost |

## Daily-candle breakout (slower, not faster)

Daily candles aggregated from the same history. Fewer, bigger trades — the direction where cost drag shrinks instead of grows.

| Lookback | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 20 | 259 · 36% fav · avg -0.01% · PF 0.99 | 99 · 47% fav · avg +0.90% · PF 1.67 | ❌ no net edge on daily |
| 55 | 152 · 41% fav · avg +0.26% · PF 1.25 | 64 · 47% fav · avg +1.30% · PF 2.22 | ✅ survives costs on daily |

## Exit grid — 4h breakout (edge markets: GOLD, NAS100, SPX500)

| stop / trail / window | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| **1.5 / 2 / 18 (live)** | 175 · 46% fav · avg +0.23% · PF 1.55 | 59 · 42% fav · avg +0.57% · PF 1.97 | baseline |
| 1.5 / 1.5 / 12 | 175 · 47% fav · avg +0.23% · PF 1.69 | 59 · 47% fav · avg +0.36% · PF 1.74 | · no improvement |
| 1.5 / 1.5 / 18 | 175 · 47% fav · avg +0.23% · PF 1.68 | 59 · 47% fav · avg +0.35% · PF 1.72 | · no improvement |
| 1.5 / 1.5 / 24 | 175 · 47% fav · avg +0.22% · PF 1.66 | 59 · 47% fav · avg +0.33% · PF 1.69 | · no improvement |
| 1.5 / 2 / 12 | 175 · 48% fav · avg +0.25% · PF 1.62 | 59 · 42% fav · avg +0.47% · PF 1.80 | · no improvement |
| 1.5 / 2 / 24 | 175 · 45% fav · avg +0.21% · PF 1.51 | 59 · 42% fav · avg +0.62% · PF 2.06 | · no improvement |
| 1.5 / 3 / 12 | 175 · 43% fav · avg +0.17% · PF 1.35 | 59 · 47% fav · avg +0.42% · PF 1.62 | · no improvement |
| 1.5 / 3 / 18 | 175 · 38% fav · avg +0.10% · PF 1.19 | 59 · 46% fav · avg +0.54% · PF 1.77 | · no improvement |
| 1.5 / 3 / 24 | 175 · 35% fav · avg +0.06% · PF 1.10 | 59 · 44% fav · avg +0.57% · PF 1.81 | · no improvement |
| 2 / 1.5 / 12 | 175 · 47% fav · avg +0.23% · PF 1.69 | 59 · 47% fav · avg +0.34% · PF 1.69 | · no improvement |
| 2 / 1.5 / 18 | 175 · 47% fav · avg +0.23% · PF 1.68 | 59 · 47% fav · avg +0.33% · PF 1.67 | · no improvement |
| 2 / 1.5 / 24 | 175 · 47% fav · avg +0.22% · PF 1.66 | 59 · 47% fav · avg +0.32% · PF 1.64 | · no improvement |
| 2 / 2 / 12 | 175 · 50% fav · avg +0.25% · PF 1.63 | 59 · 42% fav · avg +0.39% · PF 1.58 | · no improvement |
| 2 / 2 / 18 | 175 · 47% fav · avg +0.23% · PF 1.55 | 59 · 42% fav · avg +0.49% · PF 1.74 | · no improvement |
| 2 / 2 / 24 | 175 · 46% fav · avg +0.21% · PF 1.50 | 59 · 42% fav · avg +0.54% · PF 1.81 | · no improvement |
| 2 / 3 / 12 | 175 · 46% fav · avg +0.15% · PF 1.28 | 59 · 47% fav · avg +0.25% · PF 1.29 | · no improvement |
| 2 / 3 / 18 | 175 · 41% fav · avg +0.06% · PF 1.10 | 59 · 46% fav · avg +0.36% · PF 1.41 | · no improvement |
| 2 / 3 / 24 | 175 · 38% fav · avg +0.01% · PF 1.02 | 59 · 44% fav · avg +0.39% · PF 1.44 | · no improvement |

## Side split — 4h breakout (edge markets: GOLD, NAS100, SPX500) (live exits)

| Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| long | 139 · 50% fav · avg +0.34% · PF 1.99 | 30 · 43% fav · avg +0.55% · PF 1.87 | ✅ carries its weight |
| short | 36 · 28% fav · avg -0.20% · PF 0.70 | 29 · 41% fav · avg +0.59% · PF 2.10 | ❌ loses net in at least one period |

## Exit grid — daily swing-55 (pooled)

| stop / trail / window | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| **2 / 3 / 24 (live)** | 152 · 39% fav · avg +0.43% · PF 1.31 | 64 · 39% fav · avg +1.43% · PF 1.83 | baseline |
| 1.5 / 1.5 / 12 | 152 · 41% fav · avg +0.07% · PF 1.09 | 66 · 42% fav · avg +1.24% · PF 2.36 | · no improvement |
| 1.5 / 1.5 / 18 | 152 · 41% fav · avg +0.10% · PF 1.12 | 65 · 42% fav · avg +1.23% · PF 2.33 | · no improvement |
| 1.5 / 1.5 / 24 | 152 · 41% fav · avg +0.11% · PF 1.13 | 65 · 42% fav · avg +1.15% · PF 2.24 | · no improvement |
| 1.5 / 2 / 12 | 152 · 41% fav · avg +0.17% · PF 1.16 | 66 · 48% fav · avg +1.34% · PF 2.32 | · no improvement |
| 1.5 / 2 / 18 | 152 · 41% fav · avg +0.26% · PF 1.25 | 64 · 47% fav · avg +1.30% · PF 2.22 | · no improvement |
| 1.5 / 2 / 24 | 152 · 40% fav · avg +0.34% · PF 1.33 | 64 · 44% fav · avg +1.05% · PF 1.91 | · no improvement |
| 1.5 / 3 / 12 | 152 · 40% fav · avg +0.13% · PF 1.11 | 66 · 44% fav · avg +0.88% · PF 1.70 | · no improvement |
| 1.5 / 3 / 18 | 152 · 35% fav · avg +0.22% · PF 1.18 | 64 · 39% fav · avg +0.68% · PF 1.49 | · no improvement |
| 1.5 / 3 / 24 | 152 · 33% fav · avg +0.25% · PF 1.20 | 64 · 38% fav · avg +0.55% · PF 1.37 | · no improvement |
| 2 / 1.5 / 12 | 152 · 41% fav · avg +0.05% · PF 1.06 | 66 · 42% fav · avg +1.23% · PF 2.32 | · no improvement |
| 2 / 1.5 / 18 | 152 · 41% fav · avg +0.08% · PF 1.09 | 65 · 42% fav · avg +1.22% · PF 2.29 | · no improvement |
| 2 / 1.5 / 24 | 152 · 41% fav · avg +0.09% · PF 1.11 | 65 · 42% fav · avg +1.13% · PF 2.20 | · no improvement |
| 2 / 2 / 12 | 152 · 43% fav · avg +0.12% · PF 1.11 | 66 · 48% fav · avg +1.22% · PF 2.07 | · no improvement |
| 2 / 2 / 18 | 152 · 42% fav · avg +0.20% · PF 1.18 | 64 · 47% fav · avg +1.17% · PF 1.98 | · no improvement |
| 2 / 2 / 24 | 152 · 41% fav · avg +0.29% · PF 1.26 | 64 · 44% fav · avg +0.92% · PF 1.72 | · no improvement |
| 2 / 3 / 12 | 152 · 45% fav · avg +0.12% · PF 1.10 | 66 · 45% fav · avg +1.04% · PF 1.75 | · no improvement |
| 2 / 3 / 18 | 152 · 41% fav · avg +0.29% · PF 1.22 | 64 · 41% fav · avg +1.59% · PF 2.02 | · no improvement |

## Side split — daily swing-55 (pooled) (live exits)

| Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| long | 118 · 41% fav · avg +0.58% · PF 1.48 | 26 · 42% fav · avg +4.93% · PF 4.85 | ✅ carries its weight |
| short | 34 · 35% fav · avg -0.13% · PF 0.93 | 38 · 37% fav · avg -0.96% · PF 0.52 | ❌ loses net in at least one period |

## Pyramiding the daily swing-55 (add to winners?)

Pre-registered refinement of the validated swing stream: add-on units fill at the close that first reaches the trigger, share the trail, and exit together. Returns are net % on total deployed notional under one simulator (the baseline row is re-simulated the same way, so rows are directly comparable). Adoption rule: a variant becomes an execution rule ONLY if it beats the no-adds baseline in BOTH periods with ≥30 validate trades. Honest caveat: adds raise open risk precisely when a trade is winning — the % edge must beat the baseline to justify that.

| Variant | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no adds (live baseline, re-simulated) | both | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | baseline |
| add ½ unit at +1×ATR | both | 152 · 41% fav · avg +0.11% · PF 1.06 | 68 · 37% fav · avg -0.20% · PF 0.91 | ❌ no improvement |
| add 1 unit at +1×ATR | both | 152 · 40% fav · avg -0.15% · PF 0.92 | 68 · 35% fav · avg -0.59% · PF 0.77 | ❌ no improvement |
| add ½ + ½ at +1 and +2×ATR | both | 152 · 39% fav · avg -0.29% · PF 0.85 | 68 · 35% fav · avg -0.61% · PF 0.76 | ❌ no improvement |
| no adds (live baseline, re-simulated) | ▲ longs | 118 · 47% fav · avg +1.17% · PF 1.88 | 26 · 38% fav · avg +2.19% · PF 2.38 | baseline |
| add ½ unit at +1×ATR | ▲ longs | 118 · 46% fav · avg +0.69% · PF 1.48 | 26 · 35% fav · avg +1.40% · PF 1.78 | ⚠️ too few trades |
| add 1 unit at +1×ATR | ▲ longs | 118 · 45% fav · avg +0.45% · PF 1.30 | 26 · 35% fav · avg +1.01% · PF 1.53 | ⚠️ too few trades |
| add ½ + ½ at +1 and +2×ATR | ▲ longs | 118 · 44% fav · avg +0.34% · PF 1.23 | 26 · 35% fav · avg +0.99% · PF 1.53 | ⚠️ too few trades |

## Trend-quality gate on the daily swing-55 (regime filter?)

Pre-registered refinement: entries only when the signal candle sits in a trend regime (EMA200 side and/or an ADX floor), scored under the live swing exit and net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. Honest caveat: a filter only removes trades — a better average on far fewer trades can still earn less in total, so weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | baseline |
| EMA200-aligned (with-trend only) | both | 109 · 45% fav · avg +1.15% · PF 1.90 | 60 · 40% fav · avg +0.67% · PF 1.32 | ✅ beats baseline both periods — adopt as execution rule |
| ADX ≥ 20 (trend regime) | both | 100 · 36% fav · avg -0.07% · PF 0.97 | 54 · 41% fav · avg +0.79% · PF 1.36 | ❌ no improvement |
| ADX ≥ 25 (strong trend) | both | 65 · 34% fav · avg -0.19% · PF 0.90 | 41 · 46% fav · avg +1.01% · PF 1.46 | ❌ no improvement |
| EMA200-aligned AND ADX ≥ 20 | both | 72 · 42% fav · avg +0.76% · PF 1.53 | 48 · 44% fav · avg +1.14% · PF 1.53 | ✅ beats baseline both periods — adopt as execution rule |
| no gate (live baseline, re-simulated) | ▲ longs | 118 · 47% fav · avg +1.17% · PF 1.88 | 26 · 38% fav · avg +2.19% · PF 2.38 | baseline |
| EMA200-aligned (with-trend only) | ▲ longs | 88 · 47% fav · avg +1.24% · PF 1.98 | 23 · 35% fav · avg +2.02% · PF 2.32 | ⚠️ too few trades |
| ADX ≥ 20 (trend regime) | ▲ longs | 75 · 36% fav · avg +0.23% · PF 1.13 | 18 · 39% fav · avg +3.05% · PF 2.95 | ⚠️ too few trades |
| ADX ≥ 25 (strong trend) | ▲ longs | 46 · 35% fav · avg +0.58% · PF 1.33 | 12 · 42% fav · avg +3.92% · PF 2.84 | ⚠️ too few trades |
| EMA200-aligned AND ADX ≥ 20 | ▲ longs | 56 · 39% fav · avg +0.48% · PF 1.31 | 16 · 38% fav · avg +3.49% · PF 3.52 | ⚠️ too few trades |

## Volume-confirmation gate on the daily swing-55

Pre-registered: the ledger buckets split live trades by volume confirmation, but buckets are a peek, not a test. This scores the walk-forward question with the live definition (signal-candle volume above its SMA), under the live swing exit, net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. The below-average row is a diagnostic only. A filter only removes trades — weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | baseline |
| volume confirmed (candle vol > SMA — live definition) | both | 101 · 42% fav · avg +0.65% · PF 1.38 | 47 · 36% fav · avg +0.44% · PF 1.21 | ❌ no improvement |
| strong volume (ratio ≥ 1.5) | both | 48 · 48% fav · avg +1.10% · PF 1.51 | 17 · 29% fav · avg +2.06% · PF 2.01 | ⚠️ too few trades |
| below-average volume (diagnostic only, never a rule) | both | 50 · 42% fav · avg +0.44% · PF 1.29 | 21 · 43% fav · avg +0.87% · PF 1.43 | diagnostic |
| no gate (live baseline, re-simulated) | ▲ longs | 118 · 47% fav · avg +1.17% · PF 1.88 | 26 · 38% fav · avg +2.19% · PF 2.38 | baseline |
| volume confirmed (candle vol > SMA — live definition) | ▲ longs | 72 · 47% fav · avg +1.26% · PF 1.90 | 17 · 41% fav · avg +3.20% · PF 4.04 | ⚠️ too few trades |
| strong volume (ratio ≥ 1.5) | ▲ longs | 30 · 60% fav · avg +2.47% · PF 2.70 | 10 · 40% fav · avg +5.20% · PF 5.56 | ⚠️ too few trades |
| below-average volume (diagnostic only, never a rule) | ▲ longs | 45 · 44% fav · avg +0.85% · PF 1.69 | 9 · 33% fav · avg +0.28% · PF 1.11 | diagnostic |

## Entry-extension gate on the daily swing-55

Pre-registered: a 55-candle breakout can fire when price is already stretched far beyond its 20-day EMA — entering there chases a move that has largely run. Extension is measured in the trade's direction at the signal candle (dir × (close − EMA20) ÷ ATR14), under the live swing exit, net of modeled cost. Adoption rule: a gate becomes an execution rule ONLY if it beats the no-gate baseline in BOTH periods with ≥30 validate trades. The highly-extended row is a diagnostic only. A filter only removes trades — weigh n as well as avg.

| Gate | Side | Train (net) | Validate (net) | Verdict |
|---|---|---|---|---|
| no gate (live baseline, re-simulated) | both | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | baseline |
| extension ≤ 2×ATR beyond the 20-day EMA | both | 52 · 40% fav · avg -0.28% · PF 0.85 | 16 · 44% fav · avg +2.16% · PF 1.98 | ⚠️ too few trades |
| extension ≤ 3×ATR beyond the 20-day EMA | both | 135 · 42% fav · avg +0.72% · PF 1.46 | 55 · 35% fav · avg -0.23% · PF 0.90 | ❌ no improvement |
| highly extended, > 3×ATR (diagnostic only, never a rule) | both | 17 · 41% fav · avg -0.06% · PF 0.97 | 13 · 54% fav · avg +3.97% · PF 3.39 | diagnostic |
| no gate (live baseline, re-simulated) | ▲ longs | 118 · 47% fav · avg +1.17% · PF 1.88 | 26 · 38% fav · avg +2.19% · PF 2.38 | baseline |
| extension ≤ 2×ATR beyond the 20-day EMA | ▲ longs | 46 · 46% fav · avg +0.23% · PF 1.15 | 8 · 50% fav · avg +3.82% · PF 3.42 | ⚠️ too few trades |
| extension ≤ 3×ATR beyond the 20-day EMA | ▲ longs | 104 · 46% fav · avg +1.17% · PF 1.88 | 20 · 35% fav · avg +1.57% · PF 1.96 | ⚠️ too few trades |
| highly extended, > 3×ATR (diagnostic only, never a rule) | ▲ longs | 14 · 50% fav · avg +1.18% · PF 1.90 | 6 · 50% fav · avg +4.24% · PF 4.05 | diagnostic |

## Trail-multiplier robustness of the daily swing-55

Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. The live swing exit trails at 3×ATR behind the best close; the same trades are re-run with only that multiplier moved. Read-out rule, fixed in advance: if the 3× row and its neighbours (2.5×, 4×) perform broadly alike in the validate period, the exit choice is robust; if 3× alone stands far above sharply worse neighbours, the validated edge leans on one tuned knob and is flagged fragile. The trade count is the same in every row — only exits differ.

| Trail | Train (net) | Validate (net) | Note |
|---|---|---|---|
| 2×ATR | 152 · 38% fav · avg +0.45% · PF 1.30 | 68 · 43% fav · avg +0.70% · PF 1.38 |  |
| 2.5×ATR | 152 · 41% fav · avg +0.64% · PF 1.40 | 68 · 43% fav · avg +0.75% · PF 1.41 |  |
| 3×ATR | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | live rule |
| 4×ATR | 152 · 46% fav · avg +0.69% · PF 1.43 | 68 · 41% fav · avg +0.50% · PF 1.22 |  |

## Trail-multiplier robustness of the early-swing 20d

Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. The live early-swing exit trails at 2×ATR behind the best close (initial 1.5×ATR stop, 18-day window); the same raw 20-day Donchian entries are re-run with only that multiplier moved. Read-out rule, fixed in advance: if the 2× row and its neighbours (1.5×, 2.5×) perform broadly alike in the validate period, the exit choice is robust; if 2× alone stands far above sharply worse neighbours, the thinner early edge leans on one tuned knob and is flagged fragile. The trade count is the same in every row — only exits differ.

| Trail | Train (net) | Validate (net) | Note |
|---|---|---|---|
| 1.5×ATR | 259 · 35% fav · avg -0.04% · PF 0.97 | 106 · 47% fav · avg +0.53% · PF 1.34 |  |
| 2×ATR | 259 · 37% fav · avg +0.02% · PF 1.01 | 106 · 49% fav · avg +0.79% · PF 1.52 | live rule |
| 2.5×ATR | 259 · 38% fav · avg +0.05% · PF 1.04 | 106 · 50% fav · avg +0.75% · PF 1.46 |  |
| 3×ATR | 259 · 37% fav · avg +0.05% · PF 1.03 | 106 · 48% fav · avg +0.60% · PF 1.34 |  |

## Entry-lookback robustness of the daily swing-55

Pre-registered as a robustness report, never an adoption decision: no rule change can come from it. The live swing enters on a 55-day Donchian breakout; the same live exits (2×ATR stop, 3×ATR trail, 24-day window) are re-run with only the entry lookback moved. Read-out rule, fixed in advance: if the 55 row and its neighbours (45, 70) perform broadly alike in the validate period, the entry choice is robust; if 55 alone stands far above sharply worse neighbours, the validated edge leans on one tuned knob and is flagged fragile. Each row fires its own trade set, so counts differ by construction — compare per-trade nets, not totals. (The 4h lookback grid above asks the same question of the 4h stream with its generic trailing exit; this one is the funded daily stream with its grid-validated live exits.)

| Lookback | Train (net) | Validate (net) | Note |
|---|---|---|---|
| 35d | 194 · 43% fav · avg +0.65% · PF 1.42 | 83 · 45% fav · avg +1.07% · PF 1.62 |  |
| 45d | 171 · 45% fav · avg +0.79% · PF 1.50 | 73 · 41% fav · avg +1.27% · PF 1.73 |  |
| 55d | 152 · 42% fav · avg +0.63% · PF 1.39 | 68 · 38% fav · avg +0.57% · PF 1.27 | live rule |
| 70d | 127 · 44% fav · avg +0.68% · PF 1.46 | 59 · 42% fav · avg +0.97% · PF 1.50 |  |

## Cost robustness — funded swing-55 longs (fragility report)

How much spread-widening the validated edge absorbs. Pre-registered as a report only: no rule ships from it. Modeled per-market round-trip costs are the baseline (1×); live spreads at news times can run multiples of that.

| Cost assumption | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 1× modeled cost | 118 · 47% fav · avg +1.17% · PF 1.88 | 26 · 38% fav · avg +2.19% · PF 2.38 | ✅ edge survives |
| 2× modeled cost | 118 · 47% fav · avg +1.13% · PF 1.84 | 26 · 38% fav · avg +2.15% · PF 2.34 | ✅ edge survives |
| 3× modeled cost | 118 · 46% fav · avg +1.09% · PF 1.80 | 26 · 38% fav · avg +2.11% · PF 2.30 | ✅ edge survives |
| 5× modeled cost | 118 · 46% fav · avg +1.02% · PF 1.72 | 26 · 38% fav · avg +2.03% · PF 2.21 | ✅ edge survives |
| _Break-even cost multiple (validate)_ | — | gross 26 · 38% fav · avg +2.23% · PF 2.43 | edge ≈ 57× the modeled cost |

## Cost robustness — funded early-swing (20d) longs (fragility report)

The thinnest funded daily edge, under the same spread-widening sweep as the swing-55 block above. Pre-registered as a report only: no rule ships from it, and the early-swing alert only gains a measured discipline line from numbers published here.

| Cost assumption | Train (net) | Validate (net) | Verdict |
|---|---|---|---|
| 1× modeled cost | 171 · 44% fav · avg +0.53% · PF 1.41 | 45 · 42% fav · avg +0.98% · PF 1.54 | ✅ edge survives |
| 2× modeled cost | 171 · 44% fav · avg +0.48% · PF 1.38 | 45 · 40% fav · avg +0.94% · PF 1.51 | ✅ edge survives |
| 3× modeled cost | 171 · 43% fav · avg +0.44% · PF 1.34 | 45 · 40% fav · avg +0.90% · PF 1.48 | ✅ edge survives |
| 5× modeled cost | 171 · 43% fav · avg +0.36% · PF 1.27 | 45 · 40% fav · avg +0.81% · PF 1.42 | ✅ edge survives |
| _Break-even cost multiple (validate)_ | — | gross 45 · 42% fav · avg +1.02% · PF 1.57 | edge ≈ 24× the modeled cost |

## WTI deep-dive

4979 4h candles (2023-10-01 → 2026-12-31), 1011 daily. Three-way split (tune / select / confirm); a candidate must be net-positive in ALL segments with ≥15 confirm trades. 14 variants tested — with this many looks at one market, treat even a triple pass as a paper candidate, not a funded stream.

| Variant | Tune (net) | Select (net) | Confirm (net) | Verdict |
|---|---|---|---|---|
| 4h breakout-20 | 128 · 30% fav · avg -0.26% · PF 0.71 | 60 · 32% fav · avg +0.56% · PF 1.65 | 58 · 38% fav · avg -0.02% · PF 0.99 | ❌ fails at least one segment |
| 4h breakout-20 longs | 69 · 26% fav · avg -0.41% · PF 0.55 | 35 · 34% fav · avg +1.27% · PF 2.52 | 32 · 41% fav · avg +0.22% · PF 1.16 | ❌ fails at least one segment |
| 4h breakout-55 | 76 · 25% fav · avg -0.53% · PF 0.48 | 29 · 24% fav · avg +1.32% · PF 2.64 | 38 · 34% fav · avg -0.08% · PF 0.94 | ❌ fails at least one segment |
| 4h breakout-55 longs | 37 · 22% fav · avg -0.51% · PF 0.45 | 17 · 24% fav · avg +2.89% · PF 5.80 | 22 · 36% fav · avg +0.08% · PF 1.06 | ❌ fails at least one segment |
| 4h breakout-55 shorts | 39 · 28% fav · avg -0.54% · PF 0.50 | 12 · 25% fav · avg -0.90% · PF 0.18 | 16 · 31% fav · avg -0.30% · PF 0.84 | ❌ fails at least one segment |
| 4h breakout-100 | 48 · 29% fav · avg -0.41% · PF 0.55 | 20 · 30% fav · avg +2.32% · PF 4.16 | 25 · 32% fav · avg -0.31% · PF 0.79 | ❌ fails at least one segment |
| 4h breakout-100 longs | 21 · 24% fav · avg -0.28% · PF 0.61 | 13 · 31% fav · avg +3.87% · PF 6.50 | 14 · 29% fav · avg -0.29% · PF 0.77 | ❌ fails at least one segment |
| 4h breakout-55 NY session (12-20 UTC) | 10 · 30% fav · avg -0.54% · PF 0.47 | 6 · 50% fav · avg +1.94% · PF 6.41 | 7 · 43% fav · avg +0.50% · PF 1.46 | ❌ fails at least one segment |
| 4h filtered cross | 11 · 18% fav · avg -0.38% · PF 0.51 | 3 · 100% fav · avg +0.91% · PF ∞ | 4 · 50% fav · avg -0.32% · PF 0.67 | ❌ fails at least one segment |
| daily breakout-20 | 21 · 33% fav · avg -0.95% · PF 0.48 | 13 · 38% fav · avg +2.73% · PF 2.37 | 10 · 40% fav · avg -0.23% · PF 0.95 | ❌ fails at least one segment |
| daily breakout-20 longs | 11 · 27% fav · avg -0.68% · PF 0.58 | 8 · 50% fav · avg +5.50% · PF 4.09 | 4 · 50% fav · avg +2.09% · PF 1.76 | ❌ fails at least one segment |
| daily breakout-55 (swing exits) | 10 · 40% fav · avg -0.09% · PF 0.95 | 6 · 67% fav · avg +18.17% · PF 16.61 | 6 · 33% fav · avg -4.18% · PF 0.26 | ❌ fails at least one segment |
| daily breakout-55 longs (swing exits) | 5 · 80% fav · avg +3.18% · PF 14.90 | 4 · 75% fav · avg +28.43% · PF 77.38 | 1 · 100% fav · avg +3.70% · PF ∞ | ❌ fails at least one segment |
| daily breakout-100 | 6 · 33% fav · avg -1.14% · PF 0.13 | 6 · 33% fav · avg +5.07% · PF 3.06 | 2 · 0% fav · avg -6.81% · PF 0.00 | ❌ fails at least one segment |

## WTI intraday scalp + EIA conditioning

Insufficient 1h history (0 candles) — skipped. When the count is 0 this is usually a data-plan limit, not a market gap: FMP answers 1-hour CLUSD requests with HTTP 402/403 on plans without intraday commodity history (the job log shows the per-chunk errors). The study runs automatically on the next research pass once 1h WTI data is available.

## AI meta-label experiment

A logistic model trained on the 329 train-period baseline signals (features: side, RSI, ADX, volume ratio, trend distance, ATR%) predicts the probability a signal ends favorable. Judged on the 161 untouched validate-period signals.

| Threshold | Train (kept signals) | Validate (kept signals) |
|---|---|---|
| p ≥ 0.5 | 37 · 49% fav · avg +0.21% · PF 1.74 | 20 · 45% fav · avg -0.06% · PF 0.93 |
| p ≥ 0.55 | 10 · 30% fav · avg -0.55% · PF 0.11 | 5 · 20% fav · avg -0.77% · PF 0.33 |
| p ≥ 0.6 | 1 · 0% fav · avg -0.27% · PF 0.00 | 1 · 100% fav · avg +1.86% · PF ∞ |
| p ≥ 0.65 | 0 signals | 1 · 100% fav · avg +1.86% · PF ∞ |

**Verdict: ❌ does not pass out-of-sample** — the model is NOT published or used. Train-period fit did not survive on unseen data.

## Overall (all markets pooled)

| Variant | Train | Validate |
|---|---|---|
| Filtered rules (fixed exit) | 62 · 37% fav · avg -0.16% · PF 0.69 | 20 · 45% fav · avg +0.03% · PF 1.05 |
| Unfiltered baseline | 329 · 40% fav · avg +0.00% · PF 1.00 | 161 · 40% fav · avg +0.06% · PF 1.13 |
| Filtered + trailing exit | 62 · 34% fav · avg -0.04% · PF 0.94 | 20 · 40% fav · avg +0.17% · PF 1.25 |

### Verdicts (by average move per signal)

- **Filters vs baseline**: train worse, validate worse → ❌ does NOT hold up out-of-sample
- **Trailing exit vs fixed exit**: train better, validate better → ✅ holds up out-of-sample

_Educational research, not financial advice. Past performance does not predict future results._
