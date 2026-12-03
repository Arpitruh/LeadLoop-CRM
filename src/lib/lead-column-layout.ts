export const leadColumns = [
  { id: "contact", label: "Contact", width: 220, min: 190, required: true },
  { id: "opportunity", label: "Opportunity", width: 245, min: 220, required: false },
  { id: "source", label: "Source", width: 120, min: 105, required: false },
  { id: "stage", label: "Stage", width: 160, min: 145, required: false },
  { id: "value", label: "Value", width: 180, min: 165, required: false },
  { id: "tags", label: "Tags", width: 175, min: 135, required: false },
  { id: "created", label: "Created", width: 140, min: 115, required: false },
  { id: "record", label: "Record", width: 100, min: 90, required: true },
] as const;
export type ColumnId = (typeof leadColumns)[number]["id"];
export type LeadColumn = (typeof leadColumns)[number];
export type ColumnLayout = {
  hidden: ColumnId[];
  pinned: ColumnId[];
  widths: Partial<Record<ColumnId, number>>;
};

export function normalizeColumns(value: unknown): ColumnLayout {
  const raw = value && typeof value === "object" ? (value as Partial<ColumnLayout>) : {};
  const hidden: ColumnId[] = leadColumns
    .filter((c) => !c.required && Array.isArray(raw.hidden) && raw.hidden.includes(c.id))
    .map((c) => c.id);
  const pinned: ColumnId[] = leadColumns
    .filter(
      (c) =>
        c.id !== "record" &&
        !hidden.includes(c.id) &&
        Array.isArray(raw.pinned) &&
        raw.pinned.includes(c.id),
    )
    .map((c) => c.id)
    .slice(0, 2);
  const widths: ColumnLayout["widths"] = {};
  for (const column of leadColumns) {
    const n = raw.widths?.[column.id];
    if (typeof n === "number" && Number.isFinite(n))
      widths[column.id] = Math.round(
        Math.max(column.min, Math.min(pinned.includes(column.id) ? 300 : 480, n)),
      );
  }
  return { hidden, pinned, widths };
}
export function orderedColumns(layout: ColumnLayout) {
  return [
    ...leadColumns.filter((c) => layout.pinned.includes(c.id)),
    ...leadColumns.filter((c) => !layout.hidden.includes(c.id) && !layout.pinned.includes(c.id)),
  ];
}
export function columnWidth(column: LeadColumn, layout: ColumnLayout) {
  return layout.widths[column.id] ?? column.width;
}
