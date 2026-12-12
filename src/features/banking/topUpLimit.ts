import Big from "big.js";

export function topUpHeadroom(maxBalance: string, ledgerBalance: string) {
  const remaining = new Big(maxBalance).minus(ledgerBalance);
  return remaining.gt(0) ? remaining.toFixed() : "0";
}

export function topUpLimitMessage(headroom: string) {
  const amount = new Intl.NumberFormat("en-US").format(BigInt(headroom));
  return `This is over your wallet limit. You can add up to ${amount} ₫.`;
}
