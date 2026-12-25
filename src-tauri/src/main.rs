// Verhindert im Release-Build ein zusätzliches schwarzes Konsolenfenster.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(code) = darkcore_lib::extract_child() {
        std::process::exit(code);
    }
    darkcore_lib::run()
}
