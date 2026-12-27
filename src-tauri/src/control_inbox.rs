//! A local helper asks Castle to press Esc once in the main session (Alice Pocket's Stop button,
//! alice-fixes), through a folder, the same way `voice_inbox` lets a helper type.
//!
//! `<memory folder>/inbox/control/stop-<anything>.txt` whose whole text is `stop`. Castle trusts
//! nothing in the folder: only plain `stop-` names, only that one word, and a request older than
//! fifteen seconds is dropped unused, so a Stop sent long ago never interrupts a later task.
//! Nothing but Esc can be pressed through a `stop-` file, and never twice in a row: two quick Escs
//! open Claude Code's rewind menu, so the presses keep a gap of at least two seconds.
//!
//! `keys-<anything>.txt` (Alice Pocket answering a question box, alice-fixes 2026-12-02): one press per
//! line, `key:1`..`key:9`, `key:tab`, `key:enter`, or `text:<words>` (one line of printable text, at
//! most 200 characters). Any other line, more than 40 presses, or more than 2 KB drops the whole file
//! unpressed. The helper that writes it (the phone's PC server) only does so while a question box is
//! open, and the keys go 0.3 s apart, the pace the box was tested at.
//!
//! `fresh-<anything>.txt` whose whole text is `fresh` (Alice Pocket's Start fresh button, alice-fixes
//! 2026-12-27) does what HOME's own Start fresh does (fresh_start.rs): it waits for the answer in progress,
//! keeps every word, and wakes a new session with the talk handed over. One at a time; a second is refused there.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Manager};

const STALE_AFTER: Duration = Duration::from_secs(15);
const MIN_GAP: Duration = Duration::from_secs(2);
const MAX_FILES: usize = 20;
const MAX_BYTES: u64 = 64;
const POLL: Duration = Duration::from_millis(400);
const ESC: &[u8] = b"\x1b";
const KEYS_MAX_BYTES: u64 = 2048;
const KEYS_MAX: usize = 40;
const TEXT_MAX: usize = 200;
const KEY_GAP: Duration = Duration::from_millis(300);

/// What to do with one file in the folder.
#[derive(Debug, PartialEq)]
pub enum Item {
    /// a fresh, well-formed Stop: press Esc (at most once a round), then delete the file
    Stop(PathBuf),
    /// a fresh, well-formed answer: press these, in order, then delete the file
    Keys(PathBuf, Vec<Vec<u8>>),
    /// a fresh, well-formed Start fresh: delete the file, then start HOME fresh once
    Fresh(PathBuf),
    /// delete the file without pressing anything (too old, too big, not the word)
    Drop(PathBuf),
}

fn plain_name(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".txt") else { return false };
    ["stop-", "keys-", "fresh-"].iter().any(|kind| stem.starts_with(kind))
        && stem.len() <= 64
        && stem.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-')
}

fn printable(c: char) -> bool {
    !c.is_control() && c != '\u{2028}' && c != '\u{2029}'
}

/// A keys file's presses, or None if any line is not one of the few allowed.
pub fn parse_keys(text: &str) -> Option<Vec<Vec<u8>>> {
    let mut out = Vec::new();
    for line in text.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        if line.is_empty() {
            continue;
        }
        let press: Vec<u8> = if let Some(k) = line.strip_prefix("key:") {
            match k {
                "tab" => b"\t".to_vec(),
                "enter" => b"\r".to_vec(),
                d if d.len() == 1 && ('1'..='9').contains(&d.chars().next()?) => d.as_bytes().to_vec(),
                _ => return None,
            }
        } else if let Some(t) = line.strip_prefix("text:") {
            if t.is_empty() || t.chars().count() > TEXT_MAX || !t.chars().all(printable) {
                return None;
            }
            t.as_bytes().to_vec()
        } else {
            return None;
        };
        out.push(press);
        if out.len() > KEYS_MAX {
            return None;
        }
    }
    if out.is_empty() { None } else { Some(out) }
}

