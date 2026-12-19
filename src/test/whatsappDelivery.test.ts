import { describe, expect, it } from "vitest";
import { failureReason, furthest, healthLines } from "@/lib/whatsappDelivery";

describe("failureReason", () => {
  it("explains a code Meta reports later", () => {
    expect(failureReason(131049, "ecosystem")).toMatch(/chose not to deliver.*\(131049\)/);
  });
  it("finds the code in a refusal at the moment of sending", () => {
    expect(failureReason(null, 'WhatsApp [400]: {"error":{"message":"(#131042) x","code":131042}}')).toMatch(/payment.*\(131042\)/);
  });
  it("uses Meta's own words for a code it doesn't know", () => {
    expect(failureReason(null, 'WhatsApp [400]: {"error":{"message":"Say \\"hi\\"","code":100}}')).toBe('Say "hi" (100)');
    expect(failureReason(131053, "Media upload error")).toMatch(/couldn't fetch the picture.*\(131053\)/);
    expect(failureReason(999, "Odd")).toBe("Odd (999)");
    expect(failureReason(null, "Not a WhatsApp number")).toBe("Not a WhatsApp number");
    expect(failureReason(null, null)).toBe("Meta gave no reason");
  });
});

describe("furthest", () => {
  it("doesn't depend on the order reports came in", () => {
    expect(furthest(["delivered", "sent"])).toBe("delivered");
    expect(furthest(["read", "sent"])).toBe("read");
    expect(furthest(["failed", "sent"])).toBe("failed");
    expect(furthest([])).toBe("accepted");
  });
});

describe("healthLines", () => {
  const texts = (h: Parameters<typeof healthLines>[0]) => healthLines(h).map((l) => `${l.level}: ${l.text}`);

  it("says when all is well", () => {
    expect(texts({
      health_status: { can_send_message: "AVAILABLE", entities: [{ entity_type: "WABA", can_send_message: "AVAILABLE" }] },
      name_status: "APPROVED", quality_rating: "GREEN", whatsapp_business_manager_messaging_limit: "TIER_250",
    })).toEqual([
      "good: Meta reports nothing blocking sending", "good: Display name approved", "good: Quality: high",
      "unknown: Limit: 250 different people in any 24 hours",
    ]);
  });

  it("names what's blocking, with Meta's fix", () => {
    const t = texts({ health_status: { can_send_message: "BLOCKED", entities: [
      { entity_type: "WABA", can_send_message: "BLOCKED", errors: [{ error_code: 1, error_description: "Broken.", possible_solution: "Fix it." }] },
      { entity_type: "PHONE_NUMBER", can_send_message: "LIMITED", additional_info: ["Name not approved yet."] },
    ] } });
    expect(t).toContain("bad: Meta is blocking sending");
    expect(t).toContain("bad: WhatsApp account: Broken. Fix it. (1)");
    expect(t).toContain("warn: Phone number: Name not approved yet.");
  });

  it("leaves out calling problems, which don't stop messages", () => {
    expect(texts({ health_status: { can_send_message: "AVAILABLE", entities: [
      { entity_type: "APP", can_send_message: "AVAILABLE", errors: [{ error_code: 138025, error_description: "SIP" }] },
    ] } }).join()).not.toMatch(/SIP/);
  });

  it("shows why sending is limited, the account's ID, and nothing about calls", () => {
    const t = texts({ health_status: { can_send_message: "LIMITED", entities: [
      { entity_type: "WABA", id: "123", can_send_message: "AVAILABLE" },
      { entity_type: "BUSINESS", can_send_message: "LIMITED", errors: [{ error_code: 141010, error_description: "Not verified." }] },
      { entity_type: "PHONE_NUMBER", can_send_message: "LIMITED", errors: [{ error_code: 138024, error_description: "SIP" }] },
    ] } });
    expect(t).toContain("warn: Business: Not verified. (141010)");
    expect(t).toContain("unknown: WhatsApp account ID: 123");
    expect(t.join()).not.toMatch(/SIP/);
  });

  it("never reads silence as good news", () => {
    expect(healthLines({}).every((l) => l.level === "unknown")).toBe(true);
  });

  it("reads larger limits", () => {
    expect(texts({ whatsapp_business_manager_messaging_limit: "TIER_10K" }).join()).toMatch(/10,000/);
  });
});
