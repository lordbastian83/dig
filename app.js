/* BudSignal — page logic: data fetching, rendering, charts. All indicator
   math and signal rules live in engine.js (shared with the Telegram
   notifier) so the site and the alerts can never disagree. */

(() => {
  'use strict';

  const E = globalThis.BudSignalEngine;
  const CANDLE_MS = E.CFG.CANDLE_MS;
  const CANDLE_LIMIT = 1000;     // ~166 days of 4h candles
  const VISIBLE = 120;           // candles drawn on the chart

  // kind 'crypto' loads keyless from Binance/Coinbase; kind 'market' (metals,
  // indices, FX) loads from FMP or Twelve Data with the user's own API key.
  // ETH / SOL / XRP removed by owner request (BTC is the only crypto kept).
  const ASSETS = {
    BTC:    { kind: 'crypto', tab: 'BTC',     pair: 'BTC / USD',        binance: 'BTCUSDT',  kraken: 'XBTUSD', fmp: 'BTCUSD', demoPrice: 64000, demoSeed: 42 },
    GOLD:   { kind: 'market', tab: 'GOLD',    pair: 'XAU / USD · Gold',   fmp: 'XAUUSD', td: 'XAU/USD', demoPrice: 2700,  demoSeed: 5 },
    US30:   { kind: 'market', tab: 'US30',    pair: 'US30 · Dow (DIA proxy)',   fmp: 'DIA',   td: 'DJI',     demoPrice: 44000, demoSeed: 13 },
    NAS100: { kind: 'market', tab: 'NAS100',  pair: 'NAS100 · Nasdaq (QQQ proxy)', fmp: 'QQQ',  td: 'NDX',     demoPrice: 21000, demoSeed: 31 },
    SPX500: { kind: 'market', tab: 'SPX500',  pair: 'SPX500 · S&P (SPY proxy)',   fmp: 'SPY',  td: 'SPX',     demoPrice: 6000,  demoSeed: 17 },
    GBPUSD: { kind: 'market', tab: 'GBP/USD', pair: 'GBP / USD · Cable',  fmp: 'GBPUSD', td: 'GBP/USD', demoPrice: 1.27,  demoSeed: 21 },
    EURUSD: { kind: 'market', tab: 'EUR/USD', pair: 'EUR / USD',          fmp: 'EURUSD', td: 'EUR/USD', demoPrice: 1.08,  demoSeed: 9 },
    OIL:    { kind: 'market', tab: 'OIL',     pair: 'WTI Crude Oil',      fmp: 'CLUSD',  td: 'WTI/USD', demoPrice: 78,    demoSeed: 25 },
  };

  const FMP_KEY_STORE = 'budsignal-fmp-key';
  const TD_KEY_STORE = 'budsignal-td-key';

  // Account settings drive position sizing in the trade plan and the paper
  // account. Defaults match the owner's live account: £3,500, 1% per trade.
  const ACCT_STORE = 'budsignal-acct-gbp';
  const RISK_STORE = 'budsignal-risk-pct';
  const acctGbp = () => { const v = parseFloat(localStorage.getItem(ACCT_STORE)); return v > 0 ? v : 3500; };
  const riskPct = () => { const v = parseFloat(localStorage.getItem(RISK_STORE)); return v > 0 && v <= 5 ? v : 1; };

  let currentAsset = localStorage.getItem('budsignal-asset');
  if (!ASSETS[currentAsset]) currentAsset = 'BTC';

  const COLORS = {
    // Vault Money reskin — must stay in lockstep with the token block at
    // the end of styles.css (canvas charts cannot read CSS variables here).
    up: '#2cc1a0', down: '#ef4444',
    ema20: '#38bdf8', ema50: '#8f9bb0',
    line: '#dcb64a', lineWash: 'rgba(220, 182, 74, 0.10)',
    grid: '#1a2335', baseline: '#26334d',
    muted: '#64748b', ink: '#e8edf6', surface: '#0f1523',
  };

  const $ = (id) => document.getElementById(id);

  const fmtUsd = (v, digits = 0) =>
    v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  // Adaptive decimals so sub-dollar assets (XRP) and FX stay readable.
  const fmtPrice = (v) => fmtUsd(v, v >= 1000 ? 0 : v >= 10 ? 2 : 4);
  // Signed £ display. Whole pounds normally, but sub-pound values keep
  // pence so a sign never sits on a rounded zero ("−£0"); a true zero
  // after rounding drops the sign entirely.
  const fmtGbpSigned = (v) => {
    const d = Math.abs(v) < 0.995 ? 2 : 0;
    const s = fmtUsd(Math.abs(v), d);
    if (parseFloat(s.replace(/,/g, '')) === 0) return '£0';
    return (v >= 0 ? '+£' : '−£') + s;
  };
  // The numeric value fmtGbpSigned displays, at the same precision, so a
  // total summed from these can never disagree with the cells on screen.
  const gbpAsDisplayed = (v) => (Math.abs(v) < 0.995 ? Math.round(v * 100) / 100 : Math.round(v));
  const fmtPct = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const fmtTime = (t) => {
    const d = new Date(t);
    return d.toISOString().slice(0, 16).replace('T', ' ');
  };
  const fmtClock = (t) => new Date(t).toISOString().slice(11, 16);
  // FX / index / commodity CFDs trade Sun ~22:00 UTC to Fri ~22:00 UTC.
  // In between, every non-crypto panel must say "weekend", not "session
  // closed" — a terminal claiming Tokyo is open on a Saturday is lying.
  const isMarketWeekend = (t = Date.now()) => {
    const d = new Date(t);
    const day = d.getUTCDay(), h = d.getUTCHours();
    return day === 6 || (day === 5 && h >= 22) || (day === 0 && h < 22);
  };

  /* ---------------- data ---------------- */

  // Desk feed: candles the repo's own workflow publishes hourly with the
  // secret key, so every visitor is live with NO browser key. The browser
  // key remains an optional booster (forming-candle freshness + lookup).
  const CANDLES_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/candles.json';
  let deskFeed = { t: 0, data: null };
  const unpack = (rows) => rows.map((k) => ({ t: k[0], o: k[1], h: k[2], l: k[3], c: k[4], v: k[5] }));
  async function loadDeskFeed() {
    if (deskFeed.data && Date.now() - deskFeed.t < 5 * 60 * 1000) return deskFeed.data;
    try {
      const r = await fetch(`${CANDLES_URL}?v=${Math.floor(Date.now() / 300000)}`, { signal: AbortSignal.timeout(9000) });
      if (r.ok) { deskFeed = { t: Date.now(), data: await r.json() }; return deskFeed.data; }
    } catch (e) { /* not published yet / offline */ }
    return deskFeed.data;
  }
  const feedAge = (d) => {
    const m = Math.round((Date.now() - d.updated) / 60000);
    return m < 90 ? `${m}m` : `${(m / 60).toFixed(1)}h`;
  };

  async function fetchCandles(asset) {
    const cfg = ASSETS[asset];

    if (cfg.kind === 'market') {
      const fmpKey = localStorage.getItem(FMP_KEY_STORE);
      const tdKey = localStorage.getItem(TD_KEY_STORE);
      if (fmpKey) {
        try { return await fetchFmp(cfg, fmpKey); } catch (e) { /* fall through */ }
      }
      if (tdKey) {
        try { return await fetchTwelveData(cfg, tdKey); } catch (e) { /* fall through */ }
      }
      const feed = await loadDeskFeed();
      if (feed?.h4?.[asset]?.length) {
        // publish age says our pipeline ran; the LAST CANDLE's age says how
        // current the data actually is — upstream intraday feeds lag hours
        // behind in thin sessions, and the label must not hide that
        const rows = unpack(feed.h4[asset]);
        const lastT = rows[rows.length - 1].t;
        const lag = Date.now() - lastT > 3 * 3600000 ? ` · last candle ${relTime(lastT)}` : '';
        return { source: `desk feed (published ${feedAge(feed)} ago${lag})`, candles: rows };
      }
      return {
        source: fmpKey || tdKey
          ? 'demo data (data-provider request failed — check your API key and plan; figures are illustrative only)'
          : 'demo data — desk feed unreachable and no API key set; figures are illustrative only',
        candles: demoCandles(cfg.demoPrice, cfg.demoSeed),
      };
    }

    // Binance kline row: [openTime, open, high, low, close, volume, ...]
    try {
      const r = await fetch(
        `https://api.binance.com/api/v3/klines?symbol=${cfg.binance}&interval=4h&limit=${CANDLE_LIMIT}`,
        { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rows = await r.json();
      return {
        source: `Binance (${asset}/USDT, live)`,
        candles: rows.map((k) => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })),
      };
    } catch (e) { /* fall through */ }

    // Kraken: native 4h (240-min) candles, CORS-enabled, not geo-blocked
    // where Binance is. Row: [t, o, h, l, c, vwap, volume, count].
    try {
      const r = await fetch(
        `https://api.kraken.com/0/public/OHLC?pair=${cfg.kraken}&interval=240`,
        { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.error?.length) throw new Error(j.error[0]);
      const key = Object.keys(j.result).find((k) => k !== 'last');
      return {
        source: `Kraken (${asset}/USD, live)`,
        candles: j.result[key].map((k) => ({ t: k[0] * 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[6] })),
      };
    } catch (e) { /* fall through */ }

    // last chance: FMP also lists major crypto pairs
    const fmpKey = localStorage.getItem(FMP_KEY_STORE);
    if (fmpKey) {
      try { return await fetchFmp(cfg, fmpKey); } catch (e) { /* fall through */ }
    }

    return {
      source: 'demo data (exchange APIs unreachable — figures are illustrative only)',
      candles: demoCandles(cfg.demoPrice, cfg.demoSeed),
    };
  }

  // FMP intraday chart. Keys issued after the 2025 API revamp only work on
  // /stable/ endpoints (legacy /api/v3/ returns 403 for them) — try stable
  // first, fall back to v3 for older keys.
  async function fetchFmp(cfg, key) {
    const now = Date.now();
    const day = (x) => new Date(x).toISOString().slice(0, 10);
    const range = `from=${day(now - 170 * 86400000)}&to=${day(now)}&apikey=${encodeURIComponent(key)}`;
    const urls = [
      `https://financialmodelingprep.com/stable/historical-chart/4hour?symbol=${encodeURIComponent(cfg.fmp)}&${range}`,
      `https://financialmodelingprep.com/api/v3/historical-chart/4hour/${encodeURIComponent(cfg.fmp)}?${range}`,
    ];
    let lastErr = 'no data';
    for (const url of urls) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (!Array.isArray(j) || !j.length) throw new Error((j && (j['Error Message'] || j.message)) || 'no data');
        const candles = j.map((v) => ({
          t: Date.parse(v.date.replace(' ', 'T') + 'Z'),
          o: +v.open, h: +v.high, l: +v.low, c: +v.close,
          v: v.volume != null ? +v.volume : 0,
        })).sort((a, b) => a.t - b.t).slice(-CANDLE_LIMIT);
        return { source: `FMP (${cfg.fmp}, live)`, candles };
      } catch (e) { lastErr = e.message; }
    }
    throw new Error(lastErr);
  }

  // Twelve Data time_series: values[] newest-first; FX/index rows may omit volume.
  async function fetchTwelveData(cfg, key) {
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(cfg.td)}` +
      `&interval=4h&outputsize=${CANDLE_LIMIT}&apikey=${encodeURIComponent(key)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    if (j.status === 'error' || !Array.isArray(j.values)) throw new Error(j.message || 'no data');
    const candles = j.values.map((v) => ({
      t: Date.parse(v.datetime.includes(' ') ? v.datetime.replace(' ', 'T') + 'Z' : v.datetime + 'T00:00:00Z'),
      o: +v.open, h: +v.high, l: +v.low, c: +v.close,
      v: v.volume != null ? +v.volume : 0,
    })).reverse();
    return { source: `Twelve Data (${cfg.td}, live)`, candles };
  }

  // Deterministic random walk so the page still demonstrates itself offline.
  function demoCandles(basePrice, seed) {
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const out = [];
    let t = Date.now() - CANDLE_LIMIT * CANDLE_MS;
    let price = basePrice;
    let drift = 0;
    for (let i = 0; i < CANDLE_LIMIT; i++) {
      if (i % 40 === 0) drift = (rand() - 0.5) * 0.004;
      const o = price;
      // gentle pull toward the base price so a long walk stays plausible —
      // without it a lucky seed drifted EUR/USD to $2.07 in "demo" mode
      const revert = (basePrice / price - 1) * 0.01;
      const shock = (rand() - 0.5) * 0.02 + drift + revert;
      const c = o * (1 + shock);
      const h = Math.max(o, c) * (1 + rand() * 0.006);
      const l = Math.min(o, c) * (1 - rand() * 0.006);
      const v = 800 + rand() * 1200;
      out.push({ t, o, h, l, c, v });
      price = c;
      t += CANDLE_MS;
    }
    return out;
  }

  /* ---------------- price chart ---------------- */

  const chart = {
    canvas: null, ctx: null,
    candles: [], ind: null, signals: [],
    view: null, listenersBound: false,
  };

  function setupChart(candles, ind, signals, breakout) {
    chart.canvas = $('chart');
    chart.ctx = chart.canvas.getContext('2d');
    // keep the screen-reader label on the market actually shown — the
    // static HTML label predates the multi-market tabs
    chart.canvas.setAttribute('aria-label', `${ASSETS[currentAsset]?.pair || currentAsset} 4-hour candlestick chart with EMA 20 and EMA 50 overlays and signal markers. Details available in the track record table below.`);
    chart.candles = candles;
    chart.ind = ind;
    chart.signals = signals;
    chart.breakout = breakout || [];
    drawChart();
    if (!chart.listenersBound) {
      window.addEventListener('resize', () => { drawChart(); drawEquity(); });
      chart.canvas.addEventListener('mousemove', onChartHover);
      chart.canvas.addEventListener('mouseleave', hideTooltip);
      chart.listenersBound = true;
    }
  }

  function drawChart(hoverIdx = null) {
    const { canvas, ctx, candles, ind, signals } = chart;
    if (!candles.length) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    ctx.clearRect(0, 0, W, H);

    const start = Math.max(0, candles.length - VISIBLE);
    const view = candles.slice(start);
    const padR = 72, padT = 12, padB = 26, padL = 6;
    const plotW = W - padL - padR, plotH = H - padT - padB;

    let lo = Infinity, hi = -Infinity;
    for (const c of view) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); }
    // reserve room to the right for the 24h volatility cone (6 × 4h slots)
    const FUT = 6;
    const lastIdx = candles.length - 1;
    const coneAtr = ind.atr[lastIdx];
    if (coneAtr != null) {
      hi = Math.max(hi, candles[lastIdx].c + coneAtr * Math.sqrt(FUT));
      lo = Math.min(lo, candles[lastIdx].c - coneAtr * Math.sqrt(FUT));
    }
    const span = (hi - lo) || 1;
    lo -= span * 0.05; hi += span * 0.05;

    const slots = view.length + FUT;
    const x = (i) => padL + ((i - start) + 0.5) * (plotW / slots);
    const y = (p) => padT + (1 - (p - lo) / (hi - lo)) * plotH;
    chart.view = { start, x, y, padL, padR, padT, padB, plotW, plotH, lo, hi, W, H, slots };

    // gridlines + right price axis, clean steps
    const step = niceStep((hi - lo) / 5);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
      const yy = y(p);
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(W - padR, yy); ctx.stroke();
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'left';
      ctx.fillText(fmtPrice(p), W - padR + 8, yy);
    }

    // time axis: one label roughly every 24 candles
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < view.length; i += 24) {
      const cx = x(start + i);
      if (cx < 34) continue; // a centered label this close to the edge would clip
      const d = new Date(view[i].t);
      const label = `${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCDate()}`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(label, cx, H - padB + 8);
    }

    // Forward volatility cone: the honest forecast. It says where price is
    // LIKELY to be over the next 24h (±1×ATR·√t band), never which way it
    // goes — the size of the move is forecastable, the direction is not.
    if (coneAtr != null) {
      const c0 = candles[lastIdx].c;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x(lastIdx), y(c0));
      for (let k = 1; k <= FUT; k++) ctx.lineTo(x(lastIdx + k), y(c0 + coneAtr * Math.sqrt(k)));
      for (let k = FUT; k >= 1; k--) ctx.lineTo(x(lastIdx + k), y(c0 - coneAtr * Math.sqrt(k)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 176, 0, 0.06)';
      ctx.fill();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(255, 176, 0, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.muted;
      ctx.font = '9.5px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('±1σ 24H', x(lastIdx + FUT), y(c0 + coneAtr * Math.sqrt(FUT)) - 3);
      ctx.restore();
    }

    // trade levels for the latest visible signal: entry / stop / target lines
    // from the signal candle to the right edge, so the setup is readable on
    // the chart itself. Drawn under the candles.
    const latest = signals.length ? signals[signals.length - 1] : null;
    if (latest && latest.i >= start && (latest.outcome === 'open' || candles.length - 1 - latest.i <= E.CFG.EVAL_CANDLES)) {
      const x0 = x(latest.i);
      const levels = [
        { p: latest.target, color: COLORS.up, label: 'Target' },
        { p: latest.entry, color: COLORS.muted, label: 'Entry' },
        { p: latest.stop, color: COLORS.down, label: 'Stop' },
      ];
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      for (const lvl of levels) {
        if (lvl.p < lo || lvl.p > hi) continue;
        const yy = y(lvl.p);
        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(W - padR, yy); ctx.stroke();
        ctx.fillStyle = COLORS.muted;
        ctx.fillText(lvl.label, W - padR - 4, yy - 2);
      }
      ctx.restore();
    }

    // candles — thin bodies with a surface gap between neighbors
    const slot = plotW / slots;
    const bodyW = Math.min(24, Math.max(2, Math.floor(slot) - 2));
    for (let i = 0; i < view.length; i++) {
      const c = view[i];
      const cx = x(start + i);
      const col = c.c >= c.o ? COLORS.up : COLORS.down;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, y(c.h)); ctx.lineTo(cx, y(c.l)); ctx.stroke();
      const top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, Math.max(1, bot - top));
    }

    // EMA overlays — 2px lines
    drawSeries(ctx, chart.ind.emaFast, start, view.length, x, y, COLORS.ema20);
    drawSeries(ctx, chart.ind.emaSlow, start, view.length, x, y, COLORS.ema50);

    // signal markers: triangle beyond the wick, with a surface ring for legibility
    for (const s of signals) {
      if (s.i < start) continue;
      const cx = x(s.i);
      const c = candles[s.i];
      const up = s.side === 'long';
      const cy = up ? y(c.l) + 14 : y(c.h) - 14;
      ctx.beginPath();
      if (up) { ctx.moveTo(cx, cy - 6); ctx.lineTo(cx - 6, cy + 5); ctx.lineTo(cx + 6, cy + 5); }
      else    { ctx.moveTo(cx, cy + 6); ctx.lineTo(cx - 6, cy - 5); ctx.lineTo(cx + 6, cy - 5); }
      ctx.closePath();
      ctx.fillStyle = up ? COLORS.up : COLORS.down;
      ctx.strokeStyle = COLORS.surface;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }

    // breakout markers: diamonds (shape distinguishes the stream, not color)
    for (const s of chart.breakout) {
      if (s.i < start) continue;
      const cx = x(s.i);
      const c = candles[s.i];
      const up = s.side === 'long';
      const cy = up ? y(c.l) + 16 : y(c.h) - 16;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 5, cy);
      ctx.closePath();
      ctx.fillStyle = up ? COLORS.up : COLORS.down;
      ctx.strokeStyle = COLORS.surface;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }

    // crosshair
    if (hoverIdx != null && hoverIdx >= start) {
      const cx = x(hoverIdx);
      ctx.strokeStyle = COLORS.baseline;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, H - padB); ctx.stroke();
    }
  }

  function drawSeries(ctx, series, start, n, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      const v = series[start + i];
      if (v == null) continue;
      if (!started) { ctx.moveTo(x(start + i), y(v)); started = true; }
      else ctx.lineTo(x(start + i), y(v));
    }
    ctx.stroke();
  }

  function niceStep(raw) {
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag;
    return 10 * mag;
  }

  function onChartHover(ev) {
    const v = chart.view;
    if (!v) return;
    const rect = chart.canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    let idx = v.start + Math.floor((mx - v.padL) / (v.plotW / (v.slots || chart.candles.length - v.start)));
    idx = Math.max(v.start, Math.min(chart.candles.length - 1, idx));
    drawChart(idx);

    const c = chart.candles[idx];
    const sig = chart.signals.find((s) => s.i === idx) || chart.breakout.find((s) => s.i === idx);
    const tt = $('tooltip');
    tt.innerHTML = `
      <div class="tt-time">${fmtTime(c.t)} UTC</div>
      <div class="tt-row"><span>Open</span><span>${fmtPrice(c.o)}</span></div>
      <div class="tt-row"><span>High</span><span>${fmtPrice(c.h)}</span></div>
      <div class="tt-row"><span>Low</span><span>${fmtPrice(c.l)}</span></div>
      <div class="tt-row"><span>Close</span><span>${fmtPrice(c.c)}</span></div>
      ${c.v ? `<div class="tt-row"><span>Volume</span><span>${fmtUsd(c.v)}</span></div>` : ''}
      ${chart.ind.emaFast[idx] != null ? `<div class="tt-row"><span>EMA 20</span><span>${fmtPrice(chart.ind.emaFast[idx])}</span></div>` : ''}
      ${chart.ind.emaSlow[idx] != null ? `<div class="tt-row"><span>EMA 50</span><span>${fmtPrice(chart.ind.emaSlow[idx])}</span></div>` : ''}
      ${sig ? `<div class="tt-signal ${sig.side}">${sig.side === 'long' ? '▲ LONG' : '▼ SHORT'} ${sig.strategy === 'breakout' ? 'breakout' : 'signal'} · entry ${fmtPrice(sig.entry)}</div>` : ''}`;
    tt.hidden = false;
    const ttw = tt.offsetWidth;
    const px = chart.view.x(idx);
    tt.style.left = `${px + 14 + ttw > rect.width ? px - ttw - 14 : px + 14}px`;
    tt.style.top = '14px';
  }

  function hideTooltip() {
    $('tooltip').hidden = true;
    drawChart();
  }

  /* ---------------- equity curve (cumulative move across closed signals) ---------------- */

  const equity = { canvas: null, points: [], view: null, listenersBound: false };

  function setupEquity(signals) {
    equity.canvas = $('equity');
    const closed = E.closedOf(signals);
    let cum = 0;
    equity.points = closed.map((s) => {
      cum += s.movePct;
      return { t: s.t, side: s.side, move: s.movePct, cum };
    });
    const wrap = $('equity-wrap');
    wrap.hidden = equity.points.length < 2;
    if (!wrap.hidden) drawEquity();
    if (!equity.listenersBound && equity.canvas) {
      equity.canvas.addEventListener('mousemove', onEquityHover);
      equity.canvas.addEventListener('mouseleave', () => { $('equity-tooltip').hidden = true; drawEquity(); });
      equity.listenersBound = true;
    }
  }

  function drawEquity(hoverIdx = null) {
    const { canvas, points } = equity;
    if (!canvas || points.length < 2) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    ctx.clearRect(0, 0, W, H);
    const padR = 56, padT = 10, padB = 22, padL = 8;
    const plotW = W - padL - padR, plotH = H - padT - padB;

    let lo = 0, hi = 0;
    for (const p of points) { lo = Math.min(lo, p.cum); hi = Math.max(hi, p.cum); }
    const span = (hi - lo) || 1;
    lo -= span * 0.1; hi += span * 0.1;

    const x = (i) => padL + (i / (points.length - 1)) * plotW;
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * plotH;
    equity.view = { x, y, padL, padR, plotW, W, H };

    // hairline grid + right axis
    const step = niceStep((hi - lo) / 4);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
      const yy = y(p);
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(W - padR, yy); ctx.stroke();
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'left';
      ctx.fillText(`${p >= 0 ? '+' : ''}${p.toFixed(1)}%`, W - padR + 8, yy);
    }
    // zero baseline slightly stronger
    if (lo < 0 && hi > 0) {
      ctx.strokeStyle = COLORS.baseline;
      ctx.beginPath(); ctx.moveTo(padL, y(0)); ctx.lineTo(W - padR, y(0)); ctx.stroke();
    }
    // first/last date labels
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.fillText(fmtTime(points[0].t).slice(0, 10), padL, H - padB + 6);
    ctx.textAlign = 'right';
    ctx.fillText(fmtTime(points[points.length - 1].t).slice(0, 10), W - padR, H - padB + 6);

    // area wash + 2px line
    ctx.beginPath();
    points.forEach((p, i) => { i ? ctx.lineTo(x(i), y(p.cum)) : ctx.moveTo(x(0), y(p.cum)); });
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(x(points.length - 1), y(Math.max(lo, 0)));
    ctx.lineTo(x(0), y(Math.max(lo, 0)));
    ctx.closePath();
    ctx.fillStyle = COLORS.lineWash;
    ctx.fill();

    // markers with a surface ring; hovered point enlarged
    points.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(x(i), y(p.cum), i === hoverIdx ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.line;
      ctx.strokeStyle = COLORS.surface;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    });
  }

  function onEquityHover(ev) {
    const v = equity.view;
    if (!v) return;
    const rect = equity.canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const n = equity.points.length;
    let idx = Math.round(((mx - v.padL) / v.plotW) * (n - 1));
    idx = Math.max(0, Math.min(n - 1, idx));
    drawEquity(idx);
    const p = equity.points[idx];
    const tt = $('equity-tooltip');
    tt.innerHTML = `
      <div class="tt-time">${fmtTime(p.t)} UTC</div>
      <div class="tt-row"><span>Signal</span><span>${p.side === 'long' ? '▲ LONG' : '▼ SHORT'}</span></div>
      <div class="tt-row"><span>Move</span><span>${fmtPct(p.move)}</span></div>
      <div class="tt-row"><span>Cumulative</span><span>${fmtPct(p.cum)}</span></div>`;
    tt.hidden = false;
    const ttw = tt.offsetWidth;
    const px = v.x(idx);
    tt.style.left = `${px + 12 + ttw > rect.width ? px - ttw - 12 : px + 12}px`;
    tt.style.top = '8px';
  }

  /* ---------------- page rendering ---------------- */

  // Asset switching lives in the cartogram tiles, the watchlist rows and the
  // ←/→ keys — this only manages the API-key row's visibility now.
  function renderAssetTabs() {
    // The API-key row only concerns non-crypto (FMP / Twelve Data) assets.
    const keyRow = $('key-row');
    keyRow.hidden = ASSETS[currentAsset].kind !== 'market';
    if (!keyRow.dataset.bound) {
      keyRow.dataset.bound = '1';
      $('fmp-key').value = localStorage.getItem(FMP_KEY_STORE) || '';
      $('td-key').value = localStorage.getItem(TD_KEY_STORE) || '';
      $('keys-save').addEventListener('click', () => {
        const fmp = $('fmp-key').value.trim();
        const td = $('td-key').value.trim();
        if (fmp) localStorage.setItem(FMP_KEY_STORE, fmp); else localStorage.removeItem(FMP_KEY_STORE);
        if (td) localStorage.setItem(TD_KEY_STORE, td); else localStorage.removeItem(TD_KEY_STORE);
        syncLinkBtn();
        refresh();
      });
      // One-time setup link: carries the key in the URL FRAGMENT, which
      // never leaves the browser (fragments are not sent to servers). The
      // receiving page stores the key and immediately wipes it from the
      // address bar — the existing #fmpkey handoff, made discoverable.
      const linkBtn = $('keys-link');
      const syncLinkBtn = () => { if (linkBtn) linkBtn.hidden = !localStorage.getItem(FMP_KEY_STORE); };
      syncLinkBtn();
      if (linkBtn) linkBtn.addEventListener('click', async () => {
        const fmp = localStorage.getItem(FMP_KEY_STORE);
        if (!fmp) return;
        const td = localStorage.getItem(TD_KEY_STORE);
        const url = `${location.origin}${location.pathname}#fmpkey=${encodeURIComponent(fmp)}${td ? `&tdkey=${encodeURIComponent(td)}` : ''}`;
        let copied = false;
        try { await navigator.clipboard.writeText(url); copied = true; } catch (e) { /* clipboard blocked */ }
        if (!copied) { window.prompt('Copy this setup link (it contains your key — share with no one):', url); return; }
        const orig = linkBtn.textContent;
        linkBtn.textContent = 'Copied — open it once on the other device';
        setTimeout(() => { linkBtn.textContent = orig; }, 4000);
      });
    }
  }

  function renderTiles(candles, ind, signals, baseline, breakout) {
    // Regime lives in the chart header now — a quiet annotation, not a tile.
    {
      const el = $('chart-regime');
      if (el) {
        const i = candles.length - 1;
        const bull = ind.emaFast[i] != null && ind.emaSlow[i] != null && ind.emaFast[i] > ind.emaSlow[i];
        const trending = ind.adx[i] != null && ind.adx[i] >= E.CFG.ADX_MIN;
        const adx = ind.adx[i] != null ? ind.adx[i].toFixed(0) : '—';
        el.innerHTML = trending
          ? `REGIME <span class="${bull ? 'pos' : 'neg'}">${bull ? '▲ UPTREND' : '▼ DOWNTREND'}</span> · ADX ${adx}`
          : `REGIME CHOP · ADX ${adx} &lt; ${E.CFG.ADX_MIN} — gated`;
      }
    }
    if (!$('tiles')) return; // the dashboard stat tiles were retired
    const all = [...signals, ...breakout];
    const closed = E.closedOf(all);
    const favorable = closed.filter((s) => s.movePct > 0);
    const warmupIdx = Math.min(candles.length - 1, E.CFG.EMA_TREND);
    const days = Math.round((candles[candles.length - 1].t - candles[warmupIdx].t) / 86400000);

    const wr = E.favorableRate(closed);
    $('tile-winrate').textContent = wr == null ? 'n/a' : `${wr.toFixed(0)}%`;
    $('tile-winrate-note').textContent = closed.length
      ? `${favorable.length} of ${closed.length} closed signals ended favorable`
      : 'no closed signals in loaded history';

    $('tile-signals').textContent = String(all.length);
    $('tile-signals-note').textContent =
      `over ${days} days · ${signals.length} cross + ${breakout.length} breakout`;

    const avg = closed.length ? closed.reduce((a, s) => a + s.movePct, 0) / closed.length : null;
    const avgEl = $('tile-avgmove');
    avgEl.textContent = avg == null ? 'n/a' : fmtPct(avg);
    avgEl.classList.remove('pos', 'neg');
    if (avg != null) avgEl.classList.add(avg >= 0 ? 'pos' : 'neg');

    const i = candles.length - 1;
    const bull = ind.emaFast[i] != null && ind.emaSlow[i] != null && ind.emaFast[i] > ind.emaSlow[i];
    const trending = ind.adx[i] != null && ind.adx[i] >= E.CFG.ADX_MIN;
    const regimeEl = $('tile-regime');
    regimeEl.textContent = trending ? (bull ? 'Uptrend' : 'Downtrend') : 'Chop';
    regimeEl.classList.remove('pos', 'neg');
    if (trending) regimeEl.classList.add(bull ? 'pos' : 'neg');
    $('tile-regime-note').textContent = trending
      ? `${bull ? 'EMA 20 above EMA 50' : 'EMA 20 below EMA 50'} · ADX ${ind.adx[i].toFixed(0)}`
      : `ADX ${ind.adx[i] != null ? ind.adx[i].toFixed(0) : '—'} < ${E.CFG.ADX_MIN} — signals gated off`;
  }

  function renderIndicators(candles, ind) {
    const i = candles.length - 1;
    $('ind-rsi').textContent = ind.rsi[i] != null ? ind.rsi[i].toFixed(1) : '—';
    $('ind-adx').textContent = ind.adx[i] != null ? ind.adx[i].toFixed(1) : '—';
    $('ind-ema20').textContent = ind.emaFast[i] != null ? `$${fmtPrice(ind.emaFast[i])}` : '—';
    $('ind-ema50').textContent = ind.emaSlow[i] != null ? `$${fmtPrice(ind.emaSlow[i])}` : '—';
    $('ind-ema200').textContent = ind.emaTrend[i] != null ? `$${fmtPrice(ind.emaTrend[i])}` : '—';
    $('ind-atr').textContent = ind.atr[i] != null ? `$${fmtPrice(ind.atr[i])}` : '—';
    const volRatio = ind.volSma[i] ? candles[i].v / ind.volSma[i] : null;
    $('ind-vol').textContent = volRatio ? `${(volRatio * 100).toFixed(0)}%` : '—';
  }

  /* ---------------- forecast strip: what is honestly forecastable ---------------- */

  // Historical base rate: of the times this market closed within `maxDistPct`
  // of its 55-candle Donchian trigger, how often did the breakout actually
  // fire (close through the band) within the next 6 candles? Measured on the
  // loaded history — a counting exercise, not a directional call.
  // Calibration for the ±1σ 24h range forecast: at every past candle,
  // forecast close ± ATR·√6 and check whether the close 6 candles (24h)
  // later landed inside. Terminal-close criterion, so the ≈68% normal
  // benchmark applies directly.
  function rangeHitRate(candles, ind) {
    let n = 0, hits = 0;
    for (let i = 0; i < candles.length - 6; i++) {
      const atr = ind.atr[i];
      if (atr == null) continue;
      const band = atr * Math.sqrt(6);
      n++;
      const end = candles[i + 6].c;
      if (end >= candles[i].c - band && end <= candles[i].c + band) hits++;
    }
    return n ? { n, pct: (hits / n) * 100 } : null;
  }

  function fireStats(candles, maxDistPct) {
    const LB = 55;
    let cases = 0, fired = 0;
    for (let i = LB; i < candles.length - 6; i++) {
      let bandHi = -Infinity, bandLo = Infinity;
      for (let j = i - LB; j < i; j++) {
        if (candles[j].c > bandHi) bandHi = candles[j].c;
        if (candles[j].c < bandLo) bandLo = candles[j].c;
      }
      const c = candles[i].c;
      const dUp = ((bandHi - c) / c) * 100;
      const dDn = ((c - bandLo) / c) * 100;
      const up = dUp <= dDn;
      const d = Math.min(dUp, dDn);
      if (d < 0 || d > maxDistPct) continue;
      cases++;
      for (let k = 1; k <= 6; k++) {
        if (up ? candles[i + k].c > bandHi : candles[i + k].c < bandLo) { fired++; break; }
      }
    }
    return { cases, fired };
  }

  let fcData = null; // {candles, ind} for the current asset, closed candles only

  function renderForecast() {
    const row = $('forecast-row');
    if (!row || !fcData) return;
    const { candles, ind } = fcData;
    const i = candles.length - 1;
    const c = candles[i].c;
    const atr = ind.atr[i];
    const items = [];
    if (atr != null) {
      const r = atr * Math.sqrt(6);
      items.push(`<span title="ATR-based volatility forecast: price is likely to stay within this band over the next 24h (±1σ). The SIZE of the move is forecastable — the direction is not.">24h range <strong>±$${fmtPrice(r)} · ±${((r / c) * 100).toFixed(1)}%</strong></span>`);
      // The forecast grades itself: replay the same ±1σ rule over the loaded
      // history and report how often the close 24h later actually landed
      // inside the band. Honest calibration ≈ 68% if moves were normal;
      // fat-tailed markets score lower on big days — and that shows here.
      const g = rangeHitRate(candles, ind);
      if (g && g.n >= 100) {
        items.push(`<span title="Self-grading: the same ±1σ·24h forecast replayed over ${g.n} past candles on this market — the close 24h later landed inside the band ${g.pct.toFixed(0)}% of the time. Textbook ±1σ coverage is ≈68%, but ATR-based bands usually run a touch wider, so healthy readings sit in the 70s–80s; a number falling toward 60% means volatility is outrunning the forecast. Measured, not promised.">Range grade <strong>${g.pct.toFixed(0)}%</strong> <span class="radar-dist">n=${g.n}</span></span>`);
      }
    }
    const radar = candles.length > 60 ? E.breakoutRadar(candles) : null;
    if (radar) {
      const up = radar.upPct <= radar.downPct;
      const d = Math.min(radar.upPct, radar.downPct);
      items.push(`<span title="Distance from the last closed candle to the nearest 55-candle Donchian trigger — the level where the next breakout signal fires.">Next trigger <strong class="${up ? 'move-pos' : 'move-neg'}">${up ? '▲' : '▼'} $${fmtPrice(up ? radar.up : radar.down)}</strong> <strong>${d.toFixed(1)}% away</strong></span>`);
      const band = Math.min(5, Math.max(1, Math.ceil(d)));
      const fs = fireStats(candles, band);
      if (fs.cases >= 20) {
        items.push(`<span title="Measured on this market's loaded history: of the ${fs.cases} times price closed within ${band}% of a trigger, the breakout fired within 24h in ${((fs.fired / fs.cases) * 100).toFixed(0)}% of them. A base rate, not a prediction of direction.">Fire odds from ≤${band}% <strong>${((fs.fired / fs.cases) * 100).toFixed(0)}%</strong> <span class="radar-dist">n=${fs.cases}</span></span>`);
      }
    }
    if (lastRecs) {
      const avgR = (keep) => {
        const Rs = [];
        for (const r of lastRecs) {
          if (r.outcome === 'open' || !r.entry || !r.stop || !keep(r)) continue;
          const stopPct = (Math.abs(r.entry - r.stop) / r.entry) * 100;
          if (stopPct) Rs.push((r.movePct - (PAPER_COSTS[r.asset] ?? 0.05)) / stopPct);
        }
        return Rs.length >= 15 ? { avg: Rs.reduce((a, b) => a + b, 0) / Rs.length, n: Rs.length } : null;
      };
      const bk = avgR((r) => r.strategy === 'breakout');
      const sw = avgR((r) => r.strategy === 'swing' && !r.early);
      const fmt = (s) => `${s.avg >= 0 ? '+' : ''}${s.avg.toFixed(2)}R`;
      if (bk || sw) {
        items.push(`<span title="Average recorded outcome per trade in risk units, from the append-only ledger${bk ? ` — breakout over ${bk.n} closed trades` : ''}${sw ? `, swing over ${sw.n}` : ''}. What a trade has been worth on average, not what the next one will do.">Ledger expectancy <strong>${bk ? `◆ ${fmt(bk)}` : ''}${bk && sw ? ' · ' : ''}${sw ? `🌊 ${fmt(sw)}` : ''}</strong></span>`);
      }
    }
    if (currentAsset === 'OIL') {
      const h = (E.nextEiaTime() - Date.now()) / 3600000;
      if (h <= 48) items.push(`<span title="The one scheduled, predictable volatility event on this market: the EIA weekly petroleum print.">EIA print <strong>~${h.toFixed(0)}h</strong></span>`);
    }
    row.hidden = !items.length;
    row.innerHTML = `<span class="fcast-tag" title="Only what is honestly forecastable appears here: expected range, trigger distance, measured base rates and event timing — never direction.">FORECAST</span>` + items.join('');
  }

  // "Next candle" countdown — the moment the next 4h candle closes is the
  // next moment a signal can fire.
  let lastCandleT = null;
  function renderCountdown() {
    if (lastCandleT == null) return;
    let next = lastCandleT + CANDLE_MS;
    while (next <= Date.now()) next += CANDLE_MS;
    const ms = next - Date.now();
    $('ind-next').textContent = `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
  }

  function renderCurrentSignal(candles, ind, signals, breakout, swing) {
    const last = candles[candles.length - 1];
    const active = [...signals, ...breakout, ...(swing || [])]
      .filter((s) => last.t - s.t <= (s.candleMs || CANDLE_MS))
      .sort((a, b) => a.t - b.t);
    const badge = $('signal-badge');
    const copy = $('signal-copy');
    const levels = $('signal-levels');

    if (active.length) {
      const s = active[active.length - 1];
      badge.className = `signal-badge ${s.side}`;
      badge.textContent = `${s.side === 'long' ? '▲ LONG' : '▼ SHORT'}${s.strategy === 'breakout' ? ' · BREAKOUT' : s.strategy === 'swing' ? (s.early ? ' · EARLY SWING (DAILY-20)' : ' · SWING (DAILY)') : ''}`;
      $('signal-when').textContent = `${currentAsset} · fired ${fmtTime(s.t)} UTC`;
      copy.textContent = s.strategy === 'swing'
        ? `Price closed ${s.side === 'long' ? `above its ${s.early ? '20' : '55'}-day high` : `below its ${s.early ? '20' : '55'}-day low`} on the daily chart — ${s.early ? 'the validated early-swing variant (thinner edge than the main daily-55 stream)' : 'the strongest validated stream'}. Exit is a ${s.early ? '2' : '3'}×ATR trailing stop evaluated on daily closes (max ${s.early ? '18' : '24'} days). The entry window is one daily candle.`
        : s.strategy === 'breakout'
        ? (s.side === 'long'
          ? 'Price closed above its 55-candle high — a momentum breakout. Exit is a 2×ATR trailing stop rather than a fixed target: winners run, losers are cut. The entry window is one 4-hour candle.'
          : 'Price closed below its 55-candle low — a momentum breakdown. Exit is a 2×ATR trailing stop rather than a fixed target: winners run, losers are cut. The entry window is one 4-hour candle.')
        : s.side === 'long'
        ? 'EMA 20 crossed above EMA 50 with the higher-timeframe trend, trend strength, slope, and momentum all confirming. The entry window is one 4-hour candle from the signal close; after that the setup expires.'
        : 'EMA 20 crossed below EMA 50 with the higher-timeframe trend, trend strength, slope, and momentum all confirming. The entry window is one 4-hour candle from the signal close; after that the setup expires.';
      $('lvl-entry').textContent = `$${fmtPrice(s.entry)}`;
      $('lvl-stop').textContent = `$${fmtPrice(s.stop)}`;
      $('lvl-target').textContent = s.target != null ? `$${fmtPrice(s.target)}` : 'trailing 2×ATR';
      const remaining = Math.max(0, s.t + (s.candleMs || CANDLE_MS) - Date.now());
      $('lvl-window').textContent = remaining > 0
        ? `${Math.floor(remaining / 3600000)}h ${Math.floor((remaining % 3600000) / 60000)}m left`
        : 'expired';
      $('lvl-conf').textContent = s.confidence != null ? `${s.confidence}/100` : 'n/a (breakout)';
      const aiWrap = $('lvl-ai-wrap');
      if (mlModel && s.rsiAt != null) {
        $('lvl-ai').textContent = `${Math.round(E.mlScore(s, mlModel) * 100)}% favorable`;
        aiWrap.hidden = false;
      } else {
        aiWrap.hidden = true;
      }
      levels.hidden = false;
      lastActiveSignal = s;
    } else {
      badge.className = 'signal-badge neutral';
      badge.textContent = '— NO SIGNAL';
      $('signal-when').textContent = `${currentAsset} · as of ${fmtTime(last.t)} UTC`;
      const lastSig = signals[signals.length - 1];
      copy.textContent = lastSig
        ? `Conditions don't currently line up on ${currentAsset} — the rule set is flat and waiting. The most recent signal was a ${lastSig.side.toUpperCase()} on ${fmtTime(lastSig.t)} UTC (see the track record below).`
        : `Conditions don't currently line up on ${currentAsset} — the rule set is flat and waiting. No signals passed the filters in the loaded history.`;
      levels.hidden = true;
      lastActiveSignal = null;
    }
    renderTradePlan();
  }

  /* ---------------- trade plan (account sizing) ---------------- */

  // Per-market breakout verdicts from the walk-forward research — published
  // by the research job, so the "trade it / skip it" call is evidence, not vibes.
  const EDGE_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/edge-status.json';
  let edgeStatus = null;
  async function loadEdgeStatus() {
    try {
      const r = await fetch(`${EDGE_URL}?v=${Math.floor(Date.now() / 3600000)}`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) edgeStatus = await r.json();
    } catch (e) { /* verdicts unavailable — plan falls back to paper-only wording */ }
  }

  // £ risk converts to USD-quoted instruments at the live cable rate; without
  // a data key the plan uses a flagged approximation instead.
  let gbpUsdRate = null;
  async function loadGbpUsd() {
    try {
      const { source, candles } = await fetchCandles('GBPUSD');
      if (!/demo/i.test(source) && candles.length) gbpUsdRate = candles[candles.length - 1].c;
    } catch (e) { /* approximate rate used instead */ }
  }

  const INDEX_PROXIES = ['US30', 'NAS100', 'SPX500'];
  // Index prices on the free feed are ETF proxies (DIA/QQQ/SPY): % moves,
  // distances and risk match the index 1:1, but ABSOLUTE dollar levels are
  // ETF-scale — every panel that prints one must say so, or a reader will
  // try to place those levels on a CFD quoted in index points.
  const proxyTag = (a) => INDEX_PROXIES.includes(a)
    ? `<sup class="proxy-tag" title="Free-feed quote is the ${ASSETS[a].fmp} ETF proxy — % moves match the index; absolute dollar levels are ETF prices, not index points">${ASSETS[a].fmp}</sup>`
    : '';
  let lastActiveSignal = null;

  function renderTradePlan() {
    const body = $('plan-body');
    if (!body) return;
    const s = lastActiveSignal;
    if (!s) {
      body.innerHTML = `<p class="plan-note">No live signal on ${currentAsset}, so there is nothing to do. ` +
        `The moment one fires, this panel (and the Telegram alert) turns it into an exact order: ` +
        `£${fmtUsd(acctGbp() * riskPct() / 100)} at risk (${riskPct()}% of £${fmtUsd(acctGbp())}), position sized to the stop, exits fixed in advance.</p>`;
      return;
    }
    const plan = E.tradePlan(currentAsset, s, { accountGbp: acctGbp(), riskPct: riskPct(), gbpUsd: gbpUsdRate });
    if (!plan) { body.innerHTML = ''; return; }
    const bk = s.strategy === 'breakout';
    const swing = s.strategy === 'swing';
    const es = edgeStatus?.assets?.[currentAsset];
    const verdict = !E.fundedSide(s)
      ? '<p class="plan-verdict no">❌ Paper only — SHORT signals failed side-split validation on this stream (longs carry the edge). Watch it, don\'t fund it.</p>'
      : swing
      ? (s.early
        ? '<p class="plan-verdict ok">✅ Qualifies for real money — validated early-swing variant (funded longs: +0.97%/trade net in validation, PF 1.53 — thinner edge than the main daily-55 stream).</p>'
        : '<p class="plan-verdict ok">✅ Qualifies for real money — the daily swing stream is the strongest validated edge (funded longs: +2.19%/trade net in validation, PF 2.38).</p>')
      : bk && es?.edge === true
      ? '<p class="plan-verdict ok">✅ Qualifies for real money — breakout signal on a market that kept a net edge out-of-sample.</p>'
      : bk
        ? '<p class="plan-verdict no">❌ Paper only — this market showed no net edge for the breakout strategy in walk-forward validation. Watch it, don\'t fund it.</p>'
        : '<p class="plan-verdict no">❌ Paper only — the cross stream has never beaten its baseline out-of-sample; real money goes only on validated streams.</p>';
    const lots = plan.lots != null ? Math.floor(plan.lots * 100) / 100 : null;
    const sizeLine = lots != null
      ? `<strong>${lots.toFixed(2)} lots</strong> (${plan.units.toFixed(plan.units < 10 ? 2 : 0)} units ≈ $${fmtUsd(plan.notionalUsd)} position)` +
        (lots < 0.01 ? ' — below the 0.01-lot minimum: skip the trade rather than over-risk' : '')
      : INDEX_PROXIES.includes(currentAsset)
        ? `set volume so <strong>position value ≈ $${fmtUsd(plan.notionalUsd)}</strong> — the chart uses an ETF proxy, so size by position value, not units`
        : `<strong>${plan.units.toFixed(plan.units < 1 ? 4 : 2)} ${currentAsset}</strong> ≈ $${fmtUsd(plan.notionalUsd)} position value`;
    const closeRule = bk || swing
      ? `<strong>Close:</strong> when price hits the trailing stop — it starts at $${fmtPrice(s.stop)} and after every ${swing ? 'daily' : '4-hour'} close moves to ${swing && !s.early ? 3 : 2}×ATR ${s.side === 'long' ? 'below the highest' : 'above the lowest'} close since entry, never loosening. Hard exit at market after ${swing ? (s.early ? '18 days' : '24 days') : '3 days'}.`
      : `<strong>Close:</strong> at target $${fmtPrice(s.target)} or stop $${fmtPrice(s.stop)}; move the stop to entry once 1×ATR in profit; exit at market after 24h.`;
    // CFD overnight financing: swap is charged daily on the FULL notional for
    // as long as the position is open, so a multi-day swing pays a real,
    // knowable carry. ~3%/yr is a typical retail CFD financing markup —
    // an estimate, not FxPro's exact rate (their contract specs are truth).
    const finLine = (() => {
      if (!swing) return '';
      const days = s.early ? 18 : 24;
      const finUsd = plan.notionalUsd * 0.03 * (days / 365);
      const finGbp = finUsd / (plan.rate || 1.3);
      return ` · CFD financing: overnight swap on the $${fmtUsd(plan.notionalUsd)} notional costs roughly £${finGbp.toFixed(2)} if held the full ${days} days (~3%/yr estimate — check FxPro's contract specs; it is part of why only trades with a validated multi-percent edge are worth holding for weeks).`;
    })();
    body.innerHTML = `
      ${verdict}
      <div class="plan-grid">
        <div><span class="lvl-label">Risk</span><span class="lvl-value">£${fmtUsd(plan.riskGbp)} = ${plan.riskPctEff}% of £${fmtUsd(acctGbp())}${plan.riskPctEff !== riskPct() ? ` (edge-weighted from your ${riskPct()}% base)` : ''} ≈ $${fmtUsd(plan.riskUsd)}</span></div>
        <div><span class="lvl-label">Size</span><span class="lvl-value">${sizeLine}</span></div>
        <div><span class="lvl-label">Stop distance</span><span class="lvl-value">${plan.stopPct.toFixed(2)}% from entry — sized so a stop-out costs £${fmtUsd(plan.riskGbp)}</span></div>
      </div>
      <p class="plan-note">${closeRule}${finLine}${plan.rateApprox ? ' · £→$ conversion is approximate (add a data key to load live cable)' : ''}${(() => { if (currentAsset !== 'OIL') return ''; const h = (E.nextEiaTime() - Date.now()) / 3600000; return h <= 8 ? ` · ⚠ EIA petroleum report in ~${h.toFixed(0)}h — expect a volatility spike around the print` : ''; })()}</p>`;
  }

  /* ---------------- breakout radar ---------------- */

  // Distance from every market to its next Donchian trigger, 4h and daily.
  // Fetches all markets, so it refreshes on load / manual refresh / a slow
  // 30-minute interval — not the 5-minute chart cycle — to stay inside
  // data-provider rate limits.
  async function renderRadar() {
    const body = $('radar-body');
    if (!body) return;
    const rows = await Promise.all(Object.keys(ASSETS).map(async (a) => {
      try {
        const { source, candles } = await fetchCandles(a);
        const closed = E.closedPrefix(candles, Date.now());
        if (closed.length < 60) return null;
        const r4 = E.breakoutRadar(closed);
        const daily = E.toDailyCandles(closed);
        while (daily.length && daily[daily.length - 1].t + E.SWING.CANDLE_MS > Date.now()) daily.pop();
        const rd = daily.length > 56 ? E.breakoutRadar(daily) : null;
        const ref = closed[Math.max(0, closed.length - 7)]; // ~24h back on 4h candles
        const price = closed[closed.length - 1].c;
        // quant extras for the watchlist and correlation matrix
        const closes = daily.map((d) => d.c);
        const sma20 = closes.length >= 20 ? closes.slice(-20).reduce((x, y) => x + y, 0) / 20 : null;
        const dInd = daily.length > 30 ? E.computeIndicators(daily) : null;
        const dAtr = dInd ? dInd.atr[dInd.atr.length - 1] : null;
        const rets = new Map(); // day timestamp -> daily return, for correlation
        for (let i = 1; i < daily.length; i++) rets.set(daily[i].t, daily[i].c / daily[i - 1].c - 1);
        // live funded-stream signals on THIS market, whatever asset the
        // chart is showing — feeds the masthead live bar
        const ind4 = E.computeIndicators(closed);
        const lastT = closed[closed.length - 1].t;
        const active = [...E.computeBreakoutStream(closed, ind4), ...E.computeSwingStream(closed)]
          .filter((s) => lastT - s.t <= (s.candleMs || CANDLE_MS))
          .map((s) => ({ side: s.side, strategy: s.strategy, early: s.early, entry: s.entry }));
        return {
          a, demo: /demo/i.test(source), price, r4, rd,
          d24: ((price - ref.c) / ref.c) * 100,
          trendUp: sma20 != null ? price > sma20 : null,
          rngPct: dAtr ? (dAtr / price) * 100 : null,
          spark: closes.slice(-30),
          rets, active,
          c4: closed, cd: daily, // kept for the blotter's live trailing-stop replay
        };
      } catch (e) { return null; }
    }));
    renderTicker(rows.filter(Boolean));
    const nearer = (r) => (r ? (r.upPct <= r.downPct
      ? { side: '▲', cls: 'move-pos', level: r.up, pct: r.upPct }
      : { side: '▼', cls: 'move-neg', level: r.down, pct: r.downPct }) : null);
    const cell = (n) => n
      ? `<span class="${n.cls}">${n.side}</span> $${fmtPrice(n.level)} <span class="${n.pct < 1 ? 'radar-hot' : 'radar-dist'}">${n.pct.toFixed(1)}% away</span>`
      : '—';
    const list = rows.filter(Boolean)
      .map((r) => ({ ...r, n4: nearer(r.r4), nd: nearer(r.rd) }))
      .sort((x, y) => (x.n4?.pct ?? 99) - (y.n4?.pct ?? 99));
    body.innerHTML = list.map((r) => `<tr>
      <td>${ASSETS[r.a].pair}${r.demo ? ' <span class="radar-dist">(demo)</span>' : ''}</td>
      <td class="num">$${fmtPrice(r.price)}</td>
      <td>${cell(r.n4)}</td>
      <td>${cell(r.nd)}</td>
    </tr>`).join('') || '<tr><td colspan="4" class="table-empty">No market data available.</td></tr>';
    renderWatchlist(list);
    renderCorr(list);
    lastSweepRows = list;
    renderLiveBar(list);
    renderBlotter();
    renderCarto(list);
    renderCrew();
    renderDeskLog();
    renderActionQueue();
    renderSessions();
    renderBriefing();
    renderWireRt();
  }
  let lastSweepRows = null;

  /* ---------------- desk briefing ---------------- */

  // One machine-written paragraph answering "what do I need to know right
  // now" — assembled entirely from figures already computed on this page.
  // Synthesis, not advice: every clause traces to a panel below it.
  let lastWireTone = null; // {tagged, net} from the news desk
  // Market dossier: one strip under the chart answering "what is this
  // desk's actual record on the SELECTED market" — every figure measured
  // (ledger counts, edge verdicts, wire tags, trigger distances), nothing
  // predicted. Re-rendered whenever its inputs or the selected asset change.
  function renderDossier() {
    const el = $('dossier');
    if (!el) return;
    const a = currentAsset;
    const items = [];
    if (lastRecs) {
      const mine = lastRecs.filter((r) => r.asset === a);
      const closed = mine.filter((r) => r.outcome !== 'open');
      const ups = closed.filter((r) => (r.movePct || 0) > 0).length;
      const net = closed.reduce((x, r) => x + (r.movePct || 0), 0);
      const open = mine.length - closed.length;
      items.push(['LEDGER', closed.length
        ? `<span title="Every ${ASSETS[a].tab} signal ever recorded, all streams incl. paper — measured, not curated">${closed.length} closed · ${Math.round((ups / closed.length) * 100)}% up · net <span class="${net >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(net)}</span></span>`
        : 'no closed signals yet']);
      if (open) items.push(['OPEN', `${open} position${open > 1 ? 's' : ''} (blotter below)`]);
    }
    const edge = edgeStatus?.assets?.[a]?.edge;
    items.push(['BREAKOUT', edge === true ? '<span class="move-pos">✅ validated — funded</span>'
      : edge === false ? '<span title="This market kept no net breakout edge out-of-sample">❌ no edge — paper only</span>' : '—']);
    if (E.SCALP?.ASSETS) {
      items.push(['SCALP', E.SCALP.ASSETS.includes(a) ? '<span class="move-pos">validated 1h market</span>' : 'not in the validated set']);
    }
    const m = wireData?.mkts?.find((x) => x.m === a);
    items.push(['WIRE', m ? `${m.n} tagged · net tone ${m.net > 0 ? '+' : ''}${m.net}` : 'not tagged in today’s batch']);
    const sw = lastSweepRows?.find((r) => r.a === a);
    if (sw?.n4) items.push(['TRIGGER', `4h ${sw.n4.pct.toFixed(1)}% away${sw.nd ? ` · daily ${sw.nd.pct.toFixed(1)}%` : ''}`]);
    el.hidden = items.length < 2;
    el.innerHTML = `<span class="dl-item"><span class="dl-tag">${ASSETS[a].tab}</span>dossier</span>` +
      items.map(([t, v]) => `<span class="dl-item"><span class="dl-tag">${t}</span>${v}</span>`).join('');
  }

  function renderBriefing() {
    const el = $('briefing');
    if (!el) return;
    const bits = [];
    // staleness tripwire first: a frozen ledger once went unnoticed for
    // three weeks — if the bot has not written for >9h (it writes every 4h),
    // say so before anything else.
    if (lastPerfStamp) {
      const ageH = (Date.now() - lastPerfStamp) / 3600000;
      if (ageH > 9) bits.push(`<strong class="move-neg">⚠ LEDGER STALE — last bot write ${ageH < 48 ? ageH.toFixed(0) + 'h' : (ageH / 24).toFixed(1) + 'd'} ago</strong> (positions and P&L below are frozen at that point; check the budsignal-notify workflow)`);
    }
    // sessions
    if (isMarketWeekend()) {
      bits.push('weekend — FX, index and commodity markets closed until the Sunday reopen (~22:00 UTC); BTC trades through');
    } else {
      const d = new Date();
      const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
      const open = [];
      if (mins < 8 * 60) open.push('Tokyo');
      if (mins >= 7 * 60 && mins < 16 * 60) open.push('London');
      if (mins >= 12.5 * 60 && mins < 21 * 60) open.push('New York');
      bits.push(open.length ? `${open.join(' + ')} open` : 'All major sessions closed');
    }
    // funded signals firing / nearest trigger
    if (lastSweepRows) {
      const funded = [];
      for (const r of lastSweepRows) {
        for (const s of (r.active || [])) {
          if (E.fundedSide(s) && (s.strategy === 'swing' || (s.strategy === 'breakout' && edgeStatus?.assets?.[r.a]?.edge === true))) {
            funded.push(`${ASSETS[r.a].tab} ${s.side === 'long' ? '▲' : '▼'} ${s.strategy === 'swing' ? (s.early ? 'early swing' : 'swing') : 'breakout'}`);
          }
        }
      }
      if (funded.length) {
        bits.push(`<strong class="move-pos">${funded.length} funded signal${funded.length > 1 ? 's' : ''} live</strong> (${funded.slice(0, 3).join(', ')}) — see the Do-now queue`);
      } else {
        const near = lastSweepRows[0]; // sweep list is sorted by 4h trigger distance
        if (near?.n4) bits.push(`no funded signal live; nearest trigger ${ASSETS[near.a].tab} ${near.n4.side} <strong>${near.n4.pct.toFixed(1)}% away</strong>`);
        else bits.push('no funded signal live');
      }
    }
    // open funded positions and the next hard exit
    if (lastRecs) {
      const maxHoldH = (r) => (r.strategy === 'scalp' ? 18 : r.strategy === 'swing' ? (r.early ? 18 : 24) * 24 : 3 * 24);
      const open = lastRecs.filter((r) => {
        if (r.outcome !== 'open' || !ASSETS[r.asset] || !r.entry || !r.stop) return false;
        const ageH = (Date.now() - r.t) / 3600000;
        if (ageH > maxHoldH(r) * 1.5) return false;
        return E.fundedSide(r) && (r.strategy === 'swing' || r.strategy === 'scalp' || (r.strategy === 'breakout' && edgeStatus?.assets?.[r.asset]?.edge === true));
      });
      if (open.length) {
        const next = open.reduce((a, r) => Math.min(a, r.t + maxHoldH(r) * 3600000), Infinity);
        const dLeft = (next - Date.now()) / 86400000;
        bits.push(`${open.length} funded position${open.length > 1 ? 's' : ''} open, next hard exit ${dLeft <= 0 ? '<strong class="move-neg">overdue — check the queue</strong>' : dLeft < 1.5 ? `<strong>${Math.max(1, Math.round(dLeft * 24))}h</strong>` : `in ${Math.round(dLeft)}d`}`);
      } else {
        bits.push('ledger flat on funded streams');
      }
    }
    // scheduled volatility
    {
      const h = (E.nextEiaTime() - Date.now()) / 3600000;
      if (h <= 48) bits.push(`EIA oil print in <strong>~${Math.max(1, h).toFixed(0)}h</strong> — no fresh WTI risk into it`);
    }
    // wire tone
    if (lastWireTone && lastWireTone.tagged >= 5) {
      const n = lastWireTone.net;
      bits.push(`wire tone ${n > 1 ? '<strong class="move-pos">leaning positive</strong>' : n < -1 ? '<strong class="move-neg">leaning negative</strong>' : 'mixed'} (net ${n > 0 ? '+' : ''}${n} over ${lastWireTone.tagged} tagged headlines — context, not signal)`);
    }
    el.hidden = false;
    el.innerHTML = `<span class="fcast-tag" title="Assembled live from the panels on this page — every clause traces to a number below. Synthesis, not advice or prediction.">BRIEF</span> ${bits.join(' · ')}.`;
    renderDossier(); // same inputs, same cadence
  }

  // Live bar: signals firing on ANY market right now — the signal card only
  // covers the selected one, and a Gold signal shouldn't hide behind a BTC
  // chart. Hidden entirely when everything is flat.
  function renderLiveBar(list) {
    const bar = $('live-bar');
    if (!bar) return;
    const items = list.flatMap((r) => (r.active || []).map((s) =>
      `<button class="live-item" data-asset="${r.a}" type="button">● ${ASSETS[r.a].tab} ${s.side === 'long' ? '▲ LONG' : '▼ SHORT'} ${s.strategy === 'swing' ? (s.early ? 'EARLY SWING' : 'SWING') : 'BREAKOUT'} @ $${fmtPrice(s.entry)}${r.demo ? ' *' : ''}</button>`));
    bar.hidden = !items.length;
    if (items.length) {
      bar.innerHTML = `<span class="live-tag">LIVE</span>${items.join('')}`;
      bar.querySelectorAll('.live-item').forEach((b) => b.addEventListener('click', () => {
        currentAsset = b.dataset.asset;
        localStorage.setItem('budsignal-asset', currentAsset);
        refresh();
        document.getElementById('signal').scrollIntoView({ behavior: 'smooth' });
      }));
    }
  }

  // Positions blotter: the ledger's open trades marked to the latest sweep
  // price. R is measured against the initial stop; £ applies the account's
  // edge-weighted plan size for that stream. Ledger orphans (rows still
  // "open" long past their stream's hard time-exit — feed-timestamp drift)
  // are counted, not displayed: marking a dead row to today's price prints
  // ±1000R nonsense.
  function renderBlotter() {
    const body = $('pos-body');
    if (!body) return;
    if (!lastRecs) return;
    const px = new Map((lastSweepRows || []).map((r) => [r.a, r]));
    const maxHoldH = (r) => (r.strategy === 'scalp' ? 18 : r.strategy === 'swing' ? (r.early ? 18 : 24) * 24 : 3 * 24);
    const all = lastRecs.filter((r) => r.outcome === 'open' && r.entry && r.stop && ASSETS[r.asset]);
    const open = all.filter((r) => (Date.now() - r.t) / 3600000 <= maxHoldH(r) * 1.5)
      .sort((a, b) => b.t - a.t);
    const orphans = all.length - open.length;
    const orphanNote = orphans
      ? `<tr><td colspan="10" class="table-empty">${orphans} stale ledger orphan${orphans > 1 ? 's' : ''} hidden (past their stream's hard exit — record-keeping artifacts, not live positions).</td></tr>`
      : '';
    if (!open.length) {
      body.innerHTML = '<tr><td colspan="10" class="table-empty">Flat — no open positions in the ledger.</td></tr>' + orphanNote;
      return;
    }
    let fundedN = 0, fundedGbp = 0, fundedUnmarked = 0;
    body.innerHTML = open.map((r) => {
      const dir = r.side === 'long' ? 1 : -1;
      const sweep = px.get(r.asset);
      // a demo price is not a mark — without live data the P&L columns stay blank
      const now = sweep && !sweep.demo ? sweep.price : null;
      const stopPct = Math.abs(r.entry - r.stop) / r.entry * 100;
      const movePct = now != null ? (dir * (now - r.entry) / r.entry) * 100 : null;
      const R = stopPct && movePct != null ? movePct / stopPct : null;
      const funded = E.fundedSide(r) && (r.strategy === 'swing' || r.strategy === 'scalp' ||
        (r.strategy === 'breakout' && edgeStatus?.assets?.[r.asset]?.edge === true));
      const gbp = R != null && funded ? acctGbp() * 0.01 * E.riskMultiplier(r) * R : null;
      // rounded to display precision BEFORE summing, so the total always
      // equals the sum of the £ cells as they are displayed
      if (funded) { fundedN++; if (gbp != null) fundedGbp += gbpAsDisplayed(gbp); else fundedUnmarked++; }
      // live chandelier level, replayed from the row's own entry/stop over
      // the stream's candles (4h breakout, daily swing). Scalp runs on 1h
      // candles the sweep doesn't carry; cross exits are target/stop with a
      // breakeven move, not a chandelier — both honestly show nothing.
      let stopNow = null;
      if (sweep && !sweep.demo && (r.strategy === 'breakout' || r.strategy === 'swing')) {
        const candles = r.strategy === 'breakout' ? sweep.c4 : sweep.cd;
        const opts = r.strategy === 'swing' && !r.early
          ? { stopAtr: E.SWING.STOP_ATR, trailAtr: E.SWING.TRAIL_ATR } : {};
        if (candles?.length) stopNow = E.trailingStopNow(candles, r.t, r.side, r.entry, r.stop, opts);
      }
      const ageH = (Date.now() - r.t) / 3600000;
      const stream = r.strategy === 'breakout' ? '◆ Breakout' : r.strategy === 'swing' ? (r.early ? '🌊 Early swing' : '🌊 Swing') : r.strategy === 'scalp' ? '⚡ Scalp' : 'Cross';
      const cls = (v) => (v >= 0 ? 'move-pos' : 'move-neg');
      return `<tr>
        <td>${ASSETS[r.asset].tab}</td>
        <td>${stream}${funded ? '' : ' <span class="radar-dist">paper</span>'}</td>
        <td><span class="side-badge ${r.side}">${r.side === 'long' ? '▲ LONG' : '▼ SHORT'}</span></td>
        <td class="num">$${fmtPrice(r.entry)}</td>
        <td class="num">${now != null ? '$' + fmtPrice(now) : '<span class="radar-dist">no live feed</span>'}</td>
        <td class="num"${stopNow ? ` title="chandelier ratcheted from the initial stop $${fmtPrice(r.stop)} over closed candles${stopNow.hit ? ' — a closed candle already traded through it; the ledger resolves this row on its next run' : ''}"` : ''}>${stopNow ? '$' + fmtPrice(stopNow.stop) + (stopNow.hit ? ' <span class="move-neg">hit</span>' : '') : '—'}</td>
        <td class="num ${movePct != null ? cls(movePct) : ''}">${movePct != null ? fmtPct(movePct) : '—'}</td>
        <td class="num ${R != null ? cls(R) : ''}">${R != null ? (R >= 0 ? '+' : '') + R.toFixed(2) + 'R' : '—'}</td>
        <td class="num ${gbp != null ? cls(gbp) : ''}">${gbp != null ? fmtGbpSigned(gbp) : '—'}</td>
        <td class="num${ageH > maxHoldH(r) ? ' move-neg' : ''}" title="time in trade vs this stream's hard-exit window${ageH > maxHoldH(r) ? ' — past the window by wall clock. Windows count CLOSED candles, so market breaks (nights, weekends) stretch the hours: the stream closes this once the window\'s final candle closes and the next run records it' : ''}">${ageH < 48 ? ageH.toFixed(0) + 'h' : (ageH / 24).toFixed(1) + 'd'} <span class="radar-dist">/ ${maxHoldH(r) >= 48 ? maxHoldH(r) / 24 + 'd' : maxHoldH(r) + 'h'}</span></td>
      </tr>`;
    }).join('') + (() => {
      // Open funded P&L: the sum of the £ cells shown above — nothing is
      // recomputed, so this line can never disagree with the rows. Paper
      // rows never earn or lose real money and are never counted; a funded
      // row without a live mark cannot be summed honestly and is named.
      if (!fundedN) return '';
      const marked = fundedN - fundedUnmarked;
      return `<tr><td colspan="10" class="table-empty">Open funded P&amp;L: ${marked
        ? `<span class="${fundedGbp >= 0 ? 'move-pos' : 'move-neg'}">${fmtGbpSigned(fundedGbp)}</span> at current marks across ${marked} funded position${marked > 1 ? 's' : ''}`
        : 'no live marks right now'}${fundedUnmarked ? ` · ${fundedUnmarked} funded position${fundedUnmarked > 1 ? 's' : ''} without a live feed excluded` : ''} · paper rows never counted.</td></tr>`;
    })() + orphanNote;
  }

  // Watchlist: trend vs 20-day mean, last, 24h change, expected daily range
  // (an honest volatility forecast — direction is NOT predictable, size of
  // move is), and distance to the nearest 4h breakout trigger. Tapping a row
  // switches the chart, terminal-style.
  function renderWatchlist(list) {
    const body = $('watchlist-body');
    if (!body) return;
    body.innerHTML = list.map((r) => `<tr data-asset="${r.a}" class="${r.a === currentAsset ? 'wl-active' : ''}" tabindex="0" role="button" aria-pressed="${r.a === currentAsset}" aria-label="Show ${ASSETS[r.a].pair} on the chart">
      <td><span class="${r.trendUp == null ? 'radar-dist' : r.trendUp ? 'move-pos' : 'move-neg'}">${r.trendUp == null ? '·' : r.trendUp ? '▲' : '▼'}</span> ${ASSETS[r.a].tab}${proxyTag(r.a)}${r.demo ? '<span class="radar-dist">*</span>' : ''}</td>
      <td class="num">${fmtPrice(r.price)}</td>
      <td class="num ${r.d24 >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(r.d24)}</td>
      <td class="num">${r.rngPct != null ? `±${r.rngPct.toFixed(1)}%` : '—'}</td>
      <td class="num">${r.n4 ? `<span class="${r.n4.pct < 1 ? 'radar-hot' : ''}">${r.n4.pct.toFixed(1)}%</span>` : '—'}</td>
    </tr>`).join('');
    const pick = (tr) => {
      currentAsset = tr.dataset.asset;
      localStorage.setItem('budsignal-asset', currentAsset);
      body.querySelectorAll('tr').forEach((x) => {
        x.classList.toggle('wl-active', x === tr);
        x.setAttribute('aria-pressed', x === tr);
      });
      refresh();
    };
    body.querySelectorAll('tr[data-asset]').forEach((tr) => {
      tr.addEventListener('click', () => pick(tr));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(tr); }
      });
    });
  }

  // Pearson correlation of daily returns over the last 60 shared trading
  // days — crypto trades weekends and FX doesn't, so pairs align on common
  // days only ('·' where fewer than 30 overlap).
  function renderCorr(list) {
    const body = $('corr-body');
    if (!body) return;
    const ms = list.filter((r) => r.rets && r.rets.size >= 30);
    if (ms.length < 2) { body.innerHTML = '<tr><td class="table-empty">Not enough daily history yet.</td></tr>'; return; }
    const corr = (A, B) => {
      const days = [...A.keys()].filter((t) => B.has(t)).slice(-60);
      if (days.length < 30) return null;
      const a = days.map((t) => A.get(t)), b = days.map((t) => B.get(t));
      const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
      return da && db ? num / Math.sqrt(da * db) : null;
    };
    const head = `<tr><th></th>${ms.map((r) => `<th class="num">${ASSETS[r.a].tab}</th>`).join('')}</tr>`;
    const rows = ms.map((r, i) => `<tr><th>${ASSETS[r.a].tab}</th>${ms.map((c, j) => {
      if (i === j) return '<td class="num corr-self">1.00</td>';
      const v = corr(r.rets, c.rets);
      if (v == null) return '<td class="num radar-dist">·</td>';
      const cls = v >= 0.6 ? 'corr-hi' : v <= -0.6 ? 'corr-lo' : '';
      return `<td class="num ${cls}">${v.toFixed(2)}</td>`;
    }).join('')}</tr>`).join('');
    body.innerHTML = head + rows;
  }

  /* ---------------- desk furniture: cartogram, crew, log ---------------- */

  // Market cartogram: one tile per market — 24h change tint, 30-day
  // sparkline, tap to switch the chart. Same sweep data as the watchlist.
  function renderCarto(list) {
    const box = $('carto');
    if (!box) return;
    const rows = [...list].sort((x, y) => (ASSETS[x.a].tab > ASSETS[y.a].tab ? 1 : -1));
    box.innerHTML = rows.map((r) => `
      <button type="button" class="carto-tile ${r.d24 >= 0 ? 'pos' : 'neg'} ${r.a === currentAsset ? 'active' : ''}" data-asset="${r.a}" aria-pressed="${r.a === currentAsset}" aria-label="Show ${ASSETS[r.a].pair} on the chart (${fmtPct(r.d24)} in 24h)">
        <span class="carto-head"><span class="carto-sym">${ASSETS[r.a].tab}</span><span class="carto-delta">${fmtPct(r.d24)}</span></span>
        <canvas class="carto-spark" width="176" height="44"></canvas>
      </button>`).join('');
    box.querySelectorAll('.carto-tile').forEach((tile, i) => {
      const r = rows[i];
      const cv = tile.querySelector('canvas');
      const ctx = cv.getContext('2d');
      const s = r.spark || [];
      if (s.length > 2) {
        const lo = Math.min(...s), hi = Math.max(...s);
        ctx.strokeStyle = r.d24 >= 0 ? COLORS.up : COLORS.down;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        s.forEach((v, j) => {
          const x = 4 + (j / (s.length - 1)) * 168;
          const y = 6 + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * 32;
          j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.stroke();
      }
      tile.addEventListener('click', () => {
        currentAsset = r.a;
        localStorage.setItem('budsignal-asset', currentAsset);
        refresh();
        renderCarto(list);
      });
    });
  }

  // Desk crew: the pipeline's real roles with live status — the honest
  // version of the agent-swarm strip. Every value is measured, none narrated.
  function renderCrew() {
    const box = $('crew');
    if (!box) return;
    const sweep = lastSweepRows || [];
    const liveN = sweep.reduce((n, r) => n + (r.active?.length || 0), 0);
    const openN = lastRecs ? lastRecs.filter((r) => r.outcome === 'open' && ASSETS[r.asset]).length : null;
    const closedN = lastRecs ? lastRecs.filter((r) => r.outcome !== 'open').length : null;
    const edges = edgeStatus?.assets ? Object.values(edgeStatus.assets).filter((x) => x.edge === true).length : null;
    const roles = [
      ['SCAN', 'sweeps 8 markets · 4h + daily', sweep.length ? `${sweep.length} live` : 'starting…'],
      ['SIGNAL', 'validated streams only', liveN ? `${liveN} firing` : 'flat'],
      ['SIZE', 'edge-weighted, longs funded', `1% · £${fmtUsd(acctGbp())}`],
      ['LEDGER', 'append-only record', closedN != null ? `${closedN}c / ${openN}o` : 'loading'],
      ['AUDIT', 'monthly walk-forward revalidation', edges != null ? `${edges} edges ✅` : 'current'],
    ];
    box.innerHTML = roles.map(([tag, sub, val]) =>
      `<span class="dl-item" title="${sub}"><span class="dl-tag">${tag}</span>${val}</span>`).join('');
  }

  // Desk log: the ledger rendered as an event stream — most recent first.
  function renderDeskLog() {
    const box = $('desk-log');
    if (!box || !lastRecs) return;
    const tag = (r) => (r.strategy === 'swing' ? (r.early ? 'SWNG20' : 'SWING') : r.strategy === 'breakout' ? 'BRKOUT' : r.strategy === 'scalp' ? 'SCALP' : 'CROSS');
    const rows = [...lastRecs].filter((r) => ASSETS[r.asset]).sort((a, b) => b.t - a.t).slice(0, 14);
    // body truncates; the WHEN is pinned right so it can never be cut off,
    // and ticks live via the page-wide data-t pass. Full line in the tooltip.
    const sweepAt = lastSweepRows
      ? `<li><span class="log-body"><span class="log-tag t-scan">SCAN</span> sweep complete · ${lastSweepRows.length} markets</span><span class="log-when" data-t="${Date.now()}">${relTime(Date.now())}</span></li>`
      : '';
    box.innerHTML = sweepAt + rows.map((r) => {
      const open = r.outcome === 'open';
      const pnlCls = r.movePct >= 0 ? 'move-pos' : 'move-neg';
      // resolution detail: trailing rows carry exitHow (recorded since
      // 2026-10-18); fixed-exit outcomes already encode it — win hit the
      // target, loss the stop, be the breakeven stop, flat expired at market.
      // Old trailing rows without exitHow honestly stay unsuffixed.
      const how = open ? ''
        : r.exitHow ? (r.exitHow === 'time' ? 'window' : 'stop')
        : ({ win: 'target', loss: 'stop', be: 'breakeven', flat: 'expiry' }[r.outcome] || '');
      const status = open ? '<span class="radar-dist">open</span>'
        : `<span class="${pnlCls}">${fmtPct(r.movePct)}</span>${how ? ` <span class="radar-dist">${how}</span>` : ''}`;
      // same funded test the blotter uses, so the two can never disagree
      const funded = E.fundedSide(r) && (r.strategy === 'swing' || r.strategy === 'scalp' ||
        (r.strategy === 'breakout' && edgeStatus?.assets?.[r.asset]?.edge === true));
      const full = `${open ? 'SIG' : 'CLOSE'} ${tag(r)}${funded ? '' : ' (paper — not a funded stream/side)'} ${ASSETS[r.asset].tab} ${r.side === 'long' ? '▲ long' : '▼ short'} @ $${fmtPrice(r.entry)} · ${open ? 'open' : fmtPct(r.movePct) + (how ? ` (${{ window: 'window exit', stop: r.exitHow ? 'trail stop' : 'stop hit', target: 'target hit', breakeven: 'breakeven stop', expiry: 'expired at market' }[how]})` : '')} · ${fmtTime(r.t)} UTC`;
      return `<li title="${full}"><span class="log-body"><span class="log-tag ${open ? 't-sig' : 't-close'}">${open ? 'SIG' : 'CLOSE'}</span>` +
        `<span class="log-tag t-strm">${tag(r)}</span>${funded ? '' : ' <span class="radar-dist">paper</span>'} ${ASSETS[r.asset].tab} ` +
        `<span class="${r.side === 'long' ? 'move-pos' : 'move-neg'}">${r.side === 'long' ? '▲' : '▼'}</span> ` +
        `@ $${fmtPrice(r.entry)} · ${status}</span><span class="log-when" data-t="${r.t}">${relTime(r.t)}</span></li>`;
    }).join('');
  }

  /* ---------------- execution desk: real fills vs the ledger ---------------- */

  // The user's actual broker fills, logged by hand against ledger signals.
  // Lives only in localStorage — private, never uploaded. Entry drag is the
  // % you paid past the signal price in the trade's direction; the result
  // gap is your closed % vs the ledger's scored move for the same signal.
  const EXEC_STORE = 'budsignal-fills';
  const loadFills = () => {
    try { return JSON.parse(localStorage.getItem(EXEC_STORE)) || []; } catch (e) { return []; }
  };
  const saveFills = (f) => { try { localStorage.setItem(EXEC_STORE, JSON.stringify(f)); } catch (e) { /* storage full/blocked */ } };
  const sigKey = (r) => `${r.asset}|${r.t}`;
  const sigLabel = (r) => `${ASSETS[r.asset].tab} ${r.side === 'long' ? '▲' : '▼'} ${r.strategy === 'swing' ? (r.early ? 'swing-20' : 'swing-55') : r.strategy} @ $${fmtPrice(r.entry)} · ${fmtTime(r.t).slice(0, 10)}`;

  // Month-one scoreboard: the ledger's funded record since go-live next to
  // the user's logged fills — the measured inputs to the go-live fold's
  // promotion rule (0.5% → 1% only after a month of fills matching the
  // ledger). Reports, never recommends.
  const GO_LIVE_T = Date.parse('2026-09-08T00:00:00Z');
  function renderGoLiveReview() {
    const el = $('golive-review');
    if (!el || !lastRecs) return;
    const funded = lastRecs.filter((r) => r.t >= GO_LIVE_T && ASSETS[r.asset] && E.fundedSide(r) &&
      (r.strategy === 'swing' || r.strategy === 'scalp' ||
        (r.strategy === 'breakout' && edgeStatus?.assets?.[r.asset]?.edge === true)));
    const closed = funded.filter((r) => r.outcome !== 'open');
    const ups = closed.filter((r) => (r.movePct || 0) > 0).length;
    const net = closed.reduce((a, r) => a + (r.movePct || 0), 0);
    const days = Math.floor((Date.now() - GO_LIVE_T) / 86400000);
    const fills = loadFills().filter((f) => (f.logged || 0) >= GO_LIVE_T);
    el.innerHTML = [
      ['LIVE', `day ${days}`],
      ['FUNDED SIGNALS', `${funded.length} fired · ${closed.length} closed`],
      ['LEDGER', closed.length ? `${Math.round((ups / closed.length) * 100)}% up · net <span class="${net >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(net)}</span>` : 'no closed funded signals yet'],
      ['YOUR FILLS', fills.length ? `${fills.length} logged (this browser)` : '<span class="move-neg">none logged — the promotion test has not been run</span>'],
    ].map(([t, v]) => `<span class="dl-item"><span class="dl-tag">${t}</span>${v}</span>`).join('');
  }

  function renderExec() {
    renderGoLiveReview();
    const body = $('exec-body');
    if (!body || !lastRecs) return;
    const byKey = new Map(lastRecs.map((r) => [sigKey(r), r]));
    // signal picker: the most recent 25 funded-stream signals
    const sel = $('exec-sig');
    if (sel) {
      const chosen = sel.value;
      const opts = lastRecs
        .filter((r) => ASSETS[r.asset] && r.entry && (r.strategy === 'swing' || r.strategy === 'breakout' || r.strategy === 'scalp'))
        .sort((a, b) => b.t - a.t).slice(0, 25);
      sel.innerHTML = '<option value="">— pick the signal you took —</option>' +
        opts.map((r) => `<option value="${sigKey(r)}">${sigLabel(r)}</option>`).join('');
      sel.value = chosen;
    }
    const fills = loadFills();
    if (!fills.length) {
      body.innerHTML = '<tr><td colspan="8" class="table-empty">No fills logged yet. After you place a real trade, log it here — a month of fills tells you your true cost per trade.</td></tr>';
      $('exec-stats').hidden = true;
      return;
    }
    const drags = [], gaps = [];
    body.innerHTML = fills.map((f, idx) => {
      const sig = byKey.get(f.sig);
      const dir = sig ? (sig.side === 'long' ? 1 : -1) : 1;
      let drag = sig ? ((f.entry - sig.entry) / sig.entry) * dir * 100 : null; // + = paid worse
      // legacy junk guard: a fill logged in the wrong units (index points vs
      // ETF proxy) reads as thousands of %; keep the row but never the stat
      const implausible = drag != null && Math.abs(drag) > 25;
      if (drag != null && !implausible) drags.push(drag);
      if (implausible) drag = null;
      let yours = null, gap = null;
      if (sig && f.exit != null && !implausible) {
        yours = ((f.exit - f.entry) / f.entry) * dir * 100;
        if (sig.outcome !== 'open') { gap = yours - sig.movePct; gaps.push(gap); }
      }
      const cls = (v, flip) => (v == null ? '' : (flip ? -v : v) >= 0 ? 'move-pos' : 'move-neg');
      return `<tr>
        <td>${sig ? sigLabel(sig) : '<span class="radar-dist">signal no longer in ledger window</span>'}</td>
        <td class="num">${sig ? '$' + fmtPrice(sig.entry) : '—'}</td>
        <td class="num">$${fmtPrice(f.entry)}${f.risk ? ` <span class="radar-dist">£${fmtUsd(f.risk, 2)}</span>` : ''}</td>
        <td class="num ${cls(drag, true)}">${drag != null ? (drag >= 0 ? '−' : '+') + Math.abs(drag).toFixed(2) + '%' : implausible ? '<span class="radar-dist" title="Fill is 25%+ from the signal price — wrong units (index points vs ETF proxy?). Excluded from the averages.">units?</span>' : '—'}</td>
        <td class="num ${cls(yours)}">${yours != null ? fmtPct(yours) : '<span class="radar-dist">open</span>'}</td>
        <td class="num ${sig && sig.outcome !== 'open' ? cls(sig.movePct) : ''}">${sig ? (sig.outcome !== 'open' ? fmtPct(sig.movePct) : '<span class="radar-dist">open</span>') : '—'}</td>
        <td class="num ${cls(gap)}">${gap != null ? fmtPct(gap) : '—'}</td>
        <td><button class="exec-del" data-i="${idx}" type="button" title="Remove this fill">✕</button></td>
      </tr>`;
    }).join('');
    body.querySelectorAll('.exec-del').forEach((b) => b.addEventListener('click', () => {
      const f = loadFills();
      f.splice(+b.dataset.i, 1);
      saveFills(f);
      renderExec();
    }));
    const st = $('exec-stats');
    if (st) {
      const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const parts = [`${fills.length} fill${fills.length > 1 ? 's' : ''} logged`];
      if (drags.length) parts.push(`avg entry drag <strong class="${avg(drags) <= 0 ? 'move-pos' : 'move-neg'}">${avg(drags) >= 0 ? '−' : '+'}${Math.abs(avg(drags)).toFixed(2)}%</strong> per trade`);
      if (gaps.length) parts.push(`avg result gap vs ledger <strong class="${avg(gaps) >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(avg(gaps))}</strong> (${gaps.length} closed)`);
      st.hidden = false;
      st.innerHTML = parts.join(' · ') + ' · <span class="radar-dist">drag is the % you paid past the signal price in the trade\'s direction — it compounds; keep it under your market\'s modeled cost</span>';
    }
  }

  function bindExecForm() {
    const btn = $('exec-save');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    const warn = (msg) => {
      const w = $('exec-warn');
      if (w) { w.hidden = !msg; w.innerHTML = msg || ''; }
    };
    btn.addEventListener('click', () => {
      const sig = $('exec-sig').value;
      const entry = parseFloat($('exec-entry').value);
      const risk = parseFloat($('exec-risk').value);
      const exitV = parseFloat($('exec-exit').value);
      if (!sig || !(entry > 0)) { $('exec-entry').focus(); return; }
      // plausibility gate: a real fill sits within a few % of the signal
      // price. 25%+ away means wrong units — most likely an index-points
      // fill logged against an ETF-proxy signal — and one such row makes
      // the running drag average meaningless forever.
      const rec = (lastRecs || []).find((r) => sigKey(r) === sig);
      if (rec && rec.entry) {
        const off = (v) => Math.abs(v / rec.entry - 1) * 100;
        const bad = [['fill', entry], ...(exitV > 0 ? [['exit', exitV]] : [])].find(([, v]) => off(v) > 25);
        if (bad) {
          const proxy = INDEX_PROXIES.includes(rec.asset)
            ? ` This signal quotes the <strong>${ASSETS[rec.asset].fmp} ETF proxy</strong> — log the ${ASSETS[rec.asset].fmp} price, not your CFD's index points, or convert nothing and skip the log.`
            : '';
          warn(`Not logged: your ${bad[0]} $${fmtPrice(bad[1])} is ${off(bad[1]).toFixed(0)}% away from the signal's $${fmtPrice(rec.entry)} — that's a units mix-up, not slippage.${proxy}`);
          return;
        }
      }
      warn(null);
      const fills = loadFills();
      fills.unshift({ sig, entry, risk: risk > 0 ? risk : null, exit: exitV > 0 ? exitV : null, logged: Date.now() });
      saveFills(fills.slice(0, 200));
      $('exec-entry').value = ''; $('exec-exit').value = '';
      renderExec();
    });
  }

  /* ---------------- live scalp desk: the 1h stream, on-site ---------------- */

  // The validated 1h scalp combo used to be Telegram-only; scalps are
  // hourly opportunities, so the site now runs the same engine stream on
  // live 1h feeds. Fetches are frugal: once at load, then re-synced ~90s
  // after every hourly close (when a new signal can exist), never faster.
  let scalpState = null; // { [asset]: { candles, source } | { err } }

  async function fetch1h(cfg, key) {
    const now = Date.now();
    const day = (x) => new Date(x).toISOString().slice(0, 10);
    const range = `from=${day(now - 30 * 86400000)}&to=${day(now)}&apikey=${encodeURIComponent(key)}`;
    const urls = [
      `https://financialmodelingprep.com/stable/historical-chart/1hour?symbol=${encodeURIComponent(cfg.fmp)}&${range}`,
      `https://financialmodelingprep.com/api/v3/historical-chart/1hour/${encodeURIComponent(cfg.fmp)}?${range}`,
    ];
    let lastErr = 'no data';
    for (const url of urls) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (!Array.isArray(j) || !j.length) throw new Error((j && (j['Error Message'] || j.message)) || 'no data');
        const candles = j.map((v) => ({
          t: Date.parse(v.date.replace(' ', 'T') + 'Z'),
          o: +v.open, h: +v.high, l: +v.low, c: +v.close,
          v: v.volume != null ? +v.volume : 0,
        })).sort((a, b) => a.t - b.t).slice(-420);
        return { source: cfg.fmp, candles };
      } catch (e) { lastErr = e.message; }
    }
    throw new Error(lastErr);
  }

  async function refreshScalpData() {
    if (!$('scalp-desk')) return;
    const key = localStorage.getItem(FMP_KEY_STORE);
    const out = {};
    const feed = key ? null : await loadDeskFeed();
    for (const a of E.SCALP.ASSETS) {
      if (key) {
        try { out[a] = await fetch1h(ASSETS[a], key); continue; } catch (e) { out[a] = { err: e.message }; }
      } else if (feed?.h1?.[a]?.length) {
        out[a] = { candles: unpack(feed.h1[a]), source: 'desk feed' };
        continue;
      } else if (!out[a]) {
        out[a] = { err: 'key' };
      }
    }
    scalpState = out;
    renderScalpDesk();
  }

  function renderScalpDesk() {
    const box = $('scalp-desk');
    if (!box) return;
    const now = Date.now();
    const wknd = isMarketWeekend(now);
    const clock = $('scalp-clock');
    if (clock) {
      if (wknd) {
        clock.innerHTML = `<strong>Weekend — Gold and NAS100 closed.</strong> The 1h stream resumes after the Sunday reopen (~22:00 UTC); next valid window Mon ${String(E.SCALP.HOUR_FROM).padStart(2, '0')}:00–${E.SCALP.HOUR_TO}:00 UTC.`;
      } else {
        const next = (Math.floor(now / 3600000) + 1) * 3600000;
        const m = Math.floor((next - now) / 60000), sec = Math.floor(((next - now) % 60000) / 1000);
        const h = new Date(now).getUTCHours();
        const inSess = h >= E.SCALP.HOUR_FROM && h < E.SCALP.HOUR_TO;
        clock.innerHTML = `Next 1h close <strong>${m}m ${String(sec).padStart(2, '0')}s</strong> · session ${inSess ? '<strong class="move-pos">OPEN</strong>' : `<strong>closed</strong> (window ${String(E.SCALP.HOUR_FROM).padStart(2, '0')}:00–${E.SCALP.HOUR_TO}:00 UTC)`}`;
      }
    }
    if (!scalpState) return;
    box.innerHTML = E.SCALP.ASSETS.map((a) => {
      const st = scalpState[a];
      const name = `<span class="scalp-sym">${ASSETS[a].tab}${proxyTag(a)}</span>`;
      if (st.err === 'key') return `<p class="scalp-row">${name}<span class="radar-dist">desk feed not reachable — add your FMP data key (top of page) for the live 1h feed</span></p>`;
      if (st.err) return `<p class="scalp-row">${name}<span class="radar-dist">1h feed unavailable (${esc(String(st.err).slice(0, 40))})</span></p>`;
      const closed = E.closedPrefix(st.candles, now, E.SCALP.CANDLE_MS);
      if (closed.length < 100) return `<p class="scalp-row">${name}<span class="radar-dist">warming up (${closed.length} candles)</span></p>`;
      const ind = E.computeIndicators(closed);
      const i = closed.length - 1;
      const price = closed[i].c;
      // same volatility gate the engine and research use
      const atrPct = ind.atr[i] != null ? ind.atr[i] / price : null;
      let volOk = null;
      {
        let sum = 0, n = 0;
        for (let k = Math.max(0, i - E.SCALP.VOL_WINDOW); k < i; k++) {
          if (ind.atr[k] != null) { sum += ind.atr[k] / closed[k].c; n++; }
        }
        if (n > 50 && atrPct != null) volOk = atrPct > sum / n;
      }
      const h = new Date(now).getUTCHours();
      const sessOk = h >= E.SCALP.HOUR_FROM && h < E.SCALP.HOUR_TO;
      const sigs = E.computeScalpStream(closed, ind);
      const live = sigs.filter((s) => closed[i].t - s.t < E.SCALP.CANDLE_MS * 1.5 && closed[i].t - s.t >= 0);
      const dot = (ok, label) => `<span class="scalp-gate ${ok ? 'on' : ''}" title="${label} gate ${ok ? 'open' : 'closed'}">${ok ? '●' : '○'} ${label}</span>`;
      const gates = `${dot(sessOk, 'SESSION')}${dot(volOk === true, 'VOL')}`;
      // wall-clock staleness guard: 'live' above is relative to the LAST
      // CANDLE, so a stalled upstream feed would otherwise show a £-sized
      // FIRING (or an ARMED trigger) for hours after it expired
      const dataLagMs = now - (closed[i].t + E.SCALP.CANDLE_MS);
      if (!wknd && dataLagMs > 90 * 60000) {
        return `<p class="scalp-row">${name}<span class="num scalp-px">$${fmtPrice(price)}</span>${gates}<span class="scalp-status"><span class="radar-dist">feed lagging — last closed 1h candle ${relTime(closed[i].t + E.SCALP.CANDLE_MS)}; triggers would be computed on stale data, standing by until the feed catches up</span></span></p>`;
      }
      let status;
      if (live.length) {
        const s = live[live.length - 1];
        const risk = acctGbp() * (riskPct() / 100) * E.riskMultiplier({ strategy: 'scalp' });
        status = `<strong class="${s.side === 'long' ? 'move-pos' : 'move-neg'}">● FIRING ${s.side === 'long' ? '▲ LONG' : '▼ SHORT'}</strong> @ $${fmtPrice(s.entry)} · stop $${fmtPrice(s.stop)} · risk £${fmtUsd(risk, 2)} (0.5% weight) · trail 2×ATR, hard exit 18h`;
      } else if (sessOk && volOk) {
        const r = E.breakoutRadar(closed);
        const up = r.upPct <= r.downPct;
        status = `<strong class="move-pos">ARMED</strong> — gates open, nearest 1h trigger ${up ? '▲' : '▼'} $${fmtPrice(up ? r.up : r.down)} · ${Math.min(r.upPct, r.downPct).toFixed(2)}% away`;
      } else {
        status = `<span class="radar-dist">standing down — ${wknd ? 'market closed for the weekend' : !sessOk ? 'outside the validated session window' : 'volatility below its 200-hour average'}; a breakout now would NOT be a valid scalp</span>`;
      }
      return `<p class="scalp-row">${name}<span class="num scalp-px">$${fmtPrice(price)}</span>${gates}<span class="scalp-status">${status}</span></p>`;
    }).join('');
  }

  // re-sync ~90s after each hourly close (the only moment a new scalp can
  // exist), tick the countdown every 20s
  function scheduleScalp() {
    if (!$('scalp-desk')) return;
    refreshScalpData();
    setInterval(renderScalpDesk, 20 * 1000);
    const arm = () => {
      const ms = (Math.floor(Date.now() / 3600000) + 1) * 3600000 + 90 * 1000 - Date.now();
      setTimeout(() => { refreshScalpData(); arm(); }, Math.max(60 * 1000, ms));
    };
    arm();
  }

  // Session clocks: which markets are awake right now (approximate UTC
  // hours, ignoring DST shifts by design — this is orientation, not an
  // execution calendar). The scalp-window chip mirrors the 1h stream's
  // actual session gate from the engine config.
  function renderSessions() {
    const box = $('sess');
    if (!box) return;
    const d = new Date();
    const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
    const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const rows = [
      ['TOK', 'Tokyo', 0, 8 * 60],
      ['LDN', 'London', 7 * 60, 16 * 60],
      ['NY', 'New York', 12.5 * 60, 21 * 60],
      ['SCALP', 'Scalp window — the 1h stream\'s validated session gate (Gold + NAS100)', E.SCALP.HOUR_FROM * 60, E.SCALP.HOUR_TO * 60],
    ];
    const wknd = isMarketWeekend();
    box.innerHTML = rows.map(([short, name, a, b]) => {
      const on = !wknd && mins >= a && mins < b;
      return `<span class="dl-sess ${on ? 'on' : ''}" title="${name} · ${hh(a)}–${hh(b)} UTC${wknd ? ' (weekend — markets closed)' : ''}"><span class="sess-dot"></span>${short}</span>`;
    }).join('') + (wknd ? '<span class="dl-sess" title="FX, index and commodity CFDs reopen around Sun 22:00 UTC">WEEKEND</span>' : '');
  }

  // Action queue: the whole platform reduced to "what do I do right now".
  // Funded signals firing on ANY market, funded positions approaching their
  // hard time-exit, and scheduled-volatility warnings — or an explicit
  // stand-down. Everything here is derived from the same sweep, ledger and
  // edge verdicts the rest of the page uses.
  function renderActionQueue() {
    const list = $('aq-list');
    if (!list) return;
    const stamp = $('aq-stamp');
    if (stamp) stamp.textContent = `as of ${fmtClock(Date.now())} UTC`;
    const sweep = lastSweepRows || [];
    const items = [];
    const streamName = (s) => (s.strategy === 'swing' ? (s.early ? 'early swing' : 'swing') : s.strategy === 'scalp' ? 'scalp' : s.strategy === 'breakout' ? 'breakout' : 'cross');
    const isFunded = (s, asset) => E.fundedSide(s) && (s.strategy === 'swing' || s.strategy === 'scalp' ||
      (s.strategy === 'breakout' && edgeStatus?.assets?.[asset]?.edge === true));
    for (const r of sweep) {
      for (const s of (r.active || [])) {
        const sideHtml = `<span class="${s.side === 'long' ? 'move-pos' : 'move-neg'}">${s.side === 'long' ? '▲ LONG' : '▼ SHORT'}</span>`;
        if (isFunded(s, r.a)) {
          const risk = acctGbp() * (riskPct() / 100) * E.riskMultiplier(s);
          items.push({ tag: 'OPEN', cls: 'aq-open', asset: r.a, html: `${ASSETS[r.a].tab} ${sideHtml} ${streamName(s)} @ $${fmtPrice(s.entry)} — risk £${fmtUsd(risk)} (${(riskPct() * E.riskMultiplier(s)).toFixed(2)}% edge-weighted). Tap for size, stop and exit.` });
        } else {
          items.push({ tag: 'WATCH', cls: 'aq-watch', asset: r.a, html: `${ASSETS[r.a].tab} ${sideHtml} ${streamName(s)} @ $${fmtPrice(s.entry)} — paper only (${s.side === 'short' ? 'shorts failed side-split validation on this stream' : 'no validated edge on this market'}).` });
        }
      }
    }
    if (lastRecs) {
      const maxHoldH = (r) => (r.strategy === 'scalp' ? 18 : r.strategy === 'swing' ? (r.early ? 18 : 24) * 24 : 3 * 24);
      for (const r of lastRecs) {
        if (r.outcome !== 'open' || !ASSETS[r.asset] || !r.entry || !r.stop) continue;
        const hold = maxHoldH(r);
        const ageH = (Date.now() - r.t) / 3600000;
        if (ageH > hold * 1.5) continue; // ledger orphan, not a live position
        if (!isFunded(r, r.asset)) continue;
        const sideGlyph = `<span class="${r.side === 'long' ? 'move-pos' : 'move-neg'}">${r.side === 'long' ? '▲' : '▼'}</span>`;
        if (ageH >= hold) {
          items.push({ tag: 'CLOSE NOW', cls: 'aq-warn', asset: r.asset, html: `${ASSETS[r.asset].tab} ${sideGlyph} ${streamName(r)} from $${fmtPrice(r.entry)} is past its hard time-exit (${fmtTime(r.t + hold * 3600000)} UTC) — if you still hold it, close at market now.` });
        } else if (hold - ageH <= hold * 0.25) {
          items.push({ tag: 'CLOSE BY', cls: 'aq-close', asset: r.asset, html: `${ASSETS[r.asset].tab} ${sideGlyph} ${streamName(r)} from $${fmtPrice(r.entry)} reaches its hard time-exit ${fmtTime(r.t + hold * 3600000)} UTC — close at market then if the trailing stop hasn't already taken it out.` });
        }
      }
    }
    const eiaH = (E.nextEiaTime() - Date.now()) / 3600000;
    const oilLive = sweep.some((r) => r.a === 'OIL' && r.active?.length) ||
      (lastRecs || []).some((r) => r.asset === 'OIL' && r.outcome === 'open' && ASSETS[r.asset]);
    if (eiaH <= 8 && oilLive) {
      items.push({ tag: 'CAUTION', cls: 'aq-warn', html: `EIA petroleum report in ~${Math.max(1, eiaH).toFixed(0)}h — a scheduled WTI volatility spike. Don't open new oil risk into the print; existing stops stay where they are.` });
    }
    const openN = items.filter((i) => i.tag === 'OPEN').length;
    if (openN > 3) {
      items.push({ tag: 'CAP', cls: 'aq-warn', html: `${openN} signals qualify but the playbook caps total open risk at 3% — take the strongest validated edges first and skip the rest. Never shrink stops to fit more trades.` });
    }
    if (!items.length) {
      items.push({ tag: 'STAND DOWN', cls: 'aq-flat', html: 'No funded signal is live and no open position needs action. Flat is a position — doing nothing is the correct trade right now.' });
    }
    list.innerHTML = items.map((i) =>
      `<li class="${i.asset ? 'aq-link' : ''}"${i.asset ? ` data-asset="${i.asset}"` : ''}><span class="aq-tag ${i.cls}">${i.tag}</span><span class="aq-body">${i.html}</span></li>`).join('');
    list.querySelectorAll('li[data-asset]').forEach((li) => li.addEventListener('click', () => {
      currentAsset = li.dataset.asset;
      localStorage.setItem('budsignal-asset', currentAsset);
      refresh();
      document.getElementById('signal').scrollIntoView({ behavior: 'smooth' });
    }));
  }

  /* ---------------- intel desk (published by budsignal-intel.yml) ---------------- */

  const INTEL_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/intel.json';
  // Intel tables are context feeds read on phones too: compact the money
  // columns so the value cell fits a 390px card instead of sitting
  // off-screen behind a horizontal scroll. Exact figures stay in title=.
  const fmtUsdK = (v) => {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + Math.round(v);
  };
  const compactAmountRange = (s) => {
    if (!s) return '—';
    return s.replace(/\$([\d,]+)/g, (_, n) => fmtUsdK(parseFloat(n.replace(/,/g, '')))).replace(/\s*-\s*/g, '\u2013');
  };

  async function renderIntel() {
    const macroEl = $('intel-macro');
    if (!macroEl) return;
    let d = null;
    try {
      const r = await fetch(`${INTEL_URL}?v=${Math.floor(Date.now() / 900000)}`, { signal: AbortSignal.timeout(9000) });
      if (r.ok) d = await r.json();
    } catch (e) { /* not published yet */ }
    const empty = (msg) => `<li class="radar-dist">${msg}</li>`;
    const emptyRow = (n, msg) => `<tr><td colspan="${n}" class="table-empty">${msg}</td></tr>`;
    if (!d) {
      macroEl.innerHTML = empty('Intel not published yet — the 6-hour fetcher will populate this.');
      $('intel-poly').innerHTML = empty('Waiting for the fetcher.');
      $('intel-congress').innerHTML = emptyRow(5, 'Waiting for the fetcher.');
      $('intel-insider').innerHTML = emptyRow(5, 'Waiting for the fetcher.');
      return;
    }
    const srcMsg = (k) => (d.errors && d.errors[k] ? `Source unavailable: ${esc(d.errors[k])}` : 'Nothing in the latest fetch.');
    const inH = (t) => {
      const h = (t - Date.now()) / 3600000;
      return h <= 0 ? 'now' : h < 1 ? `in ${Math.round(h * 60)}m` : h < 48 ? `in ${h.toFixed(0)}h` : `in ${(h / 24).toFixed(0)}d`;
    };
    macroEl.innerHTML = (d.macro || []).map((ev) =>
      `<li><span class="intel-when">${esc(fmtTime(ev.t))} UTC</span><span class="wchip intel-cur">${esc(ev.cur)}</span>${esc(ev.name)}<span class="wi-right">${inH(ev.t)}</span></li>`).join('') || empty(srcMsg('macro'));
    $('intel-poly').innerHTML = (d.polymarket || []).map((m) =>
      `<li><span class="intel-odds ${m.yes >= 50 ? 'move-pos' : 'move-neg'}">${m.yes}%</span>${esc(m.q)}<span class="wi-right">$${fmtUsd(m.vol)}</span></li>`).join('') || empty(srcMsg('polymarket'));
    // Some disclosures carry no ticker (non-stock assets, baskets); the
    // fetcher stores '?' — render a muted dash, not a cryptic question mark.
    const tickCell = (t) => (!t || t === '?') ? '<td class="no-ticker" title="No ticker in the disclosure (non-stock asset or basket)">—</td>' : `<td>${esc(t)}</td>`;
    $('intel-congress').innerHTML = (d.congress || []).map((g) =>
      `<tr><td>${esc(String(new Date(g.t).toISOString()).slice(0, 10))}</td>${tickCell(g.ticker)}<td>${esc(g.who)}</td><td class="${/p|buy/i.test(g.side) ? 'move-pos' : 'move-neg'}">${esc(g.side)}</td><td class="num" title="${esc(g.amount || '')}">${esc(compactAmountRange(g.amount)).replace(/\u2013/g, '\u2013<wbr>')}</td></tr>`).join('') || emptyRow(5, srcMsg('congress'));
    // Rows dated >48h ahead are feed glitches (FMP has shipped 2028-dated
    // disclosures); intel.mjs drops them at fetch time, this guards data
    // published before that fix or any future regression.
    $('intel-insider').innerHTML = (d.insider || []).filter((g) => g.t <= Date.now() + 2 * 86400000).map((g) =>
      `<tr><td>${esc(String(new Date(g.t).toISOString()).slice(0, 10))}</td>${tickCell(g.ticker)}<td>${esc(g.who)}</td><td class="${g.side === 'BUY' ? 'move-pos' : 'move-neg'}">${esc(g.side)}</td><td class="num" title="${g.usd != null ? '$' + fmtUsd(g.usd) : ''}">${g.usd != null ? fmtUsdK(g.usd) : '—'}</td></tr>`).join('') || emptyRow(5, srcMsg('insider'));
  }

  // Realtime markets rail on the news floor — same sweep the tape uses.
  function renderWireRt() {
    const body = $('wire-rt');
    if (!body || !lastSweepRows) return;
    body.innerHTML = lastSweepRows.map((r) => `<tr class="wf-row ${r.a === wireFilter ? 'wf-active' : ''}" data-mkt="${r.a}" tabindex="0" role="button" aria-pressed="${r.a === wireFilter}" title="Filter the stream to ${ASSETS[r.a].tab} headlines">
      <td>${ASSETS[r.a].tab}${r.demo ? '<span class="radar-dist">*</span>' : ''}</td>
      <td class="num">${fmtPrice(r.price)}</td>
      <td class="num ${r.d24 >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(r.d24)}</td>
    </tr>`).join('');
    if (!body.dataset.bound) {
      body.dataset.bound = '1';
      body.addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-mkt]');
        if (tr && wireData) { wireFilter = wireFilter === tr.dataset.mkt ? null : tr.dataset.mkt; renderWireViews(); }
      });
      body.addEventListener('keydown', (e) => {
        const tr = e.target.closest('tr[data-mkt]');
        if (tr && wireData && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          wireFilter = wireFilter === tr.dataset.mkt ? null : tr.dataset.mkt;
          renderWireViews();
        }
      });
    }
  }

  // Ticker tape: every market's price and 24h change from the radar sweep.
  // Content is rendered twice so the -50% translate loops seamlessly.
  function renderTicker(rows) {
    const track = $('tape-track');
    if (!track || !rows.length) return;
    const items = rows.map((r) =>
      `<span class="tape-item"><span class="tape-sym">${ASSETS[r.a].tab}${proxyTag(r.a)}</span>` +
      `<span class="tape-px">${fmtPrice(r.price)}</span>` +
      `<span class="tape-delta ${r.d24 >= 0 ? 'pos' : 'neg'}">${r.d24 >= 0 ? '▲' : '▼'}${fmtPct(r.d24)}</span>` +
      `${r.demo ? '<span class="tape-px" style="opacity:.5">demo</span>' : ''}</span>`).join('');
    track.innerHTML = items + items;
  }

  /* ---------------- crude desk (WTI events + headlines) ---------------- */

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // One shared headline fetch (10-minute cache) feeds both the crude desk
  // and the market wire. Two sources, merged: the RSS wire (published to
  // the budsignal-data branch by a scheduled Action every 30 minutes —
  // free, no key) and FMP general news when a key is set. The browser
  // cannot read RSS feeds directly (no CORS headers), hence the mirror.
  // Returns: array = headlines, null = nothing reachable at all.
  let newsCache = { t: 0, items: null };
  let newsSrcCounts = { rss: 0, fmp: 0 };
  let wirePublished = 0; // server-side publish stamp of the RSS mirror
  const RSS_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/wire-rss.json';
  async function fetchGeneralNews() {
    if (newsCache.items && Date.now() - newsCache.t < 10 * 60 * 1000) return newsCache.items;
    const merged = [];
    const counts = { rss: 0, fmp: 0 };
    try {
      const r = await fetch(`${RSS_URL}?v=${Math.floor(Date.now() / 600000)}`, { signal: AbortSignal.timeout(9000) });
      if (r.ok) {
        const j = await r.json();
        wirePublished = j.updated || 0;
        for (const it of j.items || []) {
          merged.push({ title: it.title, url: it.url, site: it.site, img: it.img || null, publishedDate: new Date(it.t).toISOString().slice(0, 19) });
        }
        counts.rss = (j.items || []).length;
      }
    } catch (e) { /* rss mirror unreachable — fmp may still work */ }
    const key = localStorage.getItem(FMP_KEY_STORE);
    if (key) {
      const urls = [
        `https://financialmodelingprep.com/stable/news/general-latest?page=0&limit=60&apikey=${encodeURIComponent(key)}`,
        `https://financialmodelingprep.com/api/v3/general_news?page=0&apikey=${encodeURIComponent(key)}`,
      ];
      for (const u of urls) {
        try {
          const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
          if (!r.ok) continue;
          const j = await r.json();
          if (Array.isArray(j) && j.length) { counts.fmp = j.length; merged.push(...j); break; }
        } catch (e) { /* try next */ }
      }
    }
    if (!merged.length) return null;
    newsSrcCounts = counts;
    newsCache = { t: Date.now(), items: merged };
    return merged;
  }

  const newsLine = (n) => {
    const when = String(n.publishedDate || n.date || '').slice(0, 16).replace('T', ' ');
    const href = /^https?:\/\//.test(n.url || '') ? esc(n.url) : null;
    const title = esc((n.title || '').slice(0, 130));
    return `<li>${href ? `<a href="${href}" target="_blank" rel="noopener">${title}</a>` : title}` +
      `<span class="radar-dist"> · ${esc(n.site || n.publisher || '')} ${esc(when)}</span></li>`;
  };

  // Market wire: latest general headlines + crowd sentiment. Context only —
  // sentiment-extreme entries were TESTED as a strategy (funding-rate mean
  // reversion in the research pipeline) and failed out-of-sample, and public
  // headlines are in the price within seconds. Nothing here sizes a trade.
  async function renderSentiment() {
    const el = $('sent-line');
    if (!el) return;
    try {
      const r = await fetch('https://api.alternative.me/fng/?limit=2', { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('http');
      const j = await r.json();
      const now = j?.data?.[0];
      const prev = j?.data?.[1];
      if (!now) throw new Error('shape');
      const v = +now.value;
      const cls = v <= 25 ? 'move-neg' : v >= 75 ? 'move-pos' : '';
      el.innerHTML = `Crypto Fear &amp; Greed: <strong class="${cls}">${v} — ${esc(now.value_classification || '')}</strong>` +
        (prev ? `<span class="radar-dist"> · yesterday ${esc(String(prev.value))}</span>` : '') +
        ' — crowd mood as context. Sentiment-extreme entries failed walk-forward validation, so this number never sizes a trade.';
    } catch (e) {
      el.textContent = 'Sentiment feed unavailable right now (Fear & Greed via alternative.me).';
    }
  }

  // ---- wire pipeline: dedupe → entities → topics → tone, all in-browser ----
  // Transparent keyword lexicons, not a model: every tag below is a visible
  // word match anyone can check against the headline. Tone is a word count.
  // 2026-10-31, measured against the live batch: 71 of 100 headlines had no
  // lexicon hit while the wire was dominated by the Binance hack — "hack",
  // "breach", "stolen", "theft" were all invisible. Every word added below
  // appears in that batch and reads correctly in each of the 25 headlines it
  // tags; nothing was added speculatively.
  // 2026-11-04, measured against that day's live batch (election/risk-off
  // wire, 71 of 100 headlines lexicon-silent): added sinks/sank, rattle,
  // disaster, falters, falling (fall/fell never matched the participle),
  // slips, crunch, freefall, crushed, retreat, depress-; positive side
  // gained pops, boom(ing) and rising (rise/rose never matched it). Every
  // word was read in its headline before being added.
  // 2026-11-15: + milestone(s), success/successful(ly) — read in that day's
  // SpaceX Starship-catch headlines ("huge milestone", "successfully catches").
  // 2026-11-25: + secures (plural-verb form only, like "pops": bare "secure"
  // would tag "secure messaging") — read in "American Bitcoin secures
  // $150 million loan" in that day's live batch.
  const LEX_POS = /\b(rall(?:y|ies|ied|ying)|surg(?:e|es|ed|ing)|gain(?:s|ed)?|jump(?:s|ed)?|beat[s]?|record (?:\w+ )?(?:highs?|profits?|revenue)|profits? (?:nearly |almost )?(?:double[sd]?|triple[sd]?)|boost(?:s|ed)?|upgrade[sd]?|soar(?:s|ed|ing)?|rise[sn]?|rising|rose|strong(?:er)?|growth|bullish|optimis\w+|ease[sd]?|climb(?:s|ed)?|rebound(?:s|ed)?|recover\w*|higher|pops|boom(?:s|ing)?|milestone[s]?|success(?:ful|fully)?|enthusiasm|secures|triumph[s]?|pay(?:s|ing)? off|paid off|improv(?:e|es|ed|ing)|surprise[sd]? to the upside|resilien(?:ce|t)|trounc(?:e|es|ed|ing)|reassur(?:e|es|ed|ing|ance|ances)|turnaround[s]?|windfall[s]?|best since|winner[s]?|too cheap to ignore|shrug(?:s|ged)? off)\b/gi;
  // 2026-11-09: the Nvidia probe story dominated the batch and was
  // lexicon-silent — added scandal, probe/probing, investigat-, setback,
  // shutdown, threat(s/en-). All 8 tagged headlines were read in context.
  // 2026-11-22: Bitcoin's drop below $57,000 (a two-year low) led the wire
  // and its verb was silent — added tank(s/ed/ing) (with a lookbehind so
  // "think tank(s)" never matches), correction(s), drain(s/ed/ing). Every
  // added word was read in a headline of that day's live batch.
  // 2026-11-19: the Gulf/Iran war escalation dominated the wire for a second
  // day (oil near $92) and was lexicon-silent — the list had sanctions and
  // strikes but not attack(s) or war itself. Added attack-, war(s),
  // headwinds, bleak, losing; + enthusiasm on the positive side. Every
  // added word was read in a headline of that day's live batch.
  // 2026-11-15: the Huang-ousted-from-Nvidia story dominated the batch and
  // was lexicon-silent — added oust(s/ed/ing), turmoil, outage(s), slash-,
  // dip(s/ped) (verb forms only: bare "dip" would tag "buy the dip"),
  // stumble-, disappoint-, outflow(s); "crushed" widened to crush(ed/ing)
  // ("the spike is 'crushing folks'"). Every added word was read in a
  // headline of that day's live batch.
  // 2026-12-02: the Buffett obituary led the wire but stays untagged by
  // the 2026-11-28 rule (bare death/dies never tags obituaries). Four
  // real gaps in the same batch: surge[sd] missed the participle in
  // "yields and oil prices are surging" (widened like cutting), added
  // los(e/es/t) ("Russia Loses Major Turkish Oil Buyer" — loss/losing
  // never matched the verb), squeez(e/es/ed/ing) with a lookbehind so
  // "short squeeze" never tags ("Squeezing U.S. Shale Margins"), and
  // triumph(s) on the positive side ("a $20 billion triumph"). Every
  // added word was read in a headline of that day's live batch.
  // 2026-11-28: the Norse Atlantic bankruptcy, SAP's 10,000 job cuts and
  // the EU budget deadlock led the wire and were lexicon-silent — added
  // bankrupt(cy/cies), fail(s/ed/ing/ure/ures), deadlock(s/ed),
  // death cross (the chart pattern, as a phrase so plain "death" never
  // tags obituaries), and widened cut(s) to catch "cutting" with a
  // lookahead sparing "cutting edge"/"cutting-edge". "seize control" was
  // considered and rejected (direction depends on who seizes what).
  // Every added word was read in a headline of that day's live batch.
  // 2026-11-25: the Anthropic below-IPO-price story and the Huawei fraud
  // verdict led the wire and were lexicon-silent — added fraud(s),
  // convict(s/ed/ion), scrutiny, the price phrase breaks/broke/closes
  // below ("fell/drops below" was already caught by fell/drops),
  // pull(s/ed/ing) the plug. "charged" was considered and rejected (EV
  // charging, fee charges). Every added word was read in a headline of
  // that day's live batch.
  // 2026-12-15: "deteriorate" appeared twice and was silent (the G20
  // relationship headline, "Risk sentiment deteriorates") — added
  // deteriorat(e/es/ed/ing/ion), disruption(s) (two headlines; the
  // noun only, so "disruptive innovation" stays untagged),
  // cash-strapped (hyphenated or not), bust(s) (the boom-and-bust
  // counterpart to boom in LEX_POS), the phrase under fire, the verb
  // family starv(e/es/ed/ing), and tricky. Positive side gained the
  // phrase pays/paying/paid off ("China's Shale Oil Bet Pays Off").
  // "delays" stays rejected per 12-05. Every added word was read in a
  // headline of that day's live batch.
  // 2026-12-14: a thin Sunday wire with four one-sided silent words —
  // added the phrase in limbo ("Its Newest Block Is in Limbo"),
  // harsh(er/est) ("The Harsh Economics"), regret(s/ted/ting) ("Here's
  // why I regret it"), and the anchored phrase pull(s/ed/ing) out
  // of/from ("Indian investors pull out from domestic stock market" —
  // the of/from anchor spares "pull out all the stops"). "risks" (verb)
  // was considered and rejected ("repricing of risk" is a neutral noun
  // in this same batch), as were "caught fire" ("sales catch fire" is
  // positive) and "offensive" ("charm offensive", "go on the
  // offensive" in business). Every added word was read in a headline
  // of that day's live batch.
  // 2026-12-12: the stock-market rout led the wire and was lexicon-silent
  // — added rout(s) (\b spares "route"/"routed"), the phrase perfect
  // storm(s), bleed(s/ing)/bled with a lookahead sparing "bleeding
  // edge" (like cutting-edge), struggl(e/es/ed/ing) ("markets struggle
  // to find their footing"), and fade(s/d) ("Post-Fed relief fades").
  // Same-batch gap fix: the 12-07 phrase braces/braced/bracing for
  // missed the bare plural-subject verb ("markets brace for US
  // inflation test") — widened to brac(e/es/ed/ing) for; the trailing
  // "for" keeps it one-sided. Every added word was read in a headline
  // of that day's live batch.
  // 2026-12-10: the Fed-hike cluster led the wire but "hike(s)" is
  // REJECTED as direction-ambiguous with evidence in this very batch
  // ("we're making 2 price target hikes" is positive news while a rate
  // hike reads negative for risk assets); "hawkish" likewise flips by
  // asset (bad for stocks, good for the currency) and "curb"/"strains"
  // depend on what is curbed or strained ("virus strain" is a neutral
  // noun). Added the genuinely one-sided silent words: kill(s/ed) (verb
  // forms only — the rhetorical "kill me in taxes?" stays untagged),
  // deadly, quarantine(s/d), and pain ("worth the short-term pain").
  // Every added word was read in a headline of that day's live batch.
  // 2026-12-09: the Nvidia chip-smuggling prosecutions led the wire and
  // were lexicon-silent — added smuggl(e/es/ed/ing/er/ers) (two headlines,
  // incl. the Russian oil-smuggling network), conspiracy/conspiracies, and
  // the phrase wipe(s/d) out ("Wipe Out Asian Refiners' Profits").
  // "charged" stays rejected per the 2026-11-25 decision (EV charging, fee
  // charges). Two participle gaps widened like surge/cutting: soar now
  // catches "Soaring" (POS) and decline catches "declining" (NEG) — both
  // read in today's headlines. "jitters" was considered and rejected
  // ("shake off tech jitters" is a positive headline), as were "swells"
  // (profits swell = good) and "dies" (the 11-28 obituary rule). Every
  // added word was read in a headline of that day's live batch.
  // 2026-12-07: a cluster of recurring one-sided words was still silent —
  // crackdown(s) (its second appearance in a measured batch: the solar
  // crackdown today, the golf-course crackdown on 12-03), shortage(s)
  // ("Gas Shortages", "skills shortage"), blackout(s), cyberattack(s)
  // (hyphenated or not, completing the hack/breach family), stall(s/ed)
  // ("Hormuz talks stall" — bare "stall" accepted: in a finance wire it
  // is the verb, "rally stalls", not a market stall), drubbing ("Huang's
  // drubbing in Washington"), and the phrase braces/braced/bracing for
  // ("Iran Braces for a Winter of Blackouts"). Every added word was read
  // in a headline of that day's live batch.
  // 2026-12-05: the industry-wide bitcoin margin-call story led the wire
  // and was lexicon-silent — added nosedive(s/d) ("bitcoin nosedives"),
  // the phrase margin call(s) (two headlines), stress(es/ed) with a
  // lookahead sparing "stress test(s)" (the neutral banking exercise;
  // "CCC stress grows"), and sentenced + prison(s) (the Bolton verdict,
  // same one-sided family as convict-). "delays" was considered and
  // rejected (direction depends on what is delayed: delayed tariffs are
  // good news). Every added word was read in a headline of that day's
  // live batch.
  // 2026-12-03: the Kalshi illegal-gambling lawsuit, "Bitcoin hobbled",
  // the encryption-industry "scare" and "business confidence takes
  // another hit" were all lexicon-silent — added lawsuit(s), illegal,
  // scare(s/d), loom(s/ed/ing) (verb forms only: bare "loom" is a
  // weaving device), hobble(s/d), and the phrase takes a/another hit
  // (bare "hit" stays out: "hits record high"). "contradicts" was
  // considered and rejected (direction depends on what is contradicted),
  // as was the phrase "N-month low" (a low is good or bad depending on
  // the metric: unemployment at a low is good news). Every added word
  // was read in a headline of that day's live batch.
  // 2026-12-19: the Commerce blacklist action, the AI-backlash economy
  // piece and the chipdollar "fatal flaw" column were lexicon-silent —
  // added blacklist(s/ed/ing), backlash(es), subdued ("remains subdued
  // in December"), fatal(ly) (one-sided in headlines: fatal flaw, fatal
  // crash), and pan(s/ned) with a lookahead sparing "pans out" ("Critics
  // panned 'Avengers: Doomsday'"). Positive side gained
  // improv(e/es/ed/ing) ("French business confidence improves") and the
  // anchored phrase surprise(s/d) to the upside ("UK retail sales
  // surprise to the upside" — bare "upside" stays out: "upside risks"
  // flips by metric). "eerie" and "disinformation" were considered and
  // left out (tone words, not market direction). Every added word was
  // read in a headline of that day's live batch.
  // 2026-12-28: three silent headlines read in today's live batch —
  // added NEG hidden cost(s) ("The Hidden Cost of the World's Nuclear
  // Revival" — that headline nets -1, matching its pessimistic frame),
  // goug(e/es/ed/ing) ("I'm tired of being gouged") and criminal
  // ("alleged criminal proceeds"; the settled 11-25 rejection of bare
  // "charges" still holds — this tags the crime word, not the verb).
  // Considered and left out: reviv(e/al) — today's batch itself shows
  // the flip ("LNG Investment Boom Revives Oversupply Fears": revives
  // something negative), same object-dependence that rejected "heats
  // up" (12-22); "bottomed" (direction-dependent); "fight" (too broad
  // — "fight inflation"). No positive adds this pass — none of today's
  // silent headlines offered a one-sided positive word.
  // 2026-12-26: five silent headlines read in today's live batch —
  // added POS too cheap to ignore (Gerstner buying Nvidia) and
  // shrug(s/ged) off ("oil shrugs off Houthi claims" — resilience
  // family); NEG running out of time (Japan's nuclear comeback),
  // unauthoriz(ed/ation) ("extensive unauthorized drone use"; \b keeps
  // "authorization granted" untagged — probe-verified) and indigestion
  // (IPO "another case of indigestion"). Considered and left out:
  // "comeback" — both of today's reads sit in mixed frames ("Comeback
  // Is Running Out of Time", "Comeback Threatens Russia") so it waits
  // for a cleanly positive in-batch read; "accelerated"/"three-year
  // high" (direction flips with the metric: inflation vs a stock);
  // "weaponized" (today's read is a BULLISH cybersecurity pitch);
  // "stopped" ("stopped falling" flips); "creep up" (subject-
  // dependent). "truce" stays out per the 12-22 rejection.
  // 2026-12-23: "the best since 2022" (Mastercard holiday sales), "the
  // S&P 500's biggest winner" and "Profit Machine Under Pressure" were
  // lexicon-silent — added best since + winner(s) (POS) and the phrase
  // under pressure (NEG), each read in that day's live batch. Also
  // added their mirrors worst since + loser(s) (NEG), not in today's
  // batch but probe-tested: without loser(s), a "winners and losers"
  // round-up would read +1 instead of net 0, and worst since is as
  // one-sided as best since. Rejected: "holy grail" (the positivity in
  // "achieves its holy grail" is carried by achieves; "holy grail
  // remains out of reach" flips it), "ditch(es)" (direction depends on
  // what's ditched), and "blockade" (today's headline reports oil
  // still moving DESPITE the blockade — tagging it -1 would mislabel
  // a flows-held-up story).
  // 2026-12-22: the Nike-Durant termination, ASML "in the firing line"
  // and the Dunesday expectations miss were lexicon-silent — added
  // terminat(e/es/ed/ing/ion/ions), the phrase in the firing line,
  // cautious(ly) (risk-appetite word: "cautious consumer spending"),
  // and the negation-anchored phrase didn't/doesn't/don't live up to
  // (bare "live up to" stays out: "lives up to the hype" is positive —
  // guard verified). Positive side gained turnaround(s) ("Wall Street's
  // remarkable turnaround") and windfall(s) ("Record 2026 Windfall").
  // Rejected with in-batch evidence: "truce" (the Crimea-bridge war
  // headline ends "Ahead of Holiday Truce" and must not read +1),
  // "jolt" (direction depends on source: "much-needed jolt" is good,
  // "jolted by fears" is bad) and "heats up" (a race heating up is
  // good, inflation heating up is bad). Every added word was read in a
  // headline of that day's live batch.
  // 2026-12-21: "Asian stocks rallied" exposed a participle gap — rally
  // widened to rall(y/ies/ied/ying) like surge/soar. Also silent and
  // one-sided: resilien(ce/t) ("signs of market resilience"),
  // trounc(e/es/ed/ing) ("Dividend investing trounced the S&P 500" —
  // the beats family), reassur- ("Micron offers year-end reassurance"),
  // abort(s/ed/ing) ("SpaceX aborts Starship test flight"; \b keeps
  // "abortion" untagged — verified), and skepticism (noun only:
  // "skeptics proven wrong" could flip the adjective form). The Micron
  // headline nets 0 (reassurance + skepticism) — genuinely mixed.
  // "rogue" and "shuts down" were considered and left out (tone/context
  // words; "shutdown(s)" the noun already tags). Same-batch gap fix:
  // "Ignore death crosses" showed the 11-28 phrase misses the plural —
  // widened to death cross(es); that headline now nets 0 (death crosses
  // + resilience), matching its explicitly mixed framing. Every added
  // word was read in a headline of that day's live batch.
  const LEX_NEG =/\b(fall(?:s|ing)?|fell|drop(?:s|ped)?|slump(?:s|ed)?|plunge[sd]?|miss(?:es|ed)?|cut[s]?|downgrade[sd]?|fear[s]?|weak\w*|recession|crash\w*|bearish|tumble[sd]?|warn(?:s|ing|ings)?|strike[s]?|sanction[s]?|sell-?off|slide[s]?|slid|loss(?:es)?|declin(?:e|es|ed|ing)|worr\w+|crisis|lower|hack(?:s|ed|er|ers)?|breach(?:es|ed)?|stolen|theft|worst|despair|concern(?:s|ed)?|shrink(?:s|ing)?|shrank|resign(?:s|ed|ation)?|downward|sink(?:s|ing)?|sank|rattle[sd]?|disaster[s]?|falter(?:s|ed|ing)?|slip(?:s|ped|ping)?|crunch|freefall|crush(?:ed|ing)|retreat(?:s|ed)?|depress\w*|scandal[s]?|probe[sd]?|probing|investigat\w*|setback[s]?|shutdown[s]?|threat(?:s|en|ens|ened|ening)?|oust(?:s|ed|ing)?|turmoil|outage[s]?|slash(?:es|ed|ing)?|dip(?:s|ped)|stumble[sd]?|disappoint(?:s|ed|ing|ment)?|outflow[s]?|attack(?:s|ed|ing)?|war[s]?|headwind[s]?|bleak|losing|(?<!think[ -])tank(?:s|ed|ing)|correction[s]?|drain(?:s|ed|ing)?|fraud[s]?|convict(?:s|ed|ion|ions)?|scrutiny|(?:break(?:s)?|broke|close[sd]?) below|pull(?:s|ed|ing)? the plug|bankrupt(?:cy|cies)?|fail(?:s|ed|ing|ure|ures)?|deadlock(?:s|ed)?|death cross(?:es)?|cutting(?![ -]edge)|los(?:e|es|t)|(?<!short[ -])squeez(?:e|es|ed|ing)|lawsuit[s]?|illegal|scare[sd]?|loom(?:s|ed|ing)|hobble[sd]?|takes? (?:a|another) hit|nosedive[sd]?|margin call[s]?|stress(?:es|ed)?(?![ -]test)|sentenced|prison[s]?|crackdown[s]?|shortage[s]?|blackout[s]?|cyber-?attack[s]?|stall(?:s|ed)?|drubbing|brac(?:e|es|ed|ing) for|smuggl(?:e|es|ed|ing|er|ers)|conspirac(?:y|ies)|wipe[sd]? out|kill(?:s|ed)|deadly|quarantine[sd]?|pain|rout[s]?|perfect storm[s]?|bleed(?:s|ing)?(?![ -]edge)|bled|struggl(?:e|es|ed|ing)|fade[sd]?|in limbo|harsh(?:er|est)?|regret(?:s|ted|ting)?|pull(?:s|ed|ing)? out (?:of|from)|deteriorat(?:e|es|ed|ing|ion)|disruption[s]?|cash-?strapped|bust[s]?|under fire|starv(?:e|es|ed|ing)|tricky|blacklist(?:s|ed|ing)?|backlash(?:es)?|subdued|fatal(?:ly)?|pan(?:s|ned)(?![ -]out)|abort(?:s|ed|ing)?|skepticism|terminat(?:e|es|ed|ing|ion|ions)|in the firing line|cautious(?:ly)?|(?:did|does|do)n[\u2019']t live up to|under pressure|worst since|loser[s]?|running out of time|unauthoriz(?:ed|ation)|indigestion|hidden cost[s]?|goug(?:e|es|ed|ing)|criminal)\b/gi;
  const MKT_TAGS = [
    ['GOLD', /\bgold\b|\bxau\b|bullion/i],
    ['OIL', /\boil\b|crude|opec|\bwti\b|brent|petroleum|\beia\b|\blng\b|gasoline|diesel|natural gas/i],
    ['BTC', /bitcoin|\bbtc\b|crypto/i],
    ['GBPUSD', /sterling|\bpound\b|\bgbp\b|bank of england|\bboe\b/i],
    ['EURUSD', /\beuro\b|\becb\b|euro ?zone|\beur\/usd\b/i],
    ['NAS100', /nasdaq|big tech|megacap|tech stocks?/i],
    ['SPX500', /s&p ?500|\bs&p\b|\bspx\b|wall street/i],
    ['US30', /\bdow\b/i],
  ];
  // runs on HTML-ESCAPED titles, so "&" may appear as "&amp;"
  const MKT_HL = /\bgold\b|\bxau\b|bullion|\boil\b|crude|opec|\bwti\b|brent|petroleum|bitcoin|\bbtc\b|crypto|sterling|\bpound\b|bank of england|\beuro\b|\becb\b|nasdaq|s&(?:amp;)?p ?500|\bs&(?:amp;)?p\b|\bspx\b|\bdow\b|dollar|\bfed\b|fomc/gi;
  const TOPICS = [
    ['Rates & central banks', /\bfed\b|fomc|rate (?:cut|hike|decision)s?|central bank|\becb\b|\bboe\b|\bboj\b|\bpboc\b|\brba\b|\brbi\b|\brbnz\b|powell|inflation|\bcpi\b|interest rate|consumer sentiment|unemployment|payrolls/i],
    ['Earnings & guidance', /earnings|guidance|profit|revenue|quarterly|forecast[s]?|outlook/i],
    ['Oil & energy', /\boil\b|crude|opec|\bwti\b|brent|petroleum|energy|natural gas/i],
    ['Metals', /\bgold\b|silver|copper|bullion|platinum/i],
    ['Crypto', /bitcoin|crypto|ethereum|\bbtc\b|stablecoin/i],
    ['FX & dollar', /dollar|currenc|forex|\bfx\b|\byen\b|sterling|\beuro\b|\byuan\b|renminbi|\brupee\b|\b[a-z]{3}\/[a-z]{3}\b/i],
    ['Geopolitics & trade', /tariff[s]?|sanction[s]?|\bwar\b|geopolit|trade (?:deal|talks)|election|chin(?:a|ese)|beijing|houthi|missile|ceasefire|\btruce\b/i],
    ['Deals & IPOs', /merger|acquisition|\bipo\b|buyout|takeover/i],
    // added 2026-09-30 after measuring the live wire: 46 of 100 headlines
    // were invisible to every bucket — bonds/yields (the day's biggest
    // macro story), AI/tech, and plain company news carried most of them
    ['Bonds & yields', /treasur(?:y|ies)|\byields?\b|\bbonds?\b|gilts?|bunds?/i],
    ['AI & tech', /\bai\b|artificial intelligence|semiconductor|chipmaker|openai|nvidia|big tech|silicon valley/i],
    ['Companies & markets', /\bceo\b|layoffs?|wall street|\bstocks?\b|\bshares\b|dividend|buyback|analyst[s]?/i],
  ];

  // Tag matched words without ever re-matching inside an inserted tag:
  // matches are stashed and swapped back in one final pass.
  function hlTitle(title) {
    let s = esc(title);
    const stash = [];
    const wrap = (re, cls) => {
      s = s.replace(re, (m) => { stash.push(`<mark class="hl ${cls}">${m}</mark>`); return `\u0000${stash.length - 1}\u0000`; });
    };
    wrap(LEX_POS, 'hl-pos');
    wrap(LEX_NEG, 'hl-neg');
    wrap(MKT_HL, 'hl-mkt');
    wrap(/[+-]?\d+(?:\.\d+)?%/g, 'hl-num');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i]);
  }

  function analyzeNews(items) {
    const seen = new Set();
    const docs = [];
    let dupes = 0;
    for (const n of items) {
      const title = (n.title || '').trim();
      if (!title) continue;
      const key = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
      if (seen.has(key)) { dupes++; continue; }
      seen.add(key);
      const hay = `${title} ${n.text || ''}`;
      const markets = MKT_TAGS.filter(([, re]) => re.test(hay)).map(([m]) => m);
      const topics = TOPICS.filter(([, re]) => re.test(hay)).map(([t]) => t);
      const pos = (title.match(LEX_POS) || []).length;
      const neg = (title.match(LEX_NEG) || []).length;
      docs.push({ n, title, markets, topics, tone: pos - neg });
    }
    const topicCounts = TOPICS
      .map(([t]) => [t, docs.filter((d) => d.topics.includes(t)).length])
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1]);
    const mkts = MKT_TAGS
      .map(([m]) => {
        const tagged = docs.filter((d) => d.markets.includes(m));
        return { m, n: tagged.length, net: tagged.reduce((a, d) => a + d.tone, 0) };
      })
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
    return { docs, dupes, topicCounts, mkts };
  }

  const relTime = (t) => {
    if (!t) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
  };
  const docStamp = (d) => Date.parse(d.n.publishedDate || d.n.date || '') || 0;
  // every rendered "Xm ago" carries data-t; this keeps them honest between
  // wire fetches without re-rendering any DOM (no flicker, no animation restart)
  function tickWireTimes() {
    document.querySelectorAll('[data-t]').forEach((el) => {
      const txt = relTime(+el.dataset.t);
      if (el.textContent !== txt) el.textContent = txt;
    });
  }

  let wireData = null;        // last analyzeNews result, so filtering never refetches
  let wireFilter = null;      // asset key, or null for the full stream
  let wireTopicFilter = null; // topic name from the category bar, or null for all

  // story photo, when the feed carried one (media:content / enclosure / FMP
  // image field) — https only, silently removed if the hotlink 404s
  const storyImg = (n, cls) => {
    const u = n.img || n.image || null;
    return u && /^https:\/\//.test(u) ? `<img class="${cls}" src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('li,div,section')?.classList.remove('wi-has-thumb');this.remove()">` : '';
  };

  async function renderWire() {
    const list = $('wire-list');
    if (!list) return;
    renderSentiment();
    const pipe = $('wire-pipe');
    const items = await fetchGeneralNews();
    if (!items) {
      list.innerHTML = '<li class="radar-dist">Wire offline — the RSS mirror is unreachable and no FMP key is set.</li>';
      if (pipe) pipe.innerHTML = '<span class="dl-item"><span class="dl-tag">INGEST</span>0</span><span class="dl-item radar-dist">wire offline</span>';
      return;
    }
    const a = analyzeNews(items);
    wireData = a;
    const tagged = a.docs.filter((d) => d.markets.length).length;
    lastWireTone = { tagged, net: a.docs.reduce((x, d) => x + d.tone, 0) };
    renderBriefing();
    if (pipe) {
      pipe.innerHTML = [
        ['INGEST', `${items.length} headlines`],
        ['SOURCES', `${newsSrcCounts.rss} rss · ${newsSrcCounts.fmp} fmp`],
        ['DEDUPE', `${a.docs.length} kept · ${a.dupes} dropped`],
        ['ENTITIES', `${tagged} market-tagged`],
        ['TOPICS', `${a.topicCounts.length} clusters`],
        ['TONE', 'lexicon word count'],
        // honest freshness: the mirror's own publish stamp, not our fetch time —
        // over 90 minutes means the publisher crons are being throttled
        ...(wirePublished ? [['PUBLISHED', `<span data-t="${wirePublished}">${relTime(wirePublished)}</span>${Date.now() - wirePublished > 90 * 60000 ? ' <span class="move-neg">⚠ stale</span>' : ''}`]] : []),
        ['INDEXED', `${fmtClock(Date.now())} UTC`],
      ].map(([t, v]) => `<span class="dl-item"><span class="dl-tag">${t}</span>${v}</span>`).join('');
    }
    // headline ticker under the price tape: newest wire, never filtered.
    // Rendered here (on data change only), NOT in renderWireViews — replacing
    // the track's HTML restarts the scroll animation with a visible jump, so
    // a filter click must never touch it.
    const ntape = $('newstape-track');
    if (ntape) {
      const heads = a.docs.slice().sort((x, y) => docStamp(y) - docStamp(x)).slice(0, 14);
      if (heads.length) {
        const seg = heads.map((d) =>
          `<span class="tape-item"><span class="tape-sym">${esc((d.n.site || d.n.publisher || 'WIRE')).toUpperCase()}</span>` +
          `<span class="tape-head">${esc(d.title.slice(0, 110))}</span>` +
          `<span class="tape-px" data-t="${docStamp(d)}">${relTime(docStamp(d))}</span></span>`).join('');
        ntape.innerHTML = seg + seg; // doubled so the -50% translate loops seamlessly
        ntape.parentElement.hidden = false;
      }
    }
    renderWireViews();
  }

  // Stream + topic + tone panels, re-renderable when the market filter
  // changes without touching the network. Clicking a row in the tone table
  // (or a market chip on a headline) drills the stream down to that market.
  function renderWireViews() {
    const a = wireData;
    const list = $('wire-list');
    if (!a || !list) return;
    if (wireFilter && !a.mkts.some((x) => x.m === wireFilter)) wireFilter = null;
    if (wireTopicFilter && !a.topicCounts.some(([t]) => t === wireTopicFilter)) wireTopicFilter = null;
    const note = $('wire-filter-note');
    if (note) {
      note.hidden = !wireFilter;
      if (wireFilter) note.innerHTML = `Showing <strong>${ASSETS[wireFilter].tab}</strong>-tagged headlines only · <button class="wf-clear" id="wf-clear" type="button">✕ show all</button>`;
    }
    const stamp = docStamp;
    // category bar: ALL + every live topic cluster, counts included — the
    // active chip filters the stream the same way the market rows do
    const cats = $('wire-cats');
    if (cats) {
      const chip = (label, topic, count, active) =>
        `<button class="wcat${active ? ' wcat-active' : ''}" data-topic="${esc(topic)}" type="button" aria-pressed="${active}">${esc(label)}${count != null ? `<span class="wcat-n">${count}</span>` : ''}</button>`;
      cats.innerHTML = chip('All news', '', null, !wireTopicFilter) +
        a.topicCounts.map(([t, c]) => chip(t, t, c, wireTopicFilter === t)).join('');
      if (!cats.dataset.bound) {
        cats.dataset.bound = '1';
        cats.addEventListener('click', (e) => {
          const b = e.target.closest('.wcat');
          if (b) { wireTopicFilter = b.dataset.topic || null; renderWireViews(); }
        });
      }
    }
    const toneTag = (d) => (d.tone > 0 ? `<span class="wt wt-pos">+${d.tone}</span>` : d.tone < 0 ? `<span class="wt wt-neg">${d.tone}</span>` : '<span class="wt">0</span>');
    const mktChips = (d) => d.markets.map((m) => `<button class="wchip wchip-mkt" data-mkt="${m}" type="button" title="Filter the stream to ${ASSETS[m] ? ASSETS[m].tab : m} headlines">${ASSETS[m] ? ASSETS[m].tab : m}</button>`).join('');
    const rightMeta = (d) => `<span class="wi-right">${d.topics[0] ? `<span class="wi-topic">${esc(d.topics[0])} · </span>` : ''}<span data-t="${stamp(d)}">${relTime(stamp(d))}</span></span>`;
    const docs = a.docs
      .filter((d) => !wireFilter || d.markets.includes(wireFilter))
      .filter((d) => !wireTopicFilter || d.topics.includes(wireTopicFilter))
      .slice().sort((x, y) => stamp(y) - stamp(x));
    // lead story: the newest market-tagged headline near the top of the wire
    const lead = docs.slice(0, 6).find((d) => d.markets.length) || docs[0] || null;
    const leadBox = $('wire-lead');
    if (leadBox) {
      if (lead) {
        const href = /^https?:\/\//.test(lead.n.url || '') ? esc(lead.n.url) : null;
        const t = hlTitle(lead.title.slice(0, 200));
        leadBox.hidden = false;
        leadBox.innerHTML = storyImg(lead.n, 'lead-img') +
          `${href ? `<a class="lead-title" href="${href}" target="_blank" rel="noopener">${t}</a>` : `<span class="lead-title">${t}</span>`}` +
          `<span class="wire-meta">${toneTag(lead)}${mktChips(lead)}<span class="radar-dist">${esc(lead.n.site || lead.n.publisher || '')} · <span data-t="${stamp(lead)}">${relTime(stamp(lead))}</span></span></span>`;
      } else { leadBox.hidden = true; leadBox.innerHTML = ''; }
    }
    // secondary hero cards beside the lead: the next two stories, photo
    // stories first so the cluster reads like a front page
    const subBox = $('wire-sub');
    let subs = [];
    if (subBox) {
      const pool = docs.filter((d) => d !== lead);
      subs = pool.filter((d) => d.n.img || d.n.image).slice(0, 2);
      if (subs.length < 2) subs = subs.concat(pool.filter((d) => !subs.includes(d)).slice(0, 2 - subs.length));
      subBox.hidden = subs.length < 2;
      subBox.innerHTML = subs.length < 2 ? '' : subs.map((d) => {
        const href = /^https?:\/\//.test(d.n.url || '') ? esc(d.n.url) : null;
        const t = hlTitle(d.title.slice(0, 110));
        return `<div class="sub-item">${storyImg(d.n, 'sub-img')}` +
          `<span class="sub-body">${href ? `<a class="sub-title" href="${href}" target="_blank" rel="noopener">${t}</a>` : `<span class="sub-title">${t}</span>`}` +
          `<span class="wire-meta">${toneTag(d)}<span class="radar-dist">${esc(d.n.site || d.n.publisher || '')} · <span data-t="${stamp(d)}">${relTime(stamp(d))}</span></span></span></span></div>`;
      }).join('');
      if (subBox.hidden) subs = [];
    }
    const rows = docs.filter((d) => d !== lead && !subs.includes(d));
    list.innerHTML = rows.slice(0, wireFilter || wireTopicFilter ? 16 : 12).map((d) => {
      const href = /^https?:\/\//.test(d.n.url || '') ? esc(d.n.url) : null;
      const t = hlTitle(d.title.slice(0, 140));
      const th = storyImg(d.n, 'wi-thumb');
      return `<li class="wire-item${th ? ' wi-has-thumb' : ''}">${th}<span class="wi-body"><span class="wi-head">${href ? `<a href="${href}" target="_blank" rel="noopener">${t}</a>` : t}${rightMeta(d)}</span>` +
        `<span class="wire-meta">${toneTag(d)}${mktChips(d)}<span class="radar-dist">${esc(d.n.site || d.n.publisher || '')}</span></span></span></li>`;
    }).join('') || `<li class="radar-dist">No ${wireTopicFilter ? `“${esc(wireTopicFilter)}” ` : ''}${wireFilter ? ASSETS[wireFilter].tab + '-tagged ' : ''}headlines in the latest batch.</li>`;
    // most charged: the loudest lexicon tones in the whole batch
    const hot = $('wire-hot');
    if (hot) {
      const loud = a.docs.filter((d) => d.tone !== 0).sort((x, y) => Math.abs(y.tone) - Math.abs(x.tone)).slice(0, 5);
      hot.innerHTML = loud.map((d) => {
        const href = /^https?:\/\//.test(d.n.url || '') ? esc(d.n.url) : null;
        return `<li class="wire-item hot-item"><span class="wi-head">${toneTag(d)} ${href ? `<a href="${href}" target="_blank" rel="noopener">${esc(d.title.slice(0, 90))}</a>` : esc(d.title.slice(0, 90))}<span class="wi-right" data-t="${stamp(d)}">${relTime(stamp(d))}</span></span></li>`;
      }).join('') || '<li class="radar-dist">Nothing charged in this batch.</li>';
    }
    renderWireRt();
    const tl = $('topic-list');
    if (tl) {
      const max = a.topicCounts[0]?.[1] || 1;
      tl.innerHTML = a.topicCounts.map(([t, c]) =>
        `<li><span class="topic-name">${t}</span><span class="topic-bar"><span style="width:${Math.round((c / max) * 100)}%"></span></span><span class="topic-n">${c}</span></li>`).join('') ||
        '<li class="radar-dist">No topics matched this batch.</li>';
    }
    const mb = $('wire-mkts');
    if (mb) {
      mb.innerHTML = a.mkts.map(({ m, n, net }) => {
        const cls = net > 0 ? 'move-pos' : net < 0 ? 'move-neg' : 'radar-dist';
        const glyph = net > 0 ? '▲' : net < 0 ? '▼' : '·';
        return `<tr class="wf-row ${m === wireFilter ? 'wf-active' : ''}" data-mkt="${m}" tabindex="0" role="button" aria-pressed="${m === wireFilter}" title="Filter the stream to ${ASSETS[m] ? ASSETS[m].tab : m} headlines"><td>${ASSETS[m] ? ASSETS[m].tab : m}</td><td class="num">${n}</td><td class="num ${cls}">${glyph} ${net > 0 ? '+' : ''}${net}</td></tr>`;
      }).join('') || '<tr><td colspan="3" class="table-empty">No tracked market tagged in this batch.</td></tr>';
    }
    // one delegated binding per element, survives re-renders
    const toggle = (m) => { wireFilter = wireFilter === m ? null : m; renderWireViews(); };
    if (mb && !mb.dataset.bound) {
      mb.dataset.bound = '1';
      mb.addEventListener('click', (e) => {
        const tr = e.target.closest('tr[data-mkt]');
        if (tr) toggle(tr.dataset.mkt);
      });
      mb.addEventListener('keydown', (e) => {
        const tr = e.target.closest('tr[data-mkt]');
        if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(tr.dataset.mkt); }
      });
    }
    if (!list.dataset.bound) {
      list.dataset.bound = '1';
      list.addEventListener('click', (e) => {
        const chip = e.target.closest('.wchip-mkt');
        if (chip) toggle(chip.dataset.mkt);
      });
    }
    if (note && !note.dataset.bound) {
      note.dataset.bound = '1';
      note.addEventListener('click', (e) => {
        if (e.target.closest('.wf-clear')) { wireFilter = null; renderWireViews(); }
      });
    }
  }

  /* ---------------- live market lookup (view-only) ---------------- */

  // Search any ticker via FMP and show a live quote. Deliberately view-only:
  // markets outside the validated eight never get signals or sizing — a new
  // market earns its way in through the monthly research audition, not a
  // search box.
  async function runLookup(q) {
    const box = $('lookup-results');
    if (!box) return;
    q = q.trim();
    if (!q) { box.hidden = true; return; }
    const key = localStorage.getItem(FMP_KEY_STORE);
    box.hidden = false;
    if (!key) { box.innerHTML = '<div class="radar-dist">Add your FMP data key (top of the dashboard) to search live markets.</div>'; return; }
    box.innerHTML = '<div class="radar-dist">Searching…</div>';
    try {
      const r = await fetch(`https://financialmodelingprep.com/api/v3/search?query=${encodeURIComponent(q)}&limit=6&apikey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(9000) });
      if (!r.ok) throw new Error('http');
      const hits = (await r.json()).filter((h) => h && h.symbol).slice(0, 6);
      if (!hits.length) { box.innerHTML = '<div class="radar-dist">No matches.</div>'; return; }
      const quotes = new Map();
      try {
        const qr = await fetch(`https://financialmodelingprep.com/api/v3/quote/${hits.map((h) => encodeURIComponent(h.symbol)).join(',')}?apikey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(9000) });
        if (qr.ok) for (const x of await qr.json()) quotes.set(x.symbol, x);
      } catch (e) { /* names without quotes still help */ }
      box.innerHTML = hits.map((h) => {
        const qt = quotes.get(h.symbol);
        const chg = qt?.changesPercentage;
        return `<div class="lu-row"><span class="lu-sym">${esc(h.symbol)}</span><span class="lu-name">${esc(h.name || '')}</span>` +
          (qt && qt.price != null
            ? `<span class="num">$${fmtPrice(qt.price)}</span><span class="num ${chg >= 0 ? 'move-pos' : 'move-neg'}">${chg != null ? fmtPct(chg) : ''}</span>`
            : '<span class="radar-dist">no live quote</span>') +
          '</div>';
      }).join('') + '<div class="radar-dist lu-note">View-only. Markets outside the validated eight never get signals or sizing here — new markets audition through the monthly research gate.</div>';
    } catch (e) {
      box.innerHTML = '<div class="radar-dist">Search unavailable (rate limit or data plan).</div>';
    }
  }

  // Headlines are context, never a signal input: public news is in the price
  // within seconds. The genuinely predictable part is the TIMING of scheduled
  // volatility — the EIA weekly petroleum print — so that gets a countdown.
  async function renderOilNews() {
    const list = $('news-list');
    const eia = $('eia-line');
    if (!list || !eia) return;
    const next = E.nextEiaTime();
    const hrs = (next - Date.now()) / 3600000;
    eia.textContent = `Next EIA weekly petroleum report: ${fmtTime(next)} UTC` +
      ` (${hrs < 48 ? 'in ~' + hrs.toFixed(0) + 'h' : 'in ~' + Math.ceil(hrs / 24) + ' days'})` +
      ' — WTI usually spikes around the print. Manage entries and stops accordingly; the direction of the reaction is not predictable.';
    const items = await fetchGeneralNews();
    if (!items) { list.innerHTML = '<li class="radar-dist">Wire offline — the RSS mirror is unreachable and no FMP key is set.</li>'; return; }
    const RE = /\b(oil|crude|opec|eia|barrel|wti|brent|petroleum)\b/i;
    const oil = items.filter((n) => RE.test(`${n.title || ''} ${n.text || ''}`)).slice(0, 8);
    list.innerHTML = oil.length
      ? oil.map(newsLine).join('')
      : '<li class="radar-dist">No crude-related headlines in the latest batch.</li>';
  }

  function renderTrackRecord(signals, baseline, candles, ind, breakout) {
    // Filters are only worth shipping if they measurably beat the raw cross —
    // so the comparison is computed and shown, not asserted. Same for the
    // trailing-exit experiment: identical entries, different exit, measured.
    const wrF = E.favorableRate(E.closedOf(signals));
    const wrB = E.favorableRate(E.closedOf(baseline));
    const trail = E.trailingComparison(candles, ind, signals);
    $('track-sub').textContent =
      `Every ${currentAsset} signal the rule set produced over the loaded history — recomputed from raw candles on each page load, so it cannot be curated.` +
      (wrF != null && wrB != null
        ? ` Filtered rules: ${wrF.toFixed(0)}% favorable (${E.closedOf(signals).length} closed) vs ${wrB.toFixed(0)}% for the unfiltered EMA-cross baseline (${E.closedOf(baseline).length} closed) over the same span.`
        : '') +
      (trail
        ? ` Exit experiment on the same entries: fixed target averaged ${fmtPct(trail.fixed.avg)} per signal vs ${fmtPct(trail.trail.avg)} with a trailing stop (${trail.trail.favPct.toFixed(0)}% favorable, ${trail.trail.n} signals).`
        : '');

    const body = $('record-body');
    const merged = [...signals, ...breakout].sort((a, b) => b.t - a.t);
    if (!merged.length) {
      body.innerHTML = '<tr><td colspan="7" class="table-empty">No signals over the loaded history.</td></tr>';
      return;
    }
    const rows = merged.map((s) => {
      const outcome =
        s.outcome === 'win' ? '<span class="outcome win">✓ Target hit</span>' :
        s.outcome === 'loss' ? '<span class="outcome loss">✕ Stopped out</span>' :
        s.outcome === 'be' ? '<span class="outcome flat">◇ Breakeven stop</span>' :
        s.outcome === 'trail' ? `<span class="outcome ${s.movePct >= 0 ? 'win' : 'loss'}" title="${s.exitHow === 'time' ? 'exit window lapsed — closed at market' : 'the trailing stop was hit'}">${s.exitHow === 'time' ? '⏱ Window exit' : s.exitHow === 'stop' ? '⤳ Trail stop' : '⤳ Trailed out'}</span>` :
        s.outcome === 'open' ? '<span class="outcome flat">● Open</span>' :
        '<span class="outcome flat">◦ Expired at market</span>';
      const moveCls = s.movePct >= 0 ? 'move-pos' : 'move-neg';
      return `<tr>
        <td>${fmtTime(s.t)}</td>
        <td>${s.strategy === 'breakout' ? '◆ Breakout' : s.strategy === 'swing' ? (s.early ? '🌊 Early swing (20d)' : '🌊 Swing (daily)') : s.strategy === 'scalp' ? '⚡ Scalp (1h)' : 'Cross'}</td>
        <td><span class="side-badge ${s.side}">${s.side === 'long' ? '▲ LONG' : '▼ SHORT'}</span></td>
        <td class="num">$${fmtPrice(s.entry)}</td>
        <td class="num">${s.exit != null ? '$' + fmtPrice(s.exit) : '—'}</td>
        <td>${outcome}</td>
        <td class="num ${moveCls}">${fmtPct(s.movePct)}</td>
      </tr>`;
    });
    body.innerHTML = rows.join('');
  }

  function renderHero(candles) {
    const last = candles[candles.length - 1];
    // 24h ago = 6 candles back on the 4h chart
    const ref = candles[Math.max(0, candles.length - 7)];
    const delta = ((last.c - ref.c) / ref.c) * 100;
    $('hero-symbol').textContent = ASSETS[currentAsset].pair;
    $('hero-price').textContent = `$${fmtPrice(last.c)}`;
    const dEl = $('hero-delta');
    dEl.textContent = `${fmtPct(delta)} · 24h`;
    dEl.className = `hero-price-delta ${delta >= 0 ? 'pos' : 'neg'}`;
  }

  /* ---------------- live performance (signal ledger) ---------------- */

  // Written by the alert bot every 4h to the budsignal-data branch; rows are
  // recorded when signals fire, so they cannot be retro-fitted.
  const LEDGER_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/performance.json';
  const ML_MODEL_URL = 'https://raw.githubusercontent.com/lordbastian83/dig/budsignal-data/ml-model.json';

  // ML meta-model: published by the research job ONLY if it passed
  // out-of-sample validation; absence means no model earned its place.
  let mlModel = null;
  async function loadMlModel() {
    try {
      const r = await fetch(`${ML_MODEL_URL}?v=${Math.floor(Date.now() / 3600000)}`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) mlModel = await r.json();
    } catch (e) { /* no model published */ }
  }

  async function loadPerformance() {
    let data = null;
    try {
      const r = await fetch(`${LEDGER_URL}?v=${Math.floor(Date.now() / 600000)}`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) data = await r.json();
    } catch (e) { /* fall through */ }
    if (!data) {
      try {
        const r = await fetch('performance.json', { signal: AbortSignal.timeout(4000) });
        if (r.ok) data = await r.json();
      } catch (e) { /* fall through */ }
    }
    renderPerformance(data);
  }

  // Paper account: starts at the user's own account size (default £3,500),
  // risking the same edge-weighted fraction per trade the trade plan uses
  // (position sized to the stop distance), compounded chronologically, net
  // of per-market costs.
  const PAPER_COSTS = { BTC: 0.10, ETH: 0.10, SOL: 0.10, XRP: 0.10, GOLD: 0.05, OIL: 0.05, US30: 0.02, NAS100: 0.02, SPX500: 0.02, GBPUSD: 0.03, EURUSD: 0.03 };
  function renderPaperAccount(recs) {
    const start = acctGbp();
    // One compounding routine serves both the full-ledger account and the
    // live-only re-run below (2026-11-27), so the as-it-fired line is the
    // same arithmetic over a filtered row set and can never drift from it.
    const run = (rows) => {
      const closed = rows.filter((r) => r.outcome !== 'open' && r.entry && r.stop)
        .sort((a, b) => a.t - b.t);
      let equity = start, peak = start, maxDD = 0, best = null, worst = null;
      const trades = []; // per-trade series feeding the quant tearsheet
      for (const r of closed) {
        const stopPct = Math.abs(r.entry - r.stop) / r.entry * 100;
        if (!stopPct) continue;
        const netMove = r.movePct - (PAPER_COSTS[r.asset] ?? 0.05);
        const R = netMove / stopPct;           // outcome in risk units
        const fret = 0.01 * E.riskMultiplier(r) * R; // fractional account return, 1% base edge-weighted
        const pnl = equity * fret;
        equity += pnl;
        peak = Math.max(peak, equity);
        const dd = (peak - equity) / peak * 100;
        maxDD = Math.max(maxDD, dd);
        trades.push({ t: r.t, R, fret, equity, dd });
        if (best == null || pnl > best) best = pnl;
        if (worst == null || pnl < worst) worst = pnl;
      }
      return { closed, trades, equity, maxDD, best, worst };
    };
    const { closed, trades, equity, maxDD, best, worst } = run(recs);
    const ret = (equity / start - 1) * 100;
    const tp = $('term-paper');
    if (tp) {
      tp.textContent = `£${fmtUsd(equity)} (${fmtPct(ret)})`;
      tp.className = ret >= 0 ? 'move-pos' : 'move-neg';
    }
    renderTearsheet(trades, start, equity, maxDD);
    $('paper-equity').textContent = `£${fmtUsd(equity)}`;
    $('paper-start').textContent = `started at £${fmtUsd(start)}`;
    const retEl = $('paper-return');
    retEl.textContent = fmtPct(ret);
    retEl.classList.remove('pos', 'neg');
    retEl.classList.add(ret >= 0 ? 'pos' : 'neg');
    $('paper-trades').textContent = `${closed.length} closed trades, 1% risk each`;
    $('paper-dd').textContent = `−${maxDD.toFixed(1)}%`;
    $('paper-best').textContent = best != null ? fmtGbpSigned(Math.max(best, 0)) : '—';
    $('paper-worst').textContent = worst != null ? `worst ${fmtGbpSigned(Math.min(worst, 0))}` : '—';
    // The as-it-fired re-run: same arithmetic, only rows recorded live
    // (no backfill), so the pooled tiles above can never read stronger
    // than the record the bot actually produced while running.
    const liveNote = $('paper-live-note');
    if (liveNote) {
      const live = run(recs.filter((r) => r.recorded === 'live'));
      if (live.trades.length >= 5) {
        const lret = (live.equity / start - 1) * 100;
        liveNote.hidden = false;
        liveNote.innerHTML = `As it fired — the same account over only the ${live.trades.length} closed trades recorded live (the "live" count in the tiles also includes still-open signals), none backfilled: <span class="${lret >= 0 ? 'move-pos' : 'move-neg'}">£${fmtUsd(live.equity)} (${fmtPct(lret)})</span> · max drawdown −${live.maxDD.toFixed(1)}%. The tiles above pool backfilled history replayed on first run.`;
        // the header quotes the pooled figure page-wide; its hover carries
        // the as-it-fired counterpart so the most prominent number on the
        // page is never the only one a reader sees (2026-11-30)
        if (tp) tp.title = `Pools ${closed.length} closed ledger trades, most backfilled from history on first run. As it fired (${live.trades.length} closed live trades only): £${fmtUsd(live.equity)} (${fmtPct(lret)})`;
      } else {
        liveNote.hidden = true;
        if (tp) tp.removeAttribute('title');
      }
    }
  }

  /* ---------------- quant tearsheet ---------------- */

  // Institutional-style statistics over the paper-account trade series.
  // Everything derives from the same ledger the tiles use — no separate
  // data source, so the tearsheet can never disagree with the account.
  function renderTearsheet(trades, start, endEquity, maxDD) {
    const wrap = $('ts-tiles');
    if (!wrap || trades.length < 5) return;
    const n = trades.length;
    const spanDays = Math.max(1, (trades[n - 1].t - trades[0].t) / 86400000);
    const years = spanDays / 365;
    const perYear = n / years;

    const rets = trades.map((x) => x.fret);
    const mean = rets.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
    const sharpe = sd > 0 ? (mean / sd) * Math.sqrt(perYear) : null;

    const Rs = trades.map((x) => x.R);
    const expectR = Rs.reduce((a, b) => a + b, 0) / n;
    const wins = Rs.filter((r) => r > 0), losses = Rs.filter((r) => r <= 0);
    const avgWin = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : 0;
    const avgLoss = losses.length ? -losses.reduce((a, b) => a + b, 0) / losses.length : 0;

    const cagr = (Math.pow(endEquity / start, 1 / Math.max(years, 0.25)) - 1) * 100;
    const mar = maxDD > 0 ? (cagr / maxDD) : null;

    // Monte Carlo: resample the observed per-trade returns (seeded, so the
    // page shows the same figure on every load) over the next 100 trades and
    // take the 95th-percentile max drawdown across 1,000 paths.
    let seed = 42;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const dds = [];
    for (let p = 0; p < 1000; p++) {
      let eq = 1, pk = 1, dd = 0;
      for (let i = 0; i < 100; i++) {
        eq *= 1 + rets[Math.floor(rand() * n)];
        pk = Math.max(pk, eq);
        dd = Math.max(dd, (pk - eq) / pk);
      }
      dds.push(dd);
    }
    dds.sort((a, b) => a - b);
    const mc95 = dds[Math.floor(0.95 * dds.length)] * 100;

    $('ts-cagr').textContent = fmtPct(cagr);
    $('ts-cagr').className = `tile-value ${cagr >= 0 ? 'pos' : 'neg'}`;
    $('ts-sharpe').textContent = sharpe != null ? sharpe.toFixed(2) : 'n/a';
    $('ts-expect').textContent = `${expectR >= 0 ? '+' : ''}${expectR.toFixed(2)}R`;
    $('ts-payoff').textContent = `${((wins.length / n) * 100).toFixed(0)}% win · payoff ${avgLoss > 0 ? (avgWin / avgLoss).toFixed(1) : '∞'}:1`;
    $('ts-mar').textContent = mar != null ? mar.toFixed(2) : 'n/a';
    $('ts-mc').textContent = `−${mc95.toFixed(1)}%`;
    $('ts-rate').textContent = `${perYear.toFixed(0)}/yr`;
    $('ts-span').textContent = `${n} trades over ${(spanDays / 30.44).toFixed(1)} months`;

    // Underwater stretch: drawdown DEPTH says how much, this says how long.
    // A stretch runs from an equity peak to the trade that first beats it;
    // the ongoing stretch counts up to the last closed trade.
    let uwMax = 0, peakT = trades[0].t, peakEq = trades[0].equity;
    for (const x of trades) {
      if (x.equity >= peakEq) {
        uwMax = Math.max(uwMax, x.t - peakT);
        peakEq = x.equity; peakT = x.t;
      }
    }
    const uwNow = trades[n - 1].equity < peakEq ? trades[n - 1].t - peakT : 0;
    uwMax = Math.max(uwMax, uwNow);
    // Depth of the ongoing stretch: how far equity sits below its peak right
    // now (max-DD says the worst it has ever been, not where it is today).
    const ddNow = peakEq > 0 ? ((peakEq - trades[n - 1].equity) / peakEq) * 100 : 0;
    const days = (ms) => Math.round(ms / 86400000);
    const uwEl = $('ts-uw');
    if (uwEl) {
      uwEl.textContent = `${days(uwMax)}d`;
      const note = $('ts-uw-note');
      if (note) note.textContent = uwNow > 0
        ? `longest peak-to-recovery · now ${days(uwNow)}d and −${ddNow.toFixed(1)}% below the high`
        : 'longest peak-to-recovery · currently at equity highs';
    }

    drawTearsheetCurve(trades, start);
    drawHistogram(Rs);
    renderMonthly(trades, start);
  }

  // Shared canvas prep: size to CSS box × devicePixelRatio, clear, return ctx.
  function canvasCtx(id) {
    const canvas = $(id);
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const h = +canvas.getAttribute('height');
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, h);
    return { ctx, w: rect.width, h };
  }

  // Equity line (top panel) with the underwater drawdown area beneath it.
  function drawTearsheetCurve(trades, start) {
    const c = canvasCtx('ts-curve');
    if (!c) return;
    const { ctx, w, h } = c;
    const padL = 8, padR = 8;
    const eqH = Math.round(h * 0.62), ddTop = eqH + 14, ddH = h - ddTop - 4;
    const xs = (i) => padL + (i / Math.max(1, trades.length - 1)) * (w - padL - padR);

    const eqs = [start, ...trades.map((x) => x.equity)];
    const lo = Math.min(...eqs), hi = Math.max(...eqs);
    const ye = (v) => 4 + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (eqH - 8);
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, ye(start)); ctx.lineTo(w - padR, ye(start)); ctx.stroke();
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    trades.forEach((x, i) => { const px = xs(i), py = ye(x.equity); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke();

    const maxDD = Math.max(...trades.map((x) => x.dd), 1);
    const yd = (v) => ddTop + (v / maxDD) * ddH;
    ctx.fillStyle = 'rgba(208, 59, 59, 0.25)';
    ctx.strokeStyle = COLORS.down;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(xs(0), yd(0));
    trades.forEach((x, i) => ctx.lineTo(xs(i), yd(x.dd)));
    ctx.lineTo(xs(trades.length - 1), yd(0));
    ctx.closePath(); ctx.fill();
    ctx.font = '11px system-ui';
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('equity', padL + 2, 14);
    ctx.fillText(`drawdown (max −${maxDD.toFixed(1)}%)`, padL + 2, ddTop + 12);
  }

  // R-multiple distribution: bars left of the zero line are losses (red),
  // right are wins (green) — the position carries the sign, color echoes it.
  function drawHistogram(Rs) {
    const c = canvasCtx('ts-hist');
    if (!c) return;
    const { ctx, w, h } = c;
    const BIN = 0.5, MIN = -2.5, MAX = 6;
    const bins = new Array(Math.round((MAX - MIN) / BIN)).fill(0);
    for (const r of Rs) {
      const i = Math.min(bins.length - 1, Math.max(0, Math.floor((r - MIN) / BIN)));
      bins[i]++;
    }
    const peak = Math.max(...bins, 1);
    const bw = (w - 16) / bins.length;
    const baseline = h - 18;
    bins.forEach((count, i) => {
      const x = 8 + i * bw;
      const binLo = MIN + i * BIN;
      const bh = (count / peak) * (baseline - 10);
      ctx.fillStyle = binLo + BIN <= 0 ? COLORS.down : binLo >= 0 ? COLORS.up : COLORS.muted;
      if (count) {
        ctx.beginPath();
        ctx.roundRect(x + 1, baseline - bh, Math.max(1, bw - 2), bh, 3);
        ctx.fill();
      }
    });
    const zeroX = 8 + ((0 - MIN) / BIN) * bw;
    ctx.strokeStyle = COLORS.baseline;
    ctx.beginPath(); ctx.moveTo(zeroX, 4); ctx.lineTo(zeroX, baseline); ctx.stroke();
    ctx.font = '11px system-ui';
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('−2R', 8, h - 5);
    ctx.fillText('0', zeroX - 3, h - 5);
    ctx.fillText('+6R', w - 32, h - 5);
  }

  // Month-by-month % change of the paper equity, rows per year. Values wear
  // pos/neg ink with explicit signs — never color alone.
  function renderMonthly(trades, start) {
    const body = $('ts-monthly-body');
    if (!body) return;
    const months = new Map(); // 'YYYY-MM' -> end equity
    for (const x of trades) months.set(new Date(x.t).toISOString().slice(0, 7), x.equity);
    const keys = [...months.keys()].sort();
    if (!keys.length) return;
    let prev = start;
    const cells = new Map();
    for (const k of keys) {
      const eq = months.get(k);
      cells.set(k, (eq / prev - 1) * 100);
      prev = eq;
    }
    const years = [...new Set(keys.map((k) => k.slice(0, 4)))];
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const head = `<tr><th></th>${MONTHS.map((m) => `<th class="num">${m}</th>`).join('')}</tr>`;
    const rows = years.map((y) => `<tr><td>${y}</td>${MONTHS.map((_, i) => {
      const v = cells.get(`${y}-${String(i + 1).padStart(2, '0')}`);
      return v == null ? '<td class="num radar-dist">·</td>'
        : `<td class="num ${v >= 0 ? 'move-pos' : 'move-neg'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</td>`;
    }).join('')}</tr>`);
    body.innerHTML = head + rows.join('');
  }

  function segmentStats(recs) {
    const closed = recs.filter((r) => r.outcome !== 'open');
    if (!closed.length) return { n: 0 };
    const fav = closed.filter((r) => r.movePct > 0);
    const grossWin = closed.reduce((a, r) => a + Math.max(r.movePct, 0), 0);
    const grossLoss = closed.reduce((a, r) => a + Math.max(-r.movePct, 0), 0);
    return {
      n: closed.length,
      favPct: (fav.length / closed.length) * 100,
      avg: closed.reduce((a, r) => a + r.movePct, 0) / closed.length,
      pf: grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : null),
    };
  }

  const fmtPf = (pf) => pf == null ? 'n/a' : pf === Infinity ? '∞' : pf.toFixed(2);

  function renderPerformance(data) {
    const sub = $('perf-sub');
    const content = $('perf-content');
    if (!data || !Array.isArray(data.records) || !data.records.length) {
      sub.textContent = 'No ledger data yet. The alert bot records every signal as it fires (starting with a one-time backfill on its first run) — results will appear here after its next 4-hour check.';
      content.hidden = true;
      return;
    }
    const recs = data.records;
    const all = segmentStats(recs);
    sub.textContent =
      `Recorded by the alert bot as signals fire and stored in an append-only ledger — unlike the recomputed track record above, these rows cannot be retro-fitted. ` +
      `${data.counts?.live ?? 0} recorded live, ${data.counts?.backfill ?? 0} backfilled from history on first run. Updated ${fmtTime(data.updated || Date.now())} UTC.`;
    content.hidden = false;

    $('perf-total').textContent = String(recs.length);
    $('perf-total-note').textContent = `${data.counts?.live ?? 0} live · ${data.counts?.backfill ?? 0} backfill`;
    $('perf-winrate').textContent = all.n ? `${all.favPct.toFixed(0)}%` : 'n/a';
    const avgEl = $('perf-avg');
    avgEl.textContent = all.n ? fmtPct(all.avg) : 'n/a';
    avgEl.classList.remove('pos', 'neg');
    if (all.n) avgEl.classList.add(all.avg >= 0 ? 'pos' : 'neg');
    $('perf-pf').textContent = all.n ? fmtPf(all.pf) : 'n/a';

    const row = (label, s) => s.n
      ? `<tr><td>${label}</td><td class="num">${s.n}</td><td class="num">${s.favPct.toFixed(0)}%</td><td class="num ${s.avg >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(s.avg)}</td></tr>`
      : `<tr><td>${label}</td><td class="num">0</td><td class="num">—</td><td class="num">—</td></tr>`;

    $('perf-assets').innerHTML = Object.keys(ASSETS)
      .map((a) => ({ a, s: segmentStats(recs.filter((r) => r.asset === a)) }))
      .filter((x) => x.s.n)
      .map((x) => `<tr><td>${ASSETS[x.a].pair}</td><td class="num">${x.s.n}</td><td class="num">${x.s.favPct.toFixed(0)}%</td><td class="num ${x.s.avg >= 0 ? 'move-pos' : 'move-neg'}">${fmtPct(x.s.avg)}</td><td class="num">${fmtPf(x.s.pf)}</td></tr>`)
      .join('') || '<tr><td colspan="5" class="table-empty">No closed signals yet.</td></tr>';

    const segments = [
      // provenance first: the live rows are the bot's backfill-free track
      // record since going live — the honest answer to "is the record as
      // it actually fired keeping up with the backfilled history?"
      ['📡 Recorded live, as it fired', (r) => r.recorded === 'live'],
      ['📼 Backfilled from history on first run', (r) => r.recorded === 'backfill'],
      ['Cross entries', (r) => !r.strategy || r.strategy === 'cross'],
      ['◆ Breakout entries', (r) => r.strategy === 'breakout'],
      ['🌊 Swing entries (daily-55)', (r) => r.strategy === 'swing' && !r.early],
      ['🌊 Early swing (daily-20)', (r) => r.strategy === 'swing' && r.early === true],
      ['⚡ Scalp entries (1h)', (r) => r.strategy === 'scalp'],
      ['▲ Longs', (r) => r.side === 'long'],
      ['▼ Shorts', (r) => r.side === 'short'],
      // exitHow is recorded since 18 Oct 2026 — older trailing closures
      // honestly stay out of these two rows rather than being guessed.
      ['⤳ Closed on trail stop (tracked since 18 Oct)', (r) => r.exitHow === 'stop'],
      ['⏱ Closed on window expiry (tracked since 18 Oct)', (r) => r.exitHow === 'time'],
      ['Confidence below 70', (r) => r.confidence < 70],
      ['Confidence 70–84', (r) => r.confidence >= 70 && r.confidence < 85],
      ['Confidence 85+', (r) => r.confidence >= 85],
      ['ADX 20–25 (weak trend)', (r) => r.adx != null && r.adx >= 20 && r.adx < 25],
      ['ADX 25+ (strong trend)', (r) => r.adx != null && r.adx >= 25],
      ['Volume confirmed', (r) => r.volConfirm === true],
      ['Volume not confirmed', (r) => r.volConfirm === false],
    ];
    $('perf-buckets').innerHTML = segments
      .map(([label, fn]) => row(label, segmentStats(recs.filter(fn))))
      .join('');

    // The scalp card quotes the walk-forward validation; this appends the
    // LIVE ledger's own count beside it, computed from the same records
    // the buckets use — one source, so the two surfaces can never drift.
    const sl = $('scalp-live-note');
    if (sl) {
      const s = segmentStats(recs.filter((r) => r.strategy === 'scalp'));
      sl.innerHTML = s.n
        ? ` <strong>Live ledger so far (not validation):</strong> ${s.n} closed · ${s.favPct.toFixed(0)}% favorable · avg ${fmtPct(s.avg)}/trade — a small sample of a razor-thin edge; judge it against the buckets in Performance, not on its own.`
        : '';
    }

    lastRecs = recs;
    lastPerfStamp = data.updated || null;
    renderPaperAccount(recs);
    renderAttribution(recs);
    renderBlotter();
    renderCrew();
    renderDeskLog();
    renderActionQueue();
    renderForecast();
    renderBriefing();
    renderExec();
    bindExecForm();
  }
  let lastRecs = null;
  let lastPerfStamp = null; // ledger 'updated' stamp, for the staleness tripwire

  // Attribution: closed ledger trades grouped by stream, measured in R
  // (net move ÷ stop distance, costs included) — the only unit where a
  // swing trade and a scalp are directly comparable. Uses the same R
  // computation as the paper account, so the two can never disagree.
  function renderAttribution(recs) {
    const body = $('attr-body');
    if (!body) return;
    const META = [
      ['swing', '🌊 Swing (daily-55)', '1.25%'],
      ['swingEarly', '🌊 Early swing (daily-20)', '0.75%'],
      ['breakout', '◆ Breakout (4h)', '1.00%'],
      ['scalp', '⚡ Scalp (1h)', '0.50%'],
      ['cross', 'Cross (paper only)', '—'],
    ];
    const keyOf = (r) => (r.strategy === 'swing' ? (r.early ? 'swingEarly' : 'swing') : r.strategy === 'breakout' || r.strategy === 'scalp' ? r.strategy : 'cross');
    const groups = new Map(META.map(([k]) => [k, []]));
    for (const r of recs) {
      if (r.outcome === 'open' || !r.entry || !r.stop) continue;
      const stopPct = Math.abs(r.entry - r.stop) / r.entry * 100;
      if (!stopPct) continue;
      groups.get(keyOf(r)).push((r.movePct - (PAPER_COSTS[r.asset] ?? 0.05)) / stopPct);
    }
    body.innerHTML = META.map(([k, label, weight]) => {
      const Rs = groups.get(k);
      if (!Rs.length) return `<tr><td>${label}</td><td class="num">0</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num">${weight}</td></tr>`;
      const sum = Rs.reduce((a, b) => a + b, 0);
      const avg = sum / Rs.length;
      const win = Rs.filter((r) => r > 0).length / Rs.length * 100;
      const cls = (v) => (v >= 0 ? 'move-pos' : 'move-neg');
      return `<tr><td>${label}</td><td class="num">${Rs.length}</td><td class="num">${win.toFixed(0)}%</td>` +
        `<td class="num ${cls(avg)}">${avg >= 0 ? '+' : ''}${avg.toFixed(2)}R</td>` +
        `<td class="num ${cls(sum)}">${sum >= 0 ? '+' : ''}${sum.toFixed(1)}R</td>` +
        `<td class="num">${weight}</td></tr>`;
    }).join('');
  }

  /* ---------------- boot ---------------- */

  async function refresh() {
    renderAssetTabs();
    renderDossier(); // switch the dossier with the chart, before the fetch
    $('chart-title').textContent = `${ASSETS[currentAsset].pair} · 4h candles`;
    const asset = currentAsset;
    const { source, candles } = await fetchCandles(asset);
    if (asset !== currentAsset) return; // user switched assets mid-fetch
    $('data-source').textContent = `${source} · updated ${fmtClock(Date.now())} UTC`;
    // demo feed gets one clear call to action instead of scattered tags
    const kj = $('key-jump');
    if (kj) kj.hidden = !/demo/i.test(source);
    if (candles.length < E.CFG.EMA_SLOW + 5) return;

    // Signals are computed on CLOSED candles only, so they never repaint
    // while a candle is still forming. closedPrefix is a prefix of the full
    // array, so signal indices stay valid against the full chart.
    const closedCandles = E.closedPrefix(candles, Date.now());
    const ind = E.computeIndicators(candles);
    const closedInd = E.computeIndicators(closedCandles);
    const signals = E.computeSignals(closedCandles, closedInd, true);
    const baseline = E.computeSignals(closedCandles, closedInd, false);
    const breakout = E.computeBreakoutStream(closedCandles, closedInd);
    const swing = E.computeSwingStream(closedCandles);
    lastCandleT = candles[candles.length - 1].t;

    renderHero(candles);
    renderTiles(closedCandles, closedInd, signals, baseline, breakout);
    renderIndicators(candles, ind);
    fcData = { candles: closedCandles, ind: closedInd };
    renderForecast();
    renderCountdown();
    renderCurrentSignal(closedCandles, closedInd, signals, breakout, swing);
    renderTrackRecord(signals, baseline, closedCandles, closedInd, [...breakout, ...swing]);
    setupChart(candles, ind, signals, breakout);
    setupEquity([...signals, ...breakout, ...swing].sort((a, b) => a.t - b.t));
  }

  // One-time key handoff via URL fragment (#fmpkey=...&tdkey=...): stores the
  // key locally and strips it from the address bar. Fragments are never sent
  // to the server, so this is a convenient way to hand a key to your browser.
  if (location.hash) {
    const p = new URLSearchParams(location.hash.slice(1));
    let touched = false;
    if (p.get('fmpkey')) { localStorage.setItem(FMP_KEY_STORE, p.get('fmpkey')); touched = true; }
    if (p.get('tdkey')) { localStorage.setItem(TD_KEY_STORE, p.get('tdkey')); touched = true; }
    if (touched) history.replaceState(null, '', location.pathname + location.search);
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* PWA optional */ });
  }

  // Account inputs: persist, then re-price the plan and paper account live.
  $('acct-size').value = String(acctGbp());
  $('acct-risk').value = String(riskPct());
  const onAcctChange = () => {
    const a = parseFloat($('acct-size').value);
    const r = parseFloat($('acct-risk').value);
    if (a > 0) localStorage.setItem(ACCT_STORE, String(a));
    if (r > 0 && r <= 5) localStorage.setItem(RISK_STORE, String(r));
    renderTradePlan();
    if (lastRecs) renderPaperAccount(lastRecs);
  };
  $('acct-size').addEventListener('input', onAcctChange);
  $('acct-risk').addEventListener('input', onAcctChange);

  $('key-jump')?.addEventListener('click', () => {
    const row = $('key-row');
    row.hidden = false;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('fmp-key').focus();
  });

  // Manual refresh: re-pull prices, signals, radar, and the ledger on demand.
  $('refresh-btn').addEventListener('click', async () => {
    const btn = $('refresh-btn');
    btn.classList.add('spinning');
    try { await Promise.allSettled([refresh(), loadPerformance(), renderRadar(), renderOilNews()]); }
    finally { btn.classList.remove('spinning'); }
  });

  refresh();
  loadMlModel().then(() => { if (mlModel) refresh(); }); // re-render with AI score once the model arrives
  loadEdgeStatus().then(renderTradePlan);
  loadGbpUsd().then(renderTradePlan);
  loadPerformance();
  renderRadar();
  renderOilNews();
  renderWire();
  renderIntel();
  setInterval(refresh, 5 * 60 * 1000); // re-pull every 5 minutes
  setInterval(loadPerformance, 30 * 60 * 1000); // ledger updates every 4h
  setInterval(renderRadar, 30 * 60 * 1000); // radar sweeps all markets — keep it slow
  setInterval(renderOilNews, 30 * 60 * 1000);
  setInterval(renderWire, 30 * 60 * 1000);
  setInterval(tickWireTimes, 60 * 1000); // "Xm ago" labels stay honest between fetches
  setInterval(renderIntel, 30 * 60 * 1000);

  // live market lookup: debounced as-you-type, immediate on Enter
  {
    const inp = $('lookup-input');
    if (inp) {
      let deb = null;
      inp.addEventListener('input', () => {
        clearTimeout(deb);
        deb = setTimeout(() => runLookup(inp.value), 450);
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { clearTimeout(deb); runLookup(inp.value); }
        if (e.key === 'Escape') { inp.value = ''; runLookup(''); }
      });
    }
  }

  // ledger CSV export — the raw records, for spreadsheets or your own research
  $('csv-btn')?.addEventListener('click', () => {
    if (!lastRecs) return;
    const cols = ['asset', 't', 'strategy', 'early', 'side', 'entry', 'stop', 'target', 'outcome', 'movePct', 'confidence', 'adx', 'rsi', 'volConfirm', 'recorded'];
    const csv = [
      cols.join(','),
      ...lastRecs.map((r) => cols.map((c) => (c === 't' ? new Date(r.t).toISOString() : r[c] ?? '')).join(',')),
    ].join('\n');
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = 'lordbastian-signal-ledger.csv';
    a.click();
  });

  // terminal keyboard nav: ← → cycle markets (desktop)
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const keys = Object.keys(ASSETS);
    const i = keys.indexOf(currentAsset);
    currentAsset = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
    localStorage.setItem('budsignal-asset', currentAsset);
    refresh();
  });

  // masthead UTC clock
  const tickClock = () => { const el = $('term-clock'); if (el) el.textContent = new Date().toISOString().slice(11, 19); };
  tickClock();
  setInterval(tickClock, 1000);
  setInterval(renderCountdown, 30 * 1000);
  renderSessions();
  setInterval(renderSessions, 60 * 1000);
  scheduleScalp();

  // Self-update: installed PWAs resume old sessions instead of reloading, so
  // the deployed build stamps version.json and the app reloads itself the
  // moment the stamp changes. Checked on load, on resume, and every 10 min.
  let bootVersion;
  async function checkVersion() {
    try {
      const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!r.ok) return;
      const v = (await r.json()).v;
      const el = $('term-build');
      if (el && v) el.textContent = String(v).slice(0, 7);
      if (bootVersion === undefined) bootVersion = v;
      else if (v !== bootVersion) location.reload();
    } catch (e) { /* offline — try again later */ }
  }
  checkVersion();
  setInterval(checkVersion, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    checkVersion();
    refresh();          // resume also re-pulls data, so a reopened app is never stale
    loadPerformance();
    refreshScalpData();
  });
})();
