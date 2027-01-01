// Custom layouts: a separate WC, splitting, drawing, L-shapes, moving over other rooms, and doing it with fingers.
import { assert, base, check, drag as dragOn, finish, kpi, open, OUT, PHONE, saved, settled } from "./lib.mjs";

const { page, errors } = await open();
const drag = (locator, dx, dy) => dragOn(page, locator, dx, dy);
const shown = () => page.evaluate(() => [...new Set([...document.querySelectorAll(".room-name")].map((t) => t.textContent))]);
const layout = async (p = page) => { const at = await saved(p); return at.planAfter || at.plan; };
const inModel = (p = page) => p.evaluate(() => ({ before: __studio.before?.plan.rooms.map((r) => r.type), after: __studio.after?.plan.rooms.map((r) => r.type) }));

await check("a separate WC that is there today shows up in both models and in the costs", async () => {
  const cost = await kpi(page, "Renovation").textContent();
  await page.locator("#view-edit").click();
  await page.locator("#go-today").click();
  await page.selectOption("#add-room", "wc");
  assert.ok((await shown()).includes("WC"));
  const at = await saved(page), wc = at.plan.rooms.find((r) => r.type === "wc");
  assert.ok(wc && !at.planAfter, "saved as part of today's layout");
  assert.equal(at.scope[wc.id].wc, "mid", "it is renovated like the bathroom");
  assert.notEqual(await kpi(page, "Renovation").textContent(), cost);
  assert.equal(await page.getByText("New WC", { exact: false }).count(), 0, "it is not new work");
  await page.screenshot({ path: `${OUT}25-wc-today.png` });
  await page.locator("#view-dollhouse").click();
  await settled(page);
  const models = await inModel();
  assert.ok(models.before.includes("wc") && models.after.includes("wc"));
  await page.locator(".room-label", { hasText: "WC" }).waitFor();
  await page.screenshot({ path: `${OUT}26-wc-3d.png` });
  await page.locator("#view-edit").click();
  await page.getByRole("button", { name: "Undo" }).click();
  assert.ok(!(await shown()).includes("WC"));
  assert.equal(await kpi(page, "Renovation").textContent(), cost);
});

await check("a WC only in the after layout is new work with a new drain", async () => {
  await page.locator("#editing-after").click();
  await page.selectOption("#add-room", "wc");
  await page.getByText("New WC: needs water, a drain", { exact: false }).waitFor();
  const at = await saved(page);
  assert.ok(at.planAfter.rooms.some((r) => r.type === "wc") && !at.plan);
  await page.locator("#view-dollhouse").click();
  await settled(page);
  const models = await inModel();
  assert.ok(!models.before.includes("wc") && models.after.includes("wc"));
  await page.locator("#view-edit").click();
  await page.locator("#reset-layout").click();
});

await check("split the bathroom, and delete the new part again", async () => {
  await page.locator('[data-room="bathroom"] > rect').click();
  assert.equal(await page.locator("#split-type").inputValue(), "wc", "a WC is the first suggestion for a bathroom");
  await page.locator("#split-x").click();
  let rooms = (await layout()).rooms;
  assert.ok(rooms.some((r) => r.type === "wc") && rooms.some((r) => r.type === "bathroom"));
  await page.locator('[data-room^="wc-"] > rect').click();
  await page.locator("#delete-room").click();
  rooms = (await layout()).rooms;
  assert.ok(!rooms.some((r) => r.type === "wc"));
  await page.locator("#reset-layout").click();
});

await check("draw a closet in the living room's corner, which becomes L-shaped in 3D too", async () => {
  const living = await page.locator('[data-room="living"] > rect').boundingBox();
  await page.locator("#draw-room").click();
  await page.selectOption("#draw-type", "closet");
  await page.mouse.move(living.x + 4, living.y + living.height - 4);
  await page.mouse.down();
  await page.mouse.move(living.x + living.width * 0.33, living.y + living.height * 0.58, { steps: 6 });
  await page.screenshot({ path: `${OUT}27-drawing.png` });
  await page.mouse.up();
  const rooms = (await layout()).rooms;
  assert.ok(rooms.some((r) => r.type === "closet"));
  assert.ok(rooms.some((r) => r.of === "living"), "the living room has two parts");
  await page.locator("#view-dollhouse").click();
  await settled(page);
  await page.screenshot({ path: `${OUT}28-l-shape-3d.png` });
  await page.locator("#view-edit").click();
});

await check("add a part to a room, and take it off again", async () => {
  await page.locator('[data-room="kitchen"] > rect').click();
  await page.locator("#extend-room").click();
  const kitchen = await page.locator('[data-room="kitchen"] > rect').boundingBox();
  await page.mouse.move(kitchen.x + kitchen.width - 3, kitchen.y + kitchen.height + 2);
  await page.mouse.down();
  await page.mouse.move(kitchen.x + kitchen.width * 0.55, kitchen.y + kitchen.height * 1.7, { steps: 6 });
  await page.mouse.up();
  assert.ok((await layout()).rooms.some((r) => r.of === "kitchen"));
  await page.locator('[data-room^="kitchen~"] > rect').click();
  await page.locator("#remove-part").click();
  assert.ok(!(await layout()).rooms.some((r) => r.of === "kitchen"));
  await page.locator("#reset-layout").click();
});

