"use client";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { strToU8, zipSync } from "fflate";

export interface PacketField {
  label: string;
  value: string;
  source: string;
}

export interface PacketChecklistItem {
  label: string;
  status: string;
  note: string;
}

export interface PacketCitation {
  id: string;
  title: string;
  url: string;
  effectiveDate?: string;
}

export interface PacketInput {
  localTest?: boolean;
  applicantName: string;
  householdSize: number;
  annualAmount: number | null;
  thresholdAmount: number;
  fields: PacketField[];
  checklist: PacketChecklistItem[];
  citations: PacketCitation[];
  note: string;
  audit: Array<{
    timestamp: string;
    action: string;
    fieldId?: string;
    ruleVersion: string;
  }>;
}

function money(value: number | null) {
  if (value === null) return "Not calculated";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function wrap(text: string, width = 86): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildReadinessPacket(input: PacketInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792];
  const margin = 48;
  let page = pdf.addPage(pageSize);
  let y = 744;

  const addPage = () => {
    page = pdf.addPage(pageSize);
    y = 744;
    page.drawText(`RealDoor LA · ${input.localTest ? "Local synthetic test" : "Synthetic readiness packet"}`, {
      x: margin,
      y,
      size: 8,
      font: bold,
      color: rgb(0.08, 0.24, 0.21),
    });
    y -= 24;
  };

  const ensure = (height: number) => {
    if (y - height < 48) addPage();
  };

  const text = (value: string, options?: { size?: number; strong?: boolean; color?: [number, number, number] }) => {
    const size = options?.size ?? 9;
    const lines = wrap(value, size >= 16 ? 52 : 92);
    ensure(lines.length * (size + 4));
    for (const line of lines) {
      page.drawText(line, {
        x: margin,
        y,
        size,
        font: options?.strong ? bold : body,
        color: options?.color ? rgb(...options.color) : rgb(0.1, 0.16, 0.14),
      });
      y -= size + 4;
    }
  };

  page.drawText("REALDOOR LA", {
    x: margin,
    y,
    size: 9,
    font: bold,
    color: rgb(0.09, 0.31, 0.27),
  });
  y -= 38;
  text("Document readiness packet", { size: 27, strong: true });
  y -= 4;
  text("SYNTHETIC TEST — NOT AN APPLICATION OR HOUSING DECISION", {
    size: 8,
    strong: true,
    color: [0.65, 0.23, 0.2],
  });
  y -= 18;
  text(`Applicant: ${input.applicantName}`, { strong: true });
  text(`Household size: ${input.householdSize}`);
  text(`Confirmed annualized amount: ${money(input.annualAmount)}`);
  text(`Published 2026 scenario threshold: ${money(input.thresholdAmount)} (effective 2026-05-01)`);
  y -= 10;
  text("This packet organizes confirmed synthetic document facts for human review. It does not determine eligibility, approval, denial, priority, or likelihood.", {
    size: 9,
  });

  y -= 20;
  text("Confirmed profile", { size: 15, strong: true });
  for (const field of input.fields) {
    text(`${field.label}: ${field.value} · Source: ${field.source}`, { size: 8 });
  }

  y -= 18;
  text("Readiness checklist", { size: 15, strong: true });
  for (const item of input.checklist) {
    text(`${item.label} — ${item.status}. ${item.note}`, { size: 8 });
  }

  y -= 18;
  text("Reviewer note", { size: 15, strong: true });
  text(input.note || "No note added.", { size: 8 });

  addPage();
  text("Official references", { size: 15, strong: true });
  for (const citation of input.citations) {
    text(`${citation.id} · ${citation.title}${citation.effectiveDate ? ` · ${citation.effectiveDate}` : ""}`, {
      size: 8,
    });
    text(citation.url, { size: 7, color: [0.12, 0.31, 0.47] });
  }

  const pdfBytes = await pdf.save();
  const confirmedProfile = {
    scenarioId: "juniper-court-2026-40-60",
    synthetic: true,
    localTest: Boolean(input.localTest),
    applicantName: input.applicantName,
    householdSize: input.householdSize,
    confirmedAnnualizedAmount: input.annualAmount,
    publishedThreshold: {
      amount: input.thresholdAmount,
      effectiveDate: "2026-05-01",
      percentage: 60,
    },
    fields: input.fields,
  };

  return zipSync(
    {
      "readiness-packet.pdf": pdfBytes,
      "confirmed-profile.json": strToU8(JSON.stringify(confirmedProfile, null, 2)),
      "checklist.json": strToU8(JSON.stringify(input.checklist, null, 2)),
      "citations.json": strToU8(JSON.stringify(input.citations, null, 2)),
      "audit-log.json": strToU8(JSON.stringify(input.audit, null, 2)),
    },
    { level: 6 },
  );
}

export function downloadBytes(bytes: Uint8Array, filename: string, type = "application/zip") {
  const blob = new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
