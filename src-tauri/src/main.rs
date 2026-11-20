// Verhindert im Release-Build ein zusätzliches schwarzes Konsolenfenster.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    darkcore_lib::run()
}
