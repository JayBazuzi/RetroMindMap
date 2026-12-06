import { expect, test } from "@playwright/test";
import { addIdea, root, node, openMenu, openRoom, outline } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openRoom(page);
});

test("dragging a node onto another moves it there", async ({ page }) => {
  await addIdea(page, "tools", "Pairing");
  await node(page, "Pairing").dragTo(node(page, "team"));
  expect(await outline(page)).toContain("- team\n  - Pairing\n");
  expect(await outline(page)).toContain("- tools\n- team");
});

test("a node can't be dropped into its own subtree", async ({ page }) => {
  await addIdea(page, "tools", "Pairing");
  await node(page, "tools").dragTo(node(page, "Pairing"));
  expect(await outline(page)).toContain("- tools\n  - Pairing\n");
});

test("dragging a category to open space on the other side flips it", async ({
  page,
}) => {
  const box = (await node(page, "patterns").boundingBox())!;
  const center = (await root(page).boundingBox())!;
  expect(box.x).toBeGreaterThan(center.x);
  await node(page, "patterns").hover();
  await page.mouse.down();
  await page.mouse.move(center.x - 300, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await node(page, "patterns").boundingBox())!.x)
    .toBeLessThan(center.x);
});

test("dragging the background pans and Ctrl+wheel zooms", async ({ page }) => {
  const before = (await root(page).boundingBox())!;
  await page.mouse.move(50, 300);
  await page.mouse.down();
  await page.mouse.move(150, 350, { steps: 3 });
  await page.mouse.up();
  const panned = (await root(page).boundingBox())!;
  expect(panned.x - before.x).toBeCloseTo(100, 0);
  expect(panned.y - before.y).toBeCloseTo(50, 0);

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await expect
    .poll(async () => (await root(page).boundingBox())!.width)
    .toBeGreaterThan(before.width * 1.2);

  await page.getByRole("button", { name: "Center" }).click();
  expect((await root(page).boundingBox())!.width).toBeCloseTo(before.width, 0);
});

test("the zoom buttons zoom in and out", async ({ page }) => {
  const before = (await root(page).boundingBox())!;
  await page.getByRole("button", { name: "Zoom in" }).click();
  expect((await root(page).boundingBox())!.width).toBeCloseTo(
    before.width * 1.25,
    0,
  );

  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  expect((await root(page).boundingBox())!.width).toBeCloseTo(
    before.width / 1.25,
    0,
  );
});

test("Center fits the whole map on screen", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 300 });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Center" }).click();

  const viewport = (await page.locator(".viewport").boundingBox())!;
  const rects = await page
    .locator(".node")
    .evaluateAll((all) => all.map((n) => n.getBoundingClientRect().toJSON()));
  for (const rect of rects) {
    expect(rect.left).toBeGreaterThanOrEqual(viewport.x);
    expect(rect.top).toBeGreaterThanOrEqual(viewport.y);
    expect(rect.right).toBeLessThanOrEqual(viewport.x + viewport.width);
    expect(rect.bottom).toBeLessThanOrEqual(viewport.y + viewport.height);
  }
});

test("Copy share link (writable) copies the room URL", async ({ page }) => {
  await openMenu(page);
  await page
    .getByRole("button", { name: "Copy share link (writable)" })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    page.url(),
  );
});

test("Invite AI agent copies a prompt with the board and API reference", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Invite AI agent" }).click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain(page.url());
  expect(prompt).toContain(new URL("board-api.md", page.url()).href);
  expect(prompt).toContain(new URL(page.url()).hash.slice(1));
});

test("the menu closes on Escape and after picking an item", async ({
  page,
}) => {
  await openMenu(page);
  await page.keyboard.press("Escape");
  await expect(page.locator(".menu")).toBeHidden();
  await openMenu(page);
  await page.getByRole("button", { name: "Copy outline" }).click();
  await expect(page.locator(".menu")).toBeHidden();
});

test("New board opens an empty board in a new tab", async ({ page }) => {
  await addIdea(page, "surprises", "We shipped early");
  const [newTab] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("link", { name: "New board" }).click(),
  ]);
  await expect(newTab.locator(".node.root")).toBeVisible();
  expect(new URL(newTab.url()).hash).toMatch(/^#[\w-]{4,64}$/);
  expect(new URL(newTab.url()).hash).not.toBe(new URL(page.url()).hash);
  await expect(
    newTab.locator(".node", { hasText: "We shipped early" }),
  ).toHaveCount(0);
});

