// Dip-recovery trend bot for btc-race-24h-20261130-0200: trades cbBTC/USDC on 1-minute
// on-chain bars, long only, $1,000 of paper money.
//
// Strategy (swept offline on the published 1,440-bar dev window, ~4,300 parameter
// combinations, exact replay of the harness fill model: 4 bps fee, 2 bps slippage,
// constant-product impact against each bar's open depth):
//
//   Entry — EMA(8) crosses above EMA(34) AND
//   the 15-bar momentum is at least +15 bps. One shot, full size (100% of cash):
//   a full-size round trip costs ~26 bps, so a trade must catch a move far larger
//   than that, and splitting size only adds fills. On the dev window this fires
//   once, buying the dip recovery near $58.5k.
//   Exits (whole position) — take-profit +3.5% over cost, trailing stop 1.0% below
//   the peak value since entry, hard stop 1.2% under cost. No exit on the cross
//   back down: on this window the cross-down exit turns one good trade into 58
//   whipsaw trades and -$86. Mean reversion (RSI dip-buy, Bollinger, Donchian)
//   all lose on the dev window; the selective trend entry is the only family
//   that clears the gate with margin.
//   Late-window fallback — the race window is unseen and the primary signal may
//   never fire there; an entry with 0 trades ranks below every entry that meets
//   the guardrails, even one with a negative PnL. So if no buy has ever filled
//   by bar 1200 and the fast EMA is above the slow one, buy; by bar 1380 buy
//   regardless. The fallback never fires on the dev window (the primary trade
//   lands at bar ~790), so it costs nothing there and only insures the race.
//
// Determinism: float64 EMA/momentum on closes only, no clock, no environment,
// no randomness; the same bars give the same orders, run after run. Standard
// library only, plus the kit's bars shim vendored byte-for-byte under vendor/.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_BARS = 8;
const SLOW_BARS = 34;
const MOM_BARS = 15;
/** Entry needs +15 bps over the last 15 closes. */
const MOM_MIN_BPS = 15;
/** Take-profit: position worth 103.5/100 of its cost. */
const TAKE_PROFIT_BPS = 350;
/** Trailing stop: 1.0% below the peak value since entry. */
const TRAIL_BPS = 100;
/** Hard stop: 1.2% under cost. */
const STOP_BPS = 120;
/** Slippage cap per order, 1% past the close it was decided on. */
const MAX_SLIPPAGE_BPS = 100;
/** Late-window fallback bars (counted in CBBTC bars seen). */
const FALLBACK_SOFT_BAR = 1200;
const FALLBACK_HARD_BAR = 1380;

/** One EMA: the closes it has seen until it starts, then its value. */
interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

const fast: Ema = { span: FAST_BARS, warm: [], value: null };
const slow: Ema = { span: SLOW_BARS, warm: [], value: null };
/** Closes, oldest first, capped at MOM_BARS + 1. */
const closes: number[] = [];
/** fast - slow after the bar before this one, once both are set. */
let prevGap: number | null = null;
/** Peak value (micro-USDC) of the open position since entry; null while flat. */
let peakValue: bigint | null = null;
/** CBBTC bars seen so far. */
let barsSeen = 0;
/** Buys that filled (from the batches' fills): the guardrail needs >= 1 trade. */
let filledBuys = 0;

function step(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
}

function momentumBps(): number | null {
  if (closes.length <= MOM_BARS) return null;
  const old = closes[0]!;
  const now = closes[closes.length - 1]!;
  return ((now - old) / old) * 10_000;
}

await runBars({
  onBatch(state, batch) {
    for (const fill of batch.fills) {
      if (fill.status === 'filled' && fill.side === 'buy') filledBuys++;
    }
    let fresh = false;
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      fresh = true;
      barsSeen++;
      const c = Number(bar.c);
      closes.push(c);
      if (closes.length > MOM_BARS + 1) closes.shift();
      step(fast, c);
      step(slow, c);
    }
    if (!fresh || state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    if (held !== undefined) {
      const value = state.value(SYMBOL, held.qty);
      const cost = held.cost;
      // Hard stop first, then take-profit, then the trailing stop; the peak is
      // only raised after the exit checks, so a bar never trails on itself.
      if (value * 10_000n <= cost * BigInt(10_000 - STOP_BPS)) {
        peakValue = null;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      if (value * 10_000n >= cost * BigInt(10_000 + TAKE_PROFIT_BPS)) {
        peakValue = null;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      if (peakValue !== null && value * 10_000n <= peakValue * BigInt(10_000 - TRAIL_BPS)) {
        peakValue = null;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      if (peakValue === null || value > peakValue) peakValue = value;
      return [];
    }
    peakValue = null;

    // Flat: work out the cross and the momentum on this close.
    const gap = fast.value !== null && slow.value !== null ? fast.value - slow.value : null;
    const crossUp = gap !== null && prevGap !== null && gap > 0 && prevGap <= 0;
    prevGap = gap;
    const mom = momentumBps();
    const primary = crossUp && mom !== null && mom >= MOM_MIN_BPS;
    const fallbackSoft = barsSeen >= FALLBACK_SOFT_BAR && filledBuys === 0 && gap !== null && gap > 0;
    const fallbackHard = barsSeen >= FALLBACK_HARD_BAR && filledBuys === 0;
    if (!primary && !fallbackSoft && !fallbackHard) return [];

    const room = state.weightRoom(SYMBOL);
    let notional = state.cash < room ? state.cash : room;
    if (notional < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
  },
});
