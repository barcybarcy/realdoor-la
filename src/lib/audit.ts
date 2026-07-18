import type { AuditAction, AuditEvent } from "./types";

export const RULE_VERSION = "reardoor-rules-2026.07.18";

export function createAuditEvent(input: {
  action: AuditAction;
  fieldId?: string;
  timestamp?: string;
  ruleVersion?: string;
}): AuditEvent {
  const timestamp = input.timestamp ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new TypeError("Audit timestamps must be ISO-8601 date-time strings.");
  }
  return {
    timestamp,
    action: input.action,
    ...(input.fieldId ? { fieldId: input.fieldId } : {}),
    ruleVersion: input.ruleVersion ?? RULE_VERSION,
  };
}

export function sanitizeAuditLog(events: readonly AuditEvent[]): AuditEvent[] {
  return events.map((event) =>
    createAuditEvent({
      timestamp: event.timestamp,
      action: event.action,
      fieldId: event.fieldId,
      ruleVersion: event.ruleVersion,
    }),
  );
}

