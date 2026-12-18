// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { InvitationSignupForm } from "./InvitationSignupForm";

const props = { id: "invite", revision: 2, emailHint: "c•••@example.org" };
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the password form inert until hydration and preserves the sign-in destination", () => {
  const doc = new DOMParser().parseFromString(renderToString(<InvitationSignupForm {...props} />), "text/html");
  expect(doc.querySelector("form")?.method).toBe("post");
  expect(doc.querySelector("fieldset")?.disabled).toBe(true);
  expect(doc.querySelector("a")?.getAttribute("href")).toBe("/login?next=%2Fjoin");
});

it("only asks for a matching password and keeps the verification instructions visible", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ signedIn: false }));
  vi.stubGlobal("fetch", send);
  render(<InvitationSignupForm {...props} />);
  expect(screen.queryByLabelText("Email")).toBeNull();
  expect(screen.getByText(props.emailHint)).toBeTruthy();
  const button = screen.getByRole("button", { name: "Create account" });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "new-password" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "different" } });
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("same password");
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "new-password" } });
  fireEvent.click(button);
  await screen.findByRole("heading", { name: "Check your email" });
  expect(send).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith("/api/team/invitations/signup", expect.objectContaining({
    method: "POST",
    body: JSON.stringify({ id: props.id, revision: props.revision, password: "new-password" }),
  }));
  expect(screen.queryByLabelText("Password")).toBeNull();
});
