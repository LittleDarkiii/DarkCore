//! Gaming Achievements: launcherübergreifende Erfolge aus den erfassten Spielsitzungen.
//!
//! Alles wird aus den vorhandenen Daten berechnet (auch rückwirkend, mit dem echten Datum); gespeichert wird
//! nur, was freigeschaltet ist. Texte und Bedingungen stehen nur hier: Bedingungen versteckter Erfolge
//! bekommt die Oberfläche erst nach dem Freischalten.
//!
//! Schutz vor „Laufenlassen“:
//! - Sitzungen mit gemessener aktiver Zeit zählen nur damit (siehe tracker/activity.rs).
//! - Höchstens 8 Stunden pro Tag; große Stunden-Stufen verlangen zusätzlich Spieltage.
//! - Pausen unter 30 Minuten gelten als dieselbe Sitzung; gezählt wird sie ab 15 Minuten.
//! - Von Hand eingetragene Zeit zählt nicht.
//!
//! Musik-Erfolge (Modul Musik) mit eigenen Regeln gegen Dauerschleifen: höchstens 10 Stunden Musik pro Tag,
//! je Song höchstens 10 Wiedergaben am Tag. Musik im Hintergrund zählt ganz normal.

use crate::db::sessions::{iso, parse_iso};
use crate::db::Database;
use crate::error::AppResult;
use crate::i18n::is_en;
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Timelike, Utc};
use rusqlite::params;
use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::Mutex;

pub const EVENT_CHANGED: &str = "achievements://changed";
pub const SETTING_NOTIFY: &str = "notify.achievements";

/// Mehr Stunden pro Tag zählen nicht.
const DAY_CAP: i64 = 8 * 3600;
/// Ab so viel Zeit zählt eine Sitzung bzw. ein Spieltag.
const MIN_SESSION: i64 = 15 * 60;
/// Ab so viel Zeit gilt ein Spiel als gespielt.
const MIN_GAME: i64 = 30 * 60;
/// Kürzere Pausen unterbrechen eine Sitzung nicht.
const MERGE_GAP_SECS: i64 = 30 * 60;
/// Durchgespielt zählt erst mit so viel erfasster Spielzeit.
const MIN_COMPLETED: i64 = 2 * 3600;
const COMEBACK_DAYS: i64 = 90;
/// Musik: mehr zählt pro Tag nicht
const MUSIC_DAY_CAP: i64 = 10 * 3600;
/// Musik: so viele Wiedergaben je Song und Tag zählen
const MUSIC_SONG_DAY_CAP: i64 = 10;
/// Musik: ab so viel Hörzeit zählt ein Künstler bzw. ein Musiktag
const MIN_ARTIST: i64 = 10 * 60;
const MIN_MUSIC_DAY: i64 = 15 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Category {
    Game,
    Total,
    Games,
    Sessions,
    Streak,
    Launchers,
    Completed,
    Hidden,
    MusicTotal,
    Artist,
    Album,
    Song,
    Artists,
    MusicStreak,
    MusicGaming,
}

/// Spiele- oder Musik-Erfolg (eigene Ansicht, eigener Fortschritt)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Group {
    Games,
    Music,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Tier {
    Bronze,
    Silver,
    Gold,
    Core,
}

struct Def {
    id: &'static str,
    category: Category,
    tier: Tier,
    /// Sekunden bei Stunden-Erfolgen, sonst Anzahl
    target: i64,
    /// Zusätzlich nötige Spieltage (0 = keine)
    days: i64,
    de: &'static str,
    en: &'static str,
}

const fn def(id: &'static str, category: Category, tier: Tier, target: i64, days: i64, de: &'static str, en: &'static str) -> Def {
    Def { id, category, tier, target, days, de, en }
}

const H: i64 = 3600;
use Category as C;
use Tier::{Bronze, Core, Gold, Silver};

const CATALOG: &[Def] = &[
    def("game-10", C::Game, Bronze, 10 * H, 3, "Eingespielt", "Warmed Up"),
    def("game-50", C::Game, Silver, 50 * H, 10, "Stammspieler", "Regular"),
    def("game-100", C::Game, Gold, 100 * H, 20, "Hundert Stunden", "The Hundred"),
    def("game-250", C::Game, Core, 250 * H, 45, "Zweites Zuhause", "Second Home"),
    def("total-25", C::Total, Bronze, 25 * H, 5, "Erste Schritte", "First Steps"),
    def("total-100", C::Total, Silver, 100 * H, 20, "Eingetaucht", "Deep Dive"),
    def("total-500", C::Total, Gold, 500 * H, 80, "Veteran", "Veteran"),
    def("total-1000", C::Total, Core, 1000 * H, 150, "Legende", "Legend"),
    def("games-3", C::Games, Bronze, 3, 0, "Neugierig", "Curious"),
    def("games-10", C::Games, Silver, 10, 0, "Entdecker", "Explorer"),
    def("games-25", C::Games, Gold, 25, 0, "Sammler", "Collector"),
    def("sessions-10", C::Sessions, Bronze, 10, 0, "Warmgelaufen", "Getting Going"),
    def("sessions-50", C::Sessions, Silver, 50, 0, "Dauergast", "Frequent Guest"),
    def("sessions-250", C::Sessions, Gold, 250, 0, "Unermüdlich", "Tireless"),
    def("streak-3", C::Streak, Bronze, 3, 0, "Dranbleiber", "On a Roll"),
    def("streak-7", C::Streak, Silver, 7, 0, "Perfekte Woche", "Perfect Week"),
    def("streak-14", C::Streak, Gold, 14, 0, "Zwei Wochen stark", "Strong Fortnight"),
    def("streak-30", C::Streak, Core, 30, 0, "Ein ganzer Monat", "Full Month"),
    def("launchers-2", C::Launchers, Bronze, 2, 0, "Grenzgänger", "Border Crosser"),
    def("launchers-3", C::Launchers, Silver, 3, 0, "Dreiklang", "Triple Threat"),
    def("launchers-5", C::Launchers, Gold, 5, 0, "Launcher-Meister", "Launcher Master"),
    def("completed-1", C::Completed, Bronze, 1, 0, "Abspann", "Roll Credits"),
    def("completed-5", C::Completed, Silver, 5, 0, "Seriensieger", "Serial Finisher"),
    def("completed-10", C::Completed, Gold, 10, 0, "Backlog-Bezwinger", "Backlog Slayer"),
    def("hidden-1", C::Hidden, Silver, 5, 0, "Nachteule", "Night Owl"),
    def("hidden-2", C::Hidden, Silver, 5, 0, "Frühaufsteher", "Early Bird"),
    def("hidden-3", C::Hidden, Gold, 1, 0, "Comeback", "Comeback"),
    def("hidden-4", C::Hidden, Gold, 3, 0, "Bunter Abend", "Variety Night"),
    def("hidden-5", C::Hidden, Gold, 1, 0, "Frohe Weihnachten", "Merry Christmas"),
    def("hidden-6", C::Hidden, Gold, 1, 0, "Guten Rutsch", "Happy New Year"),
    def("music-total-50", C::MusicTotal, Bronze, 50 * H, 0, "Ohren auf", "Ears Open"),
    def("music-total-250", C::MusicTotal, Silver, 250 * H, 0, "Musikliebhaber", "Music Lover"),
    def("music-total-1000", C::MusicTotal, Gold, 1000 * H, 0, "Soundtrack des Lebens", "Soundtrack of Life"),
    def("music-total-2500", C::MusicTotal, Core, 2500 * H, 0, "Klangwelt", "Sound World"),
    def("artist-10", C::Artist, Bronze, 10 * H, 0, "Fan", "Fan"),
    def("artist-50", C::Artist, Silver, 50 * H, 0, "Superfan", "Superfan"),
    def("artist-100", C::Artist, Gold, 100 * H, 0, "Erste Reihe", "Front Row"),
    def("artist-250", C::Artist, Core, 250 * H, 0, "Backstage", "Backstage"),
    def("album-5", C::Album, Bronze, 5 * H, 0, "Durchgehört", "Front to Back"),
    def("album-25", C::Album, Silver, 25 * H, 0, "Lieblingsalbum", "Favourite Album"),
    def("album-50", C::Album, Gold, 50 * H, 0, "Abgenutzte Platte", "Worn-Out Record"),
    def("song-50", C::Song, Bronze, 50, 0, "Auf Repeat", "On Repeat"),
    def("song-200", C::Song, Silver, 200, 0, "Hymne", "Anthem"),
    def("song-500", C::Song, Gold, 500, 0, "Für immer", "Forever"),
    def("artists-50", C::Artists, Bronze, 50, 0, "Neugierige Ohren", "Curious Ears"),
    def("artists-250", C::Artists, Silver, 250, 0, "Plattenkiste", "Record Crate"),
    def("artists-500", C::Artists, Gold, 500, 0, "Musiklexikon", "Music Encyclopedia"),
    def("music-streak-7", C::MusicStreak, Bronze, 7, 0, "Jeden Tag Musik", "Music Every Day"),
    def("music-streak-30", C::MusicStreak, Silver, 30, 0, "Ein Monat voller Musik", "A Month of Music"),
    def("music-streak-100", C::MusicStreak, Gold, 100, 0, "Ohne Pause", "Non-Stop"),
    def("music-gaming-25", C::MusicGaming, Bronze, 25 * H, 0, "Soundtrack zum Zocken", "Gaming Soundtrack"),
    def("music-gaming-100", C::MusicGaming, Gold, 100 * H, 0, "Eigener Soundtrack", "Your Own Soundtrack"),
    def("music-hidden-1", C::Hidden, Silver, 10, 0, "Ohrwurm", "Earworm"),
    def("music-hidden-2", C::Hidden, Silver, 5, 0, "Nachtschicht", "Night Shift"),
];

