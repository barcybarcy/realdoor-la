"use client";

import type { EvidenceToken } from "@/lib/types";

export interface PreparedPage {
  page: number;
  imageDataUrl: string;
  tokens: EvidenceToken[];
  method: "pdf-text" | "ocr";
  width: number;
  height: number;
}

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;
const MAX_PAGE_IMAGE_BYTES = 2 * 1024 * 1024;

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

function dataUrlBytes(dataUrl: string) {
  const encoded = dataUrl.split(",", 2)[1] ?? "";
  return Math.floor((encoded.length * 3) / 4);
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("Page image encoding failed.")),
      type,
      quality,
    );
  });
}

function blobDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Page image could not be read."));
    reader.readAsDataURL(blob);
  });
}

async function canvasDataUrl(canvas: HTMLCanvasElement) {
  const png = canvas.toDataURL("image/png");
  if (dataUrlBytes(png) <= MAX_PAGE_IMAGE_BYTES) return png;

  let working = canvas;
  for (const scale of [1, 0.85, 0.7, 0.55]) {
    if (scale !== 1) {
      const resized = window.document.createElement("canvas");
      resized.width = Math.max(1, Math.floor(canvas.width * scale));
      resized.height = Math.max(1, Math.floor(canvas.height * scale));
      const context = resized.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas compression is unavailable.");
      context.fillStyle = "white";
      context.fillRect(0, 0, resized.width, resized.height);
      context.drawImage(canvas, 0, 0, resized.width, resized.height);
      working = resized;
    }
    for (const quality of [0.9, 0.78, 0.65, 0.5]) {
      const blob = await canvasBlob(working, "image/jpeg", quality);
      if (blob.size <= MAX_PAGE_IMAGE_BYTES) return blobDataUrl(blob);
    }
  }
  throw new Error("A rendered page could not be compressed below the 2 MB limit.");
}

export async function recognizeScannedPage(
  canvas: HTMLCanvasElement,
  pageNumber: number,
  tokenPrefix: string,
  worker?: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>,
): Promise<EvidenceToken[]> {
  const ownsWorker = !worker;
  const activeWorker = worker ?? await (await import("tesseract.js")).createWorker("eng", 1, { logger: () => undefined });
  try {
    const result = await activeWorker.recognize(canvas, {}, { text: true, blocks: true });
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
    if (ownsWorker) await activeWorker.terminate();
  }
}

async function preparePdfBytes(
  bytes: Uint8Array,
  tokenPrefix: string,
  onProgress?: (message: string) => void,
): Promise<PreparedPage[]> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) {
    throw new Error("PDF files must be no larger than 10 MB.");
  }
  if (new TextDecoder("ascii").decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("The selected file is not a valid PDF.");
  }
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const loadingTask = pdfjs.getDocument({ data: bytes, stopAtErrors: true });
  let document: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;
  try {
    document = await loadingTask.promise;
  } catch (error) {
    await loadingTask.destroy().catch(() => undefined);
    const name = error instanceof Error ? error.name : "";
    if (name === "PasswordException") throw new Error("Password-protected PDFs are not supported.");
    throw new Error("The PDF is damaged, encrypted, or could not be opened.");
  }
  if (await document.getPermissions() !== null) {
    await document.cleanup();
    await loadingTask.destroy();
    throw new Error("Encrypted PDFs are not supported.");
  }
  if (document.numPages > MAX_PDF_PAGES) {
    await document.cleanup();
    await loadingTask.destroy();
    throw new Error("PDF files may contain at most 10 pages.");
  }
  const pages: PreparedPage[] = [];
  let ocrWorker: Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>> | undefined;
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      onProgress?.(`Analyzing page ${pageNumber} of ${document.numPages}`);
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
      if (!textTokens.length) {
        onProgress?.(`Running OCR on page ${pageNumber} of ${document.numPages}`);
        ocrWorker ??= await (await import("tesseract.js")).createWorker("eng", 1, { logger: () => undefined });
      }
      const tokens = textTokens.length
        ? textTokens
        : await recognizeScannedPage(canvas, pageNumber, tokenPrefix, ocrWorker);
      pages.push({
        page: pageNumber,
        imageDataUrl: await canvasDataUrl(canvas),
        tokens,
        method: textTokens.length ? "pdf-text" : "ocr",
        width: canvas.width,
        height: canvas.height,
      });
      page.cleanup();
    }
  } finally {
    if (ocrWorker) await ocrWorker.terminate();
    await document.cleanup();
    await loadingTask.destroy();
  }
  return pages;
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
  return preparePdfBytes(new Uint8Array(await response.arrayBuffer()), tokenPrefix);
}

export async function prepareUploadedPdf(
  file: File,
  tokenPrefix: string,
  onProgress?: (message: string) => void,
): Promise<PreparedPage[]> {
  if (file.type !== "application/pdf") throw new Error("Only PDF files are accepted.");
  if (file.size > MAX_PDF_BYTES) throw new Error("PDF files must be no larger than 10 MB.");
  return preparePdfBytes(new Uint8Array(await file.arrayBuffer()), tokenPrefix, onProgress);
}