await check("drag a room over its neighbours: they make way and none is lost", async () => {
  const before = await shown(), kitchen = page.locator('[data-room="kitchen"] > rect');
  const box = await kitchen.boundingBox();
  await drag(kitchen, -box.width * 0.2, box.height * 1.3);
  const moved = await kitchen.boundingBox();
  assert.ok(moved.y > box.y + box.height * 0.8, "the kitchen moved");
  assert.deepEqual((await shown()).sort(), before.sort());
  await page.screenshot({ path: `${OUT}29-moved.png` });
  await page.locator("#reset-layout").click();
});

await check("start from scratch: draw today's home room by room", async () => {
  await page.locator("#editing-today").click();
  await page.locator("#start-blank").click();
  const hall = await page.locator(".plan-room > rect").first().boundingBox();
  const put = async (type, x1, y1, x2, y2) => {
    if (!(await page.locator("#draw-type").count())) await page.locator("#draw-room").click();
    await page.selectOption("#draw-type", type);
    const now = await page.locator(".plan-room > rect").first().boundingBox();
    const at = (x, y) => [now.x + now.width * x, now.y + now.height * y];
    await page.mouse.move(...at(x1, y1));
    await page.mouse.down();
    await page.mouse.move(...at(x2, y2), { steps: 5 });
    await page.mouse.up();
  };
  assert.ok(hall.width > 20);
  await put("living", 0, 1, 1.6, 2.4);
  await put("wc", 1, 0, 1.6, 1);
  const types = (await layout()).rooms.map((r) => r.type);
  assert.ok(types.includes("living") && types.includes("wc"), types.join());
  await page.locator("#fit-area").click();
  await page.screenshot({ path: `${OUT}30-from-scratch.png` });
  await page.locator("#view-dollhouse").click();
  await settled(page);
  await page.locator("#view-edit").click();
  await page.locator("#editing-today").click();
  await page.locator("#reset-layout").click();
});

await check("a new property can have a separate WC and a walk-in closet", async () => {
  await page.goto(`${base}#portfolio`);
  await page.getByRole("button", { name: "Add a property" }).click();
  for (const [id, value] of [["area", "80"], ["buildYear", "1972"], ["price", "210000"]]) await page.fill(`#new-${id}`, value);
  await page.selectOption("#new-layout", "3h+k+s");
  await page.locator("#new-wc").check();
  await page.locator("#new-closet").check();
  await page.getByRole("button", { name: "Create and open in 3D" }).click();
  await settled(page);
  assert.equal((await saved(page)).layout, "3h+k+wc+vh+s");
  const { after } = await inModel();
  assert.ok(["wc", "closet", "sauna", "bathroom"].every((t) => after.includes(t)), after.join());
});
await check("no errors", async () => assert.deepEqual(errors, []));

const phone = await open(PHONE);
await check("phone: draw a WC with a finger, zoom with two", async () => {
  const { page: p } = phone, touch = await phone.context.newCDPSession(p);
  const send = (type, points) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const slide = async (from, to) => {
    await send("touchStart", from);
    for (let i = 1; i <= 5; i++) await send("touchMove", from.map(([x, y], k) => [x + ((to[k][0] - x) * i) / 5, y + ((to[k][1] - y) * i) / 5]));
    await send("touchEnd", []);
  };
  await p.locator("#view-edit").tap();
  await p.locator("#draw-room").tap();
  assert.equal(await p.locator("#draw-type").inputValue(), "wc");
  await p.locator(".editor svg").scrollIntoViewIfNeeded();
  const hall = await p.locator('[data-room="hall"] > rect').boundingBox();
  await slide([[hall.x + 2, hall.y + hall.height - 2]], [[hall.x + hall.width * 0.55, hall.y + hall.height * 0.45]]);
  assert.ok((await layout(p)).rooms.some((r) => r.type === "wc"), "drawn by touch");
  await p.screenshot({ path: `${OUT}31-phone-editor.png` });
  const svg = await p.locator(".editor svg").boundingBox(), view = () => p.locator(".editor svg").getAttribute("viewBox");
  const before = await view(), y = svg.y + 12, x = svg.x + svg.width / 2;
  await slide([[x - 30, y], [x + 30, y]], [[x - 90, y], [x + 90, y]]);
  assert.ok(+(await view()).split(" ")[2] < +before.split(" ")[2] * 0.6, "pinching zooms in");
  for (let i = 0; i < 4 && (await p.locator("#zoom-out").isEnabled()); i++) await p.locator("#zoom-out").tap();
  assert.equal(+(await view()).split(" ")[2], +before.split(" ")[2]);
  // Handles are big enough to hit.
  await p.locator('[data-room^="wc-"] > rect').tap();
  const reach = await p.locator("[data-edge=right] .reach").boundingBox();
  assert.ok(Math.min(reach.width, reach.height) >= 24, `handle of ${Math.min(reach.width, reach.height).toFixed(0)} px`);
  assert.deepEqual(phone.errors, []);
});
await finish();
