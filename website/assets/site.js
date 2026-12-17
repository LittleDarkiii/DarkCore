// DARKCORE Website: mobiles Menü, Screenshots, „Neu“-Hinweise und Changelog.
// Alles funktioniert auch ohne dieses Skript – dann fehlen nur Menü-Knopf, Screenshots und Changelog-Liste.
(() => {
  const en = document.documentElement.lang === "en";
  const locale = en ? "en-GB" : "de-DE";

  // ── Mobiles Menü ────────────────────────────────────────
  const nav = document.querySelector(".nav");
  const toggle = document.querySelector(".nav__toggle");
  if (nav && toggle) {
    const set = (open) => {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => set(!nav.classList.contains("is-open")));
    nav.querySelectorAll(".nav__links a").forEach((a) => a.addEventListener("click", () => set(false)));
    document.addEventListener("keydown", (e) => e.key === "Escape" && set(false));
    window.matchMedia("(min-width: 921px)").addEventListener("change", (m) => m.matches && set(false));
  }

  // ── Screenshots ─────────────────────────────────────────
  // <img data-shot="library"> lädt assets/screens/library.webp (auf der englischen Seite zuerst en/library.webp).
  // Fehlt die Datei, bleibt der Platzhalter stehen. So müssen neue Screenshots nur abgelegt werden.
  const base = en ? "../assets/screens/" : "assets/screens/";
  const candidates = (name) => [
    ...(en ? [`${base}en/${name}.webp`, `${base}en/${name}.png`] : []),
    `${base}${name}.webp`,
    `${base}${name}.png`,
    `${base}${name}.jpg`,
  ];
  document.querySelectorAll("img[data-shot]").forEach((img) => {
    const list = candidates(img.dataset.shot);
    let i = 0;
    const holder = img.closest("[data-shot-box]");
    const next = () => {
      if (i >= list.length) return;
      img.src = list[i++];
    };
    img.addEventListener("load", () => {
      holder?.classList.add("has-shot");
      const link = img.closest("a[data-shot-link]");
      if (link) link.href = img.currentSrc || img.src;
    });
    img.addEventListener("error", next);
    next();
  });

  // ── Changelog laden (eine Datei für Startseite und Changelog-Seite) ──
  const changelog = fetch(en ? "../assets/changelog.json" : "assets/changelog.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => (Array.isArray(d.versions) ? d.versions : []))
    .catch(() => []);

  const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  const minor = (v) => v.split(".").slice(0, 2).join(".");

  changelog.then((versions) => {
    if (!versions.length) return;
    const latest = versions[0].version;

    // „Neu in x.y“ nur zeigen, solange x.y die aktuelle Version ist – veraltet nie wieder
    document.querySelectorAll("[data-new-in]").forEach((el) => {
      el.hidden = minor(latest) !== el.dataset.newIn;
    });

    // „Neu in dieser Version“ im Download-Bereich (ordentliche Texte statt der ASCII-Notiz aus latest.json)
    document.querySelectorAll("[data-changelog-latest]").forEach((box) => {
      const v = versions[0];
      const list = box.querySelector("ul");
      if (!list) return;
      list.replaceChildren(...v[en ? "en" : "de"].map((t) => Object.assign(document.createElement("li"), { textContent: t })));
      box.hidden = false;
    });

    // Changelog-Seite
    const target = document.querySelector("[data-changelog]");
    if (target) {
      target.replaceChildren(
        ...versions.map((v, i) => {
          const art = document.createElement("article");
          art.className = "release" + (i === 0 ? " is-latest" : "");
          art.id = "v" + v.version;
          const head = document.createElement("header");
          const h = document.createElement("h2");
          h.textContent = (en ? "Version " : "Version ") + v.version;
          const meta = document.createElement("span");
          meta.textContent = fmtDate(v.date) + (i === 0 ? (en ? " · current version" : " · aktuelle Version") : "");
          head.append(h, meta);
          const ul = document.createElement("ul");
          ul.append(...(v[en ? "en" : "de"] || v.de).map((t) => Object.assign(document.createElement("li"), { textContent: t })));
          art.append(head, ul);
          return art;
        }),
      );
    }
  });
})();