impl Def {
    fn group(&self) -> Group {
        match self.category {
            C::MusicTotal | C::Artist | C::Album | C::Song | C::Artists | C::MusicStreak | C::MusicGaming => Group::Music,
            _ if self.id.starts_with("music-") => Group::Music,
            _ => Group::Games,
        }
    }

    fn name(&self) -> &'static str {
        if is_en() {
            self.en
        } else {
            self.de
        }
    }

    fn description(&self) -> String {
        let (n, h, d) = (self.target, self.target / H, self.days);
        match (self.category, self.id) {
            (C::Game, _) => trf!("{h} Stunden in einem Spiel, an mindestens {d} Tagen", "{h} hours in one game, on at least {d} days"),
            (C::Total, _) => trf!("{h} Stunden Spielzeit insgesamt, an mindestens {d} Tagen", "{h} hours of playtime in total, on at least {d} days"),
            (C::Games, _) => trf!("{n} verschiedene Spiele gespielt (je ab 30 Minuten)", "Played {n} different games (30 minutes or more each)"),
            (C::Sessions, _) => trf!("{n} Sitzungen ab 15 Minuten", "{n} sessions of 15 minutes or more"),
            (C::Streak, _) => trf!("{n} Tage in Folge gespielt (je ab 15 Minuten)", "Played {n} days in a row (15 minutes or more each)"),
            (C::Launchers, _) => trf!("Spiele aus {n} verschiedenen Launchern gespielt", "Played games from {n} different launchers"),
            (C::Completed, _) if n == 1 => tr!("Ein Spiel durchgespielt (ab 2 Stunden Spielzeit)", "Completed a game (2 hours of playtime or more)").into(),
            (C::Completed, _) => trf!("{n} Spiele durchgespielt (je ab 2 Stunden Spielzeit)", "Completed {n} games (2 hours of playtime or more each)"),
            (C::Hidden, "hidden-1") => tr!("An 5 Tagen zwischen 0 und 4 Uhr losgespielt", "Started playing between midnight and 4 am on 5 days").into(),
            (C::Hidden, "hidden-2") => tr!("An 5 Tagen zwischen 5 und 8 Uhr losgespielt", "Started playing between 5 and 8 am on 5 days").into(),
            (C::Hidden, "hidden-3") => tr!("Nach mindestens 90 Tagen Pause zu einem Spiel zurückgekehrt", "Returned to a game after a break of at least 90 days").into(),
            (C::Hidden, "hidden-5") => tr!("An Weihnachten gespielt (24. bis 26. Dezember, ab 15 Minuten)", "Played at Christmas (24 to 26 December, 15 minutes or more)").into(),
            (C::Hidden, "hidden-6") => tr!("Zum Jahreswechsel gespielt (31. Dezember oder 1. Januar, ab 15 Minuten)", "Played at the turn of the year (31 December or 1 January, 15 minutes or more)").into(),
            (C::Hidden, "music-hidden-1") => tr!("Denselben Song 10-mal an einem Tag gehört", "Listened to the same song 10 times in one day").into(),
            (C::Hidden, "music-hidden-2") => {
                tr!("An 5 Tagen zwischen 0 und 4 Uhr Musik gehört (je ab 15 Minuten)", "Listened to music between midnight and 4 am on 5 days (15 minutes or more each)").into()
            }
            (C::MusicTotal, _) => trf!("{h} Stunden Musik insgesamt", "{h} hours of music in total"),
            (C::Artist, _) => trf!("{h} Stunden einen Künstler gehört", "Listened to one artist for {h} hours"),
            (C::Album, _) => trf!("{h} Stunden ein Album gehört", "Listened to one album for {h} hours"),
            (C::Song, _) => trf!("Einen Song {n}-mal gehört (höchstens 10-mal am Tag zählt)", "Listened to one song {n} times (up to 10 times a day count)"),
            (C::Artists, _) => trf!("{n} verschiedene Künstler gehört (je ab 10 Minuten)", "Listened to {n} different artists (10 minutes or more each)"),
            (C::MusicStreak, _) => trf!("{n} Tage in Folge Musik gehört (je ab 15 Minuten)", "Listened to music {n} days in a row (15 minutes or more each)"),
            (C::MusicGaming, _) => trf!("{h} Stunden Musik beim Zocken", "{h} hours of music while gaming"),
            (C::Hidden, _) => tr!("3 verschiedene Spiele an einem Tag gespielt (je ab 30 Minuten)", "Played 3 different games in one day (30 minutes or more each)").into(),
        }
    }
}

