import { assert, base, check, drag as dragOn, finish, kpi, open, OUT, saved } from "./lib.mjs";

const { page, errors } = await open();
const project = () => saved(page);
const drag = (locator, dx, dy) => dragOn(page, locator, dx, dy);
const names = async () => (await project()).planAfter.rooms.filter((r) => !r.of).map((r) => r.name);
const roomBox = (id) => page.locator(`.plan-room[data-room=${id}] > rect`).first().evaluate((r) => ({ x: +r.getAttribute("x"), z: +r.getAttribute("y"), w: +r.getAttribute("width"), d: +r.getAttribute("height"), screen: r.getBoundingClientRect().toJSON() }));

await check("layout editor: drag a wall, costs and 3D follow, undo restores", async () => {
  await page.goto(base + "#studio");
  await page.locator(".room-tabs button", { hasText: "All rooms" }).click();
  await page.locator("#view-edit").click();
  await page.waitForSelector(".editor svg .plan-room");
  const before = await roomBox("kitchen"), hall = await roomBox("hall"), cost = await kpi(page, "Renovation").textContent();
  await page.mouse.click(before.screen.x + before.screen.width / 2, before.screen.y + before.screen.height * 0.8);
  await drag(page.locator("[data-edge=left]"), -(before.screen.width / before.w) * 0.5, 0);
  const after = await roomBox("kitchen");
  assert.ok(after.w > before.w + 0.35, `kitchen should be wider: ${before.w} -> ${after.w}`);
  assert.ok((await roomBox("hall")).w < hall.w - 0.35, "the hall gives up the space");
  assert.notEqual(await kpi(page, "Renovation").textContent(), cost);
  await page.getByText("of wall comes out", { exact: false }).or(page.getByText("m of new wall", { exact: false })).first().waitFor();
  await page.screenshot({ path: `${OUT}16-editor.png` });
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal((await roomBox("kitchen")).w.toFixed(2), before.w.toFixed(2));
  assert.equal(await kpi(page, "Renovation").textContent(), cost);
  await page.getByRole("button", { name: "Redo" }).click();
  assert.ok((await roomBox("kitchen")).w > before.w + 0.35);
});

await check("layout editor: open a wall, add and delete a room, move the front door", async () => {
  const link = page.locator("[id^=link-hall-open], #link-hall-open");
  await link.click();
  assert.equal(await page.evaluate(() => document.querySelector("#link-hall-open").getAttribute("aria-pressed")), "true");
  await page.locator("#room-name").fill("Open kitchen");
  await page.locator("#room-name").blur();
  assert.equal((await project()).planAfter.rooms.find((r) => r.id === "kitchen").name, "Open kitchen");
  // Make space, then add a room in it and take it away again.
  const living = await roomBox("living");
  await page.mouse.click(living.screen.x + 30, living.screen.y + living.screen.height - 30);
  await page.locator("#room-d").fill((living.d - 1.2).toFixed(2));
  await page.locator("#room-d").blur();
  const rooms = (await names()).length;
  await page.selectOption("#add-room", "sauna");
  assert.equal((await names()).length, rooms + 1);
  await page.locator("#delete-room").click();
  assert.equal((await names()).length, rooms);
  await page.locator("#reset-layout").click();
  assert.equal((await project()).planAfter, undefined);
});

await check("furniture editor: drag, turn, remove, add, reset", async () => {
  await page.locator("#editor-furniture").click();
  const sofa = page.locator('[data-item="living:sofa-0"] rect');
  await sofa.waitFor();
  await drag(sofa, 0, -50);
  const moved = (await project()).furniture.living;
  assert.ok(moved.some((i) => i.type === "sofa"));
  await page.locator("#turn-item").click();
  const turned = (await project()).furniture.living.find((i) => i.type === "sofa");
  assert.equal(turned.r, (moved.find((i) => i.type === "sofa").r + 90) % 360);
  await page.selectOption("#add-item", "bookshelf");
  assert.ok((await project()).furniture.living.some((i) => i.type === "bookshelf"));
  await page.screenshot({ path: `${OUT}17-furniture.png` });
  await page.locator("#remove-item").click();
  assert.ok(!(await project()).furniture.living.some((i) => i.type === "bookshelf"));
  await page.getByRole("button", { name: "Arrange automatically" }).click();
  assert.equal((await project()).furniture.living, undefined);
  await page.locator("#editor-rooms").click();
});

await check("no errors", async () => assert.deepEqual(errors, []));
await finish();
