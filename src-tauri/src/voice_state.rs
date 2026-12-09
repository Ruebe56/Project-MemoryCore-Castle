//! The companion's ears in the header (alice-fixes, #473): a mic button and a ring around the portrait.
//!
//! A local speech listener says what its ears are doing in `<memory folder>/inbox/mic/state.json`
//! (`listening`, `hearing`, `muted`, `speaking` or `nomic`), rewritten on every change and as a
//! heartbeat. The file carries `fresh_for` (seconds): once it is older than that, by its own
//! modified time, the ears count as `off`, so a listener that crashed never leaves a ring saying
//! "listening". Castle trusts nothing in it: an unknown state, a missing or broken file, or a
//! `fresh_for` outside 1..=120 s all read as `off` (the last one clamped, never extended).
//!
//! The mic button writes `<memory folder>/inbox/mic/request.txt` with one word, `mute` or `alice`.
//! The listener takes it, deletes it and switches. Castle never starts or stops a listener: with
//! no listener the header shows no button at all, and nothing changes for anyone without one.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Manager};

const STATES: [&str; 5] = ["listening", "hearing", "muted", "speaking", "nomic"];
const MAX_BYTES: u64 = 1024;
const FRESH_MIN: f64 = 1.0;
const FRESH_MAX: f64 = 120.0;
const FRESH_DEFAULT: f64 = 6.0;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Ears {
    /// `off` when there is no live listener, else one of STATES
    pub state: String,
    /// seconds left in which no wake word is needed (0 when closed)
    pub window: f64,
}

fn off() -> Ears {
    Ears { state: "off".into(), window: 0.0 }
}

pub fn mic_dir(memory_folder: &Path) -> PathBuf {
    memory_folder.join("inbox").join("mic")
}

/// What the ears are doing, read from the state file.
pub fn read(dir: &Path, now: SystemTime) -> Ears {
    let path = dir.join("state.json");
    let Ok(meta) = std::fs::metadata(&path) else { return off() };
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return off();
    }
    let Ok(text) = std::fs::read_to_string(&path) else { return off() };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { return off() };
    let Some(state) = json.get("state").and_then(|s| s.as_str()).filter(|s| STATES.contains(s)) else {
        return off();
    };
    let fresh = json.get("fresh_for").and_then(|f| f.as_f64()).unwrap_or(FRESH_DEFAULT);
    if !fresh.is_finite() {
        return off();
    }
    let fresh = Duration::from_secs_f64(fresh.clamp(FRESH_MIN, FRESH_MAX));
    // a modified time in the future (clock moved back) counts as just written
    let age = meta.modified().ok().map(|m| now.duration_since(m).unwrap_or(Duration::ZERO));
    match age {
        Some(age) if age <= fresh => {}
        _ => return off(),
    }
    let window = json.get("window").and_then(|w| w.as_f64()).filter(|w| w.is_finite()).unwrap_or(0.0);
    Ears { state: state.to_string(), window: window.clamp(0.0, 600.0) }
}

/// Ask the listener for a mode: only `mute` or `alice`. Written whole (temp file, then rename).
pub fn ask(dir: &Path, mode: &str) -> Result<(), String> {
    if mode != "mute" && mode != "alice" {
        return Err(format!("The mic knows only mute and alice, not {mode:?}."));
    }
    std::fs::create_dir_all(dir).map_err(|e| format!("Could not reach the mic folder: {e}"))?;
    let tmp = dir.join("request.txt.tmp");
    std::fs::write(&tmp, mode).map_err(|e| format!("Could not ask the mic: {e}"))?;
    std::fs::rename(&tmp, dir.join("request.txt")).map_err(|e| format!("Could not ask the mic: {e}"))
}

// ---- The microphone picker in Settings (alice-fixes, 2026-12-09) ----------------------------------
// The listener lists its mics in `devices.json` (active, chosen, devices); Settings shows them while
// the ears are on, and a pick goes back as `choose.txt`, one line naming a mic from that same list.
// Castle only ever names a mic the listener itself listed, and the listener checks it again.

const LIST_MAX_BYTES: u64 = 16 * 1024;
const NAME_MAX: usize = 120;
const DEVICES_MAX: usize = 32;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct MicList {
    /// the mic the ears are listening to now ("" when none)
    pub active: String,
    /// the mic last chosen (the active one may be a fallback)
    pub chosen: String,
    pub devices: Vec<String>,
}

