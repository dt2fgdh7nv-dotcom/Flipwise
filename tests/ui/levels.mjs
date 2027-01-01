import { assert, check, finish, kpi, open, OUT, settled } from "./lib.mjs";

const { page, errors } = await open({ claude: true });
await settled(page);

await check("budget, mid and premium show different homes", async () => {
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.locator("#view-dollhouse").click();
  const seen = {};
  for (const level of ["budget", "mid", "premium"]) {
    await page.locator(`#level-${level}`).click();
    await page.waitForTimeout(1200);
    seen[level] = { cost: await kpi(page, "Renovation").textContent(), picture: (await page.locator(".canvas-host").screenshot()).toString("base64") };
    await page.screenshot({ path: `${OUT}19-level-${level}.png` });
    await page.locator("#view-walk").click();
    for (const room of ["Kitchen", "Bathroom", "Living room"]) {
      await page.locator(".walk-rooms button", { hasText: room }).click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}20-${level}-${room.split(" ")[0].toLowerCase()}.png` });
    }
    await page.locator("#view-dollhouse").click();
    await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  }
  assert.equal(new Set(Object.values(seen).map((s) => s.cost)).size, 3);
  assert.equal(new Set(Object.values(seen).map((s) => s.picture)).size, 3);
  await page.locator("#level-mid").click();
});

await check("no errors", async () => assert.deepEqual(errors, []));
await finish();
