import { describe, expect, it } from "vitest";
import {
  cleanGuestTags,
  guestProfileProblem,
  guestWarning,
  type GuestProfileInput,
} from "./pos-guests";

const input = (extra: Partial<GuestProfileInput> = {}): GuestProfileInput => ({
  name: "Ayesha Rahman",
  phone: "01712 345678",
  email: "",
  idType: "",
  idNumber: "",
  address: "",
  tags: [],
  preferences: "",
  ...extra,
});

describe("guest profiles", () => {
  it("keeps only known tags, once each", () => {
    expect(cleanGuestTags(["vip", "unknown", "vip", "do_not_book"])).toEqual([
      "vip",
      "do_not_book",
    ]);
    expect(cleanGuestTags(null)).toEqual([]);
  });

  it("warns about do-not-book before VIP", () => {
    expect(guestWarning(["vip", "do_not_book"])?.level).toBe("stop");
    expect(guestWarning(["vip"])?.level).toBe("vip");
    expect(guestWarning(["regular"])).toBeNull();
  });

  it("checks the profile before it is sent to the database", () => {
    expect(guestProfileProblem(input())).toBeNull();
    expect(guestProfileProblem(input({ phone: "123" }))).toMatch(/mobile/);
    expect(guestProfileProblem(input({ name: "A" }))).toMatch(/name/);
    expect(guestProfileProblem(input({ email: "not-an-email" }))).toMatch(/email/);
    expect(guestProfileProblem(input({ idNumber: "123456" }))).toMatch(/ID type/);
    expect(guestProfileProblem(input({ idType: "nid" }))).toMatch(/ID number/);
    expect(guestProfileProblem(input({ idType: "nid", idNumber: "123456" }))).toBeNull();
  });
});
