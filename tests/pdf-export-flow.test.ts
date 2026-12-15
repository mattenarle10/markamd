import { afterEach, expect, mock, test } from "bun:test";
import { runInNewContext } from "node:vm";
import { exportPreviewToPdf } from "../src/lib/pdf-export";

// Vite supplies the embedded font assets; the browser checks exercise those.
mock.module("../src/lib/pdf-fonts", () => ({ getPrintFontFaces: () => "/* embedded fonts */" }));

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");

afterEach(() => {
  for (const [name, descriptor] of [["window", originalWindow], ["document", originalDocument], ["crypto", originalCrypto]] as const) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function setupExport(failure?: "write" | "open", images: { src: string }[] = []) {
  const writes = new Map<string, string>();
  const opened: string[] = [];
  const invoke = mock(async (command: string, args: unknown, options?: { headers: { path: string } }) => {
    if (command === "plugin:path|resolve_directory") return "/private/tmp/";
    if (command === "plugin:fs|read_file") {
      if ((args as { path: string }).path.endsWith("missing.png")) throw new Error("missing");
      return new Uint8Array([1, 2, 3]);
    }
    if (command === "plugin:fs|write_text_file") {
      if (failure === "write") throw new Error("disk full");
      writes.set(decodeURIComponent(options!.headers.path), new TextDecoder().decode(args as Uint8Array));
      return;
    }
    if (command === "plugin:opener|open_path") {
      if (failure === "open") throw new Error("no browser available");
      opened.push((args as { path: string }).path);
      return;
    }
    throw new Error(`unexpected native command: ${command}`);
  });

  Object.defineProperty(globalThis, "window", { configurable: true, value: { __TAURI_INTERNALS__: { invoke } } });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => ({
        className: "", dataset: {}, innerHTML: "", children: [],
        ownerDocument: { defaultView: null },
        setAttribute: () => {},
        querySelectorAll: (selector: string) => selector === "img[src]" ? images : [],
        get outerHTML() { return `<article>${this.innerHTML}</article>`; },
      }),
    },
  });
  return { writes, opened, invoke };
}

function image(src: string) {
  return { src, getAttribute: () => src, alt: "fallback", replaceWith(text: string) { this.src = text; } };
}

test("embeds pasted and nested local images relative to the note before printing", async () => {
  const images = [image("./marka-paste-123.png"), image("figures/a%20b.JPG?v=1"), image("missing.png")];
  const { invoke } = setupExport(undefined, images);
  await exportPreviewToPdf({ source: "![diagram](./marka-paste-123.png)", activePath: "C:\\notes\\report.md" });
  const reads = invoke.mock.calls.filter(([cmd]) => cmd === "plugin:fs|read_file");
  expect(reads.map(([, args]) => (args as { path: string }).path)).toEqual([
    "C:\\notes\\marka-paste-123.png", "C:\\notes\\figures\\a b.JPG", "C:\\notes\\missing.png",
  ]);
  expect(images.map((img) => img.src)).toEqual(["data:image/png;base64,AQID", "data:image/jpeg;base64,AQID", "fallback"]);
});

test("reads a repeated image once and preserves encoded filename characters", async () => {
  const images = [image("./plot%231.png"), image("plot%231.png")];
  const { invoke } = setupExport(undefined, images);
  await exportPreviewToPdf({ source: "# Plots", activePath: "/notes/report.md" });
  const reads = invoke.mock.calls.filter(([cmd]) => cmd === "plugin:fs|read_file");
  expect(reads).toHaveLength(1);
  expect(reads[0][1]).toMatchObject({ path: "/notes/plot#1.png" });
  expect(images.every((img) => img.src === "data:image/png;base64,AQID")).toBe(true);
});

test("does not read nonlocal, malformed or unsupported print sources as local files", async () => {
  const sources = [
    "https://example.com/a.png", "data:image/png;base64,AQID", "//host/a.png", "/tmp/a.png",
    "file:///tmp/a.png", "%5C%5Chost%5Ca.png", "%2E%2E/a.png", "bad%zz.png", "notes.md", "movie.mp4",
  ];
  const images = sources.map(image);
  const { invoke } = setupExport(undefined, images);
  await exportPreviewToPdf({ source: "# Test", activePath: "/notes/report.md" });
  images.push(image("./photo.png"));
  await exportPreviewToPdf({ source: "# Test", activePath: null });
  expect(invoke.mock.calls.some(([cmd]) => cmd === "plugin:fs|read_file")).toBe(false);
  expect(images.map((img) => img.src)).toEqual([...sources, "./photo.png"]);
});

test("keeps concurrent exports with identical filenames independent", async () => {
  const { writes, opened } = setupExport();
  // WebViews without secure-context UUID support still provide getRandomValues.
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues } });
  await Promise.all([
    exportPreviewToPdf({ source: "# First document", activePath: "/first/report.md", proseFontFamily: "mono" }),
    exportPreviewToPdf({ source: "# Second document", activePath: "/second/report.md", proseFontFamily: "system" }),
    exportPreviewToPdf({ source: "# Third document", activePath: "/first/report.md" }),
  ]);

  expect(writes.size).toBe(3);
  expect(new Set(opened).size).toBe(3);
  expect(opened.every((path) => writes.has(path))).toBe(true);
  const documents = [...writes.values()];
  expect(documents.filter((html) => html.includes("First document"))).toHaveLength(1);
  expect(documents.filter((html) => html.includes("Second document"))).toHaveLength(1);
  expect(documents.filter((html) => html.includes("Third document"))).toHaveLength(1);
  expect(documents.find((html) => html.includes("First document"))).toContain('font-family: "JetBrains Mono"');
  expect(documents.every((html) => html.includes("<title>report</title>"))).toBe(true);
});

test("waits for fonts before opening the browser print dialog", async () => {
  const { writes } = setupExport();
  await exportPreviewToPdf({ source: "# Print readiness", activePath: null });
  const script = [...writes.values()][0]!.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  let onLoad: (() => Promise<void>) | undefined;
  let finishFonts!: () => void;
  const ready = new Promise<void>((resolve) => { finishFonts = resolve; });
  const print = mock(() => {});
  runInNewContext(script, {
    window: { addEventListener: (_event: string, callback: () => Promise<void>) => { onLoad = callback; }, print },
    document: { fonts: { ready } },
    setTimeout: (callback: () => void) => callback(),
  });

  const loading = onLoad!();
  await Promise.resolve();
  expect(print).not.toHaveBeenCalled();
  finishFonts();
  await loading;
  expect(print).toHaveBeenCalledTimes(1);
});

test("rejects empty documents before native IO", async () => {
  const { invoke } = setupExport();
  await expect(exportPreviewToPdf({ source: " \n ", activePath: null })).rejects.toMatchObject({ code: "empty" });
  expect(invoke).not.toHaveBeenCalled();
});

test.each(["write", "open"] as const)("reports %s failures as export IO errors", async (failure) => {
  setupExport(failure);
  await expect(exportPreviewToPdf({ source: "# Document", activePath: null })).rejects.toMatchObject({ code: "io" });
});
