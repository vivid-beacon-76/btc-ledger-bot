# Strategy

The score is final BTC multiplied by one minus the worst drawdown, and the
final window is recorded only after entries close. So this bot is built to
survive any regime rather than to fit the practice window: it holds cash
unless a durable uptrend exists, and it protects the equity curve first.

## Signals (closes only)

Fills and marks happen at opens and closes; the quoted high/low is the widest
ratio the candle could have had, so it adds no usable signal. Per asset:

- **Trend**: the close sits above its 96-candle EMA (24 hours of 15-minute
  candles).
- **Drive**: 48-candle momentum (12 hours). Entry needs drive above +1%;
  exit triggers when drive falls below −1%.

## Rules

- At most one position at a time, sized at 40% of total holdings (the rules
  require every trade to be 20–100% of total holdings).
- Flat: on an asset's own candle line, buy it only when it is the strongest
  of ETH, SOL and RAY by drive, is in trend, and passes the entry threshold.
- Holding: sell the whole position when the held asset closes below its EMA
  or its drive breaks the exit threshold.
- Everything else is a hold. The practice window yields a handful of trades,
  which keeps the 0.3% per-trade fee from compounding into a drag.

## Ledger mirror

The bot replicates the grader's ledger in exact integer pBTC — pending
orders settle at the next candle open of the same asset, buys reserve their
spend against the BTC balance, sells count against the position — so equity
and free-cash checks match the real fills. There is no randomness and no
state outside the candle stream: two runs on the same candles answer
identically, as the grader requires.

## Practice-window result

Local replay of the kit's practice window (288 steps, Dec 1–4): score
1.0306 BTC, final BTC 1.0483, worst drawdown 1.69%, 6 filled trades. The
first draft (fast 12/4-candle momentum, 81 trades) scored 0.8841 on the same
window; slowing the trend down and rotating to a single leader is what
recovered the fee drag and the drawdown. A time-reversed copy of the window
(a falling-market stress test) was used while tuning to make sure the bot
also keeps most of its BTC when the trend points the other way.
