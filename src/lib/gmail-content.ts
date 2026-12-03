import { z } from "zod";
type Part = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: Part[];
};
const header = z.object({ name: z.string().max(200), value: z.string().max(16000) });
export const partSchema: z.ZodType<Part> = z.lazy(() =>
  z.object({
    mimeType: z.string().max(200).optional(),
    filename: z.string().max(1000).optional(),
    headers: z.array(header).max(100).optional(),
    body: z
      .object({
        size: z.number().int().nonnegative().optional(),
        data: z.string().max(1400000).optional(),
        attachmentId: z.string().max(1000).optional(),
      })
      .optional(),
    parts: z.array(partSchema).max(200).optional(),
  }),
);
export type AttachmentSummary = { name: string; mimeType: string; size: number };
const plain = (s: string, max: number) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max);
export function gmailContent(payload: Part | undefined, snippet: string | undefined) {
  const attachments: AttachmentSummary[] = [];
  const texts: string[] = [];
  let visited = 0;
  function visit(part: Part, depth: number) {
    if (depth > 12 || ++visited > 200) return;
    const mime = (part.mimeType ?? "").toLowerCase();
    const disposition =
      part.headers?.find((h) => h.name.toLowerCase() === "content-disposition")?.value ?? "";
    if (part.filename || /^attachment\b/i.test(disposition)) {
      if (attachments.length < 20)
        attachments.push({
          name: plain(part.filename || "(Unnamed attachment)", 200),
          mimeType: plain(mime || "application/octet-stream", 100),
          size: part.body?.size ?? 0,
        });
      return; // never import attached files, forwarded emails or their body content
    }
    if (mime.startsWith("message/")) return;
    if (
      mime === "text/plain" &&
      part.body?.data &&
      part.body.data.length <= 1400000 &&
      /^[A-Za-z0-9_-]+={0,2}$/.test(part.body.data)
    ) {
      const encoding =
        part.headers
          ?.find((h) => h.name.toLowerCase() === "content-type")
          ?.value.match(/charset\s*=\s*"?([^";\s]+)/i)?.[1] ?? "utf-8";
      try {
        const decoded = new TextDecoder(encoding, { fatal: true }).decode(
          Buffer.from(part.body.data, "base64url"),
        );
        if (decoded.trim()) texts.push(plain(decoded, 4000));
      } catch {
        /* Fall back to the safe snippet. */
      }
    }
    for (const child of part.parts ?? []) visit(child, depth + 1);
  }
  if (payload) visit(payload, 0);
  const body = plain(texts.join("\n\n").trim() || snippet || "(No text preview)", 4000);
  return {
    body,
    metadata: {
      kind: "gmail" as const,
      bodySource: texts.length ? "plain_text" : "snippet",
      attachments,
    },
  };
}
