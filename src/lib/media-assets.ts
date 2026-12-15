export type MarkdownMediaKind = "image" | "video" | "audio";

export type MarkdownMediaAsset = {
  kind: MarkdownMediaKind;
  mime: string;
};

const IMAGE_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
};

const VIDEO_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  ogv: "video/ogg",
};

const AUDIO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
};

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const CHUNK = 8192;
  for (let i = 0; i < bytes.byteLength; i += CHUNK)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  return btoa(chunks.join(""));
}

export function relativePrintImage(src: string, notePath: string) {
  // The print page lives in a temp directory. Only embed image files
  // relative to the note, never URLs, absolute paths or parent traversals.
  if (/^[\\/]{2}/.test(notePath)) return null;
  const end = Math.max(notePath.lastIndexOf("/"), notePath.lastIndexOf("\\"));
  if (end < 0) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(src.split(/[?#]/, 1)[0]).replace(/\\/g, "/");
  } catch {
    return null;
  }
  if (/^\/|[:\0]/.test(relative) || relative.split("/").includes("..")) return null;
  const ext = relative.match(/\.([a-z]+)$/i)?.[1].toLowerCase();
  if (!ext || !Object.prototype.hasOwnProperty.call(IMAGE_MIME, ext)) return null;
  const path = notePath.slice(0, end + 1) + relative.replace(/^\.\//, "").replace(/\//g, notePath[end]);
  return { path, mime: IMAGE_MIME[ext] };
}

export function markdownMediaAssetForExtension(ext: string): MarkdownMediaAsset {
  const normalized = ext.toLowerCase();
  const video = VIDEO_MIME[normalized];
  if (video) return { kind: "video", mime: video };
  const audio = AUDIO_MIME[normalized];
  if (audio) return { kind: "audio", mime: audio };
  return { kind: "image", mime: IMAGE_MIME[normalized] ?? "image/png" };
}

export function extensionFromMarkdownAssetSrc(src: string): string {
  const path = src.split("#", 1)[0].split("?", 1)[0];
  const dot = path.lastIndexOf(".");
  return dot >= 0 ? path.slice(dot + 1) : "png";
}