// ── Berechnung (ohne Datenbank, testbar) ─────────────────────

/// Eine automatisch erfasste Sitzung. `game` ist bei Varianten das übergeordnete Spiel.
#[derive(Debug, Clone)]
struct Play {
    game: i64,
    source: String,
    start: DateTime<Utc>,
    secs: i64,
    /// Gemessene aktive Zeit; None = alte Sitzung ohne Messung
    active: Option<i64>,
}

#[derive(Debug, Clone, PartialEq)]
struct State {
    id: &'static str,
    value: i64,
    days: i64,
    game: Option<i64>,
    at: Option<DateTime<Utc>>,
    /// Musik: Künstler, Album oder Song (Anzeigename)
    subject: Option<String>,
    /// Musik: Album-Cover
    art: Option<String>,
}

#[derive(Default)]
struct GameState {
    secs: i64,
    days: HashSet<NaiveDate>,
    /// Ende der bisherigen Spielzeit
    cursor: Option<DateTime<Utc>>,
    /// Laufende (zusammengefasste) Sitzung
    session_secs: i64,
    session_start: Option<DateTime<Utc>>,
    /// Davon innerhalb der Feiertage (siehe HOLIDAYS)
    session_holiday: [i64; HOLIDAYS.len()],
    /// Ende der letzten Sitzung, die lang genug war (für „Comeback“)
    before: Option<DateTime<Utc>>,
    played: bool,
    completable_at: Option<DateTime<Utc>>,
}

#[derive(Default)]
struct Totals {
    secs: i64,
    days: BTreeSet<NaiveDate>,
    games: i64,
    sessions: i64,
    streak: i64,
    launchers: HashSet<String>,
    night: HashSet<NaiveDate>,
    early: HashSet<NaiveDate>,
    comeback: i64,
    variety: i64,
    /// Wann an den Feiertagen genug gespielt war (siehe HOLIDAYS)
    holiday_at: [Option<DateTime<Utc>>; HOLIDAYS.len()],
}

/// Erfolge, die es nur an bestimmten Tagen gibt: Kennung, erster Tag (Monat, Tag), Anzahl Tage.
/// Dieselben Tage stehen für die Oberfläche in src/features/season/seasons.ts.
const HOLIDAYS: [(&str, u32, u32, i64); 2] = [("hidden-5", 12, 24, 3), ("hidden-6", 12, 31, 2)];

/// Wie viel von `from` bis `to` in den Feiertagen liegt (Ortszeit), und wann dieser Teil endet.
fn holiday_overlap<Tz: TimeZone>(from: DateTime<Utc>, to: DateTime<Utc>, (_, month, day, days): (&str, u32, u32, i64), tz: &Tz) -> Option<(i64, DateTime<Utc>)> {
    let midnight = |d: NaiveDate| tz.from_local_datetime(&d.and_hms_opt(0, 0, 0)?).earliest().map(|t| t.with_timezone(&Utc));
    let year = from.with_timezone(tz).year();
    // Vorjahr: Silvester reicht über den Jahreswechsel
    [year - 1, year].into_iter().find_map(|y| {
        let first = NaiveDate::from_ymd_opt(y, month, day)?;
        let (start, end) = (midnight(first)?, midnight(first + Duration::days(days))?);
        let last = to.min(end);
        let secs = (last - from.max(start)).num_seconds();
        // Eine Sekunde vor Mitternacht, damit das Datum im Verlauf noch zum Feiertag gehört
        (secs > 0).then(|| (secs, last.min(end - Duration::seconds(1))))
    })
}

impl Totals {
    /// (Wert, Spieltage) für einen Erfolg, der nicht an ein einzelnes Spiel gebunden ist
    fn value(&self, d: &Def) -> (i64, i64) {
        let v = match (d.category, d.id) {
            (C::Total, _) => self.secs,
            (C::Games, _) => self.games,
            (C::Sessions, _) => self.sessions,
            (C::Streak, _) => self.streak,
            (C::Launchers, _) => self.launchers.len() as i64,
            (_, "hidden-1") => self.night.len() as i64,
            (_, "hidden-2") => self.early.len() as i64,
            (_, "hidden-3") => self.comeback,
            (_, "hidden-4") => self.variety,
            (C::Hidden, id) => i64::from(self.holiday(id).is_some()),
            _ => 0,
        };
        (v, if d.days > 0 { self.days.len() as i64 } else { 0 })
    }

    fn holiday(&self, id: &str) -> Option<DateTime<Utc>> {
        HOLIDAYS.iter().position(|h| h.0 == id).and_then(|i| self.holiday_at[i])
    }
}

/// Launcher eines Spiels; alle Minecraft-Launcher zählen als einer. Ohne Launcher (EXE, Ordner) → None.
fn launcher(source: &str) -> Option<&str> {
    match source {
        "minecraft" | "curseforge" | "modrinth" | "lunar" => Some("minecraft"),
        "steam" | "epic" | "riot" | "gog" | "ubisoft" | "ea" | "battlenet" | "rockstar" => Some(source),
        _ => None,
    }
}

/// Länge der Serie, in der `day` liegt.
fn streak_around(days: &BTreeSet<NaiveDate>, day: NaiveDate) -> i64 {
    let mut n = 1;
    for step in [-1i64, 1] {
        let mut d = day + Duration::days(step);
        while days.contains(&d) {
            n += 1;
            d += Duration::days(step);
        }
    }
    n
}

/// Aktuelle Serie: endet heute oder gestern (heute darf noch gespielt werden), sonst 0.
fn current_streak(days: &BTreeSet<NaiveDate>, today: NaiveDate) -> i64 {
    [today, today - Duration::days(1)].into_iter().find(|d| days.contains(d)).map_or(0, |d| streak_around(days, d))
}

fn percent_of(d: &Def, value: i64, days: i64) -> f64 {
    let a = value as f64 / d.target as f64;
    let b = if d.days > 0 { days as f64 / d.days as f64 } else { 1.0 };
    a.min(b).clamp(0.0, 1.0)
}

