import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {}, tenantPool: {} }));
import { gmailContent, partSchema } from "@/lib/gmail-content";
import {
  approvedTemplates,
  hasTemplateConsent,
  renderTemplate,
  templateInput,
  templatePayload,
} from "@/lib/whatsapp-templates";

const encode = (s: string) => Buffer.from(s).toString("base64url");
describe("Gmail MIME content", () => {
  it("prefers inline plain text, skips HTML and attachments, saves only bounded attachment names", () => {
    const result = gmailContent(
      partSchema.parse({
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "multipart/alternative",
            parts: [
              { mimeType: "text/html", body: { data: encode("<script>bad()</script>") } },
              {
                mimeType: "text/plain",
                body: { data: encode("Hello customer\nProposal details") },
              },
            ],
          },
          {
            mimeType: "application/pdf",
            filename: "Proposal.pdf",
            body: { size: 4096, attachmentId: "secret-id", data: encode("private bytes") },
          },
          {
            mimeType: "text/plain",
            filename: "private.txt",
            body: { size: 10, data: encode("do not import") },
          },
          {
            mimeType: "message/rfc822",
            parts: [{ mimeType: "text/plain", body: { data: encode("forwarded body") } }],
          },
        ],
      }),
      "fallback",
    );
    expect(result.body).toBe("Hello customer\nProposal details");
    expect(result.metadata).toEqual({
      kind: "gmail",
      bodySource: "plain_text",
      attachments: [
        { name: "Proposal.pdf", mimeType: "application/pdf", size: 4096 },
        { name: "private.txt", mimeType: "text/plain", size: 10 },
      ],
    });
    expect(JSON.stringify(result)).not.toContain("secret-id");
    expect(JSON.stringify(result)).not.toContain("private bytes");
  });
  it("falls back for HTML-only or invalid text and bounds the persisted content", () => {
    expect(
      gmailContent({ mimeType: "text/html", body: { data: encode("<b>HTML</b>") } }, "Safe snippet")
        .body,
    ).toBe("Safe snippet");
    expect(
      gmailContent({ mimeType: "text/plain", body: { data: "!invalid" } }, "fallback").metadata
        .bodySource,
    ).toBe("snippet");
    expect(
      gmailContent({ mimeType: "text/plain", body: { data: encode("x".repeat(5000)) } }, undefined)
        .body,
    ).toHaveLength(4000);
  });
});
describe("WhatsApp approved utility templates", () => {
  const row = {
    name: "follow_up",
    language: "en_US",
    status: "APPROVED",
    category: "UTILITY",
    parameter_format: "POSITIONAL",
    components: [{ type: "BODY", text: "Hello {{1}}, your appointment is {{2}}." }],
  };
  it("filters pending, marketing, named, non-body and invalid parameters", () => {
    const rows = approvedTemplates({
      data: [
        row,
        { ...row, name: "pending", status: "PENDING" },
        { ...row, name: "promo", category: "MARKETING" },
        { ...row, name: "named", parameter_format: "NAMED" },
        { ...row, name: "media", components: [...row.components, { type: "HEADER" }] },
        { ...row, name: "bad", components: [{ type: "BODY", text: "Hi {{2}}" }] },
      ],
    });
    expect(rows).toEqual([
      {
        name: "follow_up",
        language: "en_US",
        body: row.components[0].text,
        parameterCount: 2,
        version: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    ]);
    expect(renderTemplate(rows[0], ["Ada", "Monday"])).toBe(
      "Hello Ada, your appointment is Monday.",
    );
    expect(() => renderTemplate(rows[0], ["Ada"])).toThrow();
    expect(templatePayload(rows[0], ["Ada", "Monday"])).toEqual({
      name: "follow_up",
      language: { code: "en_US" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: "Ada" },
            { type: "text", text: "Monday" },
          ],
        },
      ],
    });
    expect(
      templateInput.safeParse({
        name: "follow_up",
        language: "en_US",
        version: "a".repeat(64),
        parameters: ["multi\nline"],
      }).success,
    ).toBe(false);
  });
  it("requires general consent plus explicit phone-bound WhatsApp opt-in and no opt-out", () => {
    const contact = {
      phoneE164: "+919876543210",
      consentAt: new Date(),
      doNotContact: false,
      whatsappOptInAt: new Date(),
      whatsappOptInPhone: "+919876543210",
    };
    expect(hasTemplateConsent(contact)).toBe(true);
    expect(hasTemplateConsent({ ...contact, phoneE164: "+919876543211" })).toBe(false);
    expect(hasTemplateConsent({ ...contact, doNotContact: true })).toBe(false);
    expect(hasTemplateConsent({ ...contact, whatsappOptInAt: null })).toBe(false);
  });
});