test("Copy image puts a PNG of the whole map on the clipboard", async ({
  page,
}) => {
  await addIdea(page, "surprises", "We shipped early");
  await page.getByRole("button", { name: "Copy image" }).click();
  await expect(page.locator(".status")).toContainText("Image copied");
  const size = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const blob = await item.getType("image/png");
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height };
  });
  // Nodes slide into place; measure where they end up, which is what the image draws.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const map = await page.evaluate(() => {
    const rects = [...document.querySelectorAll(".node")].map((n) =>
      n.getBoundingClientRect(),
    );
    return {
      width:
        Math.max(...rects.map((r) => r.right)) -
        Math.min(...rects.map((r) => r.left)),
      height:
        Math.max(...rects.map((r) => r.bottom)) -
        Math.min(...rects.map((r) => r.top)),
    };
  });
  // 2x resolution, plus a 32px margin on each side. Layout rounds node sizes
  // to whole pixels, so allow a hair of drift from the on-screen measurement.
  const ratio = (actual: number, mapSize: number) =>
    actual / ((mapSize + 64) * 2);
  expect(ratio(size.width, map.width)).toBeGreaterThan(0.99);
  expect(ratio(size.width, map.width)).toBeLessThan(1.01);
  expect(ratio(size.height, map.height)).toBeGreaterThan(0.99);
  expect(ratio(size.height, map.height)).toBeLessThan(1.01);
});

test("Export then Import round-trips the map", async ({ page }) => {
  await addIdea(page, "language", "Ubiquitous terms");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const file = await (await download).path();
  const exported = await outline(page);

  await openRoom(page);
  expect(await outline(page)).not.toContain("Ubiquitous terms");
  await page.locator("[data-action=import]").setInputFiles(file);
  await expect(page.locator(".status")).toContainText("Imported");
  expect(await outline(page)).toBe(exported);
});

test("importing a file that isn't a map leaves the map alone", async ({
  page,
}) => {
  const before = await outline(page);
  await page.locator("[data-action=import]").setInputFiles({
    name: "junk.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"hello": 1}'),
  });
  await expect(page.locator(".status")).toContainText("isn't a Retro Mind Map");
  expect(await outline(page)).toBe(before);
});

test("the help panel links to the HTTP API reference", async ({ page }) => {
  await openMenu(page);
  await page.getByRole("button", { name: /Keyboard shortcuts/ }).click();
  const link = page.getByRole("link", { name: /over HTTP/ });
  const response = await page.request.get(
    new URL((await link.getAttribute("href"))!, page.url()).href,
  );
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain("# Retro Mind Map REST Access");
});

test("Post to Discord sends the map picture to the saved webhook", async ({
  page,
}) => {
  const hook = "https://discord.com/api/webhooks/123456/abc-DEF_1";
  await page.evaluate(
    (url) => localStorage.setItem("retro-mind-map:discord-webhook", url),
    hook,
  );
  let posted = "";
  await page.route(hook, async (route) => {
    const cors = { "access-control-allow-origin": "*" };
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: "application/json",
        body: JSON.stringify({ name: "Retro bot", channel_id: "987654" }),
      });
      return;
    }
    posted = route.request().postData() ?? "";
    await route.fulfill({ status: 204, headers: cors });
  });
  let asked = "";
  page.once("dialog", async (dialog) => {
    asked = dialog.message();
    await dialog.accept();
  });
  await openMenu(page);
  await page.getByRole("button", { name: "Post to Discord" }).click();
  await expect(page.locator(".status")).toContainText("Posted to Discord");
  expect(asked).toContain("Retro bot");
  expect(asked).toContain("987654");
  expect(posted).toContain("files[0]");
  expect(posted).not.toContain(page.url());
});

test("Post to Discord sends nothing when the confirmation is declined", async ({
  page,
}) => {
  const hook = "https://discord.com/api/webhooks/123456/abc-DEF_1";
  await page.evaluate(
    (url) => localStorage.setItem("retro-mind-map:discord-webhook", url),
    hook,
  );
  let posts = 0;
  await page.route(hook, async (route) => {
    const cors = { "access-control-allow-origin": "*" };
    if (route.request().method() === "POST") posts++;
    await route.fulfill({ status: 204, headers: cors });
  });
  page.once("dialog", (dialog) => dialog.dismiss());
  await openMenu(page);
  await page.getByRole("button", { name: "Post to Discord" }).click();
  await page.waitForTimeout(500);
  expect(posts).toBe(0);
});
