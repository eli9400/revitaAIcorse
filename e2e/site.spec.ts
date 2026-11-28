import { test, expect } from "@playwright/test";
const course = "/course/10000000-0000-4000-8000-000000000001";
for (const width of [360, 390, 768, 1024, 1440, 1920]) {
  test(
    "landing RTL and no horizontal overflow at " + width,
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 960 });
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        "Revit",
      );
      await expect(page.locator("#curriculum article")).toHaveCount(8);
      if (width < 960) {
        await page.getByRole("button", { name: "פתיחת תפריט" }).click();
        await expect(
          page.getByRole("navigation", { name: "ניווט ראשי" }),
        ).toBeVisible();
        await page.getByRole("button", { name: "סגירת תפריט" }).click();
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath("landing-" + width + ".png"),
        fullPage: true,
        animations: "disabled",
      });
    },
  );
}
test("student is blocked from admin and locked until demo purchase, then can resume progress", async ({
  page,
}) => {
  await page.goto(course);
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("button", { name: "כניסה כתלמיד" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "ניווט ראשי" })
      .getByRole("link", { name: "ניהול", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "השיעורים נעולים" }),
  ).toBeVisible();
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "אין הרשאת ניהול" }),
  ).toBeVisible();
  await page.goto(course);
  await page.getByRole("link", { name: "לסיכום ההזמנה" }).click();
  await page.getByRole("button", { name: "אישור עסקת הדגמה" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/checkout");
  await expect(
    page.getByRole("heading", { name: "הקורס פתוח ללמידה" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "מעבר ללמידה" }).click();
  await page.getByRole("link", { name: "המשך למידה" }).click();
  await page.getByRole("button", { name: "סימון שיעור כהושלם" }).click();
  await expect(
    page.getByRole("button", { name: "השיעור הושלם" }),
  ).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "13");
});
test("demo admin can edit course settings", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "כניסה כמנהל" }).click();
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "ניווט ראשי" })
    .getByRole("link", { name: "ניהול", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("link", { name: "קורסים", exact: true }).click();
  await page.getByRole("spinbutton", { name: "מחיר בשקלים" }).fill("120");
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByText("השינויים נשמרו").first()).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: "מחיר בשקלים" }),
  ).toHaveValue("120");
});

test("account is visible on mobile and can be switched without opening navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/login");
  await page.getByRole("button", { name: "כניסה כתלמיד" }).click();
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /student@example\.test/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "התנתקות", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("link", { name: /student@example\.test/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "כניסה כמנהל" }).click();
  await expect(
    page.getByRole("link", { name: /admin@example\.test/ }),
  ).toBeVisible();
  await page.goto("/");
  const menu = page.getByRole("button", { name: "פתיחת תפריט" });
  await menu.click();
  await page
    .getByRole("navigation", { name: "ניווט ראשי" })
    .getByRole("link", { name: "ניהול", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