fn clean_name(v: Option<&serde_json::Value>) -> Option<String> {
    let s = v?.as_str()?.trim();
    (s.chars().count() <= NAME_MAX && !s.contains(['\n', '\r'])).then(|| s.to_string())
}

/// The listener's mic list, or None when it is missing, too big or broken.
pub fn read_list(dir: &Path) -> Option<MicList> {
    let path = dir.join("devices.json");
    let meta = std::fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > LIST_MAX_BYTES {
        return None;
    }
    let json: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).ok()?).ok()?;
    let mut devices: Vec<String> = Vec::new();
    for d in json.get("devices")?.as_array()?.iter().take(DEVICES_MAX) {
        if let Some(name) = clean_name(Some(d)).filter(|n| !n.is_empty()) {
            if !devices.contains(&name) {
                devices.push(name);
            }
        }
    }
    Some(MicList {
        active: clean_name(json.get("active")).unwrap_or_default(),
        chosen: clean_name(json.get("chosen")).unwrap_or_default(),
        devices,
    })
}

/// Ask the listener for a mic: only a name from its own list. Written whole (temp file, then rename).
pub fn choose(dir: &Path, name: &str) -> Result<(), String> {
    let list = read_list(dir).ok_or("The ears have not listed their microphones yet.")?;
    if !list.devices.iter().any(|d| d == name) {
        return Err(format!("{name:?} is not one of the microphones the ears can hear."));
    }
    let tmp = dir.join("choose.txt.tmp");
    std::fs::write(&tmp, name).map_err(|e| format!("Could not choose the microphone: {e}"))?;
    std::fs::rename(&tmp, dir.join("choose.txt")).map_err(|e| format!("Could not choose the microphone: {e}"))
}

fn folder(app: &AppHandle) -> Option<PathBuf> {
    app.state::<crate::settings::SettingsStore>().get().memory_folder.map(PathBuf::from)
}

/// The header asks about once a second.
#[tauri::command]
pub async fn voice_ears(app: AppHandle) -> Ears {
    match folder(&app) {
        Some(f) => read(&mic_dir(&f), SystemTime::now()),
        None => off(),
    }
}

/// The header's mic button.
#[tauri::command]
pub async fn voice_mic(mode: String, app: AppHandle) -> Result<(), String> {
    let f = folder(&app).ok_or("No memory folder is set.")?;
    ask(&mic_dir(&f), &mode)
}

/// Settings' microphone list: only while the ears are on (with no listener, no picker).
#[tauri::command]
pub async fn voice_mic_list(app: AppHandle) -> Option<MicList> {
    let dir = mic_dir(&folder(&app)?);
    if read(&dir, SystemTime::now()).state == "off" {
        return None;
    }
    read_list(&dir)
}

