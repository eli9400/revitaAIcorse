// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Auth from "../src/features/auth/Auth";
const stubs = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  user: null as null | { admin: boolean },
}));
vi.mock("../src/services/data", () => ({ demo: false, db: { auth: stubs } }));
vi.mock("../src/providers/auth", () => ({
  useAuth: () => ({ user: stubs.user, ready: true }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  sessionStorage.clear();
  stubs.user = null;
});
function screenFor(mode: string) {
  render(
    <MemoryRouter>
      <Auth mode={mode} />
    </MemoryRouter>,
  );
}
function fill() {
  fireEvent.change(screen.getByLabelText("דואר אלקטרוני"), {
    target: { value: "student@example.test" },
  });
  fireEvent.change(screen.getByLabelText("סיסמה"), {
    target: { value: "a-test-password" },
  });
}
test("registration uses the confirmation redirect and requests email verification", async () => {
  stubs.signUp.mockResolvedValue({ error: null });
  screenFor("register");
  fill();
  fireEvent.click(screen.getByRole("button", { name: "פתיחת חשבון" }));
  await waitFor(() =>
    expect(stubs.signUp).toHaveBeenCalledWith({
      email: "student@example.test",
      password: "a-test-password",
      options: { emailRedirectTo: window.location.origin + "/auth/callback" },
    }),
  );
  expect(await screen.findByRole("status")).toBeTruthy();
});
test("login passes credentials to the auth service and renders a rejected attempt", async () => {
  stubs.signInWithPassword.mockResolvedValue({ error: Error("unconfirmed") });
  screenFor("login");
  fill();
  fireEvent.click(screen.getByRole("button", { name: "התחברות" }));
  await waitFor(() =>
    expect(stubs.signInWithPassword).toHaveBeenCalledWith({
      email: "student@example.test",
      password: "a-test-password",
    }),
  );
  expect((await screen.findByRole("status")).textContent).toContain(
    "הפעולה לא הצליחה",
  );
});
test("confirmation return without a session remains on the verification page", () => {
  screenFor("auth/callback");
  expect(screen.getByRole("status").textContent).toContain(
    "קישור האימות אינו פעיל",
  );
});