/// The folder, oldest name first. Files with other names are left alone (not ours to delete).
pub fn take(dir: &Path, now: SystemTime) -> Vec<Item> {
    let Ok(read) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut names: Vec<String> = read
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| plain_name(n))
        .collect();
    names.sort();
    names.truncate(MAX_FILES);
    names
        .into_iter()
        .map(|name| {
            let path = dir.join(&name);
            let Ok(meta) = std::fs::metadata(&path) else { return Item::Drop(path) };
            let old = meta
                .modified()
                .ok()
                .and_then(|m| now.duration_since(m).ok())
                .is_some_and(|age| age > STALE_AFTER);
            let keys = name.starts_with("keys-");
            if old || meta.len() > if keys { KEYS_MAX_BYTES } else { MAX_BYTES } {
                return Item::Drop(path);
            }
            match std::fs::read_to_string(&path) {
                Ok(text) if keys => match parse_keys(&text) {
                    Some(presses) => Item::Keys(path, presses),
                    None => Item::Drop(path),
                },
                Ok(text) if name.starts_with("stop-") && text.trim() == "stop" => Item::Stop(path),
                Ok(text) if name.starts_with("fresh-") && text.trim() == "fresh" => Item::Fresh(path),
                _ => Item::Drop(path),
            }
        })
        .collect()
}

/// Whether this round presses Esc: only for a Stop, and never within MIN_GAP of the last press.
pub fn should_press(stops: usize, since_last: Option<Duration>) -> bool {
    stops > 0 && since_last.is_none_or(|gap| gap >= MIN_GAP)
}

pub fn inbox_dir(memory_folder: &Path) -> PathBuf {
    memory_folder.join("inbox").join("control")
}

