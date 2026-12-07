//! Grafikkarte: NVIDIA über NVML (alle Details), sonst herstellerunabhängig über Windows (sysinfo).

use super::types::GpuStats;
use nvml_wrapper::enum_wrappers::device::{Clock, TemperatureSensor};
use nvml_wrapper::Nvml;
use sysinfo::Gpus;

pub struct GpuReader {
    nvml: Option<Nvml>,
    windows: Option<Gpus>,
}

impl GpuReader {
    pub fn new() -> Self {
        // NVML liegt dem NVIDIA-Treiber bei. Fehlt es (keine NVIDIA-Karte), nutzen wir die Windows-Werte.
        let nvml = Nvml::init().ok();
        let windows = if nvml.is_none() { Gpus::new_with_refreshed_list().ok() } else { None };
        Self { nvml, windows }
    }

    pub fn sample(&mut self) -> Option<GpuStats> {
        if let Some(nvml) = &self.nvml {
            if let Ok(dev) = nvml.device_by_index(0) {
                let memory = dev.memory_info().ok();
                return Some(GpuStats {
                    name: dev.name().unwrap_or_else(|_| "NVIDIA GPU".into()),
                    source: "nvml",
                    usage: dev.utilization_rates().ok().map(|u| u.gpu as f32),
                    temperature: dev.temperature(TemperatureSensor::Gpu).ok().map(|t| t as f32),
                    vram_total: memory.as_ref().map(|m| m.total),
                    vram_used: memory.as_ref().map(|m| m.used),
                    core_clock_mhz: dev.clock_info(Clock::Graphics).ok(),
                    memory_clock_mhz: dev.clock_info(Clock::Memory).ok(),
                    power_watts: dev.power_usage().ok().map(|mw| mw as f32 / 1000.0),
                    fan_percent: dev.fan_speed(0).ok(),
                });
            }
        }

        // Fallback (AMD/Intel): Auslastung & VRAM wie im Task-Manager, keine Temperatur/Takte.
        let gpus = self.windows.as_mut()?;
        gpus.refresh(true);
        let gpu = gpus.iter().max_by_key(|g| g.total_memory().unwrap_or(0))?;
        Some(GpuStats {
            name: gpu.model().unwrap_or(tr!("Grafikkarte", "Graphics card")).to_string(),
            source: "windows",
            usage: gpu.usage(),
            temperature: None,
            vram_total: gpu.total_memory(),
            vram_used: gpu.used_memory(),
            core_clock_mhz: None,
            memory_clock_mhz: None,
            power_watts: None,
            fan_percent: None,
        })
    }
}
