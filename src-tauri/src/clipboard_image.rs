use std::borrow::Cow;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::ipc::{InvokeBody, Request};

const MAX_IMAGE_BYTES: usize = 20 * 1024 * 1024;
const MAX_PATH_BYTES: usize = 64 * 1024;
static NEXT_IMAGE: AtomicU64 = AtomicU64::new(0);

fn image_extension(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some("jpg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("webp")
    } else if bytes.starts_with(b"BM") {
        Some("bmp")
    } else {
        None
    }
}

fn save_image(note: &Path, bytes: &[u8]) -> Result<String, String> {
    if !note.is_absolute() || !super::is_supported_markdown_path(note) {
        return Err("open a saved markdown file before pasting an image".into());
    }
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("clipboard image exceeds 20 MiB".into());
    }
    let extension = image_extension(bytes).ok_or("unsupported clipboard image format")?;
    let directory = note
        .parent()
        .ok_or("markdown file has no parent directory")?;
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let sequence = NEXT_IMAGE.fetch_add(1, Ordering::Relaxed);
    let name = format!(
        "marka-paste-{timestamp}-{}-{sequence}.{extension}",
        std::process::id()
    );
    let path = directory.join(&name);
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|err| err.to_string())?;
    if let Err(err) = file.write_all(bytes) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(err.to_string());
    }
    Ok(name)
}

#[tauri::command]
pub async fn save_clipboard_image(
    request: Request<'_>,
    window: tauri::WebviewWindow,
) -> Result<String, String> {
    if window.label() != "main" {
        return Err("image paste is only available in the editor".into());
    }
    let payload = match request.body() {
        InvokeBody::Raw(bytes) => Cow::Borrowed(bytes.as_slice()),
        // Tauri can fall back to WebView messages that encode bytes as JSON.
        InvokeBody::Json(serde_json::Value::Array(bytes))
            if bytes.len() <= MAX_IMAGE_BYTES + MAX_PATH_BYTES =>
        {
            Cow::Owned(
                bytes
                    .iter()
                    .map(|value| {
                        value
                            .as_u64()
                            .and_then(|byte| u8::try_from(byte).ok())
                            .ok_or("invalid clipboard image byte")
                    })
                    .collect::<Result<Vec<_>, _>>()?,
            )
        }
        _ => return Err("expected a binary clipboard image".into()),
    };
    // JSON-encoded path on the first line preserves Unicode and embedded newlines.
    let split = payload
        .iter()
        .take(MAX_PATH_BYTES)
        .position(|byte| *byte == b'\n')
        .ok_or("missing clipboard image path")?;
    let note: String = serde_json::from_slice(&payload[..split]).map_err(|err| err.to_string())?;
    save_image(Path::new(&note), &payload[split + 1..])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_distinct_images_beside_the_note_and_leaves_it_untouched() {
        let root = std::env::temp_dir().join(format!(
            "marka-image-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let note = root.join("日本語 note.MD");
        fs::write(&note, b"# Notes").unwrap();
        let png = include_bytes!("../icons/32x32.png");
        let first = save_image(&note, png).unwrap();
        let second = save_image(&note, png).unwrap();
        assert!(first.ends_with(".png"));
        assert_ne!(first, second);
        assert_eq!(fs::read(root.join(first)).unwrap(), png);
        assert_eq!(fs::read(root.join(second)).unwrap(), png);
        assert_eq!(fs::read(&note).unwrap(), b"# Notes");
        assert!(save_image(&root.join("missing.md"), png).is_err());
        assert!(save_image(&note, b"<svg/>").is_err());
        assert!(save_image(&note, &vec![0; MAX_IMAGE_BYTES + 1]).is_err());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 3);
        fs::remove_dir_all(root).unwrap();
    }
}