/// `completed`: durchgespielte Spiele mit Zeitpunkt aus dem Backlog.
fn compute<Tz: TimeZone>(plays: &[Play], completed: &[(i64, DateTime<Utc>)], tz: &Tz, today: NaiveDate) -> Vec<State> {
    let mut plays: Vec<&Play> = plays.iter().filter(|p| p.secs > 0).collect();
    plays.sort_by_key(|p| (p.start, p.secs));

    let mut games: HashMap<i64, GameState> = HashMap::new();
    let mut day_total: HashMap<NaiveDate, i64> = HashMap::new();
    let mut day_game: HashMap<NaiveDate, HashMap<i64, i64>> = HashMap::new();
    let mut t = Totals::default();
    let mut unlocked: HashMap<&'static str, (DateTime<Utc>, Option<i64>)> = HashMap::new();

    for p in plays {
        let end = p.start + Duration::seconds(p.secs);
        let day = p.start.with_timezone(tz).date_naive();
        let g = games.entry(p.game).or_default();

        // Überlappung mit der Sitzung davor zählt nicht doppelt
        let from = g.cursor.map_or(p.start, |c| c.max(p.start));
        let span = (end - from).num_seconds();
        if span <= 0 {
            continue;
        }
        if g.cursor.is_none_or(|c| (p.start - c).num_seconds() >= MERGE_GAP_SECS) {
            if g.session_secs >= MIN_SESSION {
                g.before = g.cursor;
            }
            g.session_secs = 0;
            g.session_holiday = Default::default();
            g.session_start = Some(p.start);
        }
        g.cursor = Some(end);

        let that_day = day_game.entry(day).or_default();
        let dg = that_day.entry(p.game).or_default();
        let dt = day_total.entry(day).or_default();
        let raw = p.active.map_or(span, |a| a.clamp(0, span));
        let credit = raw.min(DAY_CAP - *dg).max(0);
        let total_credit = raw.min(DAY_CAP - *dt).max(0);

        let session_before = g.session_secs;
        g.session_secs += raw;
        g.secs += credit;
        *dg += credit;
        *dt += total_credit;
        t.secs += total_credit;

        for (i, h) in HOLIDAYS.into_iter().enumerate() {
            if let Some((secs, at)) = holiday_overlap(from, end, h, tz) {
                g.session_holiday[i] += secs.min(raw);
                if g.session_holiday[i] >= MIN_SESSION {
                    t.holiday_at[i].get_or_insert(at);
                }
            }
        }
        if *dg >= MIN_SESSION {
            g.days.insert(day);
        }
        if *dt >= MIN_SESSION && t.days.insert(day) {
            t.streak = t.streak.max(streak_around(&t.days, day));
        }
        if session_before < MIN_SESSION && g.session_secs >= MIN_SESSION {
            t.sessions += 1;
            let started = g.session_start.unwrap_or(p.start);
            let local = started.with_timezone(tz);
            match local.hour() {
                0..=3 => {
                    t.night.insert(local.date_naive());
                }
                5..=7 => {
                    t.early.insert(local.date_naive());
                }
                _ => {}
            }
            if g.before.is_some_and(|b| started - b >= Duration::days(COMEBACK_DAYS)) {
                t.comeback += 1;
            }
        }
        if g.secs >= MIN_GAME {
            if !g.played {
                g.played = true;
                t.games += 1;
            }
            if let Some(l) = launcher(&p.source) {
                t.launchers.insert(l.to_string());
            }
        }
        if g.secs >= MIN_COMPLETED && g.completable_at.is_none() {
            g.completable_at = Some(end);
        }
        t.variety = t.variety.max(that_day.values().filter(|s| **s >= MIN_GAME).count() as i64);
        let (game_secs, game_days) = (g.secs, g.days.len() as i64);

        for d in CATALOG.iter().filter(|d| d.group() == Group::Games && d.category != C::Completed) {
            if unlocked.contains_key(d.id) {
                continue;
            }
            let (value, days, game) = if d.category == C::Game {
                (game_secs, game_days, Some(p.game))
            } else {
                let (v, n) = t.value(d);
                (v, n, None)
            };
            if value >= d.target && days >= d.days {
                unlocked.insert(d.id, (t.holiday(d.id).unwrap_or(end), game));
            }
        }
    }

    // Durchgespielt: gilt, sobald beides erfüllt ist (Backlog-Status und genug Spielzeit)
    let mut done: Vec<(DateTime<Utc>, i64)> = completed
        .iter()
        .filter_map(|(id, at)| Some(((*at).max(games.get(id)?.completable_at?), *id)))
        .collect();
    done.sort();
    let mut counted = HashSet::new();
    done.retain(|(_, id)| counted.insert(*id));

    CATALOG
        .iter()
        .filter(|d| d.group() == Group::Games)
        .map(|d| {
            let (value, days, best) = match d.category {
                C::Game => games
                    .iter()
                    .map(|(id, g)| (g.secs, g.days.len() as i64, Some(*id)))
                    .max_by(|a, b| percent_of(d, a.0, a.1).total_cmp(&percent_of(d, b.0, b.1)).then(a.0.cmp(&b.0)).then(b.2.cmp(&a.2)))
                    .unwrap_or((0, 0, None)),
                C::Completed => (done.len() as i64, 0, None),
                // Offene Serien-Erfolge zeigen die aktuelle Serie, nicht den Rekord
                C::Streak if !unlocked.contains_key(d.id) => (current_streak(&t.days, today), 0, None),
                _ => {
                    let (v, n) = t.value(d);
                    (v, n, None)
                }
            };
            let hit = if d.category == C::Completed {
                done.get(d.target as usize - 1).map(|(at, id)| (*at, Some(*id)))
            } else {
                unlocked.get(d.id).copied()
            };
            State { id: d.id, value, days, game: hit.and_then(|h| h.1).or(best), at: hit.map(|h| h.0), subject: None, art: None }
        })
        .collect()
}

// ── Musik ────────────────────────────────────────────────────

/// Ein gehörter Song (aus music_plays)
#[derive(Debug, Clone)]
struct Listen {
    title: String,
    artist: String,
    album: String,
    start: DateTime<Utc>,
    secs: i64,
    gaming: bool,
    art: Option<String>,
}

/// Hörzeit bzw. Wiedergaben je Künstler, Album oder Song – mit Anzeigename und Cover
#[derive(Default)]
struct Tally {
    value: i64,
    name: String,
    art: Option<String>,
}

#[derive(Default)]
struct MusicTotals {
    secs: i64,
    gaming: i64,
    artists: i64,
    days: BTreeSet<NaiveDate>,
    streak: i64,
    earworm: i64,
    night: HashSet<NaiveDate>,
}

/// Freigeschaltet: Zeitpunkt, Künstler/Album/Song, Cover
type MusicHit = (DateTime<Utc>, Option<String>, Option<String>);

fn best_of(map: &HashMap<String, Tally>) -> Option<&Tally> {
    map.values().max_by(|a, b| a.value.cmp(&b.value).then_with(|| b.name.cmp(&a.name)))
}

