import { describe, expect, it } from "vitest";

import { createAuditEvent } from "./audit";
import { getThresholdScenario } from "./income";
import { buildReadinessPacket } from "./packet";

describe("value-free audit and packet defaults", () => {
  it("retains only action metadata in the audit event", () => {
    const event = createAuditEvent({
      action: "field corrected",
      fieldId: "pay-01:current_gross",
      timestamp: "2026-07-18T12:00:00.000Z",
    });
    expect(Object.keys(event).sort()).toEqual([
      "action",
      "fieldId",
      "ruleVersion",
      "timestamp",
    ]);
    expect(JSON.stringify(event)).not.toMatch(/before|after|document content/i);
  });

  it("excludes source documents and evidence crops by default", () => {
    const packet = buildReadinessPacket({
      scenario: getThresholdScenario(4),
      confirmedProfile: [],
      checklist: [],
      citations: [],
      auditLog: [],
      generatedAt: "2026-07-18T12:00:00.000Z",
    });
    expect(packet.includesSourceDocuments).toBe(false);
    expect(packet.includesEvidenceCrops).toBe(false);
    expect(packet.notice).toMatch(/human review/i);
  });
});

