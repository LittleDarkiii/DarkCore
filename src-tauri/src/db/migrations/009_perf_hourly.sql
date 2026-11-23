-- 009 · Längere Performance-Verläufe: Stundenwerte für bis zu 395 Tage (30 Tage Minuten + 365 Tage Stunden)
-- Nur eine neue Tabelle. perf_samples (Minutenwerte, 30 Tage) bleibt unverändert.

CREATE TABLE perf_hourly (
    ts           INTEGER PRIMARY KEY,   -- Stundenbeginn, Sekunden seit 1970 (UTC)
    cpu_avg      REAL    NOT NULL,
    cpu_max      REAL    NOT NULL,
    gpu_avg      REAL,
    gpu_max      REAL,
    ram_pct      REAL    NOT NULL,
    cpu_temp     REAL,
    cpu_temp_max REAL,
    gpu_temp     REAL,
    gpu_temp_max REAL,
    net_rx       REAL    NOT NULL,
    net_tx       REAL    NOT NULL,
    minutes      INTEGER NOT NULL      -- aus wie vielen Minutenwerten die Stunde besteht
);

-- Vorhandene Minutenwerte sofort verdichten, damit kein bisheriger Verlauf verloren geht.
INSERT INTO perf_hourly (ts, cpu_avg, cpu_max, gpu_avg, gpu_max, ram_pct, cpu_temp, cpu_temp_max, gpu_temp, gpu_temp_max, net_rx, net_tx, minutes)
SELECT (ts / 3600) * 3600, AVG(cpu_avg), MAX(cpu_max), AVG(gpu_avg), MAX(gpu_max), AVG(ram_pct),
       AVG(cpu_temp), MAX(cpu_temp), AVG(gpu_temp), MAX(gpu_temp), AVG(net_rx), AVG(net_tx), COUNT(*)
FROM perf_samples
GROUP BY ts / 3600;
