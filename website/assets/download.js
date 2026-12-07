// Zeigt Version, Größe und Datum der aktuellen DARKCORE-Version an (Quelle: /api/release).
// Die Download-Buttons funktionieren auch ohne dieses Skript: Sie zeigen auf /download.
(() => {
  // Seitensprache (index.html: de, en/index.html: en) bestimmt Zahlen- und Datumsformat
  const locale = document.documentElement.lang === "en" ? "en-GB" : "de-DE";
  const fill = (name, text) => {
    for (const el of document.querySelectorAll(`[data-release="${name}"]`)) el.textContent = text;
  };
  const show = (name) => {
    for (const el of document.querySelectorAll(`[data-release-show="${name}"]`)) el.hidden = false;
  };
  const mb = (bytes) => (bytes / 1024 / 1024).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB";
  const date = (iso) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });

  fetch("/api/release", { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((info) => {
      if (!info || typeof info.version !== "string") return;
      fill("version", info.version);
      fill("version-label", `Version ${info.version}`);
      if (typeof info.size === "number" && info.size > 0) {
        fill("size", mb(info.size));
        show("size");
      }
      if (info.pubDate) {
        fill("date", date(info.pubDate));
        show("date");
      }
      if (info.fileName) fill("file", info.fileName);
      // Die Neuerungen stehen nur auf Deutsch in latest.json – auf der englischen Seite weglassen
      if (info.notes && locale === "de-DE") {
        fill("notes", info.notes);
        show("notes");
      }
      document.documentElement.dataset.releaseState = "ok";
    })
    .catch(() => {
      // Ohne Versionsangaben bleibt der neutrale Text stehen – der Download funktioniert trotzdem.
      document.documentElement.dataset.releaseState = "offline";
    });
})();
