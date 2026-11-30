import { describe, expect, it } from "vitest";
import { groupGallery, homeFaqs, mergeSite, photo, siteDefaults } from "./site-content";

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
          {
            name: "Honeymoon",
            copy: "3 nights",
            validity: "Year round",
            price: "৳18,000",
            image: "https://x.co/a.jpg",
          },
          { name: "" },
        ],
      },
      { key: "hero", value: [{ title: "New title", image: "javascript:alert(1)" }] },
      { key: "faq", value: "oops" },
      { key: "policies", value: [{ title: "Rules", points: ["One", " ", "Two"] }] },
    ]);
    expect(got.contact.phone).toBe("01811111111");
    expect(got.contact.whatsapp).toBe("8801811111111");
    expect(got.contact.email).toBe(siteDefaults.contact.email);
    expect(got.packages).toEqual([
      {
        name: "Honeymoon",
        copy: "3 nights",
        validity: "Year round",
        price: "৳18,000",
        image: "https://x.co/a.jpg",
      },
    ]);
    expect(got.hero[0]).toEqual({
      title: "New title",
      copy: siteDefaults.hero[0]!.copy,
      image: "",
    });
    expect(got.hero[1]).toEqual(siteDefaults.hero[1]);
    expect(got.faq).toEqual(siteDefaults.faq);
    expect(got.policies).toEqual([{ id: "section-1", title: "Rules", points: ["One", "Two"] }]);
  });
  it("reads section headings, dining, games and travel", () => {
    const got = mergeSite([
      {
        key: "sections",
        value: {
          rooms: { title: "Our rooms" },
          cta: { image: "https://x.co/c.jpg" },
          promises: [{ title: "Free" }],
        },
      },
      { key: "dining", value: { title: "Food", menu: [{ name: "Tea", copy: "" }, { name: " " }] } },
      { key: "games", value: { items: "bad" } },
      { key: "travel", value: [{ title: "Ship", copy: "Daily", image: "http://not-secure.jpg" }] },
    ]);
    expect(got.sections.rooms).toEqual({ ...siteDefaults.sections.rooms, title: "Our rooms" });
    expect(got.sections.cta.image).toBe("https://x.co/c.jpg");
    expect(got.sections.promises[0]).toEqual({
      ...siteDefaults.sections.promises[0],
      title: "Free",
    });
    expect(got.sections.promises).toHaveLength(4);
    expect(got.dining.title).toBe("Food");
    expect(got.dining.menu).toEqual([{ name: "Tea", copy: "" }]);
    expect(got.dining.copy).toBe(siteDefaults.dining.copy);
    expect(got.games).toEqual(siteDefaults.games);
    expect(got.travel).toEqual([{ title: "Ship", copy: "Daily", image: "" }]);
  });
  it("uses the original photo unless a secure address is saved", () => {
    expect(photo("", "/a.jpg")).toBe("/a.jpg");
    expect(photo("http://x.co/b.jpg", "/a.jpg")).toBe("/a.jpg");
    expect(photo("https://x.co/b.jpg", "/a.jpg")).toBe("https://x.co/b.jpg");
  });
  it("groups published gallery photos by category", () => {
    const row = { id: "1", title: "", alt_text: "", sort_order: 0, is_published: true };
    const groups = groupGallery([
      { ...row, image_url: "https://x.co/1.jpg", category: "Beach" },
      { ...row, image_url: "https://x.co/2.jpg", category: "beach" },
      { ...row, image_url: "https://x.co/3.jpg", category: "", is_published: false },
      { ...row, image_url: "https://x.co/4.jpg", category: "" },
    ]);
    expect(groups.map((g) => [g.name, g.photos.length])).toEqual([
      ["Beach", 2],
      ["Resort", 1],
    ]);
  });
  it("shows six questions on the home page", () => {
    expect(homeFaqs(siteDefaults.faq)).toHaveLength(6);
  });
});