fn compute_music<Tz: TimeZone>(listens: &[Listen], tz: &Tz, today: NaiveDate) -> Vec<State> {
    let mut listens: Vec<&Listen> = listens.iter().filter(|l| l.secs > 0).collect();
    listens.sort_by_key(|l| l.start);
    let mut day_total: HashMap<NaiveDate, i64> = HashMap::new();
    let mut day_song: HashMap<(NaiveDate, String), i64> = HashMap::new();
    let mut day_night: HashMap<NaiveDate, i64> = HashMap::new();
    let (mut artists, mut albums, mut songs): (HashMap<String, Tally>, HashMap<String, Tally>, HashMap<String, Tally>) = Default::default();
    let mut m = MusicTotals::default();
    let mut unlocked: HashMap<&'static str, MusicHit> = HashMap::new();

    for l in listens {
        let local = l.start.with_timezone(tz);
        let day = local.date_naive();
        let dt = day_total.entry(day).or_default();
        let credit = l.secs.min(MUSIC_DAY_CAP - *dt);
        let song_key = format!("{}|{}", l.title.to_lowercase(), l.artist.to_lowercase());
        let plays = day_song.entry((day, song_key.clone())).or_default();
        if credit <= 0 || *plays >= MUSIC_SONG_DAY_CAP {
            continue;
        }
        *plays += 1;
        *dt += credit;
        let day_secs = *dt;
        let earworm = *plays;
        m.secs += credit;
        if l.gaming {
            m.gaming += credit;
        }
        let artist_key = l.artist.to_lowercase();
        let artist = artists.entry(artist_key).or_default();
        let before = artist.value;
        artist.value += credit;
        artist.name.clone_from(&l.artist);
        if before < MIN_ARTIST && artist.value >= MIN_ARTIST && !l.artist.trim().is_empty() {
            m.artists += 1;
        }
        if !l.album.trim().is_empty() {
            let album = albums.entry(format!("{}|{}", l.album.to_lowercase(), l.artist.to_lowercase())).or_default();
            album.value += credit;
            album.name = format!("{} · {}", l.album, l.artist);
            album.art = l.art.clone().or(album.art.take());
        }
        let song = songs.entry(song_key).or_default();
        song.value += 1;
        song.name = format!("{} – {}", l.title, l.artist);
        song.art = l.art.clone().or(song.art.take());
        if day_secs >= MIN_MUSIC_DAY && m.days.insert(day) {
            m.streak = m.streak.max(streak_around(&m.days, day));
        }
        m.earworm = m.earworm.max(earworm);
        if local.hour() < 4 {
            let night = day_night.entry(day).or_default();
            *night += credit;
            if *night >= MIN_MUSIC_DAY {
                m.night.insert(day);
            }
        }

        let end = l.start + Duration::seconds(credit);
        for d in CATALOG.iter().filter(|d| d.group() == Group::Music) {
            if unlocked.contains_key(d.id) {
                continue;
            }
            let (value, subject, art) = match d.category {
                C::Artist => (artists.get(&l.artist.to_lowercase()).map_or(0, |t| t.value), Some(l.artist.clone()), None),
                C::Album if !l.album.trim().is_empty() => {
                    let t = &albums[&format!("{}|{}", l.album.to_lowercase(), l.artist.to_lowercase())];
                    (t.value, Some(t.name.clone()), t.art.clone())
                }
                C::Album => (0, None, None),
                C::Song => {
                    let t = &songs[&format!("{}|{}", l.title.to_lowercase(), l.artist.to_lowercase())];
                    (t.value, Some(t.name.clone()), t.art.clone())
                }
                _ => (m.value(d), None, None),
            };
            if value >= d.target {
                unlocked.insert(d.id, (end, subject, art));
            }
        }
    }

    CATALOG
        .iter()
        .filter(|d| d.group() == Group::Music)
        .map(|d| {
            let best = match d.category {
                C::Artist => best_of(&artists),
                C::Album => best_of(&albums),
                C::Song => best_of(&songs),
                _ => None,
            };
            let value = match (d.category, best) {
                (C::Artist | C::Album | C::Song, b) => b.map_or(0, |t| t.value),
                // Offene Serien-Erfolge zeigen die aktuelle Serie, nicht den Rekord
                (C::MusicStreak, _) if !unlocked.contains_key(d.id) => current_streak(&m.days, today),
                _ => m.value(d),
            };
            let hit = unlocked.get(d.id).cloned();
            let (subject, art) = match &hit {
                Some((_, s, a)) => (s.clone(), a.clone()),
                None => (best.map(|t| t.name.clone()), best.and_then(|t| t.art.clone())),
            };
            State { id: d.id, value, days: 0, game: None, at: hit.map(|h| h.0), subject, art }
        })
        .collect()
}

impl MusicTotals {
    fn value(&self, d: &Def) -> i64 {
        match (d.category, d.id) {
            (C::MusicTotal, _) => self.secs,
            (C::MusicGaming, _) => self.gaming,
            (C::Artists, _) => self.artists,
            (C::MusicStreak, _) => self.streak,
            (_, "music-hidden-1") => self.earworm,
            (_, "music-hidden-2") => self.night.len() as i64,
            _ => 0,
        }
    }
}

// ── Datenbank ────────────────────────────────────────────────

fn load(db: &Database) -> AppResult<Vec<State>> {
    type Raw = (i64, String, String, i64, Option<i64>);
    let (raw, done): (Vec<Raw>, Vec<(i64, Option<String>)>) = db.with(|c| {
        let mut stmt = c.prepare(
            // Nur automatisch Erfasstes; Programme mit abgeschalteter Erfassung sind keine Spiele
            "SELECT COALESCE(g.parent_id, g.id), g.source, s.started_at, s.duration_secs, s.active_secs
             FROM play_sessions s JOIN games g ON g.id = s.game_id
             WHERE s.source = 'tracked' AND s.duration_secs > 0 AND g.track = 1",
        )?;
        let raw = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut stmt = c.prepare("SELECT COALESCE(parent_id, id), backlog_updated_at FROM games WHERE backlog_status = 'completed'")?;
        let done = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok((raw, done))
    })?;
    let plays: Vec<Play> = raw
        .into_iter()
        .filter_map(|(game, source, s, secs, active)| Some(Play { game, source, start: parse_iso(&s)?, secs, active }))
        .collect();
    let done: Vec<(i64, DateTime<Utc>)> =
        done.into_iter().map(|(id, at)| (id, at.as_deref().and_then(parse_iso).unwrap_or(DateTime::UNIX_EPOCH))).collect();
    type RawListen = (String, String, String, String, i64, bool, Option<String>);
    let raw: Vec<RawListen> = db.with(|c| {
        let mut stmt = c.prepare("SELECT title, artist, album, started_at, listened_secs, game_id IS NOT NULL, art FROM music_plays")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)))?;
        rows.collect()
    })?;
    let listens: Vec<Listen> = raw
        .into_iter()
        .filter_map(|(title, artist, album, s, secs, gaming, art)| Some(Listen { title, artist, album, start: parse_iso(&s)?, secs, gaming, art }))
        .collect();
    let today = chrono::Local::now().date_naive();
    let mut states = compute(&plays, &done, &chrono::Local, today);
    states.extend(compute_music(&listens, &chrono::Local, today));
    Ok(states)
}

/// Tracker und Oberfläche können gleichzeitig abgleichen
static SYNC: Mutex<()> = Mutex::new(());

