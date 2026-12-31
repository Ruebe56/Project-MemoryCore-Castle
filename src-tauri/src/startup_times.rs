//! How long a start took, kept for the last starts in `startup-times.json` beside the settings, so a slow
//! one can be looked at afterwards: the moments, counted from the program's first, and how long each piece
//! of the page's start took. Numbers and short names only; the file stays on this computer.

use crate::settings::SettingsStore;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const FILE: &str = "startup-times.json";
const KEEP: usize = 20;
const MAX_NAMES: usize = 40;

type Times = BTreeMap<String, u32>;

static BEGAN: OnceLock<(Instant, SystemTime)> = OnceLock::new();
static MOMENTS: Mutex<Times> = Mutex::new(BTreeMap::new());

/// The program's first moment: everything is counted from here.
pub fn begin() {
    let _ = BEGAN.set((Instant::now(), SystemTime::now()));
}

/// One moment of the core's own start; the first time a name is said counts.
pub fn mark(name: &str) {
    let Some((began, _)) = BEGAN.get() else { return };
    let ms = began.elapsed().as_millis().min(u32::MAX as u128) as u32;
    MOMENTS.lock().unwrap_or_else(PoisonError::into_inner).entry(name.into()).or_insert(ms);
}

/// What the page says: its own clock's beginning (milliseconds since 1970), its moments counted from there,
/// and how long each piece took.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Said {
    origin: f64,
    moments: Times,
    took: Times,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Start {
    when: String,
    version: String,
    /// milliseconds since the program began
    at_ms: Times,
    /// milliseconds each piece took
    took_ms: Times,
}

/// Only plain short names, and only so many. Pure, tested.
fn tidy(times: Times) -> Times {
    times.into_iter().filter(|(name, _)| !name.is_empty() && name.len() <= 24 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')).take(MAX_NAMES).collect()
}

/// The page's moments counted from the program's first instead of the page's own. Pure, tested.
fn from_the_beginning(moments: Times, origin: f64, began: f64) -> Times {
    let later = (origin - began).max(0.0);
    moments.into_iter().map(|(name, ms)| (name, (later + f64::from(ms)).min(f64::from(u32::MAX)) as u32)).collect()
}

fn keep(folder: &Path, start: Start) -> std::io::Result<()> {
    let file = folder.join(FILE);
    let mut all: Vec<Start> = std::fs::read_to_string(&file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    all.push(start);
    let from = all.len().saturating_sub(KEEP);
    std::fs::write(file, serde_json::to_string_pretty(&all[from..]).unwrap_or_default())
}

/// The page says once per start how it went.
#[tauri::command]
pub async fn startup_times(said: Said, store: tauri::State<'_, SettingsStore>) -> Result<(), String> {
    let (Some(folder), Some((_, began))) = (store.path.parent(), BEGAN.get()) else { return Ok(()) };
    let began = began.duration_since(UNIX_EPOCH).map(|d| d.as_secs_f64() * 1000.0).unwrap_or(0.0);
    let mut at_ms = MOMENTS.lock().unwrap_or_else(PoisonError::into_inner).clone();
    at_ms.extend(from_the_beginning(tidy(said.moments), said.origin, began));
    let start = Start { when: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(), version: env!("CARGO_PKG_VERSION").into(), at_ms, took_ms: tidy(said.took) };
    keep(folder, start).map_err(|_| "The times could not be kept.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn times(name: &str, ms: u32) -> Times {
        Times::from([(name.into(), ms)])
    }

    #[test]
    fn only_the_last_starts_are_kept_and_a_broken_file_starts_over() {
        let start = |n| Start { when: String::new(), version: "1".into(), at_ms: times("home", n), took_ms: times("memory", n) };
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
        let kept = tidy(Times::from([("home".into(), 1), ("C:/a file".into(), 2), (String::new(), 3), ("x".repeat(25), 4)]));
        assert_eq!(kept, times("home", 1));
    }

    #[test]
    fn the_pages_moments_are_counted_from_the_programs_first() {
        assert_eq!(from_the_beginning(times("home", 900), 5_600.4, 5_000.0), times("home", 1500));
        assert_eq!(from_the_beginning(times("home", 900), 4_000.0, 5_000.0), times("home", 900), "a clock set back meanwhile counts for nothing");
    }
}
