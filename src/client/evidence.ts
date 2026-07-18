"use client";

import type { EvidenceToken } from "@/lib/types";

export interface PreparedPage {
  page: number;
  imageDataUrl: string;
  tokens: EvidenceToken[];
  method: "pdf-text" | "ocr";
}

type PdfTextItem = {
  str: string;
  width: number;
  height: number;
  transform: number[];
};

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function looksLikeTextItem(value: unknown): value is PdfTextItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PdfTextItem>;
  return typeof item.str === "string" && Array.isArray(item.transform) && item.transform.length === 6;
}

function canvasDataUrl(canvas: HTMLCanvasElement) {
  return canvas.toDataURL("image/png");
}

async function recognizeScannedPage(
  canvas: HTMLCanvasElement,
  pageNumber: number,
  tokenPrefix: string,
): Promise<EvidenceToken[]> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { logger: () => undefined });
  try {
    const result = await worker.recognize(canvas);
    const data = result.data as unknown as {
      words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
      blocks?: Array<{
        paragraphs?: Array<{
          lines?: Array<{
            words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
          }>;
        }>;
      }>;
    };
    const nestedWords = (data.blocks ?? []).flatMap((block) =>
      (block.paragraphs ?? []).flatMap((paragraph) =>
        (paragraph.lines ?? []).flatMap((line) => line.words ?? []),
      ),
    );
    const words = data.words?.length ? data.words : nestedWords;
    return (words ?? [])
      .filter((word) => word.text.trim())
      .map((word, index) => ({
        id: `${tokenPrefix}:p${pageNumber}:ocr${String(index + 1).padStart(4, "0")}`,
        page: pageNumber,
        text: word.text.trim(),
        bbox: {
          x: clamp(word.bbox.x0 / canvas.width),
          y: clamp(word.bbox.y0 / canvas.height),
          width: clamp((word.bbox.x1 - word.bbox.x0) / canvas.width),
          height: clamp((word.bbox.y1 - word.bbox.y0) / canvas.height),
        },
      }));
  } finally {
    await worker.terminate();
  }
}

/**
 * Builds page images plus a normalized, page-addressable token catalog entirely
 * in the browser. Text PDFs use PDF.js coordinates. OCR is invoked only when a
 * page has no usable text items. The public UI calls this only for bundled
 * synthetic `/fixtures/` documents; it intentionally exposes no real-file input.
 */
export async function prepareSyntheticPdf(
  fixtureUrl: `/fixtures/${string}.pdf`,
  tokenPrefix: string,
): Promise<PreparedPage[]> {
  if (!/^\/fixtures\/[A-Za-z0-9._-]+\.pdf$/.test(fixtureUrl)) {
    throw new Error("Only bundled synthetic fixture PDFs are allowed.");
  }
  const response = await fetch(fixtureUrl, { cache: "force-cache" });
  if (!response.ok) throw new Error("Synthetic fixture PDF could not be loaded.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const document = await pdfjs.getDocument({
    data: bytes,
    stopAtErrors: true,
  }).promise;
  const pages: PreparedPage[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas rendering is unavailable.");
    await page.render({ canvas, canvasContext: context, viewport }).promise;

    const content = await page.getTextContent();
    const textItems = content.items
      .filter((item) => looksLikeTextItem(item))
      .filter((item) => (item as PdfTextItem).str.trim()) as unknown as PdfTextItem[];
    const textTokens = textItems.map((item, index) => {
      const transform = pdfjs.Util.transform(viewport.transform, item.transform);
      const height = Math.max(Math.hypot(transform[2], transform[3]), item.height * 2, 1);
      return {
        id: `${tokenPrefix}:p${pageNumber}:t${String(index + 1).padStart(4, "0")}`,
        page: pageNumber,
        text: item.str.trim(),
        bbox: {
          x: clamp(transform[4] / viewport.width),
          y: clamp((transform[5] - height) / viewport.height),
          width: clamp((item.width * 2) / viewport.width),
          height: clamp(height / viewport.height),
        },
      } satisfies EvidenceToken;
    });
    const tokens = textTokens.length
      ? textTokens
      : await recognizeScannedPage(canvas, pageNumber, tokenPrefix);
    pages.push({
      page: pageNumber,
      imageDataUrl: canvasDataUrl(canvas),
      tokens,
      method: textTokens.length ? "pdf-text" : "ocr",
    });
    page.cleanup();
  }
  document.cleanup();
  return pages;
}
