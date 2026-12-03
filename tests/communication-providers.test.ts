import { createHmac } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {}, tenantPool: {} }));
import {
  validMetaSignature,
  providerDate,
  nextWhatsAppStatus,
  notificationStatus,
  senderEmail,
  senderPhone,
} from "@/lib/communication-providers";
describe("communication provider contracts", () => {
  it("validates the signed raw bytes and rejects tampering", () => {
    const raw = '{"ok":true}',
      secret = "local-secret",
      sig = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
    expect(validMetaSignature(raw, sig, secret)).toBe(true);
    expect(validMetaSignature(raw + " ", sig, secret)).toBe(false);
    expect(validMetaSignature(raw, "no", secret)).toBe(false);
  });
  it("does not downgrade successful receipts", () => {
    expect(nextWhatsAppStatus("ACCEPTED", "DELIVERED")).toBe("DELIVERED");
    expect(nextWhatsAppStatus("DELIVERED", "SENT")).toBe("DELIVERED");
    expect(nextWhatsAppStatus("READ", "FAILED")).toBe("READ");
    expect(nextWhatsAppStatus("UNKNOWN", "SENT")).toBe("SENT");
    expect(nextWhatsAppStatus("SENT", "FAILED")).toBe("FAILED");
  });
  it("distinguishes queue acceptance, transport sent and failures", () => {
    expect(notificationStatus("queued")).toBe("ACCEPTED");
    expect(notificationStatus("sent")).toBe("SENT");
    expect(notificationStatus("dead_letter")).toBe("FAILED");
    expect(notificationStatus("unknown")).toBe("UNKNOWN");
  });
  it("normalizes only safe addresses and rejects impossible timestamps", () => {
    expect(senderEmail("Customer <Test@Example.com>")).toBe("test@example.com");
    expect(senderEmail("bad,address")).toBeNull();
    expect(senderPhone("919876543210")).toBe("+919876543210");
    expect(senderPhone("bad")).toBeNull();
    expect(providerDate("invalid", "seconds")).toBeNull();
    expect(providerDate(Date.now() + 3600000, "milliseconds")).toBeNull();
  });
});
