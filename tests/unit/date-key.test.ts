import { describe, it, expect } from "vitest";
import { toDateKey, toMonthKey } from "@/lib/utils";

describe("date-key helpers (AVL-004)", () => {
  it("toDateKey menghasilkan YYYY-MM-DD dengan padding", () => {
    expect(toDateKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(toDateKey(new Date(2026, 11, 25))).toBe("2026-12-25");
    expect(toDateKey(new Date(2026, 6, 1))).toBe("2026-07-01");
  });

  it("toMonthKey menghasilkan YYYY-MM dengan padding", () => {
    expect(toMonthKey(new Date(2026, 0, 15))).toBe("2026-01");
    expect(toMonthKey(new Date(2026, 11, 1))).toBe("2026-12");
    expect(toMonthKey(new Date(2026, 6, 31))).toBe("2026-07");
  });
});
