import { formatMoney } from "@/lib/currency";
import type { MoneyByCurrency } from "@/lib/stats";

/** Shows amounts per currency, primary currency first. Never converts — no hidden FX assumptions. */
export function primaryMoney(m: MoneyByCurrency, primary: string) {
  const entries = Object.entries(m).filter(([, v]) => v !== 0);
  if (!entries.length) return { main: formatMoney(0, primary), rest: "" };
  entries.sort(([a], [b]) => (a === primary ? -1 : b === primary ? 1 : 0));
  const [first, ...rest] = entries;
  return {
    main: formatMoney(first![1], first![0]),
    rest: rest.map(([c, v]) => formatMoney(v, c)).join(" · "),
  };
}
