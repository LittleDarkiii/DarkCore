// Detailseite für jedes Spiel – ob es dir gehört oder nicht. /discover/game/c<Datenbank-ID> oder /discover/game/s<Steam-ID>
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, ExternalLink, EyeOff, FileText, Heart, Info, Library, Loader2, Play, Puzzle, ShoppingBag, Star, Tags, User } from "lucide-react";
import { Button, Card, EmptyState } from "../../components/ui";
import { api, artUrl, isTauri } from "../../lib/api";
import { errorText, formatPlaytime, formatRelative } from "../../lib/format";
import { useModuleEnabled } from "../../lib/modules";
import { byAppId, useCatalog } from "../../lib/store/catalog";
import { useGames } from "../../lib/store/games";
import { toast } from "../../lib/store/toasts";
import type { CatalogChange, DiscoverExtras, ModTargetInfo, StoreGame, StoreOffer } from "../../lib/types";
import { LOCALE, t, tp } from "../../lib/i18n";
import { Cover, releaseLabel, stamp } from "./facts";
import { fromStore } from "./filter";
import { GameTile } from "./GameTile";
import { Note, PRIORITY } from "./WishlistTab";
import "../games/games.css";
import "../settings/settings.css";
import "./discovery.css";

const STORE_NAME: Record<StoreOffer["store"], string> = { steam: "Steam", gog: "GOG", epic: "Epic Games" };

export function GameDetailPage() {
  const ref = useParams().ref ?? "";
  // key → beim Wechsel zu einem ähnlichen Spiel beginnt die Seite von vorn
  return <Detail key={ref} kind={ref[0] === "c" ? "c" : "s"} id={Number(ref.slice(1))} />;
}

