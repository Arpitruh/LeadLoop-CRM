import { describe, expect, it } from "vitest";
import {
  columnWidth,
  leadColumns,
  normalizeColumns,
  orderedColumns,
} from "@/lib/lead-column-layout";
import { moveWidget, normalizeDashboard } from "@/lib/dashboard-layout";
import { literalSearch } from "@/lib/workspace-search-service";

describe("Personal workspace layout preferences", () => {
  it("keeps required columns, removes invalid keys, limits pins and clamps widths", () => {
    const layout = normalizeColumns({
      hidden: ["contact", "source", "record", "unknown"],
      pinned: ["contact", "source", "stage", "value"],
      widths: { contact: 900, stage: 1, value: 900, created: "bad" },
    });
    expect(layout.hidden).toEqual(["source"]);
    expect(layout.pinned).toEqual(["contact", "stage"]);
    expect(layout.widths).toEqual({ contact: 300, stage: 145, value: 480 });
    expect(
      orderedColumns(layout)
        .map((c) => c.id)
        .slice(0, 2),
    ).toEqual(["contact", "stage"]);
    expect(columnWidth(leadColumns[7], layout)).toBe(100);
  });
  it("restores missing widgets and rejects unknown, duplicate or entirely hidden layouts", () => {
    const defaults = normalizeDashboard(undefined);
    expect(
      normalizeDashboard({ order: ["recent", "recent", "bad"], hidden: defaults.order }),
    ).toEqual({ order: ["recent", ...defaults.order.filter((id) => id !== "recent")], hidden: [] });
    expect(moveWidget(defaults, "recent", "metrics").order[0]).toBe("recent");
    expect(moveWidget(defaults, "metrics", "metrics")).toBe(defaults);
  });
  it("escapes LIKE wildcards for literal record searches", () => {
    expect(literalSearch("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });
});
