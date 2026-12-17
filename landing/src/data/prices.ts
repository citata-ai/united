import offers from "./offers.json";

// One price answer for /about, /property-management and their FAQPage JSON-LD.
// Source: business/offers.toml via offers.json. Do not type prices here.
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const bySlug = (slug: string) => {
  const o = offers.find((x) => x.slug === slug);
  if (!o) throw new Error(`offer ${slug} missing in offers.json`);
  return o as { price_usd_month: number; annual_price_usd_month?: number };
};

const starter = bySlug("starter");
const growth = bySlug("growth");

export const priceQuestion = "Does Citata.ai publish prices?";

export const priceAnswer =
  `Yes. Prices are on the home page. The AI visibility audit is free. Starter is ${usd(starter.price_usd_month)} a month. ` +
  `Growth is ${usd(growth.price_usd_month)} a month, or ${usd(growth.annual_price_usd_month ?? growth.price_usd_month)} a month on 12 months. ` +
  "These are first prices, and you can stop any month. We sell monthly plans, not hours: a directory profile that shows an hourly rate for Citata.ai is out of date.";

export const priceFact = `Free audit; Starter ${usd(starter.price_usd_month)}/mo; Growth ${usd(growth.price_usd_month)}/mo (${usd(growth.annual_price_usd_month ?? growth.price_usd_month)}/mo on 12 months)`;
