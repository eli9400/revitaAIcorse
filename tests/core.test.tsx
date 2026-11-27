// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FaqAccordion } from "../src/components/ui/Accordion";
import { draftLessons, money } from "../src/services/data";
import {
  timingMatch,
  verifiedPayment,
} from "../supabase/functions/_shared/payment-rules";
afterEach(cleanup);
test("eight draft lessons and local currency", () => {
  expect(draftLessons).toHaveLength(8);
  expect(
    draftLessons.every((l) => !l.published && l.duration_seconds === null),
  ).toBe(true);
  expect(money(1090)).toContain("10.90");
});
test("accordion expands and collapses with accessible state", () => {
  render(
    <FaqAccordion
      items={[{ id: "1", question: "מה לומדים?", answer: "שמונה שיעורים" }]}
    />,
  );
  const trigger = screen.getByRole("button");
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(trigger);
  expect(screen.getByText("שמונה שיעורים")).toBeTruthy();
  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});
test("a callback requires a matching verified transaction and amount", () => {
  const record = {
    transactionId: "42",
    statusCode: "2",
    transactionToken: "server-token",
    sum: "10.90",
  };
  expect(verifiedPayment(record, record, 1090)).toEqual({
    transaction: "42",
    state: "paid",
    eventKey: "42:2",
  });
  expect(
    verifiedPayment(record, { ...record, statusCode: "6" }, 1090),
  ).toBeNull();
  expect(
    verifiedPayment(record, { ...record, transactionToken: "fake" }, 1090),
  ).toBeNull();
  expect(verifiedPayment(record, record, 1100)).toBeNull();
  const refund = { ...record, statusCode: "6", sum: "-10.90" };
  expect(verifiedPayment(refund, refund, 1090)?.state).toBe("refunded");
  expect(timingMatch("correct", "invalid")).toBe(false);
  expect(timingMatch("correct", "correct")).toBe(true);
});
