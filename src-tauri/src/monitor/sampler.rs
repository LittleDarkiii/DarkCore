//! Nimmt einen Messpunkt auf: liest alle Quellen und rechnet Raten (pro Sekunde) aus.

use super::cpu_clock::CpuClock;
use super::gpu::GpuReader;
use super::temperature::CpuTemperature;
use super::types::*;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{CpuRefreshKind, DiskKind, Disks, MemoryRefreshKind, Networks, RefreshKind, System};

pub struct Sampler {
    sys: System,
    disks: Option<Disks>,
    networks: Option<Networks>,
    gpu: GpuReader,
    clock: Option<CpuClock>,
    temperature: CpuTemperature,
    last: Instant,
    rx_session: u64,
    tx_session: u64,
    model: String,
    physical_cores: Option<usize>,
}

/// Virtuelle Netzwerkadapter würden Verkehr doppelt zählen.
fn is_virtual_adapter(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    ["loopback", "vethernet", "isatap", "teredo", "pseudo", "virtualbox", "vmware", "wsl"]
        .iter()
        .any(|v| n.contains(v))
}

impl Sampler {
    pub fn new() -> Result<Self, String> {
        let sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        )
        .map_err(|e| trf!("Systemwerte nicht lesbar: {e}", "System values can't be read: {e}"))?;
        let model = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|b| !b.is_empty())
            .unwrap_or_else(|| tr!("Prozessor", "Processor").into());

        Ok(Self {
            physical_cores: System::physical_core_count().ok(),
            sys,
            disks: Disks::new_with_refreshed_list().ok(),
            networks: Networks::new_with_refreshed_list().ok(),
            gpu: GpuReader::new(),
            clock: CpuClock::new(),
            temperature: CpuTemperature::new(),
            last: Instant::now(),
            rx_session: 0,
            tx_session: 0,
            model,
        })
    }

    /// Setzt die Ausgangswerte neu (nach einer Pause), damit Raten nicht über die Pause gemittelt werden.
    pub fn prime(&mut self) {
        self.sys.refresh_cpu_usage();
        if let Some(d) = &mut self.disks {
            d.refresh(true);
        }
        if let Some(n) = &mut self.networks {
            n.refresh(true);
        }
        if let Some(c) = &mut self.clock {
            c.sample();
        }
        self.last = Instant::now();
    }

    pub fn sample(&mut self) -> Snapshot {
        let elapsed = self.last.elapsed().as_secs_f64().max(0.001);
        self.last = Instant::now();

        // CPU
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        let (clock_mhz, base_clock_mhz) = self.clock.as_mut().map(|c| c.sample()).unwrap_or((None, None));
        let temperature = self.temperature.read();
        let cpu = CpuStats {
            model: self.model.clone(),
            physical_cores: self.physical_cores,
            threads: self.sys.cpus().len(),
            usage: self.sys.global_cpu_usage().clamp(0.0, 100.0),
            per_core: self.sys.cpus().iter().map(|c| c.usage().clamp(0.0, 100.0)).collect(),
            clock_mhz,
            base_clock_mhz,
            temperature: temperature.map(|(t, _)| t),
            temperature_source: temperature.map(|(_, s)| s.to_string()),
        };

        // Arbeitsspeicher
        let memory = MemoryStats {
            total: self.sys.total_memory(),
            used: self.sys.used_memory(),
            available: self.sys.available_memory(),
        };

        // Datenträger
        let disks = match &mut self.disks {
            Some(list) => {
                list.refresh(true);
                list.iter()
                    .map(|d| {
                        let usage = d.usage();
                        DiskStats {
                            mount: d.mount_point().display().to_string(),
                            label: d.name().to_string_lossy().trim().to_string(),
                            kind: match d.kind() {
                                DiskKind::SSD => "SSD".into(),
                                DiskKind::HDD => "HDD".into(),
                                _ => "Unbekannt".into(),
                            },
                            removable: d.is_removable(),
                            total: d.total_space(),
                            available: d.available_space(),
                            read_bps: usage.read_bytes as f64 / elapsed,
                            write_bps: usage.written_bytes as f64 / elapsed,
                        }
                    })
                    .filter(|d| d.total > 0)
                    .collect()
            }
            None => Vec::new(),
        };

        // Netzwerk
        let (mut rx, mut tx) = (0u64, 0u64);
        if let Some(nets) = &mut self.networks {
            nets.refresh(true);
            for (name, data) in nets.iter() {
                if !is_virtual_adapter(&name.to_string_lossy()) {
                    rx += data.received();
                    tx += data.transmitted();
                }
            }
        }
        self.rx_session += rx;
        self.tx_session += tx;
        let network = NetworkStats {
            rx_bps: rx as f64 / elapsed,
            tx_bps: tx as f64 / elapsed,
            rx_session: self.rx_session,
            tx_session: self.tx_session,
        };

        Snapshot {
            timestamp: SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
            uptime_secs: System::uptime().ok(),
            cpu,
            memory,
            gpu: self.gpu.sample(),
            disks,
            network,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_virtual_adapters() {
        assert!(is_virtual_adapter("vEthernet (WSL)"));
        assert!(is_virtual_adapter("Loopback Pseudo-Interface 1"));
        assert!(!is_virtual_adapter("Ethernet 2"));
        assert!(!is_virtual_adapter("WLAN"));
    }

    /// Echter Messdurchlauf auf diesem PC: `cargo test live_sample -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn live_sample() {
        let mut s = Sampler::new().unwrap();
        s.prime();
        std::thread::sleep(std::time::Duration::from_millis(1000));
        let snap = s.sample();
        println!("{}", serde_json::to_string_pretty(&snap).unwrap());
        assert!(snap.memory.total > 0);
        assert!(snap.cpu.threads > 0);
    }
}