/// Settings' microphone picker.
#[tauri::command]
pub async fn voice_mic_choose(name: String, app: AppHandle) -> Result<(), String> {
    let f = folder(&app).ok_or("No memory folder is set.")?;
    choose(&mic_dir(&f), &name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("castle-ears-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn write(d: &Path, text: &str) -> SystemTime {
        fs::write(d.join("state.json"), text).unwrap();
        fs::metadata(d.join("state.json")).unwrap().modified().unwrap()
    }

    #[test]
    fn a_fresh_file_says_what_the_ears_do() {
        let d = dir("fresh");
        for s in STATES {
            let at = write(&d, &format!(r#"{{"state":"{s}","window":4.5,"fresh_for":6}}"#));
            assert_eq!(read(&d, at + Duration::from_secs(1)), Ears { state: s.into(), window: 4.5 });
        }
    }

    #[test]
    fn an_old_file_is_off_and_fresh_for_decides_how_old() {
        let d = dir("old");
        let at = write(&d, r#"{"state":"listening","fresh_for":6}"#);
        assert_eq!(read(&d, at + Duration::from_secs(5)).state, "listening");
        assert_eq!(read(&d, at + Duration::from_secs(7)).state, "off");
        // a whisper run: the listener asked for 60 s
        let at = write(&d, r#"{"state":"hearing","fresh_for":60}"#);
        assert_eq!(read(&d, at + Duration::from_secs(50)).state, "hearing");
        assert_eq!(read(&d, at + Duration::from_secs(61)).state, "off");
        // never trusted past two minutes, whatever the file says
        let at = write(&d, r#"{"state":"listening","fresh_for":99999}"#);
        assert_eq!(read(&d, at + Duration::from_secs(121)).state, "off");
        // no fresh_for: the listener's own default
        let at = write(&d, r#"{"state":"muted"}"#);
        assert_eq!(read(&d, at + Duration::from_secs(5)).state, "muted");
        assert_eq!(read(&d, at + Duration::from_secs(7)).state, "off");
    }

    #[test]
    fn anything_strange_is_off() {
        let d = dir("strange");
        let now = SystemTime::now() + Duration::from_secs(1);
        assert_eq!(read(&d, now), off(), "no file");
        for bad in [
            "",
            "not json",
            r#"{"state":"dancing"}"#,
            r#"{"state":5}"#,
            r#"{"nothing":"here"}"#,
            r#"["listening"]"#,
        ] {
            let at = write(&d, bad);
            assert_eq!(read(&d, at), off(), "{bad}");
        }
        let at = write(&d, &format!(r#"{{"state":"listening","pad":"{}"}}"#, "x".repeat(2000)));
        assert_eq!(read(&d, at), off(), "too big");
        // a wild window is clamped, a bad one is 0
        let at = write(&d, r#"{"state":"listening","window":-4}"#);
        assert_eq!(read(&d, at).window, 0.0);
        let at = write(&d, r#"{"state":"listening","window":99999}"#);
        assert_eq!(read(&d, at).window, 600.0);
        let at = write(&d, r#"{"state":"listening","window":"soon"}"#);
        assert_eq!(read(&d, at).window, 0.0);
    }

    #[test]
    fn a_file_from_the_future_counts_as_just_written() {
        let d = dir("future");
        let at = write(&d, r#"{"state":"speaking","fresh_for":6}"#);
        assert_eq!(read(&d, at - Duration::from_secs(30)).state, "speaking");
    }

    #[test]
    fn the_button_asks_only_mute_or_alice() {
        let d = dir("ask").join("mic");
        ask(&d, "mute").unwrap();
        assert_eq!(fs::read_to_string(d.join("request.txt")).unwrap(), "mute");
        ask(&d, "alice").unwrap();
        assert_eq!(fs::read_to_string(d.join("request.txt")).unwrap(), "alice");
        assert!(!d.join("request.txt.tmp").exists());
        for bad in ["stop", "", "MUTE", "mute\nalice", "../mute"] {
            assert!(ask(&d, bad).is_err(), "{bad:?}");
        }
        assert_eq!(fs::read_to_string(d.join("request.txt")).unwrap(), "alice", "a refused ask leaves the last one");
    }

    const PICO: &str = "Microphone (PicoStreamingMicrophone)";
    const ATR: &str = "Microphone (ATR2100x-USB Microphone)";

    fn list(d: &Path, text: &str) {
        fs::write(d.join("devices.json"), text).unwrap();
    }

    #[test]
    fn the_list_is_read_and_cleaned() {
        let d = dir("list");
        assert_eq!(read_list(&d), None, "no file");
        list(&d, &format!(r#"{{"active":"{ATR}","chosen":"{ATR}","devices":["{ATR}","{PICO}","{ATR}","","a\nb",5]}}"#));
        assert_eq!(
            read_list(&d),
            Some(MicList { active: ATR.into(), chosen: ATR.into(), devices: vec![ATR.into(), PICO.into()] })
        );
        list(&d, "not json");
        assert_eq!(read_list(&d), None);
        list(&d, r#"{"active":"x"}"#);
        assert_eq!(read_list(&d), None, "no devices array");
        list(&d, &format!(r#"{{"devices":["{}"],"pad":"{}"}}"#, ATR, "x".repeat(20_000)));
        assert_eq!(read_list(&d), None, "too big");
        list(&d, &format!(r#"{{"devices":["{}"]}}"#, "m".repeat(121)));
        assert_eq!(read_list(&d).unwrap().devices, Vec::<String>::new(), "a name too long is dropped");
    }

    #[test]
    fn a_pick_must_be_a_listed_mic() {
        let d = dir("choose");
        assert!(choose(&d, PICO).is_err(), "no list yet");
        list(&d, &format!(r#"{{"active":"{ATR}","chosen":"{ATR}","devices":["{ATR}","{PICO}"]}}"#));
        choose(&d, PICO).unwrap();
        assert_eq!(fs::read_to_string(d.join("choose.txt")).unwrap(), PICO);
        assert!(!d.join("choose.txt.tmp").exists());
        for bad in ["Microphone (Not Here)", "", "../MIC", &format!("{PICO}\n{ATR}")] {
            assert!(choose(&d, bad).is_err(), "{bad:?}");
        }
        assert_eq!(fs::read_to_string(d.join("choose.txt")).unwrap(), PICO, "a refused pick leaves the last one");
    }
}
