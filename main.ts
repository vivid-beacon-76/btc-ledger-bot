// BTC Ledger bot, draft version: single-horizon momentum with an internal
// replica of the ledger so position sizing follows the real fills.
//
// The bot reads one BTC-quoted 15-minute candle per line on stdin and answers
// exactly one decision line per candle. Orders fill at the next candle's open
// of the same asset with a 0.3% fee, so the replica below applies pending
// orders when that asset's next candle arrives, before deciding on it.

import { createInterface } from "node:readline";

const PBTC = 1000000000000n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;
const ASSETS = ["ETH", "SOL", "RAY"];

interface PendingOrder {
  side: "buy" | "sell";
  spend: bigint; // buy only: pBTC reserved at decision time
  qty: bigint; // sell only: units of the asset to sell
}

class Replica {
  btc: bigint = PBTC;
  qty: Map<string, bigint> = new Map(ASSETS.map((a) => [a, 0n]));
  lastClose: Map<string, bigint> = new Map();
  pending: Map<string, PendingOrder[]> = new Map(ASSETS.map((a) => [a, []]));

  equity(): bigint {
    let e = this.btc;
    for (const a of ASSETS) {
      const q = this.qty.get(a)!;
      const p = this.lastClose.get(a);
      if (q > 0n && p !== undefined) e += (q * p) / PBTC;
    }
    return e;
  }

  reservedBuys(): bigint {
    let s = 0n;
    for (const a of ASSETS)
      for (const o of this.pending.get(a)!) if (o.side === "buy") s += o.spend;
    return s;
  }

  pendingSellQty(asset: string): bigint {
    let s = 0n;
    for (const o of this.pending.get(asset)!) if (o.side === "sell") s += o.qty;
    return s;
  }

  // Apply every waiting order of `asset` at this candle's open.
  fillPending(asset: string, open: bigint): void {
    const list = this.pending.get(asset)!;
    for (const o of list) {
      if (o.side === "buy") {
        const net = (o.spend * FEE_NUM) / FEE_DEN;
        const got = (net * PBTC) / open;
        if (got > 0n) {
          this.btc -= o.spend;
          this.qty.set(asset, this.qty.get(asset)! + got);
        }
      } else {
        const held = this.qty.get(asset)!;
        const q = o.qty < held ? o.qty : held;
        if (q > 0n) {
          const gross = (q * open) / PBTC;
          this.btc += (gross * FEE_NUM) / FEE_DEN;
          this.qty.set(asset, held - q);
        }
      }
    }
    list.length = 0;
  }

  placeBuy(asset: string, pct: number): boolean {
    const spend = (this.equity() * BigInt(pct)) / 100n;
    if (spend <= 0n) return false;
    if (spend > this.btc - this.reservedBuys()) return false;
    this.pending.get(asset)!.push({ side: "buy", spend, qty: 0n });
    return true;
  }

  placeSell(asset: string, pct: number): boolean {
    const held = this.qty.get(asset)! - this.pendingSellQty(asset);
    if (held <= 0n) return false;
    const price = this.lastClose.get(asset)!;
    const want = (this.equity() * BigInt(pct)) / 100n;
    let q = (want * PBTC) / price;
    if (q >= held) q = held;
    if (q <= 0n) return false;
    this.pending.get(asset)!.push({ side: "sell", spend: 0n, qty: q });
    return true;
  }

  positionValue(asset: string): bigint {
    const p = this.lastClose.get(asset);
    if (p === undefined) return 0n;
    return (this.qty.get(asset)! * p) / PBTC;
  }
}

const closes: Map<string, number[]> = new Map(ASSETS.map((a) => [a, []]));
const ledger = new Replica();

function decide(asset: string): string {
  const hist = closes.get(asset)!;
  const hold = JSON.stringify({ action: "hold" });
  if (hist.length < 14) return hold;
  const now = hist[hist.length - 1];
  const ret12 = now / hist[hist.length - 13] - 1;
  const ret4 = now / hist[hist.length - 5] - 1;
  const invested = ledger.positionValue(asset) > 0n;
  if (invested) {
    if (ret4 < -0.003) {
      if (ledger.placeSell(asset, 100)) return JSON.stringify({ action: "sell", pct: 100 });
    }
    return hold;
  }
  if (ret12 > 0.004 && ret4 > 0) {
    if (ledger.placeBuy(asset, 30)) return JSON.stringify({ action: "buy", pct: 30 });
  }
  return hold;
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (line.trim().length === 0) return;
  const msg = JSON.parse(line);
  const asset: string = msg.asset;
  const open = BigInt(msg.open);
  const close = BigInt(msg.close);
  ledger.fillPending(asset, open);
  ledger.lastClose.set(asset, close);
  closes.get(asset)!.push(Number(close));
  process.stdout.write(decide(asset) + "\n");
});
