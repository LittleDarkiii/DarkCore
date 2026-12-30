// Download-Bereich auf /darkdeck: zeigt je nach Stand Download, „kommt bald“ oder einen neutralen Hinweis.
(() => {
  const locale = document.documentElement.lang === "en" ? "en-GB" : "de-DE";
  const state = (name) => document.querySelectorAll("[data-dd-state]").forEach((el) => { el.hidden = el.dataset.ddState !== name; });
  const fill = (name, text) =>
    document.querySelectorAll(`[data-dd="${name}"]`).forEach((el) => {
      el.textContent = text ?? "";
      const row = el.closest("[data-dd-row]");
      if (row) row.hidden = !text;
    });

  fetch("/api/darkdeck/release", { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((info) => {
      if (info.available !== true) return state("soon");
      fill("version", info.version);
      fill("file", info.fileName);
      fill("size", info.size ? (info.size / 1024 / 1024).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB" : null);
      fill("date", info.pubDate ? new Date(info.pubDate).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : null);
      state("ok");
    })
    .catch(() => state("error"));
})();
