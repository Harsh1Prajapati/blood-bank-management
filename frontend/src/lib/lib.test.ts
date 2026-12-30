import { describe, expect, it } from "vitest";

import { bars } from "./code39";
import { change, fromNow, isoDay, plural, requestCode } from "./format";

describe("format", () => {
  it("names days the way people say them", () => {
    expect([0, 1, -1, 4, -3].map((n) => fromNow(isoDay(n)))).toEqual(["today", "tomorrow", "yesterday", "in 4 days", "3 days ago"]);
  });
  it("counts and codes", () => {
    expect([plural(1, "bag"), plural(2, "bag"), requestCode(7), change(15, 10), change(1, 0)]).toEqual(["1 bag", "2 bags", "R-0007", 50, null]);
  });
});

describe("barcode", () => {
  it("draws 5 bars for each letter and for the two stars around the text", () => {
    const code = bars("LL2612R");
    expect(code.bars).toHaveLength(9 * 5);
    const last = code.bars[code.bars.length - 1];
    expect(last.x + last.width).toBeCloseTo(code.total);
  });
  it("refuses letters that scanners cannot read", () => expect(() => bars("A_B")).toThrow());
});
