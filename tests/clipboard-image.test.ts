import { expect, test } from "bun:test";
import { clipboardImage } from "../src/lib/clipboard-image";

const screenshot = new File(["sample"], "Screenshot.png", { type: "image/png" });
const svg = new File(["<svg/>"], "image.svg", { type: "image/svg+xml" });

function clipboard(files: File[], text: Record<string, string> = {}) {
  return {
    files: Object.assign(files, { item: (i: number) => files[i] ?? null }),
    getData: (type: string) => text[type] ?? "",
  };
}

test("selects the screenshot even when its clipboard also has HTML", () => {
  expect(clipboardImage(clipboard([svg, screenshot], { "text/html": "<img>" }))).toBe(screenshot);
});

test("allows regular paste to handle plain text or a URL alongside an image", () => {
  expect(clipboardImage(clipboard([screenshot], { "text/plain": "text" }))).toBeUndefined();
  expect(clipboardImage(clipboard([screenshot], { "text/uri-list": "https://example.org/image.png" }))).toBeUndefined();
});

test("ignores missing clipboard data and unsupported file formats", () => {
  expect(clipboardImage(null)).toBeUndefined();
  expect(clipboardImage(clipboard([svg]))).toBeUndefined();
});