fn store(db: &Database, states: &[State]) -> AppResult<Vec<&'static str>> {
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        let mut new = Vec::new();
        for s in states {
            let Some(at) = s.at else { continue };
            let n = tx.execute(
                "INSERT OR IGNORE INTO ach_unlocks (id, unlocked_at, game_id, game_name, art)
                 VALUES (?1, ?2, ?3, COALESCE(?4, (SELECT name FROM games WHERE id = ?3)), ?5)",
                params![s.id, iso(at), s.game, s.subject, s.art],
            )?;
            if n > 0 {
                new.push(s.id);
            }
        }
        tx.commit()?;
        Ok(new)
    })
}

/// Neu erreichte Erfolge speichern. Gibt ihre Namen zurück.
pub fn sync(db: &Database) -> AppResult<Vec<&'static str>> {
    let _guard = SYNC.lock().unwrap_or_else(|e| e.into_inner());
    Ok(store(db, &load(db)?)?.into_iter().map(name_of).collect())
}

/// Auf Wunsch des Nutzers: alles neu aus den vorhandenen Daten. Nicht mehr belegte Erfolge fallen weg.
pub fn recompute(db: &Database) -> AppResult<()> {
    let _guard = SYNC.lock().unwrap_or_else(|e| e.into_inner());
    let states = load(db)?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        for s in &states {
            match s.at {
                Some(at) => tx.execute(
                    "UPDATE ach_unlocks SET unlocked_at = ?2, game_id = ?3,
                       game_name = COALESCE(?4, (SELECT name FROM games WHERE id = ?3)), art = ?5 WHERE id = ?1",
                    params![s.id, iso(at), s.game, s.subject, s.art],
                )?,
                None => tx.execute("DELETE FROM ach_unlocks WHERE id = ?1", [s.id])?,
            };
        }
        tx.commit()
    })?;
    store(db, &states)?;
    Ok(())
}

pub fn name_of(id: &str) -> &'static str {
    CATALOG.iter().find(|d| d.id == id).map_or("", |d| d.name())
}

/// Namen der Erfolge, für die noch keine Mitteilung kam – und als gemeldet markieren.
pub fn take_unnotified(db: &Database) -> AppResult<Vec<&'static str>> {
    let ids: Vec<String> = db.with(|c| {
        let mut stmt = c.prepare("UPDATE ach_unlocks SET notified = 1 WHERE notified = 0 RETURNING id")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        rows.collect()
    })?;
    Ok(ids.iter().map(|id| name_of(id)).filter(|n| !n.is_empty()).collect())
}

/// Animation wurde gezeigt (dann braucht es auch keine Mitteilung mehr).
pub fn mark_seen(db: &Database, ids: &[String]) -> AppResult<()> {
    db.with(|c| {
        for id in ids {
            c.execute("UPDATE ach_unlocks SET seen = 1, notified = 1 WHERE id = ?1", [id])?;
        }
        Ok(())
    })
}

/// Erfolge für die Oberfläche. Versteckte ohne Namen, Bedingung und Fortschritt, solange sie gesperrt sind.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Achievement {
    pub id: &'static str,
    pub group: Group,
    pub category: Category,
    pub tier: Tier,
    pub name: Option<&'static str>,
    pub description: Option<String>,
    /// 0–100, bei freigeschalteten immer 100
    pub percent: i64,
    pub value: i64,
    pub target: i64,
    pub days: i64,
    pub days_target: i64,
    pub game_id: Option<i64>,
    pub game_name: Option<String>,
    /// Musik: Künstler, Album oder Song
    pub subject: Option<String>,
    /// Musik: Album-Cover
    pub art: Option<String>,
    pub unlocked_at: Option<String>,
    pub seen: bool,
}

struct Unlock {
    at: String,
    game_id: Option<i64>,
    game_name: Option<String>,
    art: Option<String>,
    seen: bool,
}

fn unlocks(db: &Database) -> AppResult<HashMap<String, Unlock>> {
    db.with(|c| {
        let mut stmt = c.prepare("SELECT id, unlocked_at, game_id, game_name, seen, art FROM ach_unlocks")?;
        let rows = stmt.query_map([], |r| {
            Ok((r.get(0)?, Unlock { at: r.get(1)?, game_id: r.get(2)?, game_name: r.get(3)?, seen: r.get::<_, i64>(4)? != 0, art: r.get(5)? }))
        })?;
        rows.collect()
    })
}

pub fn list(db: &Database) -> AppResult<Vec<Achievement>> {
    let mut states: HashMap<&str, State> = load(db)?.into_iter().map(|s| (s.id, s)).collect();
    let mut unlocks = unlocks(db)?;
    Ok(CATALOG
        .iter()
        .filter_map(|d| Some((d, states.remove(d.id)?)))
        .map(|(d, s)| {
            let u = unlocks.remove(d.id);
            let music = d.group() == Group::Music;
            let secret = d.category == C::Hidden && u.is_none();
            let percent = if u.is_some() { 100 } else { ((percent_of(d, s.value, s.days) * 100.0) as i64).min(99) };
            let (game_id, game_name, subject, art) = match &u {
                Some(u) if music => (None, None, u.game_name.clone(), u.art.clone()),
                Some(u) => (u.game_id, u.game_name.clone(), None, None),
                None => (s.game, None, s.subject.clone(), s.art.clone()),
            };
            let open = |n: i64| if secret { 0 } else { n };
            Achievement {
                id: d.id,
                group: d.group(),
                category: d.category,
                tier: d.tier,
                name: (!secret).then(|| d.name()),
                description: (!secret).then(|| d.description()),
                percent: open(percent),
                value: open(s.value),
                target: open(d.target),
                days: open(s.days),
                days_target: d.days,
                game_id,
                game_name,
                subject: if secret { None } else { subject },
                art: if secret { None } else { art },
                seen: u.as_ref().is_some_and(|u| u.seen),
                unlocked_at: u.map(|u| u.at),
            }
        })
        .collect())
}

/// Für den Wochenrückblick
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WeekUnlock {
    pub id: &'static str,
    pub name: &'static str,
    pub tier: Tier,
    pub category: Category,
}

