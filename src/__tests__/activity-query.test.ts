import { describe, expect, it } from "vitest";
import { activityWhere, formatActivityTime } from "@/lib/activity-query";

describe("activity query", () => {
  it("filters stock by the action prefix", () => {
    expect(activityWhere({ area: "stock" })).toEqual({ action: { startsWith: "stock." } });
  });

  it("uses a Colombo calendar day", () => {
    expect(activityWhere({ day: "2026-12-03" }).createdAt).toEqual({
      gte: new Date("2026-12-02T18:30:00.000Z"),
      lt: new Date("2026-12-03T18:30:00.000Z"),
    });
  });

  it("formats midnight UTC as 05:30 in Colombo", () => {
    expect(formatActivityTime(new Date("2026-12-03T00:00:00.000Z"))).toBe("03 Dec, 05:30");
  });
});