function Detail({ kind, id }: { kind: "c" | "s"; id: number }) {
  const navigate = useNavigate();
  const { entries, loaded, load, loadTags, tags, change } = useCatalog();
  const { games, launch } = useGames();
  const modsOn = useModuleEnabled("mods");
  const [fetched, setFetched] = useState<StoreGame | null>(null);
  const [extras, setExtras] = useState<DiscoverExtras | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mods, setMods] = useState<ModTargetInfo[]>([]);

  useEffect(() => {
    if (!loaded) void load();
    void loadTags();
  }, [loaded, load, loadTags]);

  const known = useMemo(() => byAppId(entries), [entries]);
  const entry = (kind === "c" ? entries.find((e) => e.id === id) : known.get(id)) ?? null;
  const appId = kind === "s" ? id : (entry?.store?.appId ?? (Number(entry?.storeIds.steam) || null));
  const store = fetched ?? entry?.store ?? null;
  const name = entry?.name ?? store?.name ?? "";
  const ready = loaded && (kind === "s" || entry != null);

  // Erst die Angaben zum Spiel, dann Preise anderer Shops, Bilder und Ähnliches
  useEffect(() => {
    if (!ready || !isTauri()) return;
    let gone = false;
    void (async () => {
      let title = name;
      if (appId) {
        try {
          const g = await api.discoverGame(appId);
          if (gone) return;
          setFetched(g);
          title = entry?.name ?? g.name;
        } catch (e) {
          if (!gone) setError(errorText(e));
        }
      }
      if (!title) return;
      try {
        const x = await api.discoverExtras(title, appId);
        if (!gone) setExtras(x);
      } catch (e) {
        if (!gone) {
          setError(errorText(e));
          setExtras({ offers: [], art: { cover: null, hero: null, logo: null, icon: null }, similar: [] });
        }
      }
    })();
    return () => {
      gone = true;
    };
    // Nur einmal je Spiel: Änderungen an der Wunschliste sollen nichts neu laden
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, appId]);

  const gameIds = entry?.gameIds.join(",") ?? "";
  useEffect(() => {
    if (!modsOn || !gameIds || !isTauri()) return;
    const mine = gameIds.split(",").map(Number);
    api.modsTargets().then((l) => setMods(l.filter((x) => x.gameId != null && mine.includes(x.gameId)))).catch(() => setMods([]));
  }, [modsOn, gameIds]);

  if (!loaded || (!name && !error)) return <Loading />;
  if (!name) {
    return (
      <EmptyState
        icon={<AlertTriangle />}
        title={t("Spiel nicht gefunden")}
        text={error ?? t("Dieses Spiel existiert nicht (mehr) in deiner Bibliothek.")}
        action={
          <Button variant="secondary" icon={<ArrowLeft />} onClick={() => navigate(-1)}>
            {t("Zurück")}
          </Button>
        }
      />
    );
  }

  const library = games.filter((g) => entry?.gameIds.includes(g.id));
  const playable = library.find((g) => g.exeExists);
  const target = entry ?? store;
  const set = (c: CatalogChange) => target && change(target, c);
  const hero = extras?.art.hero ?? store?.hero ?? store?.header ?? null;
  const genres = (store?.tags ?? []).map(([tid]) => ({ id: tid, name: tags[tid] })).filter((x) => x.name).slice(0, 8);
  const platforms = store ? [store.windows && "Windows", store.mac && "macOS", store.linux && "Linux"].filter(Boolean).join(", ") : "";
  const modes = store ? [store.singleplayer && t("Einzelspieler"), store.multiplayer && t("Mehrspieler"), store.coop && t("Koop")].filter(Boolean).join(", ") : "";

  return (
    <>
      <button className="dc-backlink dc-backlink--btn" onClick={() => navigate(-1)}>
        <ArrowLeft /> {t("Zurück")}
      </button>

      <section className="dc-gdhero">
        {hero && <div className="dc-gdhero__bg" style={{ backgroundImage: `url("${artUrl(hero)}")` }} />}
        <Cover name={name} entry={entry} urls={[store?.cover, extras?.art.cover, store?.header]} className="dc-gdhero__cover" />
        <div className="dc-gdhero__main">
          <span className="dc-eyebrow">{entry?.owned ? (entry.installed ? t("Installiert") : t("In deinem Besitz")) : entry?.wish ? t("Auf deiner Wunschliste") : t("Noch nicht in deinem Besitz")}</span>
          <h1 className="dc-profile-hero__title">{name}</h1>
          <p className="dc-gdhero__facts">
            {store?.developers[0] && <span>{store.developers[0]}</span>}
            {store && <span>{releaseLabel(store)}</span>}
            {store?.reviews && <span>{t("{percent} % positiv ({count} Bewertungen)", { percent: store.reviews.percent, count: store.reviews.count.toLocaleString(LOCALE) })}</span>}
          </p>
          <div className="dc-profile-hero__chips">
            {genres.map((g) => (
              <Link key={g.id} to={`/discover?tab=browse&genre=${g.id}`} className="dc-chip">
                {g.name}
              </Link>
            ))}
          </div>
          <div className="dc-profile-hero__actions">
            {playable && (
              <Button icon={<Play />} onClick={() => void launch(playable.id)}>
                {t("Spielen")}
              </Button>
            )}
            {library[0] && (
              <Button variant={playable ? "secondary" : "primary"} icon={<Library />} onClick={() => navigate(`/games/${library[0]!.id}`)}>
                {t("In der Bibliothek")}
              </Button>
            )}
            {target && !entry?.owned && (
              <Button variant={entry?.wish ? "secondary" : "primary"} icon={<Heart className={entry?.wish ? "dc-star-on" : undefined} />} onClick={() => void set({ type: "wish", on: !entry?.wish })}>
                {entry?.wish ? t("Auf der Wunschliste") : t("Auf die Wunschliste")}
              </Button>
            )}
            {target && library.length === 0 && (
              <Button variant="secondary" icon={entry?.owned ? <Check /> : <ShoppingBag />} onClick={() => void set({ type: "owned", on: !entry?.owned })}>
                {entry?.owned ? t("Besitze ich") : t("Als gekauft markieren")}
              </Button>
            )}
            {target && !entry?.owned && !entry?.wish && (
              <Button variant="ghost" icon={<EyeOff />} onClick={() => void set({ type: "hidden", on: !entry?.hidden })}>
                {entry?.hidden ? t("Wieder vorschlagen") : t("Nicht interessiert")}
              </Button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <p className="dc-gd__error">
          <AlertTriangle /> {t("Nicht alles konnte geladen werden: {error}", { error })}
        </p>
      )}

      <div className="dc-profile-grid">
        <Card title={t("Beschreibung")} icon={<FileText />} className="dc-profile-grid__wide">
          {store?.description || library[0]?.description ? (
            <p className="dc-profile__desc">{store?.description || library[0]?.description}</p>
          ) : (
            <p className="dc-text-secondary">{t("Zu diesem Spiel gibt es keine Beschreibung in den Shops, die DARKCORE abfragt.")}</p>
          )}
        </Card>

        <Card title={t("Details")} icon={<Info />}>
          <dl className="dc-kv">
            <dt>{t("Entwickler")}</dt>
            <dd>{store?.developers.join(", ") || "—"}</dd>
            <dt>{t("Publisher")}</dt>
            <dd>{store?.publishers.join(", ") || "—"}</dd>
            <dt>{t("Erschienen")}</dt>
            <dd>{store ? releaseLabel(store) : "—"}</dd>
            <dt>{t("Plattform")}</dt>
            <dd>{platforms || "—"}</dd>
            <dt>{t("Spielweise")}</dt>
            <dd>{modes || "—"}</dd>
            <dt>{t("Bewertungen")}</dt>
            <dd>{store?.reviews ? `${store.reviews.label} (${store.reviews.percent} %)` : "—"}</dd>
          </dl>
        </Card>

        <Card title={t("Shops")} icon={<ShoppingBag />}>
          {!extras ? (
            <p className="dc-text-secondary dc-gd__loading">
              <Loader2 className="dc-spin" /> {t("Preise werden geholt …")}
            </p>
          ) : extras.offers.length ? (
            <ul className="dc-offers">
              {extras.offers.map((o) => (
                <li key={o.store}>
                  <button onClick={() => void api.discoverOpen(o.url).catch((e) => toast.error(errorText(e)))} title={t("{title} bei {store} öffnen", { title: o.title, store: STORE_NAME[o.store] })}>
                    <b>{STORE_NAME[o.store]}</b>
                    <span className="dc-price">
                      {o.discount > 0 && <b>−{o.discount} %</b>}
                      {o.discount > 0 && o.original && <s>{o.original}</s>}
                      {o.free ? t("Kostenlos") : o.price || t("Kein Preis genannt")}
                    </span>
                    {o.fetchedAt > 0 && <small>{t("Stand: {time}", { time: stamp(o.fetchedAt) })}</small>}
                    <ExternalLink />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dc-text-secondary">{t("Bei Steam, GOG und Epic wurde kein Angebot gefunden, das sicher zu diesem Spiel gehört.")}</p>
          )}
        </Card>

        {target && (
          <Card title={t("Deine Angaben")} icon={<User />}>
            <div className="dc-gd__mine">
              <div className="dc-stars" role="group" aria-label={t("Deine Bewertung")}>
                <span>{t("Deine Bewertung")}</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className={(entry?.rating ?? 0) >= n ? "is-on" : undefined} aria-label={tp(n, "{n} Stern", "{n} Sterne")} aria-pressed={entry?.rating === n} onClick={() => void set({ type: "rating", value: entry?.rating === n ? null : n })}>
                    <Star />
                  </button>
                ))}
              </div>
              <dl className="dc-kv">
                <dt>{t("Spielzeit")}</dt>
                <dd>{entry?.playtimeSecs ? formatPlaytime(entry.playtimeSecs) : t("Noch nie gespielt")}</dd>
                {entry?.lastPlayedAt && (
                  <>
                    <dt>{t("Zuletzt gespielt")}</dt>
                    <dd>{formatRelative(entry.lastPlayedAt)}</dd>
                  </>
                )}
                {library.length > 1 && (
                  <>
                    <dt>{t("Installationen")}</dt>
                    <dd>{library.map((g) => g.installPath || g.name).join(", ")}</dd>
                  </>
                )}
              </dl>
              {entry?.wish && (
                <div className="dc-gd__wish">
                  <select className="dc-input" aria-label={t("Priorität")} value={entry.wish.priority} onChange={(e) => void set({ type: "wishDetails", priority: Number(e.target.value), note: entry.wish!.note })}>
                    {PRIORITY.map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Note entry={entry} />
                </div>
              )}
            </div>
          </Card>
        )}

        {mods.length > 0 && (
          <Card title={t("Mods")} icon={<Puzzle />}>
            <ul className="dc-modlinks">
              {mods.map((m) => (
                <li key={m.key}>
                  <Link to={`/mods?spiel=${encodeURIComponent(m.key)}`}>
                    <b>{m.name}</b>
                    <span>{tp(m.count, "{n} Mod", "{n} Mods")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {extras && extras.similar.length > 0 && (
        <section className="dc-shelf">
          <header className="dc-shelf__head">
            <div>
              <h2>
                <Tags /> {t("Ähnliche Spiele")}
              </h2>
              <p>{t("Nach Genres und Bewertungen")}</p>
            </div>
          </header>
          <div className="dc-gamegrid">
            {extras.similar.map((g) => (
              <GameTile key={g.appId} item={fromStore(g, known)} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

const Loading = () => (
  <div className="dc-gd__loading">
    <Loader2 className="dc-spin" /> {t("Lädt …")}
  </div>
);
