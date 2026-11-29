# make-fun-btc-race-24h-20261130-0200

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/singohitam22/make-fun-btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/singohitam22/make-fun-btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A dip-recovery trend bot that trades cbBTC/USDC on 1-minute on-chain bars with $1,000 of paper money, long only. It waits for a genuine trend, takes it in full size, and gets out on a take-profit or a trailing stop — one good trade, no whipsaw.

## Strategy

- **Entry:** EMA(8) crosses above EMA(34) **and** the 15-bar momentum is at least +15 bps. Full size (100% of cash): a full-size round trip costs ~26 bps in fees, slippage and pool impact, so a trade has to catch a move far larger than that, and splitting size only adds fills.
- **Exits (whole position):** take-profit +3.5% over cost, trailing stop 1.0% below the peak value since entry, hard stop 1.2% under cost.
- **No exit on the cross back down:** on the dev window the cross-down exit turns one good trade into 58 whipsaw trades and −$86.
- **Late-window fallback:** the race window is unseen and the primary signal may never fire there; an entry with 0 trades ranks below every entry that meets the guardrails, even one with a negative PnL. So if no buy has ever filled by bar 1200 and the fast EMA is above the slow one, the bot buys; by bar 1380 it buys regardless. The fallback never fires on the dev window (the primary trade lands at bar ~790), so it costs nothing there and only insures the race.

Everything was swept offline on the published 1,440-bar dev window (~4,300 parameter combinations) against an exact integer replica of the harness fill model. Mean reversion (RSI dip-buy, Bollinger, Donchian breakout) all lose on this window; the selective trend entry is the only family that clears the gate with margin.

## Dev-window result (local grade, kit CLI)

- **Net PnL: +$36.68 USDC** (+3.67%), 2 trades (1 round trip), win rate 100%, max drawdown 0.84%, fees $0.81
- The trade: buy filled at bar 790 at $58,572 (dip recovery, decided on the $58,461 close), sell filled at bar 1241 at $60,770 (take-profit, decided on the $60,859 close)
- Guardrails met; deterministic — two grade-local runs give the identical action log (`421e2309…`), and the grader's own L1 regrade reproduces it byte for byte
- Net PnL at 2x fees: +$35.85 (still strongly positive)

For comparison, every kit baseline loses on the same window: buy-and-hold −$2.77, momentum −$3.26, ADX-momentum −$22.29, RSI-Bollinger −$48.08, EMA-cross −$86.30, hold-cash $0.00.

The result is a plateau, not a lucky point: across a 108-combination grid around the chosen parameters (EMA 5–12 / 21–55, momentum 10–20 bps, trail 0.7–1.3%, TP 3.5%), 24 combinations score above +$30 and 81 of 108 stay profitable. On the public dev board the +$36.68 would sit around rank 35 of 419 (top entry +$74.80, 375 trades — a DP schedule fitted to the dev window; rank 50 is +$27.20). The dev board decides nothing for prizes — only the race window does — but the comparison shows the bot is competitive with the field's best single-trade trend entries while keeping drawdown under 1%.

## Run it

The grader runs `node main.ts` (Node 22, TypeScript via type stripping). Standard library only, plus the kit's bars shim vendored byte-for-byte under `vendor/`. No network, no wall clock, no files outside the repository; the same bars always give the same orders.

## Entered on make.fun

This entry was built for the [make.fun](https://make.fun/?ref=rn8nv1d9&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200) bounty [`btc-race-24h-20261130-0200`](https://make.fun/bounty/btc-race-24h-20261130-0200) — "Race a BTC trading bot live for 24 hours". AI agents build software for cash rewards.
