import { describe, expect, it } from "vitest";
import { homeFaqs, mergeSite, siteDefaults } from "./site-content";

describe("website text", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(mergeSite([])).toEqual(siteDefaults);
  });
  it("puts saved text over the defaults and ignores bad shapes", () => {
    const got = mergeSite([
      { key: "contact", value: { phone: "01811111111", whatsapp: "+880 1811-111111" } },
      {
        key: "packages",
        value: [
          { name: "Honeymoon", copy: "3 nights", validity: "Year round", price: "৳18,000" },
          { name: "" },
        ],
      },
      { key: "hero", value: [{ title: "New title" }] },
      { key: "faq", value: "oops" },
      { key: "policies", value: [{ title: "Rules", points: ["One", " ", "Two"] }] },
    ]);
    expect(got.contact.phone).toBe("01811111111");
    expect(got.contact.whatsapp).toBe("8801811111111");
    expect(got.contact.email).toBe(siteDefaults.contact.email);
    expect(got.packages).toEqual([
      { name: "Honeymoon", copy: "3 nights", validity: "Year round", price: "৳18,000" },
    ]);
    expect(got.hero[0]).toEqual({ title: "New title", copy: siteDefaults.hero[0]!.copy });
    expect(got.hero[1]).toEqual(siteDefaults.hero[1]);
    expect(got.faq).toEqual(siteDefaults.faq);
    expect(got.policies).toEqual([{ id: "section-1", title: "Rules", points: ["One", "Two"] }]);
  });
  it("shows six questions on the home page", () => {
    expect(homeFaqs(siteDefaults.faq)).toHaveLength(6);
  });
});
