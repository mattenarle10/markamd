import { invoke } from "@tauri-apps/api/core";

export const MAX_CLIPBOARD_IMAGE_BYTES = 20 * 1024 * 1024;
const SUPPORTED_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);

export function clipboardImage(data: Pick<DataTransfer, "files" | "getData"> | null): File | undefined {
  if (!data || data.getData("text/plain") || data.getData("text/uri-list")) return;
  return Array.from(data.files).find((file) => SUPPORTED_TYPES.has(file.type));
}

export async function saveClipboardImage(notePath: string, bytes: ArrayBuffer): Promise<string> {
  const metadata = new TextEncoder().encode(`${JSON.stringify(notePath)}\n`);
  const payload = new Uint8Array(metadata.length + bytes.byteLength);
  payload.set(metadata);
  payload.set(new Uint8Array(bytes), metadata.length);
  return invoke<string>("save_clipboard_image", payload);
}
