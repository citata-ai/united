import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import offers from "./src/data/offers.json";
import { priceAnswer, priceFact } from "./src/data/prices.ts";

// B043 (H13): the price answer and llms.txt must state the prices in offers.json.
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const expected = offers
  .filter((o) => o.slug === "starter" || o.slug === "growth")
  .flatMap((o) => [
    o.price_usd_month,
    ...("annual_price_usd_month" in o && o.annual_price_usd_month
      ? [o.annual_price_usd_month]
      : []),
  ])
  .map(usd);

describe("public prices", () => {
  test("price answer and fact name every paid price", () => {
    for (const p of expected) {
      expect(priceAnswer).toContain(p);
      expect(priceFact).toContain(p);
    }
  });
  test("llms.txt names every paid price", () => {
    const llms = readFileSync(new URL("./public/llms.txt", import.meta.url), "utf8");
    for (const p of expected) expect(llms).toContain(p);
  });
});
