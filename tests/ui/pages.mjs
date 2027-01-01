import { writeFile } from "node:fs/promises";
import { assert, base, check, finish, kpi, open, OUT, saved } from "./lib.mjs";

const { page, errors } = await open({ claude: true });
const project = () => saved(page);

await check("money model: sliders, override, tax profile", async () => {
  await page.goto(base + "#money");
  await page.waitForSelector(".waterfall");
  await page.screenshot({ path: `${OUT}07-money.png`, fullPage: true });
  const before = await kpi(page, "Profit after tax").textContent();
  await page.locator("#price").fill("200000");
  assert.notEqual(await kpi(page, "Profit after tax").textContent(), before);
  await page.locator("#sale").fill("300000");
  await page.getByText("Go back to the modelled price").click();
  await page.locator("#tax-individual").click();
  await page.getByText("capital income tax", { exact: false }).first().waitFor();
  await page.locator("#tax-company").click();
  await page.locator("#price").fill("215000");
  assert.equal(await kpi(page, "Profit after tax").textContent(), before);
  await page.locator("#pay-sauna-sauna").count();
  const total = await page.locator(".payoff li").count();
  assert.ok(total > 8);
});

await check("official sale prices for the postal code", async () => {
  await page.goto(base + "#money");
  const box = page.locator("#official");
  await box.waitFor();
  assert.match(await box.textContent(), /two-room flats in 00530/);
  assert.match(await box.textContent(), /Statistics Finland/);
  await page.locator("#use-official").click();
  await page.waitForFunction(() => /8 % below/.test(document.querySelector("#official").textContent));
});

await check("add a property and get its own model", async () => {
  await page.goto(base + "#portfolio");
  await page.screenshot({ path: `${OUT}08-portfolio.png`, fullPage: true });
  await page.getByRole("button", { name: "Add a property" }).click();
  await page.locator("#new-district").fill("Vallila");
  await page.locator("#new-area").fill("72");
  await page.selectOption("#new-layout", "3h+k+s");
  await page.locator("#new-buildYear").fill("1968");
  await page.locator("#new-price").fill("189000");
  await page.locator("#new-balcony").check();
  await page.getByRole("button", { name: "Create and open in 3D" }).click();
  await page.waitForSelector(".room-label:has-text('Sauna')");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}09-new-property.png` });
});

await check("price list edit flows into the estimate", async () => {
  await page.selectOption("#project-select", "kallio");
  await page.goto(base + "#studio");
  const before = await kpi(page, "Renovation").textContent();
  await page.goto(base + "#prices");
  await page.locator('[id="price-kitchen.cabinets-mid"]').fill("3000");
  await page.locator('[id="price-kitchen.cabinets-mid"]').blur();
  await page.goto(base + "#studio");
  assert.notEqual(await kpi(page, "Renovation").textContent(), before);
  await page.goto(base + "#prices");
  await page.getByRole("button", { name: "Clear my prices" }).click();
});

await check("client report shows pictures and saves a PDF", async () => {
  await page.goto(base + "#report");
  await page.waitForSelector(".pictures img");
  await page.screenshot({ path: `${OUT}10-report.png`, fullPage: true });
  await page.getByRole("button", { name: "Download PDF" }).click();
  await page.waitForFunction(() => window.__saved, null, { timeout: 30000 });
  const saved = await page.evaluate(() => window.__saved);
  await writeFile(`${OUT}report.pdf`, Buffer.from(saved.bytes));
  assert.equal(Buffer.from(saved.bytes.slice(0, 4)).toString(), "%PDF");
});

await check("today's prices and market: review first, then apply", async () => {
  await page.goto(base + "#studio");
  await page.locator("#view-dollhouse").click();
  const cost = await kpi(page, "Renovation").textContent();
  await page.goto(base + "#prices");
  await page.locator("#check-prices:not([disabled])").click();
  await page.locator(".changes tbody tr").first().waitFor();
  assert.equal(await page.locator(".changes tbody tr").count(), 2, "the line without a link is dropped");
  const sent = await page.evaluate(() => window.__calls.at(-1));
  assert.ok(sent.webSearch);
  assert.ok(!sent.input.includes("Esimerkkikatu"));
  await page.screenshot({ path: `${OUT}21-prices.png` });
  await page.locator("#apply-prices").click();
  await page.getByText("Updated 2 prices.").waitFor();
  assert.equal(await page.locator(".price-table a").count(), 2);
  await page.goto(base + "#studio");
  assert.notEqual(await kpi(page, "Renovation").textContent(), cost);
  await page.goto(base + "#money");
  await page.locator("#check-market:not([disabled])").click();
  await page.locator("#apply-market").click();
  await page.getByText("Web check: TEST review", { exact: false }).first().waitFor();
  assert.equal((await project()).market.ceilingPerM2, 7300);
  await page.goto(base + "#prices");
  await page.getByRole("button", { name: "Clear my prices" }).click();
  await page.goto(base + "#studio");
});

await check("changes survive a reload", async () => {
  await page.reload();
  await page.waitForSelector(".room-label");
  assert.equal(await page.locator("#project-select option").count(), 5);
});

await check("no errors", async () => assert.deepEqual(errors, []));

const dark = await open({ colorScheme: "dark" });
await check("dark theme renders", async () => {
  await dark.page.waitForSelector(".room-label");
  await dark.page.waitForTimeout(900);
  await dark.page.screenshot({ path: `${OUT}14-dark.png` });
});

await finish();
