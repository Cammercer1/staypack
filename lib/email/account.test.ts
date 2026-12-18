import { readFileSync } from "node:fs";
import { load } from "cheerio";
import { expect, it } from "vitest";
import { signupConfirmationEmail, teamInvitationEmail } from "./account";

const url = "https://staypack.app/join/example";

it("keeps the signup template in sync with the invitation design and Supabase's verification URL", () => {
  const saved = readFileSync("supabase/templates/confirmation.html", "utf8").trim();
  expect(saved).toBe(signupConfirmationEmail().html);
  const $ = load(saved);
  expect($("a").first().text()).toBe("Confirm email");
  expect($("a").first().attr("href")).toBe("{{ .ConfirmationURL }}");
  expect(saved.match(/{{.*?}}/g)).toEqual(["{{ .ConfirmationURL }}"]);
  expect(saved).not.toContain("/join/");
});

it("avoids repeating StayPack for the internal office and keeps the plain-text invitation usable", () => {
  const invite = teamInvitationEmail(" StayPack ", "member", url);
  expect(invite.subject).toBe("You’re invited to join StayPack");
  expect(invite.text).toContain("join StayPack as a Member");
  expect(invite.text).toContain("14 days");
  expect(invite.text).toContain(url);
  expect(invite.html).not.toContain("StayPack on StayPack");
});

it("treats the office name as text and keeps invitation links out of asset and support URLs", () => {
  const name = 'North & South <a href="https://example.org">Agency</a>';
  const invite = teamInvitationEmail(name, "admin", url);
  const $ = load(invite.html);
  expect($("body").text()).toContain(name);
  expect($("body").text()).toContain("as an Admin");
  expect($("a").first().text()).toBe("Review invitation");
  expect($("a").map((_, a) => $(a).attr("href")).get()).toEqual([url, "mailto:hello@staypack.app"]);
  expect(invite.html.split(url)).toHaveLength(2);
  expect(invite.subject).not.toContain(url);
});

it("keeps both actions readable with no images or external styles and uses the same first-party artwork", () => {
  for (const email of [teamInvitationEmail("North Shore", "member", url), signupConfirmationEmail()]) {
    const $ = load(email.html);
    expect($("script, link, form")).toHaveLength(0);
    expect($("img").map((_, img) => $(img).attr("src")).get()).toEqual([
      "https://staypack.app/staypack-logo.png",
      "https://staypack.app/email/roofline.png",
    ]);
    $("img").remove();
    const action = $("a").first();
    expect(action.text().length).toBeGreaterThan(0);
    expect(action.attr("style")).toContain("background-color:#095b42");
    expect(action.attr("style")).toContain("color:#fffdf8");
  }
});
