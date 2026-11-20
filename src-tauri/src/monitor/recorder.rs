//! Fasst Messpunkte zu Minutenwerten zusammen (Durchschnitt/Maximum) – für den Leistungsverlauf.

use super::types::Snapshot;
use crate::db::perf::MinuteRow;
use std::collections::HashMap;

/// Mindestens so viele Messungen braucht eine Minute, damit sie gespeichert wird (≈ 15 s Daten).
const MIN_SAMPLES: u32 = 3;

#[derive(Default)]
pub struct MinuteAggregator {
    minute: Option<i64>,
    n: u32,
    cpu_sum: f64,
    cpu_max: f64,
    gpu_sum: f64,
    gpu_n: u32,
    gpu_max: f64,
    ram_sum: f64,
    vram: Option<i64>,
    cpu_temp_sum: f64,
    cpu_temp_n: u32,
    gpu_temp_sum: f64,
    gpu_temp_n: u32,
    rx_sum: f64,
    tx_sum: f64,
    games: HashMap<i64, u32>,
}

impl MinuteAggregator {
    /// Nimmt einen Messpunkt auf. Beginnt eine neue Minute, wird die vorige als fertige Zeile zurückgegeben.
    pub fn add(&mut self, s: &Snapshot, game_id: Option<i64>) -> Option<MinuteRow> {
        let minute = (s.timestamp / 1000) as i64 / 60 * 60;
        let mut finished = None;
        if self.minute.is_some_and(|m| m != minute) {
            finished = self.finish();
            *self = Self::default();
        }
        self.minute = Some(minute);
        self.n += 1;

        let cpu = s.cpu.usage as f64;
        self.cpu_sum += cpu;
        self.cpu_max = self.cpu_max.max(cpu);
        if let Some(g) = s.gpu.as_ref().and_then(|g| g.usage) {
            self.gpu_sum += g as f64;
            self.gpu_n += 1;
            self.gpu_max = self.gpu_max.max(g as f64);
        }
        if s.memory.total > 0 {
            self.ram_sum += s.memory.used as f64 / s.memory.total as f64 * 100.0;
        }
        self.vram = s.gpu.as_ref().and_then(|g| g.vram_used).map(|v| v as i64).or(self.vram);
        if let Some(t) = s.cpu.temperature {
            self.cpu_temp_sum += t as f64;
            self.cpu_temp_n += 1;
        }
        if let Some(t) = s.gpu.as_ref().and_then(|g| g.temperature) {
            self.gpu_temp_sum += t as f64;
            self.gpu_temp_n += 1;
        }
        self.rx_sum += s.network.rx_bps;
        self.tx_sum += s.network.tx_bps;
        if let Some(g) = game_id {
            *self.games.entry(g).or_default() += 1;
        }
        finished
    }

    fn finish(&self) -> Option<MinuteRow> {
        let ts = self.minute?;
        if self.n < MIN_SAMPLES {
            return None;
        }
        let n = self.n as f64;
        let avg = |sum: f64, count: u32| (count > 0).then(|| sum / count as f64);
        // Ein Spiel zählt für die Minute, wenn es in mindestens der Hälfte der Messungen lief.
        let game_id = self
            .games
            .iter()
            .max_by_key(|(_, c)| **c)
            .filter(|(_, c)| **c * 2 >= self.n)
            .map(|(id, _)| *id);
        Some(MinuteRow {
            ts,
            game_id,
            cpu_avg: self.cpu_sum / n,
            cpu_max: self.cpu_max,
            gpu_avg: avg(self.gpu_sum, self.gpu_n),
            gpu_max: (self.gpu_n > 0).then_some(self.gpu_max),
            ram_pct: self.ram_sum / n,
            vram_used: self.vram,
            cpu_temp: avg(self.cpu_temp_sum, self.cpu_temp_n),
            gpu_temp: avg(self.gpu_temp_sum, self.gpu_temp_n),
            net_rx: self.rx_sum / n,
            net_tx: self.tx_sum / n,
            samples: self.n as i64,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::monitor::types::*;

    fn snap(ms: u64, cpu: f32, gpu: Option<f32>) -> Snapshot {
        Snapshot {
            timestamp: ms,
            uptime_secs: None,
            cpu: CpuStats {
                model: String::new(),
                physical_cores: None,
                threads: 1,
                usage: cpu,
                per_core: vec![],
                clock_mhz: None,
                base_clock_mhz: None,
                temperature: None,
                temperature_source: None,
            },
            memory: MemoryStats { total: 100, used: 50, available: 50 },
            gpu: gpu.map(|u| GpuStats {
                name: String::new(),
                source: "nvml",
                usage: Some(u),
                temperature: Some(60.0),
                vram_total: None,
                vram_used: Some(1000),
                core_clock_mhz: None,
                memory_clock_mhz: None,
                power_watts: None,
                fan_percent: None,
            }),
            disks: vec![],
            network: NetworkStats { rx_bps: 100.0, tx_bps: 10.0, rx_session: 0, tx_session: 0 },
        }
    }

    #[test]
    fn aggregates_one_minute() {
        let mut agg = MinuteAggregator::default();
        let base = 1_800_000_000_000u64 / 60_000 * 60_000; // volle Minute
        assert!(agg.add(&snap(base, 10.0, Some(20.0)), Some(7)).is_none());
        assert!(agg.add(&snap(base + 5000, 30.0, Some(40.0)), Some(7)).is_none());
        assert!(agg.add(&snap(base + 10000, 20.0, None), None).is_none());
        let row = agg.add(&snap(base + 60_000, 99.0, None), None).expect("Minute abgeschlossen");
        assert_eq!(row.ts, (base / 1000) as i64);
        assert_eq!(row.samples, 3);
        assert!((row.cpu_avg - 20.0).abs() < 1e-9);
        assert_eq!(row.cpu_max, 30.0);
        assert_eq!(row.gpu_avg, Some(30.0));
        assert_eq!(row.gpu_temp, Some(60.0));
        assert_eq!(row.ram_pct, 50.0);
        assert_eq!(row.game_id, Some(7)); // lief in 2 von 3 Messungen
    }

    #[test]
    fn too_few_samples_are_dropped() {
        let mut agg = MinuteAggregator::default();
        agg.add(&snap(0, 10.0, None), None);
        assert!(agg.add(&snap(60_000, 10.0, None), None).is_none());
    }
}
