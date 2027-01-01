import { assert, check, finish, open, OUT, settled } from "./lib.mjs";

const { page, errors } = await open({ viewport: { width: 760, height: 620 } }); // small, because ray tracing without a graphics card is slow
await settled(page);

await check("photo: ray traces the view and goes back", async () => {
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-compare").click();
  await page.waitForTimeout(600);
  await page.locator("#take-photo").click();
  await page.getByText(/Developing… [1-9]\d* pass/).waitFor({ timeout: 150000 });
  assert.equal(await page.locator("canvas").count(), 1, "the photo uses the same canvas as the 3D view");
  assert.equal(await page.locator(".stage-tools:visible").count(), 0, "no other controls over the photo");
  await page.screenshot({ path: `${OUT}22-photo.png`, timeout: 60000 });
  await page.locator("#close-photo").click({ timeout: 60000 });
  await page.locator(".photo-overlay").waitFor({ state: "detached" });
  await settled(page);
  assert.ok(await page.locator(".room-label:visible").count() > 3);
  await page.screenshot({ path: `${OUT}22-after-photo.png` });
});

await check("no errors", async () => assert.deepEqual(errors, []));
await finish();