/// In diesem Zeitraum (lokale Tage, `to` einschließlich) freigeschaltet, früheste zuerst.
pub fn unlocked_between(db: &Database, from: NaiveDate, to: NaiveDate, group: Group) -> AppResult<Vec<WeekUnlock>> {
    let unlocks = unlocks(db)?;
    let mut hits: Vec<(&str, WeekUnlock)> = CATALOG
        .iter()
        .filter(|d| d.group() == group)
        .filter_map(|d| {
            let at = &unlocks.get(d.id)?.at;
            let day = parse_iso(at)?.with_timezone(&chrono::Local).date_naive();
            (day >= from && day <= to).then(|| (at.as_str(), WeekUnlock { id: d.id, name: d.name(), tier: d.tier, category: d.category }))
        })
        .collect();
    hits.sort_by(|a, b| a.0.cmp(b.0));
    Ok(hits.into_iter().map(|h| h.1).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::games::{self, GameInput};
    use crate::db::sessions;

    fn t(s: &str) -> DateTime<Utc> {
        parse_iso(s).unwrap()
    }
    fn play(game: i64, start: DateTime<Utc>, mins: i64) -> Play {
        Play { game, source: "steam".into(), start, secs: mins * 60, active: None }
    }
    fn state(plays: &[Play], id: &str) -> State {
        state_on(plays, id, "2027-01-01")
    }
    fn state_on(plays: &[Play], id: &str, today: &str) -> State {
        compute(plays, &[], &Utc, today.parse().unwrap()).into_iter().find(|s| s.id == id).unwrap()
    }
    /// `n` Tage hintereinander ab dem 1.1.2026, je `mins` Minuten ab 18 Uhr
    fn daily(game: i64, n: i64, mins: i64) -> Vec<Play> {
        (0..n).map(|i| play(game, t("2026-01-01T18:00:00Z") + Duration::days(i), mins)).collect()
    }

    #[test]
    fn ids_are_unique() {
        let ids: HashSet<_> = CATALOG.iter().map(|d| d.id).collect();
        assert_eq!((ids.len(), CATALOG.len()), (54, 54));
        assert_eq!(CATALOG.iter().filter(|d| d.group() == Group::Music).count(), 24);
    }

    #[test]
    fn hours_need_play_days_and_unlock_at_the_right_moment() {
        // 5 Std. am Tag: 100 Std. und 20 Tage sind genau am 20. Tag erreicht
        let s = state(&daily(1, 25, 300), "game-100");
        assert_eq!((s.at, s.game), (Some(t("2026-01-20T23:00:00Z")), Some(1)));
        // 8 Std. am Tag: Die Stunden sind nach 13 Tagen da, die Spieltage erst nach 20
        assert_eq!(state(&daily(1, 19, 480), "game-100").at, None);
    }

    #[test]
    fn leaving_a_game_running_does_not_farm_hours() {
        // Ein Spiel läuft 5 Tage durch: nur 8 Stunden zählen
        let nonstop = [play(1, t("2026-01-01T00:00:00Z"), 5 * 24 * 60)];
        assert_eq!(state(&nonstop, "total-25").value, DAY_CAP);
        assert_eq!(state(&nonstop, "game-10").at, None);
        // Gemessen, aber kaum aktiv: zählt fast nichts, auch kein Spieltag
        let idle: Vec<Play> = daily(1, 30, 480).into_iter().map(|p| Play { active: Some(600), ..p }).collect();
        assert_eq!(state(&idle, "game-10").value, 30 * 600);
        assert_eq!(state(&idle, "streak-3").at, None);
    }

    #[test]
    fn restarts_and_overlaps_count_once() {
        // 20 Neustarts mit 2 Minuten Pause = eine Sitzung
        let restarts: Vec<Play> = (0..20).map(|i| play(1, t("2026-01-01T10:00:00Z") + Duration::minutes(i * 20), 18)).collect();
        assert_eq!(state(&restarts, "sessions-10").value, 1);
        let overlap = [play(1, t("2026-01-01T10:00:00Z"), 60), play(1, t("2026-01-01T10:00:00Z"), 90)];
        assert_eq!(state(&overlap, "total-25").value, 90 * 60);
        assert_eq!(state(&overlap, "sessions-10").value, 1);
    }

    #[test]
    fn streaks_games_and_launchers() {
        let s = state(&daily(1, 7, 20), "streak-7");
        assert_eq!((s.value, s.at), (7, Some(t("2026-01-07T18:20:00Z"))));
        assert_eq!(state(&daily(1, 7, 10), "streak-3").at, None); // unter 15 Minuten
        // Offene Stufe: aktuelle Serie. Heute (6.1.) noch nicht gespielt zählt weiter, ein Tag Pause beendet sie.
        let five = daily(1, 5, 20);
        assert_eq!(state_on(&five, "streak-7", "2026-01-05").value, 5);
        assert_eq!(state_on(&five, "streak-7", "2026-01-06").value, 5);
        assert_eq!(state_on(&five, "streak-7", "2026-01-07").value, 0);
        assert!(state_on(&five, "streak-3", "2026-01-07").at.is_some());

        let start = t("2026-01-01T10:00:00Z");
        let mut p: Vec<Play> = (0..4).map(|i| play(i, start + Duration::days(i), if i == 3 { 10 } else { 30 })).collect();
        p[1].source = "curseforge".into();
        p[2].source = "modrinth".into();
        assert_eq!(state(&p, "games-3").value, 3);
        let l = state(&p, "launchers-2"); // Steam + Minecraft
        assert_eq!((l.value, l.at), (2, Some(start + Duration::days(1) + Duration::minutes(30))));
    }

    #[test]
    fn completed_needs_playtime() {
        let when = t("2026-01-01T12:00:00Z");
        let all = compute(&daily(1, 2, 90), &[(1, when), (2, when)], &Utc, "2026-01-03".parse().unwrap());
        let s = all.iter().find(|s| s.id == "completed-1").unwrap();
        assert_eq!((s.value, s.at, s.game), (1, Some(t("2026-01-02T19:30:00Z")), Some(1)));
    }

    #[test]
    fn hidden_conditions() {
        let at = |h: i64| -> Vec<Play> { (0..5).map(|i| play(1, t("2026-01-01T00:00:00Z") + Duration::days(i) + Duration::hours(h), 30)).collect() };
        assert!(state(&at(1), "hidden-1").at.is_some());
        assert!(state(&at(1), "hidden-2").at.is_none());
        assert!(state(&at(6), "hidden-2").at.is_some());
        let back = [play(1, t("2026-01-01T18:00:00Z"), 60), play(1, t("2026-04-15T18:00:00Z"), 60)];
        assert!(state(&back, "hidden-3").at.is_some());
        assert!(state(&back[..1], "hidden-3").at.is_none());
        let variety: Vec<Play> = (0..3).map(|i| play(i, t("2026-01-01T12:00:00Z") + Duration::hours(i), 30)).collect();
        assert!(state(&variety, "hidden-4").at.is_some());
    }

    #[test]
    fn holidays_count_only_in_their_days() {
        let at = |start: &str, mins: i64, id: &str| state(&[play(1, t(start), mins)], id).at;
        let xmas = |start, mins| at(start, mins, "hidden-5");
        assert_eq!(xmas("2026-12-24T00:00:00Z", 20), Some(t("2026-12-24T00:20:00Z")));
        assert_eq!(xmas("2027-12-26T20:00:00Z", 20), Some(t("2027-12-26T20:20:00Z"))); // jedes Jahr
        assert_eq!(xmas("2026-12-24T10:00:00Z", 14), None);
        assert_eq!(xmas("2026-12-23T20:00:00Z", 60), None);
        assert_eq!(xmas("2026-12-27T00:00:00Z", 60), None);
        // Über Mitternacht zählt nur der Teil am Feiertag, das Datum bleibt im Zeitraum
        assert_eq!(xmas("2026-12-23T23:00:00Z", 70), None);
        assert_eq!(xmas("2026-12-23T23:00:00Z", 80), Some(t("2026-12-24T00:20:00Z")));
        assert_eq!(xmas("2026-12-26T23:30:00Z", 120), Some(t("2026-12-26T23:59:59Z")));

        let eve = |start, mins| at(start, mins, "hidden-6");
        assert_eq!(eve("2026-12-31T23:50:00Z", 20), Some(t("2027-01-01T00:10:00Z")));
        assert!(eve("2027-01-01T20:00:00Z", 20).is_some());
        assert_eq!(eve("2027-01-02T00:00:00Z", 60), None);
        assert_eq!(eve("2026-12-30T20:00:00Z", 60), None);
        assert_eq!(xmas("2026-12-31T20:00:00Z", 60), None);

        // Nur laufen gelassen zählt nicht, ein Neustart unterbricht nicht
        let idle = [Play { active: Some(300), ..play(1, t("2026-12-25T10:00:00Z"), 300) }];
        assert_eq!(state(&idle, "hidden-5").at, None);
        let restart = [play(1, t("2026-12-25T10:00:00Z"), 10), play(1, t("2026-12-25T10:12:00Z"), 10)];
        assert!(state(&restart, "hidden-5").at.is_some());
    }

    #[test]
    fn unlocks_are_kept_until_the_user_recomputes() {
        let db = Database::open_in_memory().unwrap();
        let g = games::create(&db, GameInput { name: "Test".into(), ..Default::default() }).unwrap();
        for d in 1..=3 {
            let start = t(&format!("2026-01-0{d}T12:00:00Z"));
            let id = sessions::start_tracked(&db, g, start).unwrap();
            sessions::finish_tracked(&db, id, start, start + Duration::hours(4)).unwrap();
        }
        let new = sync(&db).unwrap();
        assert!(new.contains(&"Eingespielt") && new.contains(&"Dranbleiber"));
        assert!(sync(&db).unwrap().is_empty());
        assert_eq!(take_unnotified(&db).unwrap().len(), new.len());
        assert!(take_unnotified(&db).unwrap().is_empty());
        let day = |d| NaiveDate::from_ymd_opt(2026, 1, d).unwrap();
        assert_eq!(unlocked_between(&db, day(1), day(4), Group::Games).unwrap().len(), new.len());
        assert!(unlocked_between(&db, day(1), day(4), Group::Music).unwrap().is_empty());
        assert!(unlocked_between(&db, day(5), day(9), Group::Games).unwrap().is_empty());

        games::delete(&db, g).unwrap();
        sync(&db).unwrap();
        let kept = list(&db).unwrap();
        let first = kept.iter().find(|a| a.id == "game-10").unwrap();
        assert_eq!((first.percent, first.game_name.as_deref(), first.game_id), (100, Some("Test"), None));

        recompute(&db).unwrap();
        assert!(list(&db).unwrap().iter().all(|a| a.unlocked_at.is_none()));
    }

    fn listen(title: &str, artist: &str, album: &str, start: DateTime<Utc>, mins: i64) -> Listen {
        Listen { title: title.into(), artist: artist.into(), album: album.into(), start, secs: mins * 60, gaming: false, art: Some("cover.jpg".into()) }
    }
    fn music_state(listens: &[Listen], id: &str) -> State {
        compute_music(listens, &Utc, "2027-01-01".parse().unwrap()).into_iter().find(|s| s.id == id).unwrap()
    }

    #[test]
    fn music_counts_artists_albums_and_songs() {
        // 4 Tage je 3 Stunden Sleep Token (6 Songs à 5 Minuten im Wechsel)
        let mut l = Vec::new();
        for d in 0..4 {
            for i in 0..36 {
                let start = t("2026-01-01T10:00:00Z") + Duration::days(d) + Duration::minutes(5 * i);
                l.push(listen(&format!("Song {}", i % 6), "Sleep Token", "Even In Arcadia", start, 5));
            }
        }
        let a = music_state(&l, "artist-10");
        assert_eq!((a.value, a.subject.as_deref()), (12 * 3600, Some("Sleep Token")));
        assert_eq!(a.at, Some(t("2026-01-04T11:00:00Z"))); // 3 × 3 Std. + 1 Std.
        let album = music_state(&l, "album-5");
        assert_eq!((album.subject.as_deref(), album.art.as_deref()), (Some("Even In Arcadia · Sleep Token"), Some("cover.jpg")));
        assert!(album.at.is_some());
        assert_eq!(music_state(&l, "song-50").value, 24);
        assert_eq!(music_state(&l, "artists-50").value, 1);
        assert!(music_state(&l, "music-total-50").at.is_none());
    }

    #[test]
    fn loops_and_endless_listening_are_capped() {
        // Ein Song in Dauerschleife, 24 Stunden lang: nur 10 Wiedergaben zählen
        let l: Vec<Listen> = (0..360).map(|i| listen("Loop", "A", "", t("2026-01-01T00:00:00Z") + Duration::minutes(4 * i), 4)).collect();
        assert_eq!(music_state(&l, "music-total-50").value, 40 * 60);
        assert!(music_state(&l, "music-hidden-1").at.is_some());
        // Viele verschiedene Songs: höchstens 10 Stunden am Tag
        let l: Vec<Listen> = (0..300).map(|i| listen(&format!("S{i}"), "A", "", t("2026-01-01T00:00:00Z") + Duration::minutes(4 * i), 4)).collect();
        assert_eq!(music_state(&l, "music-total-50").value, MUSIC_DAY_CAP);
    }

    #[test]
    fn music_streak_night_and_gaming() {
        let l: Vec<Listen> = (0..7).map(|d| listen("S", "A", "", t("2026-01-01T18:00:00Z") + Duration::days(d), 20)).collect();
        assert!(music_state(&l, "music-streak-7").at.is_some());
        let night: Vec<Listen> = (0..5).map(|d| listen(&format!("S{d}"), "A", "", t("2026-01-01T01:00:00Z") + Duration::days(2 * d), 20)).collect();
        assert!(music_state(&night, "music-hidden-2").at.is_some());
        let short: Vec<Listen> = (0..5).map(|d| listen("S", "A", "", t("2026-01-01T01:00:00Z") + Duration::days(2 * d), 5)).collect();
        assert!(music_state(&short, "music-hidden-2").at.is_none());
        let gaming: Vec<Listen> = (0..10).map(|d| Listen { gaming: true, ..listen("S", "A", "", t("2026-01-01T18:00:00Z") + Duration::days(2 * d), 150) }).collect();
        assert_eq!(music_state(&gaming, "music-gaming-25").value, 25 * 3600);
    }

    #[test]
    fn manual_time_does_not_count_and_hidden_stay_secret() {
        let db = Database::open_in_memory().unwrap();
        let g = games::create(&db, GameInput { name: "Test".into(), ..Default::default() }).unwrap();
        sessions::add_manual(&db, g, t("2026-01-01T10:00:00Z"), 20 * 3600, "", t("2026-02-01T10:00:00Z")).unwrap();
        assert!(sync(&db).unwrap().is_empty());
        for a in list(&db).unwrap().iter().filter(|a| a.category == C::Hidden) {
            assert!(a.name.is_none() && a.description.is_none() && a.target == 0);
        }
    }
}