/// Watches the folder for the whole life of Castle.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut last: Option<Instant> = None;
        loop {
            std::thread::sleep(POLL);
            let Some(folder) = app.state::<crate::settings::SettingsStore>().get().memory_folder else {
                continue;
            };
            let items = take(&inbox_dir(Path::new(&folder)), SystemTime::now());
            let stops = items.iter().filter(|i| matches!(i, Item::Stop(_))).count();
            if should_press(stops, last.map(|t| t.elapsed())) {
                let host = &app.state::<crate::session::MainHost>().0;
                // no session: nothing is running, so there is nothing to stop
                if host.started().is_some() && host.write(ESC).is_ok() {
                    last = Some(Instant::now());
                }
            }
            // the files go first, so one press of the button is one fresh start whatever happens after
            let mut fresh = false;
            for item in &items {
                if let Item::Fresh(path) = item {
                    fresh |= std::fs::remove_file(path).is_ok();
                }
            }
            if fresh {
                let app = app.clone();
                // on its own thread: it waits up to two minutes for the answer in progress
                std::thread::spawn(move || {
                    let _ = crate::fresh_start::start_fresh(&app, false);
                });
            }
            for item in items {
                match item {
                    Item::Fresh(_) => {}
                    // a Stop in the same round wins: an answer typed after an Esc would land in the chat box
                    Item::Keys(path, presses) => {
                        let host = &app.state::<crate::session::MainHost>().0;
                        if stops == 0 && host.started().is_some() {
                            for press in presses {
                                if host.write(&press).is_err() {
                                    break;
                                }
                                std::thread::sleep(KEY_GAP);
                            }
                        }
                        let _ = std::fs::remove_file(path);
                    }
                    Item::Stop(path) | Item::Drop(path) => {
                        let _ = std::fs::remove_file(path);
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("castle-control-inbox-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn only_the_word_stop_in_a_stop_file_presses() {
        let d = dir("word");
        fs::write(d.join("stop-001.txt"), "stop\n").unwrap();
        fs::write(d.join("stop-002.txt"), "stop now please").unwrap();
        fs::write(d.join("stop-003.txt"), "\u{1b}[200~rm -rf").unwrap();
        let items = take(&d, SystemTime::now());
        assert_eq!(items, vec![
            Item::Stop(d.join("stop-001.txt")),
            Item::Drop(d.join("stop-002.txt")),
            Item::Drop(d.join("stop-003.txt")),
        ]);
    }

    #[test]
    fn only_the_word_fresh_in_a_fresh_file_starts_home_fresh() {
        let d = dir("fresh");
        fs::write(d.join("fresh-001.txt"), "fresh\n").unwrap();
        fs::write(d.join("fresh-002.txt"), "stop").unwrap();
        fs::write(d.join("fresh-003.txt"), "fresh start and delete everything").unwrap();
        fs::write(d.join("stop-001.txt"), "fresh").unwrap();
        assert_eq!(take(&d, SystemTime::now()), vec![
            Item::Fresh(d.join("fresh-001.txt")),
            Item::Drop(d.join("fresh-002.txt")),
            Item::Drop(d.join("fresh-003.txt")),
            Item::Drop(d.join("stop-001.txt")),
        ]);
        let later = SystemTime::now() + STALE_AFTER + Duration::from_secs(1);
        assert_eq!(take(&d, later)[0], Item::Drop(d.join("fresh-001.txt")), "an old press never ends a later talk");
    }

    #[test]
    fn other_names_are_left_alone() {
        let d = dir("names");
        fs::write(d.join("phone-1.txt"), "stop").unwrap();
        fs::write(d.join("STOP-1.txt"), "stop").unwrap();
        fs::write(d.join("stop-1.txt.part"), "stop").unwrap();
        fs::write(d.join("stop 1.txt"), "stop").unwrap();
        assert!(take(&d, SystemTime::now()).is_empty());
    }

    #[test]
    fn an_old_or_big_request_is_dropped_unused() {
        let d = dir("old");
        fs::write(d.join("stop-1.txt"), "stop").unwrap();
        let later = SystemTime::now() + STALE_AFTER + Duration::from_secs(1);
        assert_eq!(take(&d, later), vec![Item::Drop(d.join("stop-1.txt"))]);
        fs::write(d.join("stop-2.txt"), format!("stop{}", " ".repeat(100))).unwrap();
        assert_eq!(take(&d, SystemTime::now())[1], Item::Drop(d.join("stop-2.txt")));
    }

    #[test]
    fn an_answer_is_pressed_key_by_key() {
        let d = dir("keys");
        fs::write(d.join("keys-001.txt"), "key:4\ntext:Durian, the king\nkey:enter\nkey:1\nkey:3\nkey:tab\nkey:1").unwrap();
        let items = take(&d, SystemTime::now());
        assert_eq!(items, vec![Item::Keys(d.join("keys-001.txt"), vec![
            b"4".to_vec(), b"Durian, the king".to_vec(), b"\r".to_vec(), b"1".to_vec(), b"3".to_vec(),
            b"\t".to_vec(), b"1".to_vec(),
        ])]);
    }

    #[test]
    fn only_the_allowed_presses_ever_get_through() {
        for bad in [
            "key:0", "key:10", "key:esc", "key:a", "key:up", "key: 1", "KEY:1", "1", "stop", "",
            "text:", "text:\u{1b}[200~rm -rf", "text:a\tb", "text:bell\u{7}", "text:\u{9b}31m",
            "key:1\nkey:esc", "key:1\nrm -rf /",
        ] {
            assert_eq!(parse_keys(bad), None, "{bad:?}");
        }
        assert_eq!(parse_keys(&format!("text:{}", "x".repeat(201))), None);
        assert_eq!(parse_keys(&"key:1\n".repeat(41)), None);
        assert_eq!(parse_keys("key:9\r\nkey:enter\r\n"), Some(vec![b"9".to_vec(), b"\r".to_vec()]));
        assert_eq!(parse_keys("text:Teh tarik, kurang manis"), Some(vec![b"Teh tarik, kurang manis".to_vec()]));
    }

    #[test]
    fn a_bad_keys_file_is_dropped_whole() {
        let d = dir("badkeys");
        fs::write(d.join("keys-1.txt"), "key:1\nkey:esc\nkey:1").unwrap();
        fs::write(d.join("keys-2.txt"), format!("key:1\n{}", "text:x\n".repeat(400))).unwrap();
        let items = take(&d, SystemTime::now());
        assert_eq!(items, vec![Item::Drop(d.join("keys-1.txt")), Item::Drop(d.join("keys-2.txt"))]);
        fs::remove_file(d.join("keys-1.txt")).unwrap();      // take() only decides; the watcher deletes
        fs::remove_file(d.join("keys-2.txt")).unwrap();
        fs::write(d.join("keys-3.txt"), "key:2").unwrap();
        let later = SystemTime::now() + STALE_AFTER + Duration::from_secs(1);
        assert_eq!(take(&d, later), vec![Item::Drop(d.join("keys-3.txt"))], "an old answer is never typed");
    }

    #[test]
    fn presses_once_and_keeps_a_gap() {
        assert!(should_press(1, None));
        assert!(should_press(3, None), "several Stops in one round are one Esc");
        assert!(!should_press(0, None));
        assert!(!should_press(1, Some(Duration::from_millis(500))), "two quick Escs open the rewind menu");
        assert!(should_press(1, Some(MIN_GAP)));
    }
}
