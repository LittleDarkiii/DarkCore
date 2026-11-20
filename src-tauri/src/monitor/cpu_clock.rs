//! Echter CPU-Takt über Windows-Leistungszähler (PDH).
//!
//! Warum? Die übliche Windows-Abfrage liefert bei vielen CPUs (z. B. Ryzen) immer den Basistakt,
//! egal wie hoch die CPU gerade taktet. Der Task-Manager rechnet stattdessen:
//!   effektiver Takt = „Processor Frequency“ × „% Processor Performance“ / 100
//! Genau das machen wir hier auch. Die englischen Zählernamen funktionieren in jeder Windows-Sprache.

use std::ptr::null_mut;
use windows_sys::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterValue, PdhOpenQueryW,
    PDH_FMT_COUNTERVALUE, PDH_FMT_DOUBLE, PDH_HCOUNTER, PDH_HQUERY,
};

/// Werte über 100 % nicht abschneiden (Boost-Takt!)
const PDH_FMT_NOCAP100: u32 = 0x0000_8000;
/// PDH_CSTATUS_VALID_DATA / PDH_CSTATUS_NEW_DATA
const STATUS_OK: [u32; 2] = [0, 1];

pub struct CpuClock {
    query: PDH_HQUERY,
    frequency: PDH_HCOUNTER,
    performance: PDH_HCOUNTER,
}

// Die Zähler-Handles werden nur im Mess-Thread benutzt.
unsafe impl Send for CpuClock {}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn read(counter: PDH_HCOUNTER) -> Option<f64> {
    let mut value: PDH_FMT_COUNTERVALUE = std::mem::zeroed();
    let mut kind = 0u32;
    let status = PdhGetFormattedCounterValue(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, &mut kind, &mut value);
    if status != 0 || !STATUS_OK.contains(&value.CStatus) {
        return None;
    }
    let v = value.Anonymous.doubleValue;
    v.is_finite().then_some(v)
}

impl CpuClock {
    pub fn new() -> Option<Self> {
        unsafe {
            let mut query: PDH_HQUERY = null_mut();
            if PdhOpenQueryW(std::ptr::null(), 0, &mut query) != 0 {
                return None;
            }
            let mut frequency: PDH_HCOUNTER = null_mut();
            let mut performance: PDH_HCOUNTER = null_mut();
            let f = wide("\\Processor Information(_Total)\\Processor Frequency");
            let p = wide("\\Processor Information(_Total)\\% Processor Performance");
            if PdhAddEnglishCounterW(query, f.as_ptr(), 0, &mut frequency) != 0
                || PdhAddEnglishCounterW(query, p.as_ptr(), 0, &mut performance) != 0
            {
                PdhCloseQuery(query);
                return None;
            }
            // Erste Messung als Ausgangswert (Prozent-Zähler brauchen zwei Messpunkte).
            PdhCollectQueryData(query);
            Some(Self { query, frequency, performance })
        }
    }

    /// Liefert (effektiver Takt, Basistakt) in MHz.
    pub fn sample(&mut self) -> (Option<u32>, Option<u32>) {
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return (None, None);
            }
            let base = read(self.frequency).filter(|f| *f > 0.0);
            let effective = match (base, read(self.performance)) {
                (Some(b), Some(p)) if p > 0.0 => Some((b * p / 100.0).round() as u32),
                _ => None,
            };
            (effective, base.map(|b| b.round() as u32))
        }
    }
}

impl Drop for CpuClock {
    fn drop(&mut self) {
        unsafe {
            PdhCloseQuery(self.query);
        }
    }
}
