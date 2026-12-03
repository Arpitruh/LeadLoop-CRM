// pg currently treats these legacy SSL modes as verify-full. Spell out the
// same strict configuration explicitly before pg changes its default semantics.
export function postgresUrl(value) {
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error("PostgreSQL URL required");
  if (
    url.searchParams.get("uselibpqcompat") !== "true" &&
    ["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode"))
  ) {
    url.searchParams.set("sslmode", "verify-full");
    return url.href;
  }
  return value;
}
