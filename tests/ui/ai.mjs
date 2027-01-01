import { assert, base, check, finish, open, OUT } from "./lib.mjs";

const { page, errors } = await open({ claude: true });

await check("AI chat changes the model through tools", async () => {
  await page.goto(base + "#studio");
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.locator("#ask-input:not([disabled])").fill("Make the kitchen premium");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText("TEST reply.", { exact: false }).waitFor();
  await page.getByText("New kitchen: premium in Kitchen").waitFor();
  const sent = await page.evaluate(() => JSON.stringify(window.__calls[0].input));
  assert.ok(!sent.includes("Esimerkkikatu"), "street address must not be sent");
});

await check("AI suggestions, photo and market search", async () => {
  await page.getByRole("button", { name: "Best renovations" }).click();
  await page.getByText("TEST headline.").waitFor();
  assert.equal(await page.locator(".picks li").count(), 1);
  await page.getByRole("button", { name: "Apply these to the model" }).click();
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1600, height: 1200 });
    c.getContext("2d").fillRect(100, 100, 900, 700);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#photo-input").setInputFiles({ name: "kitchen.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByText("TEST photo summary.").waitFor();
  const image = await page.evaluate(() => window.__calls.at(-1).image);
  assert.equal(image.type, "image/jpeg");
  assert.equal(await page.locator(".photo-result li").count(), 1);
  await page.getByRole("button", { name: "Add to the plan" }).click();
  await page.getByRole("button", { name: "Search market prices" }).click();
  await page.getByText("TEST market answer.").waitFor();
  assert.equal(await page.locator(".sources a").count(), 1);
  await page.screenshot({ path: `${OUT}11-assistant.png` });
});

await check("no errors", async () => assert.deepEqual(errors, []));
await finish();
