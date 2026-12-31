//! How long each piece of the start took, kept for the last starts in `startup-times.json` beside the
//! settings, so a slow start can be looked at afterwards. Numbers and short names only; it stays here.

use crate::settings::SettingsStore;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

const FILE: &str = "startup-times.json";
const KEEP: usize = 20;
const MAX_PIECES: usize = 40;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Start {
    at: String,
    version: String,
    /// milliseconds, by the name of the piece
    ms: BTreeMap<String, u32>,
}

/// Only plain short names, and only so many. Pure, tested.
fn tidy(ms: BTreeMap<String, u32>) -> BTreeMap<String, u32> {
    ms.into_iter().filter(|(name, _)| !name.is_empty() && name.len() <= 24 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')).take(MAX_PIECES).collect()
}

fn keep(folder: &Path, start: Start) -> std::io::Result<()> {
    let file = folder.join(FILE);
    let mut all: Vec<Start> = std::fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    all.push(start);
    let from = all.len().saturating_sub(KEEP);
    std::fs::write(file, serde_json::to_string_pretty(&all[from..]).unwrap_or_default())
}

/// The page says once per start how long each piece took.
#[tauri::command]
pub async fn startup_times(ms: BTreeMap<String, u32>, store: tauri::State<'_, SettingsStore>) -> Result<(), String> {
    let Some(folder) = store.path.parent() else { return Ok(()) };
    let start = Start { at: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(), version: env!("CARGO_PKG_VERSION").into(), ms: tidy(ms) };
    keep(folder, start).map_err(|_| "The times could not be kept.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start(n: u32) -> Start {
        Start { at: String::new(), version: "1".into(), ms: BTreeMap::from([("home".into(), n)]) }
    }

    #[test]
    fn only_the_last_starts_are_kept_and_a_broken_file_starts_over() {
        let dir = std::env::temp_dir().join(format!("castle-startup-times-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(FILE), "not json").unwrap();
        for n in 0..25 {
            keep(&dir, start(n)).unwrap();
        }
        let all: Vec<Start> = serde_json::from_str(&std::fs::read_to_string(dir.join(FILE)).unwrap()).unwrap();
        assert_eq!((all.len(), &all[0], &all[KEEP - 1]), (KEEP, &start(5), &start(24)));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_name_that_is_not_plain_is_left_out() {
        let kept = tidy(BTreeMap::from([("home".into(), 1), ("C:\\a file".into(), 2), (String::new(), 3), ("x".repeat(25), 4)]));
        assert_eq!(kept, BTreeMap::from([("home".into(), 1)]));
    }
}
