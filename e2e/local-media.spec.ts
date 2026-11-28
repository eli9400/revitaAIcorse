import { existsSync } from "node:fs";
import { test, expect } from "@playwright/test";
test("local course plays and downloads the mapped resource", async ({
  page,
  request,
}) => {
  test.skip(
    !existsSync("course-content-local/manifest.json"),
    "Requires local course files",
  );
  const catalog = await request.get("/__course-local/catalog");
  expect(catalog.ok()).toBe(true);
  const { videos, resources } = await catalog.json();
  expect(videos).toHaveLength(8);
  expect(
    resources.filter((r: { lesson: number }) => r.lesson === 1),
  ).toHaveLength(1);
  const first = await request.get("/__course-local/video/1", {
    headers: { Range: "bytes=0-31" },
  });
  expect(first.status()).toBe(206);
  expect((await first.body()).length).toBe(32);
  for (const path of [
    "/revita-course-materials/01.mp4",
    "/course-content-local/manifest.json",
  ]) {
    const r = await request.get(path);
    expect(r.status()).toBe(403);
  }
  await page.goto("/checkout");
  await page.getByRole("button", { name: "כניסה כתלמיד" }).click();
  await page.getByRole("button", { name: "אישור עסקת הדגמה" }).click();
  await page.getByRole("link", { name: "המשך למידה" }).click();
  const video = page.locator("video");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((el: HTMLVideoElement) => el.duration))
    .toBeGreaterThan(0);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "שיעור 1 - דף נלווה.pdf" }).click();
  const download = await pending;
  await expect(
    page
      .getByRole("complementary", { name: "רשימת שיעורים" })
      .getByRole("link"),
  ).toHaveCount(8);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    page.getByRole("link", { name: "לרשימת השיעורים" }),
  ).toBeVisible();
  const player = await video.boundingBox();
  const list = await page
    .getByRole("complementary", { name: "רשימת שיעורים" })
    .boundingBox();
  expect(player!.y).toBeLessThan(list!.y);
  expect(download.suggestedFilename()).toBe("שיעור 1 - דף נלווה.pdf");
  expect(await download.failure()).toBeNull();
});
