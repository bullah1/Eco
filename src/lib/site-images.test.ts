import { describe, expect, it } from "vitest";
import { fitSize } from "./site-images";

describe("photo size for the website", () => {
  it("keeps small photos as they are", () => {
    expect(fitSize(1200, 800)).toEqual({ w: 1200, h: 800 });
  });
  it("shrinks the longest side to 1920 and keeps the shape", () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1920, h: 1440 });
    expect(fitSize(3000, 4000)).toEqual({ w: 1440, h: 1920 });
  });
});
