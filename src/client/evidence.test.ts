import { beforeEach, describe, expect, it, vi } from "vitest";

const { recognize, terminate, createWorker } = vi.hoisted(() => {
  const recognize = vi.fn();
  const terminate = vi.fn();
  return { recognize, terminate, createWorker: vi.fn(async () => ({ recognize, terminate })) };
});

vi.mock("tesseract.js", () => ({ createWorker }));

import { recognizeScannedPage } from "./evidence";

describe("scanned PDF OCR", () => {
  beforeEach(() => {
    recognize.mockReset();
    terminate.mockReset();
    createWorker.mockClear();
  });

  it("requests Tesseract block output, returns normalized word boxes, and terminates its worker", async () => {
    recognize.mockResolvedValue({
      data: {
        blocks: [{ paragraphs: [{ lines: [{ words: [{ text: "$2,500.00", bbox: { x0: 20, y0: 30, x1: 70, y1: 50 } }] }] }] }],
      },
    });
    const canvas = document.createElement("canvas");
    canvas.width = 100;
    canvas.height = 200;

    const tokens = await recognizeScannedPage(canvas, 2, "scan");

    expect(recognize).toHaveBeenCalledWith(canvas, {}, { text: true, blocks: true });
    expect(tokens).toEqual([{
      id: "scan:p2:ocr0001",
      page: 2,
      text: "$2,500.00",
      bbox: { x: 0.2, y: 0.15, width: 0.5, height: 0.1 },
    }]);
    expect(terminate).toHaveBeenCalledOnce();
  });
});
