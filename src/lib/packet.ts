import { sanitizeAuditLog } from "./audit";
import type {
  AuditEvent,
  ChecklistItem,
  ConfirmedField,
  ReadinessPacket,
  RuleCitation,
  ThresholdScenario,
} from "./types";

export const PACKET_NOTICE =
  "Synthetic research prototype. This packet organizes user-confirmed document values and public references for human review; it does not make a housing decision.";

export function buildReadinessPacket(input: {
  scenario: ThresholdScenario;
  confirmedProfile: readonly ConfirmedField[];
  checklist: readonly ChecklistItem[];
  citations: readonly RuleCitation[];
  auditLog: readonly AuditEvent[];
  generatedAt?: string;
  includesSourceDocuments?: boolean;
  includesEvidenceCrops?: boolean;
}): ReadinessPacket {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(generatedAt))) {
    throw new TypeError("Packet generation time must be a valid ISO-8601 string.");
  }
  return {
    packetVersion: "1.0",
    generatedAt,
    scenario: { ...input.scenario },
    confirmedProfile: input.confirmedProfile.map((field) => ({ ...field })),
    checklist: input.checklist.map((item) => ({
      ...item,
      citationIds: [...item.citationIds],
    })),
    citations: [
      ...new Map(input.citations.map((citation) => [citation.id, citation])).values(),
    ].map((citation) => ({ ...citation, tags: [...citation.tags] })),
    auditLog: sanitizeAuditLog(input.auditLog),
    includesSourceDocuments: input.includesSourceDocuments ?? false,
    includesEvidenceCrops: input.includesEvidenceCrops ?? false,
    notice: PACKET_NOTICE,
  };
}

