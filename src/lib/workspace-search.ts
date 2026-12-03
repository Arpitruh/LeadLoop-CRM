export type SearchKind = "lead" | "contact" | "company" | "note";
export type SearchResult = {
  kind: SearchKind;
  id: string;
  label: string;
  detail: string;
  href: string;
};

export const searchKinds: Record<SearchKind, string> = {
  lead: "Leads",
  contact: "Contacts",
  company: "Companies",
  note: "Notes",
};
