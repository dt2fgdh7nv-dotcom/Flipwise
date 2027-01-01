import { assert, check, finish, kpi, open, OUT, saved, settled } from "./lib.mjs";

const { page, errors } = await open({ claude: true });
const project = () => saved(page);

await check("studio loads with a 3D model and labels", async () => {
  await page.waitForFunction(() => window.__studio?.after, null, { timeout: 30000 });
  assert.equal(await page.locator(".canvas-host canvas").count(), 1);
  assert.equal(await page.locator(".room-label:visible").count(), 5);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}01-studio-compare.png` });
});

await check("real materials and furniture load", async () => {
  await page.waitForFunction(() => window.__studio.detailed, null, { timeout: 60000 });
  await page.waitForFunction(() => !/Loading/.test(document.querySelector(".stage-hint").textContent));
  const photographed = await page.evaluate(() => {
    let n = 0;
    window.__studio.after.group.traverse((o) => { if (o.material?.normalMap && o.material.metalnessMap) n++; });
    return n;
  });
  assert.ok(photographed > 5, `only ${photographed} photographed furniture parts`);
});

await check("switching a renovation changes cost and profit", async () => {
  await page.locator(".room-tabs button", { hasText: "Kitchen" }).click();
  const before = [await kpi(page, "Renovation").textContent(), await kpi(page, "Profit after tax").textContent()];
  await page.locator("label[for=pkg-kitchen]").click();
  assert.notEqual(await kpi(page, "Renovation").textContent(), before[0]);
  assert.notEqual(await kpi(page, "Profit after tax").textContent(), before[1]);
  await page.locator("label[for=pkg-kitchen]").click();
  assert.equal(await kpi(page, "Renovation").textContent(), before[0]);
  await page.locator("#tier-kitchen-premium").click();
  await page.screenshot({ path: `${OUT}02-studio-kitchen.png` });
  await page.locator("#tier-kitchen-mid").click();
});

await check("camera views and walk-in", async () => {
  await page.locator("#mode-after").click();
  await page.locator("#view-plan").click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}03-plan.png` });
  await page.locator("#view-walk").click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}04-walk-after.png` });
  await page.locator("#mode-before").click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}05-walk-today.png` });
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-after").click();
  await page.selectOption("#style", "modern");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}06-modern.png` });
  await page.selectOption("#style", "nordic");
  await page.locator("#mode-compare").click();
});

await check("clicking a room in 3D selects it; divider moves", async () => {
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.waitForTimeout(600);
  const box = await page.locator(".room-label", { hasText: "Living" }).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 28);
  await page.waitForSelector(".room-editor h2:has-text('Living room')", { timeout: 5000 });
  const divider = await page.locator(".divider").boundingBox();
  await page.mouse.move(divider.x + 14, divider.y + divider.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(divider.x + 214, divider.y + divider.height * 0.55, { steps: 4 });
  await page.mouse.up();
  assert.ok((await page.locator(".divider").boundingBox()).x > divider.x + 150);
});

await check("furniture can be dragged in the 3D view", async () => {
  await page.locator("#view-dollhouse").click();
  await page.locator("#mode-after").click();
  await page.waitForTimeout(1200);
  const spot = await page.evaluate(() => {
    const s = window.__studio;
    const holder = s.after.furniture.find((h) => h.userData.roomId === "living" && h.userData.itemId === "sofa-0");
    const v = holder.position.clone().add(s.after.offset);
    v.y = 0.4;
    v.project(s.camera);
    const r = s.renderer.domElement.getBoundingClientRect();
    return { x: r.x + ((v.x + 1) / 2) * r.width, y: r.y + ((1 - v.y) / 2) * r.height };
  });
  const angle = await page.evaluate(() => window.__studio.orbit.azimuth);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x + 60, spot.y - 40, { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__studio.orbit.azimuth), angle, "the camera must not turn while dragging furniture");
  assert.ok((await project()).furniture?.living?.some((i) => i.type === "sofa"), "the new position is saved");
});

await check("materials and appliances change the look and the price", async () => {
  await page.locator(".room-tabs button", { hasText: "Kitchen" }).click();
  const cost = await kpi(page, "Renovation").textContent();
  await page.locator('[data-part=fronts] [data-value=walnut]').click();
  await page.locator('[data-part=counter] [data-value=marble]').click();
  await page.locator('[data-part=handles] [data-value=brass]').click();
  const dearer = await kpi(page, "Renovation").textContent();
  assert.notEqual(dearer, cost);
  await page.selectOption("#appliance-fridge", "american");
  await page.selectOption("#appliance-oven", "cooker");
  assert.ok(await page.locator("#appliance-hob").isDisabled());
  assert.notEqual(await kpi(page, "Renovation").textContent(), dearer);
  await page.locator('[data-part=floor] [data-value=herring-smoked]').click();
  await page.locator("[data-all=floor]").click();
  const p = await project();
  assert.equal(p.finishes.living.floor, "herring-smoked");
  assert.equal(p.finishes.kitchen.fronts, "walnut");
  await page.locator("#view-walk").click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}18-kitchen-picked.png` });
});

await check("no errors", async () => assert.deepEqual(errors, []));
await finish();
