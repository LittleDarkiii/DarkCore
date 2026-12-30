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
//!
//! DARKCORE-Erfolge (Gruppe App) kommen aus vorhandenen Einträgen (Quiz, Aufgaben, Mods …) und den Tagen, an
//! denen ein Bereich wirklich geöffnet war (`app_use`). Neue Freischaltungen schreibt `ranks` ins Punktebuch.

use crate::db::sessions::{iso, parse_iso};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::i18n::is_en;
use crate::{genres, ranks};
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Timelike, Utc, Weekday};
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
/// Versteckt: noch viel längere Pause
const CAPSULE_DAYS: i64 = 365;
/// „Wiederentdeckt“: schon kürzere Pausen
const REDISCOVER_DAYS: i64 = 30;
/// Lange Sitzung: so viel **gemessene** aktive Zeit am Stück (alte Sitzungen ohne Messung zählen nicht)
const LONG_SESSION: i64 = 3 * 3600;
/// Neue Spiele innerhalb so vieler Tage; der erste Monat zählt nicht, da ist jedes Spiel neu
const FRESH_DAYS: i64 = 30;
/// So viele Spieltage braucht eine Woche für „Wochen in Folge“
const WEEK_DAYS: i64 = 2;
const LEET: i64 = 1337 * 60;
/// Musik: mehr zählt pro Tag nicht
const MUSIC_DAY_CAP: i64 = 10 * 3600;
/// Musik: so viele Wiedergaben je Song und Tag zählen
const MUSIC_SONG_DAY_CAP: i64 = 10;
/// Musik: ab so viel Hörzeit zählt ein Künstler bzw. ein Musiktag
const MIN_ARTIST: i64 = 10 * 60;
const MIN_MUSIC_DAY: i64 = 15 * 60;
/// Musik: ab so viel Hörzeit zählt ein Album bzw. ein Monat mit einem Künstler
const MIN_ALBUM: i64 = 20 * 60;
const MIN_ARTIST_MONTH: i64 = 30 * 60;
const OLD_LOVE_DAYS: i64 = 180;
const MUSIC_MARATHON: i64 = 8 * 3600;
/// Quizrunden, Aufgaben und COMMAND-Aktionen: mehr am Tag zählen nicht
const QUIZ_DAY_CAP: usize = 3;
const TASK_DAY_CAP: usize = 10;
const COMMAND_DAY_CAP: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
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
    Genres,
    Fresh,
    Long,
    Days,
    Weeks,
    Weekend,
    Afterwork,
    Loyal,
    Rediscover,
    Library,
    Perfect,
    MusicDays,
    MusicMonths,
    Albums,
    Songs,
    AppDays,
    Areas,
    Collection,
    Quiz,
    QuizPerfect,
    Tasks,
    Command,
    Mods,
    Wishes,
}

/// Spiele-, Musik- oder DARKCORE-Erfolg (eigene Ansicht, eigener Fortschritt)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Group {
    Games,
    Music,
    App,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Tier {
    Bronze,
    Silver,
    Gold,
    Diamond,
    /// Nur Anzeige: Versteckte Erfolge haben eine eigene Seltenheit, gerechnet wird mit ihrer Schwierigkeit
    Secret,
}

pub struct Def {
    pub id: &'static str,
    category: Category,
    /// Schwierigkeit, bestimmt die Rangpunkte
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
use Tier::{Bronze, Diamond, Gold, Silver};

const CATALOG: &[Def] = &[
    def("game-10", C::Game, Bronze, 10 * H, 3, "Eingespielt", "Warmed Up"),
    def("game-50", C::Game, Silver, 50 * H, 10, "Stammspieler", "Regular"),
    def("game-100", C::Game, Gold, 100 * H, 20, "Hundert Stunden", "The Hundred"),
    def("game-250", C::Game, Diamond, 250 * H, 45, "Zweites Zuhause", "Second Home"),
    def("game-500", C::Game, Diamond, 500 * H, 90, "Lebenswerk", "Life's Work"),
    def("total-25", C::Total, Bronze, 25 * H, 5, "Erste Schritte", "First Steps"),
    def("total-100", C::Total, Silver, 100 * H, 20, "Eingetaucht", "Deep Dive"),
    def("total-250", C::Total, Silver, 250 * H, 45, "Im Fluss", "In the Flow"),
    def("total-500", C::Total, Gold, 500 * H, 80, "Veteran", "Veteran"),
    def("total-1000", C::Total, Diamond, 1000 * H, 150, "Legende", "Legend"),
    def("total-2000", C::Total, Diamond, 2000 * H, 300, "Zeitlos", "Timeless"),
    def("games-3", C::Games, Bronze, 3, 0, "Neugierig", "Curious"),
    def("games-10", C::Games, Silver, 10, 0, "Entdecker", "Explorer"),
    def("games-25", C::Games, Gold, 25, 0, "Sammler", "Collector"),
    def("games-50", C::Games, Diamond, 50, 0, "Weltenbummler", "Globetrotter"),
    def("genres-3", C::Genres, Bronze, 3, 0, "Geschmackssache", "Matter of Taste"),
    def("genres-8", C::Genres, Silver, 8, 0, "Allrounder", "All-Rounder"),
    def("genres-15", C::Genres, Gold, 15, 0, "Genre-Kenner", "Genre Connoisseur"),
    def("fresh-3", C::Fresh, Bronze, 3, 0, "Frischer Wind", "Fresh Air"),
    def("fresh-6", C::Fresh, Silver, 6, 0, "Neuland", "New Ground"),
    def("sessions-10", C::Sessions, Bronze, 10, 0, "Warmgelaufen", "Getting Going"),
    def("sessions-50", C::Sessions, Silver, 50, 0, "Dauergast", "Frequent Guest"),
    def("sessions-250", C::Sessions, Gold, 250, 0, "Unermüdlich", "Tireless"),
    def("sessions-1000", C::Sessions, Diamond, 1000, 0, "Immer wieder", "Again and Again"),
    def("long-1", C::Long, Bronze, 1, 0, "Sitzfleisch", "Settled In"),
    def("long-10", C::Long, Silver, 10, 0, "Ausdauer", "Endurance"),
    def("long-50", C::Long, Gold, 50, 0, "Marathon", "Marathon"),
    def("days-30", C::Days, Bronze, 30, 0, "Stammplatz", "Reserved Seat"),
    def("days-100", C::Days, Silver, 100, 0, "Hundert Tage", "Hundred Days"),
    def("days-250", C::Days, Gold, 250, 0, "Fester Bestandteil", "Part of Life"),
    def("days-500", C::Days, Diamond, 500, 0, "Jahr um Jahr", "Year After Year"),
    def("streak-3", C::Streak, Bronze, 3, 0, "Dranbleiber", "On a Roll"),
    def("streak-7", C::Streak, Silver, 7, 0, "Perfekte Woche", "Perfect Week"),
    def("streak-14", C::Streak, Gold, 14, 0, "Zwei Wochen stark", "Strong Fortnight"),
    def("streak-30", C::Streak, Diamond, 30, 0, "Ein ganzer Monat", "Full Month"),
    def("streak-60", C::Streak, Diamond, 60, 0, "Eiserner Wille", "Iron Will"),
    def("weeks-4", C::Weeks, Bronze, 4, 0, "Taktgeber", "Steady Beat"),
    def("weeks-12", C::Weeks, Silver, 12, 0, "Ein Quartal", "A Full Quarter"),
    def("weeks-26", C::Weeks, Gold, 26, 0, "Halbes Jahr", "Half a Year"),
    def("weeks-52", C::Weeks, Diamond, 52, 0, "Ein ganzes Jahr", "A Whole Year"),
    def("weekend-5", C::Weekend, Bronze, 5, 0, "Endlich Wochenende", "Finally the Weekend"),
    def("weekend-25", C::Weekend, Silver, 25, 0, "Wochenendkrieger", "Weekend Warrior"),
    def("weekend-50", C::Weekend, Gold, 50, 0, "Samstagsritual", "Saturday Ritual"),
    def("afterwork-10", C::Afterwork, Bronze, 10, 0, "Feierabend", "Clocked Out"),
    def("afterwork-50", C::Afterwork, Silver, 50, 0, "Abendprogramm", "Evening Programme"),
    def("afterwork-150", C::Afterwork, Gold, 150, 0, "Zweite Schicht", "Second Shift"),
    def("loyal-180", C::Loyal, Silver, 180, 20, "Treue Seele", "Loyal Soul"),
    def("loyal-365", C::Loyal, Gold, 365, 30, "Jahrestag", "Anniversary"),
    def("loyal-730", C::Loyal, Diamond, 730, 50, "Unzertrennlich", "Inseparable"),
    def("rediscover-3", C::Rediscover, Bronze, 3, 0, "Wiederentdeckt", "Rediscovered"),
    def("rediscover-10", C::Rediscover, Silver, 10, 0, "Alte Bekannte", "Old Friends"),
    def("rediscover-25", C::Rediscover, Gold, 25, 0, "Nie vergessen", "Never Forgotten"),
    def("library-10", C::Library, Bronze, 10, 0, "Volles Regal", "Full Shelf"),
    def("library-30", C::Library, Bronze, 30, 0, "Gut sortiert", "Well Stocked"),
    def("library-75", C::Library, Silver, 75, 0, "Archiv", "The Archive"),
    def("launchers-2", C::Launchers, Bronze, 2, 0, "Grenzgänger", "Border Crosser"),
    def("launchers-3", C::Launchers, Silver, 3, 0, "Dreiklang", "Triple Threat"),
    def("launchers-5", C::Launchers, Gold, 5, 0, "Launcher-Meister", "Launcher Master"),
    def("completed-1", C::Completed, Bronze, 1, 0, "Abspann", "Roll Credits"),
    def("completed-5", C::Completed, Silver, 5, 0, "Seriensieger", "Serial Finisher"),
    def("completed-10", C::Completed, Gold, 10, 0, "Backlog-Bezwinger", "Backlog Slayer"),
    def("completed-25", C::Completed, Diamond, 25, 0, "Ende gut, alles gut", "All's Well That Ends Well"),
    def("perfect-1", C::Perfect, Silver, 1, 0, "Restlos", "Nothing Left"),
    def("perfect-5", C::Perfect, Gold, 5, 0, "Perfektionist", "Perfectionist"),
    def("perfect-10", C::Perfect, Diamond, 10, 0, "Makellos", "Flawless"),
    def("hidden-1", C::Hidden, Bronze, 5, 0, "Nachteule", "Night Owl"),
    def("hidden-2", C::Hidden, Bronze, 5, 0, "Frühaufsteher", "Early Bird"),
    def("hidden-3", C::Hidden, Silver, 1, 0, "Comeback", "Comeback"),
    def("hidden-4", C::Hidden, Bronze, 3, 0, "Bunter Abend", "Variety Night"),
    def("hidden-5", C::Hidden, Silver, 1, 0, "Frohe Weihnachten", "Merry Christmas"),
    def("hidden-6", C::Hidden, Silver, 1, 0, "Guten Rutsch", "Happy New Year"),
    def("hidden-7", C::Hidden, Silver, 1, 0, "Süßes oder Saures", "Trick or Treat"),
    def("hidden-8", C::Hidden, Silver, 1, 0, "Unglückstag", "Unlucky Day"),
    def("hidden-9", C::Hidden, Gold, 1, 0, "Zeitkapsel", "Time Capsule"),
    def("hidden-10", C::Hidden, Gold, 24, 0, "Uhrwerk", "Clockwork"),
    def("hidden-11", C::Hidden, Bronze, 1, 0, "Leet", "Leet"),
    def("hidden-12", C::Hidden, Gold, 1, 0, "Besser spät als nie", "Better Late Than Never"),
    def("music-total-50", C::MusicTotal, Bronze, 50 * H, 0, "Ohren auf", "Ears Open"),
    def("music-total-250", C::MusicTotal, Silver, 250 * H, 0, "Musikliebhaber", "Music Lover"),
    def("music-total-500", C::MusicTotal, Silver, 500 * H, 0, "Dauerton", "Sustained Note"),
    def("music-total-1000", C::MusicTotal, Gold, 1000 * H, 0, "Soundtrack des Lebens", "Soundtrack of Life"),
    def("music-total-2500", C::MusicTotal, Diamond, 2500 * H, 0, "Klangwelt", "Sound World"),
    def("music-total-5000", C::MusicTotal, Diamond, 5000 * H, 0, "Unendliche Melodie", "Endless Melody"),
    def("music-days-30", C::MusicDays, Bronze, 30, 0, "Ständiger Begleiter", "Constant Companion"),
    def("music-days-100", C::MusicDays, Silver, 100, 0, "Hintergrundmusik", "Background Music"),
    def("music-days-250", C::MusicDays, Gold, 250, 0, "Soundtrack des Alltags", "Everyday Soundtrack"),
    def("music-days-500", C::MusicDays, Diamond, 500, 0, "Ohne Musik geht nichts", "Nothing Without Music"),
    def("artist-10", C::Artist, Bronze, 10 * H, 0, "Fan", "Fan"),
    def("artist-50", C::Artist, Silver, 50 * H, 0, "Superfan", "Superfan"),
    def("artist-100", C::Artist, Gold, 100 * H, 0, "Erste Reihe", "Front Row"),
    def("artist-250", C::Artist, Diamond, 250 * H, 0, "Backstage", "Backstage"),
    def("music-months-3", C::MusicMonths, Bronze, 3, 0, "Treuer Fan", "Loyal Fan"),
    def("music-months-6", C::MusicMonths, Silver, 6, 0, "Lieblingsband", "Favourite Act"),
    def("music-months-12", C::MusicMonths, Gold, 12, 0, "Fan fürs Leben", "Fan for Life"),
    def("album-5", C::Album, Bronze, 5 * H, 0, "Durchgehört", "Front to Back"),
    def("album-25", C::Album, Silver, 25 * H, 0, "Lieblingsalbum", "Favourite Album"),
    def("album-50", C::Album, Gold, 50 * H, 0, "Abgenutzte Platte", "Worn-Out Record"),
    def("album-100", C::Album, Diamond, 100 * H, 0, "Meisterwerk", "Masterpiece"),
    def("song-50", C::Song, Bronze, 50, 0, "Auf Repeat", "On Repeat"),
    def("song-200", C::Song, Silver, 200, 0, "Hymne", "Anthem"),
    def("song-500", C::Song, Gold, 500, 0, "Für immer", "Forever"),
    def("artists-50", C::Artists, Bronze, 50, 0, "Neugierige Ohren", "Curious Ears"),
    def("artists-250", C::Artists, Silver, 250, 0, "Plattenkiste", "Record Crate"),
    def("artists-500", C::Artists, Gold, 500, 0, "Musiklexikon", "Music Encyclopedia"),
    def("artists-1000", C::Artists, Diamond, 1000, 0, "Tausend Stimmen", "A Thousand Voices"),
    def("albums-10", C::Albums, Bronze, 10, 0, "Reingehört", "First Listen"),
    def("albums-50", C::Albums, Silver, 50, 0, "Albumhörer", "Album Listener"),
    def("albums-200", C::Albums, Gold, 200, 0, "Diskografie", "Discography"),
    def("songs-100", C::Songs, Bronze, 100, 0, "Abwechslung", "Mixing It Up"),
    def("songs-500", C::Songs, Silver, 500, 0, "Playlist-Profi", "Playlist Pro"),
    def("songs-2000", C::Songs, Gold, 2000, 0, "Jukebox", "Jukebox"),
    def("music-streak-7", C::MusicStreak, Bronze, 7, 0, "Jeden Tag Musik", "Music Every Day"),
    def("music-streak-30", C::MusicStreak, Silver, 30, 0, "Ein Monat voller Musik", "A Month of Music"),
    def("music-streak-100", C::MusicStreak, Gold, 100, 0, "Ohne Pause", "Non-Stop"),
    def("music-streak-365", C::MusicStreak, Diamond, 365, 0, "Jeden einzelnen Tag", "Every Single Day"),
    def("music-gaming-25", C::MusicGaming, Bronze, 25 * H, 0, "Soundtrack zum Zocken", "Gaming Soundtrack"),
    def("music-gaming-100", C::MusicGaming, Gold, 100 * H, 0, "Eigener Soundtrack", "Your Own Soundtrack"),
    def("music-gaming-250", C::MusicGaming, Diamond, 250 * H, 0, "Filmreif", "Cinematic"),
    def("music-hidden-1", C::Hidden, Bronze, 10, 0, "Ohrwurm", "Earworm"),
    def("music-hidden-2", C::Hidden, Bronze, 5, 0, "Nachtschicht", "Night Shift"),
    def("music-hidden-3", C::Hidden, Silver, 1, 0, "Alte Liebe", "Old Flame"),
    def("music-hidden-4", C::Hidden, Silver, 1, 0, "Dauerbeschallung", "Wall of Sound"),
    def("app-days-7", C::AppDays, Bronze, 7, 0, "Eingezogen", "Moved In"),
    def("app-days-30", C::AppDays, Silver, 30, 0, "Eingelebt", "Settled"),
    def("app-days-100", C::AppDays, Gold, 100, 0, "Zuhause", "At Home"),
    def("app-days-365", C::AppDays, Diamond, 365, 0, "DARKCORE-Veteran", "DARKCORE Veteran"),
    def("areas-5", C::Areas, Bronze, 5, 0, "Umgesehen", "Looked Around"),
    def("areas-10", C::Areas, Silver, 10, 0, "Ortskundig", "Knows the Way"),
    def("areas-15", C::Areas, Gold, 15, 0, "Alles gesehen", "Seen It All"),
    def("collection-10", C::Collection, Bronze, 10, 0, "Trophäenregal", "Trophy Shelf"),
    def("collection-25", C::Collection, Silver, 25, 0, "Trophäenjäger", "Trophy Hunter"),
    def("collection-50", C::Collection, Gold, 50, 0, "Vitrine", "Display Case"),
    def("collection-75", C::Collection, Diamond, 75, 0, "Schatzkammer", "Treasure Vault"),
    def("collection-100", C::Collection, Diamond, 100, 0, "Lebende Legende", "Living Legend"),
    def("quiz-5", C::Quiz, Bronze, 5, 0, "Quizfreund", "Quiz Fan"),
    def("quiz-25", C::Quiz, Silver, 25, 0, "Ratefuchs", "Quick Thinker"),
    def("quiz-100", C::Quiz, Gold, 100, 0, "Quizmaster", "Quizmaster"),
    def("quiz-perfect-1", C::QuizPerfect, Silver, 1, 0, "Volle Punktzahl", "Full Marks"),
    def("quiz-perfect-10", C::QuizPerfect, Gold, 10, 0, "Allwissend", "Omniscient"),
    def("tasks-10", C::Tasks, Bronze, 10, 0, "Abgehakt", "Ticked Off"),
    def("tasks-50", C::Tasks, Silver, 50, 0, "Macher", "Doer"),
    def("tasks-200", C::Tasks, Gold, 200, 0, "Projektleiter", "Project Lead"),
    def("command-10", C::Command, Bronze, 10, 0, "Automatisiert", "Automated"),
    def("command-100", C::Command, Silver, 100, 0, "Kommandozentrale", "Command Centre"),
    def("mods-5", C::Mods, Bronze, 5, 0, "Bastler", "Tinkerer"),
    def("mods-25", C::Mods, Silver, 25, 0, "Mod-Werkstatt", "Mod Workshop"),
    def("wishes-3", C::Wishes, Bronze, 3, 0, "Auf dem Zettel", "On the List"),
    def("wishes-10", C::Wishes, Bronze, 10, 0, "Vorfreude", "Looking Forward"),
    def("app-hidden-1", C::Hidden, Silver, 1, 0, "Kernschmelze", "Meltdown"),
    def("app-hidden-2", C::Hidden, Silver, 1, 0, "Cheatcode", "Cheat Code"),
    def("app-hidden-3", C::Hidden, Bronze, 10, 0, "Großer Rundgang", "Grand Tour"),
];

impl Def {
    pub fn group(&self) -> Group {
        match self.category {
            C::MusicTotal | C::Artist | C::Album | C::Song | C::Artists | C::MusicStreak | C::MusicGaming | C::MusicDays | C::MusicMonths | C::Albums | C::Songs => {
                Group::Music
            }
            C::AppDays | C::Areas | C::Collection | C::Quiz | C::QuizPerfect | C::Tasks | C::Command | C::Mods | C::Wishes => Group::App,
            _ if self.id.starts_with("music-") => Group::Music,
            _ if self.id.starts_with("app-") => Group::App,
            _ => Group::Games,
        }
    }

    /// Seltenheit für die Anzeige
    fn rarity(&self) -> Tier {
        if self.category == C::Hidden { Tier::Secret } else { self.tier }
    }

    /// An wie vielen verschiedenen Tagen muss man dafür mindestens etwas tun?
    fn min_days(&self) -> i64 {
        let n = self.target;
        let by_target = match self.category {
            C::Game | C::Total => n / DAY_CAP,
            C::MusicTotal | C::Artist | C::Album | C::MusicGaming => n / MUSIC_DAY_CAP,
            C::Song => n / MUSIC_SONG_DAY_CAP,
            C::Days | C::Streak | C::Afterwork | C::Long | C::MusicDays | C::MusicStreak | C::AppDays => n,
            C::Weekend | C::Weeks => n * 7,
            C::MusicMonths => (n - 1) * 30,
            C::Rediscover => REDISCOVER_DAYS,
            C::Quiz | C::QuizPerfect => n / QUIZ_DAY_CAP as i64,
            C::Tasks => n / TASK_DAY_CAP as i64,
            C::Command => n / COMMAND_DAY_CAP as i64,
            _ => 1,
        };
        by_target.max(self.days)
    }

    /// Rangpunkte: Grundwert der Schwierigkeit, +50 % für Langzeit-Erfolge (mindestens 30 verschiedene Tage),
    /// +10 für versteckte. Mehr Stellschrauben gibt es nicht (docs/RANKS.md).
    pub fn rp(&self) -> i64 {
        let base = match self.tier {
            Bronze => 10,
            Silver => 25,
            Gold => 60,
            Diamond | Tier::Secret => 150,
        };
        let long = if self.min_days() >= 30 { base / 2 } else { 0 };
        base + long + if self.category == C::Hidden { 10 } else { 0 }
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
            (C::Hidden, "hidden-7") => tr!("An Halloween gespielt (31. Oktober, ab 15 Minuten)", "Played on Halloween (31 October, 15 minutes or more)").into(),
            (C::Hidden, "hidden-8") => tr!("An einem Freitag, dem 13., gespielt (ab 15 Minuten)", "Played on a Friday the 13th (15 minutes or more)").into(),
            (C::Hidden, "hidden-9") => tr!("Nach mindestens einem Jahr Pause zu einem Spiel zurückgekehrt", "Returned to a game after a break of at least a year").into(),
            (C::Hidden, "hidden-10") => tr!("Zu jeder der 24 Stunden des Tages schon einmal losgespielt", "Started playing at least once in each of the 24 hours of the day").into(),
            (C::Hidden, "hidden-11") => tr!("1337 Minuten in einem Spiel", "1337 minutes in one game").into(),
            (C::Hidden, "hidden-12") => tr!("Ein Spiel frühestens ein Jahr nach dem ersten Start durchgespielt", "Completed a game at least a year after first starting it").into(),
            (C::Hidden, "music-hidden-3") => tr!("Einen Künstler nach mindestens 180 Tagen Pause wieder gehört", "Listened to an artist again after a break of at least 180 days").into(),
            (C::Hidden, "music-hidden-4") => tr!("8 Stunden Musik an einem Tag", "8 hours of music in one day").into(),
            (C::Hidden, "app-hidden-1") => tr!("Den eigenen Rang zehnmal schnell hintereinander angeklickt", "Clicked your own rank ten times in quick succession").into(),
            (C::Hidden, "app-hidden-2") => tr!("Den berühmtesten Cheatcode der Welt eingegeben", "Entered the most famous cheat code in the world").into(),
            (C::Hidden, "app-hidden-3") => tr!("10 Bereiche von DARKCORE an einem Tag geöffnet", "Opened 10 areas of DARKCORE in one day").into(),
            (C::Genres, _) => trf!("Spiele aus {n} verschiedenen Genres gespielt (je Spiel zählen höchstens 2)", "Played games from {n} different genres (up to 2 per game count)"),
            (C::Fresh, _) => trf!("{n} neue Spiele innerhalb von 30 Tagen angefangen (ab deinem zweiten Monat)", "Started {n} new games within 30 days (from your second month on)"),
            (C::Long, _) if n == 1 => tr!("3 Stunden am Stück aktiv gespielt", "Actively played for 3 hours in one go").into(),
            (C::Long, _) => trf!("{n}-mal 3 Stunden am Stück aktiv gespielt", "Actively played for 3 hours in one go, {n} times"),
            (C::Days, _) => trf!("An {n} verschiedenen Tagen gespielt (je ab 15 Minuten)", "Played on {n} different days (15 minutes or more each)"),
            (C::Weeks, _) => trf!("{n} Wochen in Folge gespielt (je an mindestens 2 Tagen)", "Played {n} weeks in a row (on at least 2 days each)"),
            (C::Weekend, _) => trf!("An {n} Wochenenden gespielt (je ab 15 Minuten)", "Played on {n} weekends (15 minutes or more each)"),
            (C::Afterwork, _) => trf!("An {n} Werktagen zwischen 17 und 22 Uhr losgespielt", "Started playing between 5 and 10 pm on {n} weekdays"),
            (C::Loyal, _) => trf!("Einem Spiel {n} Tage lang treu geblieben, an mindestens {d} Spieltagen", "Stayed loyal to one game for {n} days, playing on at least {d} of them"),
            (C::Rediscover, _) => trf!("{n}-mal nach mindestens 30 Tagen Pause zu einem Spiel zurückgekehrt", "Returned to a game after a break of at least 30 days, {n} times"),
            (C::Library, _) => trf!("{n} Spiele in deiner Bibliothek (von Hand hinzugefügte zählen, sobald du sie gespielt hast)", "{n} games in your library (manually added ones count once you have played them)"),
            (C::Perfect, _) if n == 1 => tr!("Ein durchgespieltes Spiel als „100 % geschafft“ markiert (ab 2 Stunden Spielzeit)", "Marked a completed game as “100% done” (2 hours of playtime or more)").into(),
            (C::Perfect, _) => trf!("{n} durchgespielte Spiele als „100 % geschafft“ markiert (je ab 2 Stunden Spielzeit)", "Marked {n} completed games as “100% done” (2 hours of playtime or more each)"),
            (C::MusicDays, _) => trf!("An {n} verschiedenen Tagen Musik gehört (je ab 15 Minuten)", "Listened to music on {n} different days (15 minutes or more each)"),
            (C::MusicMonths, _) => trf!("Einen Künstler in {n} verschiedenen Monaten gehört (je ab 30 Minuten)", "Listened to one artist in {n} different months (30 minutes or more each)"),
            (C::Albums, _) => trf!("{n} verschiedene Alben gehört (je ab 20 Minuten)", "Listened to {n} different albums (20 minutes or more each)"),
            (C::Songs, _) => trf!("{n} verschiedene Songs gehört", "Listened to {n} different songs"),
            (C::AppDays, _) => trf!("DARKCORE an {n} verschiedenen Tagen geöffnet (gezählt ab Version 1.20)", "Opened DARKCORE on {n} different days (counted from version 1.20 on)"),
            (C::Areas, _) => trf!("{n} verschiedene Bereiche von DARKCORE geöffnet (gezählt ab Version 1.20)", "Opened {n} different areas of DARKCORE (counted from version 1.20 on)"),
            (C::Collection, _) => trf!("{n} andere Erfolge freigeschaltet", "Unlocked {n} other achievements"),
            (C::Quiz, _) => trf!("{n} Quizrunden gespielt (höchstens 3 am Tag zählen)", "Played {n} quiz rounds (up to 3 a day count)"),
            (C::QuizPerfect, _) if n == 1 => tr!("Eine Quizrunde ohne Fehler geschafft", "Finished a quiz round without a mistake").into(),
            (C::QuizPerfect, _) => trf!("{n} Quizrunden ohne Fehler geschafft (höchstens 3 am Tag zählen)", "Finished {n} quiz rounds without a mistake (up to 3 a day count)"),
            (C::Tasks, _) => trf!("{n} Aufgaben in deinen Projekten erledigt (höchstens 10 am Tag zählen)", "Completed {n} tasks in your projects (up to 10 a day count)"),
            (C::Command, _) => trf!("{n} COMMAND-Aktionen ausgeführt (höchstens 5 am Tag zählen)", "Ran {n} COMMAND actions (up to 5 a day count)"),
            (C::Mods, _) => trf!("{n} Mods mit dem Mod Manager installiert", "Installed {n} mods with the Mod Manager"),
            (C::Wishes, _) => trf!("{n} Spiele auf deiner Wunschliste", "{n} games on your wishlist"),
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

/// Was außer den Sitzungen in die Spiele-Erfolge einfließt
#[derive(Default)]
struct Extra {
    /// Durchgespielt mit Zeitpunkt aus dem Backlog
    completed: Vec<(i64, DateTime<Utc>)>,
    /// Als „100 % geschafft“ markiert
    perfect: Vec<(i64, DateTime<Utc>)>,
    genres: HashMap<i64, Vec<usize>>,
    /// Spiele der Bibliothek: Kennung, hinzugefügt am, vom Launcher bestätigt?
    library: Vec<(i64, DateTime<Utc>, bool)>,
}

/// Zeitpunkte je Bereich: Der n-te Eintrag schaltet die Stufe n frei. Versteckte haben je ihre eigene Liste.
#[derive(Default)]
struct Events(HashMap<(Category, &'static str), Vec<DateTime<Utc>>>);

impl Events {
    fn key(d: &Def) -> (Category, &'static str) {
        (d.category, if d.category == C::Hidden { d.id } else { "" })
    }
    fn push(&mut self, c: Category, at: DateTime<Utc>) {
        self.0.entry((c, "")).or_default().push(at);
    }
    fn hidden(&mut self, id: &'static str, at: DateTime<Utc>) {
        self.0.entry((C::Hidden, id)).or_default().push(at);
    }
    fn len(&self, c: Category) -> i64 {
        self.0.get(&(c, "")).map_or(0, |l| l.len() as i64)
    }
    fn state(&self, d: &Def) -> State {
        let list = self.0.get(&Self::key(d)).map_or(&[][..], |l| l);
        State { id: d.id, value: list.len() as i64, days: 0, game: None, at: list.get(d.target as usize - 1).copied(), subject: None, art: None }
    }
}

/// Bereiche, die beim Durchgehen der Sitzungen Stufe für Stufe verglichen werden (alle anderen laufen über Events)
fn by_value(d: &Def) -> bool {
    match d.category {
        C::Game | C::Total | C::Games | C::Sessions | C::Streak | C::Launchers | C::Loyal => true,
        C::MusicTotal | C::Artist | C::Album | C::Song | C::Artists | C::MusicStreak | C::MusicGaming | C::MusicMonths => true,
        C::Hidden => !matches!(d.id, "hidden-8" | "hidden-9" | "hidden-11" | "hidden-12" | "music-hidden-3" | "music-hidden-4") && d.group() != Group::App,
        _ => false,
    }
}

fn monday(day: NaiveDate) -> NaiveDate {
    day - Duration::days(i64::from(day.weekday().num_days_from_monday()))
}

/// Wochen in Folge, die mit `week` (einem Montag) enden
fn weeks_until(weeks: &HashMap<NaiveDate, i64>, mut week: NaiveDate) -> i64 {
    let mut n = 0;
    while weeks.get(&week).is_some_and(|d| *d >= WEEK_DAYS) {
        n += 1;
        week -= Duration::days(7);
    }
    n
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
    /// Davon gemessene aktive Zeit der laufenden Sitzung
    session_active: i64,
    first_at: Option<DateTime<Utc>>,
    first_day: Option<NaiveDate>,
    last_day: Option<NaiveDate>,
    played_at: Option<DateTime<Utc>>,
}

impl GameState {
    /// Tage vom ersten bis zum letzten Spieltag
    fn span(&self) -> i64 {
        self.first_day.zip(self.last_day).map_or(0, |(a, b)| (b - a).num_days())
    }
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
    /// Stunden des Tages, zu denen schon einmal losgespielt wurde
    hours: HashSet<u32>,
}

/// Erfolge, die es nur an bestimmten Tagen gibt: Kennung, erster Tag (Monat, Tag), Anzahl Tage.
/// Dieselben Tage stehen für die Oberfläche in src/features/season/seasons.ts.
const HOLIDAYS: [(&str, u32, u32, i64); 3] = [("hidden-5", 12, 24, 3), ("hidden-6", 12, 31, 2), ("hidden-7", 10, 31, 1)];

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
            (_, "hidden-10") => self.hours.len() as i64,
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

fn compute<Tz: TimeZone>(plays: &[Play], extra: &Extra, tz: &Tz, today: NaiveDate) -> Vec<State> {
    let mut plays: Vec<&Play> = plays.iter().filter(|p| p.secs > 0).collect();
    plays.sort_by_key(|p| (p.start, p.secs));

    let mut games: HashMap<i64, GameState> = HashMap::new();
    let mut day_total: HashMap<NaiveDate, i64> = HashMap::new();
    let mut day_game: HashMap<NaiveDate, HashMap<i64, i64>> = HashMap::new();
    let mut t = Totals::default();
    let mut unlocked: HashMap<&'static str, (DateTime<Utc>, Option<i64>)> = HashMap::new();
    let mut open: Vec<&Def> = CATALOG.iter().filter(|d| d.group() == Group::Games && by_value(d)).collect();
    let mut ev = Events::default();
    let mut weeks: HashMap<NaiveDate, i64> = HashMap::new();
    let (mut weekends, mut evenings, mut genres_seen, mut unlucky) = (HashSet::new(), HashSet::new(), HashSet::new(), HashSet::new());
    let mut fresh: Vec<DateTime<Utc>> = Vec::new();
    let begin = plays.first().map(|p| p.start);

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
            g.session_active = 0;
            g.session_holiday = Default::default();
            g.session_start = Some(p.start);
        }
        g.cursor = Some(end);
        g.first_at.get_or_insert(p.start);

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
        if p.active.is_some() {
            let before = g.session_active;
            g.session_active += raw;
            if before < LONG_SESSION && g.session_active >= LONG_SESSION {
                ev.push(C::Long, end);
            }
        }
        if *dg >= MIN_SESSION {
            g.days.insert(day);
            g.first_day.get_or_insert(day);
            g.last_day = Some(day);
        }
        if *dt >= MIN_SESSION && t.days.insert(day) {
            t.streak = t.streak.max(streak_around(&t.days, day));
            ev.push(C::Days, end);
            let week = monday(day);
            if day.weekday().num_days_from_monday() >= 5 && weekends.insert(week) {
                ev.push(C::Weekend, end);
            }
            *weeks.entry(week).or_default() += 1;
            if weeks_until(&weeks, week) > ev.len(C::Weeks) {
                ev.push(C::Weeks, end);
            }
            if day.day() == 13 && day.weekday() == Weekday::Fri && unlucky.insert(day) {
                ev.hidden("hidden-8", end);
            }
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
            t.hours.insert(local.hour());
            if (17..22).contains(&local.hour()) && local.weekday().num_days_from_monday() < 5 && evenings.insert(local.date_naive()) {
                ev.push(C::Afterwork, end);
            }
            let pause = g.before.map_or(0, |b| (started - b).num_days());
            if pause >= COMEBACK_DAYS {
                t.comeback += 1;
            }
            if pause >= REDISCOVER_DAYS {
                ev.push(C::Rediscover, end);
            }
            if pause >= CAPSULE_DAYS {
                ev.hidden("hidden-9", end);
            }
        }
        if g.secs >= MIN_GAME {
            if !g.played {
                g.played = true;
                g.played_at = Some(end);
                t.games += 1;
                for genre in extra.genres.get(&p.game).into_iter().flatten() {
                    if genres_seen.insert(*genre) {
                        ev.push(C::Genres, end);
                    }
                }
                if begin.is_some_and(|b| end - b >= Duration::days(FRESH_DAYS)) {
                    fresh.retain(|at| end - *at < Duration::days(FRESH_DAYS));
                    fresh.push(end);
                    if fresh.len() as i64 > ev.len(C::Fresh) {
                        ev.push(C::Fresh, end);
                    }
                }
            }
            if let Some(l) = launcher(&p.source) {
                t.launchers.insert(l.to_string());
            }
        }
        if g.secs >= MIN_COMPLETED && g.completable_at.is_none() {
            g.completable_at = Some(end);
        }
        if g.secs >= LEET && g.secs - credit < LEET {
            ev.hidden("hidden-11", end);
        }
        t.variety = t.variety.max(that_day.values().filter(|s| **s >= MIN_GAME).count() as i64);
        let (game_secs, game_days, game_span) = (g.secs, g.days.len() as i64, g.span());

        open.retain(|d| {
            let (value, days, game) = match d.category {
                C::Game => (game_secs, game_days, Some(p.game)),
                C::Loyal => (game_span, game_days, Some(p.game)),
                _ => {
                    let (v, n) = t.value(d);
                    (v, n, None)
                }
            };
            let hit = value >= d.target && days >= d.days;
            if hit {
                unlocked.insert(d.id, (t.holiday(d.id).unwrap_or(end), game));
            }
            !hit
        });
    }

    // Durchgespielt: gilt, sobald beides erfüllt ist (Backlog-Status und genug Spielzeit)
    let finished = |list: &[(i64, DateTime<Utc>)]| {
        let mut done: Vec<(DateTime<Utc>, i64)> = list.iter().filter_map(|(id, at)| Some(((*at).max(games.get(id)?.completable_at?), *id))).collect();
        done.sort();
        let mut counted = HashSet::new();
        done.retain(|(_, id)| counted.insert(*id));
        done
    };
    let done = finished(&extra.completed);
    let perfect = finished(&extra.perfect);
    if let Some((at, _)) = done.iter().find(|(at, id)| games[id].first_at.is_some_and(|f| *at - f >= Duration::days(CAPSULE_DAYS))) {
        ev.hidden("hidden-12", *at);
    }
    // Bibliothek: vom Launcher bestätigte Spiele ab dem Hinzufügen, alle anderen erst, wenn sie gespielt sind
    let mut shelf: Vec<DateTime<Utc>> = extra
        .library
        .iter()
        .filter_map(|(id, added, known)| if *known { Some(*added) } else { games.get(id)?.played_at.map(|at| at.max(*added)) })
        .collect();
    shelf.sort();
    shelf.into_iter().for_each(|at| ev.push(C::Library, at));

    CATALOG
        .iter()
        .filter(|d| d.group() == Group::Games)
        .map(|d| {
            let finished = match d.category {
                C::Completed => Some(&done),
                C::Perfect => Some(&perfect),
                _ => None,
            };
            if !by_value(d) && finished.is_none() {
                let mut s = ev.state(d);
                // Offene Serien-Erfolge zeigen die aktuelle Serie, nicht den Rekord
                if d.category == C::Weeks && s.at.is_none() {
                    let week = monday(today);
                    s.value = weeks_until(&weeks, week).max(weeks_until(&weeks, week - Duration::days(7)));
                }
                return s;
            }
            let (value, days, best) = match d.category {
                C::Loyal => games
                    .iter()
                    .map(|(id, g)| (g.span(), g.days.len() as i64, Some(*id)))
                    .max_by(|a, b| percent_of(d, a.0, a.1).total_cmp(&percent_of(d, b.0, b.1)).then(a.0.cmp(&b.0)).then(b.2.cmp(&a.2)))
                    .unwrap_or((0, 0, None)),
                C::Game => games
                    .iter()
                    .map(|(id, g)| (g.secs, g.days.len() as i64, Some(*id)))
                    .max_by(|a, b| percent_of(d, a.0, a.1).total_cmp(&percent_of(d, b.0, b.1)).then(a.0.cmp(&b.0)).then(b.2.cmp(&a.2)))
                    .unwrap_or((0, 0, None)),
                C::Completed | C::Perfect => (finished.map_or(0, |l| l.len() as i64), 0, None),
                // Offene Serien-Erfolge zeigen die aktuelle Serie, nicht den Rekord
                C::Streak if !unlocked.contains_key(d.id) => (current_streak(&t.days, today), 0, None),
                _ => {
                    let (v, n) = t.value(d);
                    (v, n, None)
                }
            };
            let hit = match finished {
                Some(list) => list.get(d.target as usize - 1).map(|(at, id)| (*at, Some(*id))),
                None => unlocked.get(d.id).copied(),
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

/// Künstler über längere Zeit: Monate mit genug Hörzeit und wann zuletzt gehört
#[derive(Default)]
struct ArtistTime {
    month: (i32, u32),
    secs: i64,
    months: i64,
    last: Option<DateTime<Utc>>,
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
    let mut times: HashMap<String, ArtistTime> = HashMap::new();
    let mut m = MusicTotals::default();
    let mut unlocked: HashMap<&'static str, MusicHit> = HashMap::new();
    let mut open: Vec<&Def> = CATALOG.iter().filter(|d| d.group() == Group::Music && by_value(d)).collect();
    let mut ev = Events::default();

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
        let end = l.start + Duration::seconds(credit);
        if day_secs >= MUSIC_MARATHON && day_secs - credit < MUSIC_MARATHON {
            ev.hidden("music-hidden-4", end);
        }
        let earworm = *plays;
        m.secs += credit;
        if l.gaming {
            m.gaming += credit;
        }
        let artist_key = l.artist.to_lowercase();
        let time = times.entry(artist_key.clone()).or_default();
        let artist = artists.entry(artist_key).or_default();
        let before = artist.value;
        if !l.artist.trim().is_empty() {
            if before >= MIN_ARTIST && time.last.is_some_and(|at| l.start - at >= Duration::days(OLD_LOVE_DAYS)) {
                ev.hidden("music-hidden-3", end);
            }
            let month = (day.year(), day.month());
            if time.month != month {
                (time.month, time.secs) = (month, 0);
            }
            if time.secs < MIN_ARTIST_MONTH && time.secs + credit >= MIN_ARTIST_MONTH {
                time.months += 1;
            }
            time.secs += credit;
            time.last = Some(end);
        }
        let months = time.months;
        artist.value += credit;
        let artist_secs = artist.value;
        artist.name.clone_from(&l.artist);
        if before < MIN_ARTIST && artist.value >= MIN_ARTIST && !l.artist.trim().is_empty() {
            m.artists += 1;
        }
        let mut album_secs = 0;
        if !l.album.trim().is_empty() {
            let album = albums.entry(format!("{}|{}", l.album.to_lowercase(), l.artist.to_lowercase())).or_default();
            if album.value < MIN_ALBUM && album.value + credit >= MIN_ALBUM {
                ev.push(C::Albums, end);
            }
            album.value += credit;
            album_secs = album.value;
            album.name = format!("{} · {}", l.album, l.artist);
            album.art = l.art.clone().or(album.art.take());
        }
        let song = songs.entry(song_key).or_default();
        if song.value == 0 {
            ev.push(C::Songs, end);
        }
        song.value += 1;
        let song_plays = song.value;
        song.name = format!("{} – {}", l.title, l.artist);
        song.art = l.art.clone().or(song.art.take());
        if day_secs >= MIN_MUSIC_DAY && m.days.insert(day) {
            m.streak = m.streak.max(streak_around(&m.days, day));
            ev.push(C::MusicDays, end);
        }
        m.earworm = m.earworm.max(earworm);
        if local.hour() < 4 {
            let night = day_night.entry(day).or_default();
            *night += credit;
            if *night >= MIN_MUSIC_DAY {
                m.night.insert(day);
            }
        }

        open.retain(|d| {
            // Läuft je Song für jeden offenen Erfolg: Texte erst zusammensetzen, wenn einer erreicht ist
            let value = match d.category {
                C::MusicMonths => months,
                C::Artist => artist_secs,
                C::Album => album_secs,
                C::Song => song_plays,
                _ => m.value(d),
            };
            let hit = value >= d.target;
            if hit {
                let of = |t: &Tally| (Some(t.name.clone()), t.art.clone());
                let (subject, art) = match d.category {
                    C::MusicMonths | C::Artist => (Some(l.artist.clone()), None),
                    C::Album => of(&albums[&format!("{}|{}", l.album.to_lowercase(), l.artist.to_lowercase())]),
                    C::Song => of(&songs[&format!("{}|{}", l.title.to_lowercase(), l.artist.to_lowercase())]),
                    _ => (None, None),
                };
                unlocked.insert(d.id, (end, subject, art));
            }
            !hit
        });
    }
    let faithful = times.iter().max_by(|a, b| a.1.months.cmp(&b.1.months).then_with(|| b.0.cmp(a.0))).filter(|(_, t)| t.months > 0);
    let faithful = faithful.map(|(key, t)| Tally { value: t.months, name: artists[key].name.clone(), art: None });

    CATALOG
        .iter()
        .filter(|d| d.group() == Group::Music)
        .map(|d| {
            if !by_value(d) {
                return ev.state(d);
            }
            let best = match d.category {
                C::MusicMonths => faithful.as_ref(),
                C::Artist => best_of(&artists),
                C::Album => best_of(&albums),
                C::Song => best_of(&songs),
                _ => None,
            };
            let value = match (d.category, best) {
                (C::Artist | C::Album | C::Song | C::MusicMonths, b) => b.map_or(0, |t| t.value),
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

/// Bereiche der App, die für „Umgesehen“ zählen (wie in src/app/navigation.ts)
pub const AREAS: [&str; 17] = [
    "dashboard", "statistics", "achievements", "games", "discover", "mods", "launchers", "monitor", "performance", "music", "quiz", "watchdog", "tools",
    "projects", "command", "customization", "settings",
];
/// Easter Eggs: Kennung in `app_use` und Erfolg
const EGGS: [(&str, &str); 2] = [("egg:core", "app-hidden-1"), ("egg:konami", "app-hidden-2")];

/// Ein Bereich wurde bei sichtbarem Fenster geöffnet (je Tag und Bereich ein Eintrag).
pub fn record_use(db: &Database, area: &str, now: DateTime<Utc>) -> AppResult<()> {
    if !AREAS.contains(&area) && !EGGS.iter().any(|e| e.0 == area) {
        return Err(AppError::Invalid(tr!("Unbekannter Bereich", "Unknown area").into()));
    }
    let day = now.with_timezone(&chrono::Local).format("%Y-%m-%d").to_string();
    db.with(|c| c.execute("INSERT OR IGNORE INTO app_use (day, area, first_at) VALUES (?1, ?2, ?3)", params![day, area, iso(now)]))?;
    Ok(())
}

/// Höchstens `cap` je Tag (Ortszeit)
fn capped(list: Vec<DateTime<Utc>>, cap: usize) -> impl Iterator<Item = DateTime<Utc>> {
    let mut per_day: HashMap<NaiveDate, usize> = HashMap::new();
    list.into_iter().filter(move |at| {
        let n = per_day.entry(at.with_timezone(&chrono::Local).date_naive()).or_default();
        *n += 1;
        *n <= cap
    })
}

/// DARKCORE-Erfolge. `others`: Zeitpunkte aller anderen freigeschalteten Erfolge (für die Sammlung).
fn compute_app(db: &Database, mut others: HashMap<String, DateTime<Utc>>) -> AppResult<Vec<State>> {
    let times = |sql: &str| -> AppResult<Vec<DateTime<Utc>>> {
        let raw: Vec<String> = db.with(|c| c.prepare(sql)?.query_map([], |r| r.get(0))?.collect())?;
        let mut list: Vec<_> = raw.iter().filter_map(|s| parse_iso(s)).collect();
        list.sort();
        Ok(list)
    };
    let mut ev = Events::default();
    for (c, cap, sql) in [
        (C::Quiz, QUIZ_DAY_CAP, "SELECT played_at FROM quiz_runs WHERE total >= 5"),
        (C::QuizPerfect, QUIZ_DAY_CAP, "SELECT played_at FROM quiz_runs WHERE total >= 5 AND score = total"),
        (C::Tasks, TASK_DAY_CAP, "SELECT completed_at FROM prj_tasks WHERE status = 'done' AND completed_at IS NOT NULL"),
        (C::Command, COMMAND_DAY_CAP, "SELECT finished_at FROM cmd_runs WHERE status = 'ok' AND finished_at IS NOT NULL"),
        (C::Mods, usize::MAX, "SELECT installed_at FROM mod_info WHERE installed_at IS NOT NULL"),
        (C::Wishes, usize::MAX, "SELECT wish_at FROM catalog_games WHERE wish_at IS NOT NULL"),
    ] {
        capped(times(sql)?, cap).for_each(|at| ev.push(c, at));
    }
    let used: Vec<(String, String, String)> =
        db.with(|c| c.prepare("SELECT day, area, first_at FROM app_use ORDER BY first_at")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect())?;
    let (mut areas, mut days): (HashSet<&str>, HashMap<&str, i64>) = Default::default();
    for (day, area, at) in &used {
        let Some(at) = parse_iso(at) else { continue };
        if let Some((_, id)) = EGGS.iter().find(|e| e.0 == area) {
            ev.hidden(id, at);
            continue;
        }
        if areas.insert(area) {
            ev.push(C::Areas, at);
        }
        let n = days.entry(day).or_default();
        *n += 1;
        if *n == 1 {
            ev.push(C::AppDays, at);
        }
        // Der Rundgang zählt Bereiche an einem Tag, nicht Tage
        if *n > ev.0.get(&(C::Hidden, "app-hidden-3")).map_or(0, |l| l.len() as i64) {
            ev.hidden("app-hidden-3", at);
        }
    }
    let of_app: Vec<&Def> = CATALOG.iter().filter(|d| d.group() == Group::App).collect();
    let mut out: Vec<State> = of_app.iter().filter(|d| d.category != C::Collection).map(|d| ev.state(d)).collect();
    for s in &out {
        if let Some(at) = s.at {
            others.insert(s.id.into(), at);
        }
    }
    let mut others: Vec<_> = others.into_values().collect();
    others.sort();
    others.into_iter().for_each(|at| ev.push(C::Collection, at));
    out.extend(of_app.iter().filter(|d| d.category == C::Collection).map(|d| ev.state(d)));
    Ok(out)
}

/// `keep`: Auch zählen, was gespeichert ist, sich aber nicht mehr belegen lässt (nicht beim Neu-Berechnen).
fn load(db: &Database, keep: bool) -> AppResult<Vec<State>> {
    let mut states = load_sessions(db)?;
    let mut others: HashMap<String, DateTime<Utc>> = HashMap::new();
    if keep {
        for (id, u) in unlocks(db)? {
            if CATALOG.iter().any(|d| d.id == id && d.category != C::Collection) {
                others.extend(parse_iso(&u.at).map(|at| (id, at)));
            }
        }
    }
    for s in &states {
        if let Some(at) = s.at {
            others.entry(s.id.to_string()).or_insert(at);
        }
    }
    states.extend(compute_app(db, others)?);
    Ok(states)
}

fn load_extra(db: &Database) -> AppResult<Extra> {
    type Marked = Vec<(i64, Option<String>)>;
    let marked = |sql: &str| -> AppResult<Vec<(i64, DateTime<Utc>)>> {
        let raw: Marked = db.with(|c| c.prepare(sql)?.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())?;
        Ok(raw.into_iter().map(|(id, at)| (id, at.as_deref().and_then(parse_iso).unwrap_or(DateTime::UNIX_EPOCH))).collect())
    };
    let mut genres: HashMap<i64, Vec<usize>> = HashMap::new();
    db.with(|c| {
        // Zuerst die eigenen Kategorien, dann die Genres aus dem Shop
        let mut stmt = c.prepare(
            "SELECT COALESCE(g.parent_id, g.id), k.name FROM games g
             JOIN game_categories gc ON gc.game_id = g.id JOIN categories k ON k.id = gc.category_id ORDER BY g.id, k.name",
        )?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))? {
            let (id, name) = row?;
            genres::add(genres.entry(id).or_default(), genres::by_name(&name));
        }
        let mut stmt = c.prepare(
            "SELECT COALESCE(g.parent_id, g.id), json_extract(k.data, '$.tags') FROM games g
             JOIN catalog_games k ON k.id = g.catalog_id WHERE json_valid(k.data) ORDER BY g.id",
        )?;
        for row in stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?)))? {
            let (id, tags) = row?;
            let tags: Vec<(u32, u32)> = tags.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            tags.iter().for_each(|(t, _)| genres::add(genres.entry(id).or_default(), genres::by_tag(*t)));
        }
        Ok(())
    })?;
    let library: Vec<(i64, String, String)> = db.with(|c| {
        c.prepare("SELECT id, created_at, source FROM games WHERE parent_id IS NULL AND track = 1")?.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect()
    })?;
    Ok(Extra {
        completed: marked("SELECT COALESCE(parent_id, id), backlog_updated_at FROM games WHERE backlog_status = 'completed'")?,
        perfect: marked("SELECT COALESCE(parent_id, id), perfect_at FROM games WHERE backlog_status = 'completed' AND perfect_at IS NOT NULL")?,
        genres,
        library: library.into_iter().filter_map(|(id, at, source)| Some((id, parse_iso(&at)?, launcher(&source).is_some()))).collect(),
    })
}

fn load_sessions(db: &Database) -> AppResult<Vec<State>> {
    type Raw = (i64, String, String, i64, Option<i64>);
    let raw: Vec<Raw> = db.with(|c| {
        let mut stmt = c.prepare(
            // Nur automatisch Erfasstes; Programme mit abgeschalteter Erfassung sind keine Spiele
            "SELECT COALESCE(g.parent_id, g.id), g.source, s.started_at, s.duration_secs, s.active_secs
             FROM play_sessions s JOIN games g ON g.id = s.game_id
             WHERE s.source = 'tracked' AND s.duration_secs > 0 AND g.track = 1",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))?;
        rows.collect()
    })?;
    let plays: Vec<Play> = raw
        .into_iter()
        .filter_map(|(game, source, s, secs, active)| Some(Play { game, source, start: parse_iso(&s)?, secs, active }))
        .collect();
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
    let mut states = compute(&plays, &load_extra(db)?, &chrono::Local, today);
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
        ranks::award(&tx, Utc::now())?;
        tx.commit()?;
        Ok(new)
    })
}

/// Neu erreichte Erfolge speichern. Gibt ihre Namen zurück.
pub fn sync(db: &Database) -> AppResult<Vec<&'static str>> {
    let _guard = SYNC.lock().unwrap_or_else(|e| e.into_inner());
    Ok(store(db, &load(db, true)?)?.into_iter().map(name_of).collect())
}

/// Auf Wunsch des Nutzers: alles neu aus den vorhandenen Daten. Nicht mehr belegte Erfolge fallen weg,
/// ihre Rangpunkte bleiben im Punktebuch (ein Rang geht nie verloren).
pub fn recompute(db: &Database) -> AppResult<()> {
    let _guard = SYNC.lock().unwrap_or_else(|e| e.into_inner());
    let states = load(db, false)?;
    db.with(|c| {
        let tx = c.unchecked_transaction()?;
        ranks::award(&tx, Utc::now())?;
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

pub fn catalog() -> &'static [Def] {
    CATALOG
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
    /// Seltenheit (versteckte: `secret`)
    pub tier: Tier,
    /// Rangpunkte, die der Erfolg einmalig bringt
    pub rp: i64,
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
    list_of(db, load(db, true)?)
}

/// Nur diese Erfolge, für den Mini-Modus. Liest nur: Schaltete er selbst frei, bliebe die Mitteilung des Trackers aus.
/// Sind alle schon erreicht, muss nichts berechnet werden.
pub fn pinned(db: &Database, ids: &[String]) -> AppResult<Vec<Achievement>> {
    let done = unlocks(db)?;
    let wanted: Vec<&Def> = CATALOG.iter().filter(|d| ids.iter().any(|i| i == d.id)).collect();
    let states = if wanted.iter().all(|d| done.contains_key(d.id)) {
        wanted.iter().map(|d| State { id: d.id, value: d.target, days: d.days, game: None, at: None, subject: None, art: None }).collect()
    } else {
        load(db, true)?
    };
    let mut list = list_of(db, states)?;
    list.retain(|a| a.name.is_some() && ids.iter().any(|i| i == a.id));
    list.sort_by_key(|a| ids.iter().position(|i| i == a.id));
    Ok(list)
}

/// Neu Erreichtes speichern und alles anzeigen, mit nur einer Berechnung
pub fn sync_and_list(db: &Database) -> AppResult<Vec<Achievement>> {
    let states = {
        let _guard = SYNC.lock().unwrap_or_else(|e| e.into_inner());
        let states = load(db, true)?;
        store(db, &states)?;
        states
    };
    list_of(db, states)
}

fn list_of(db: &Database, states: Vec<State>) -> AppResult<Vec<Achievement>> {
    let mut states: HashMap<&str, State> = states.into_iter().map(|s| (s.id, s)).collect();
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
                tier: d.rarity(),
                rp: d.rp(),
                name: (!secret).then(|| d.name()),
                description: (!secret).then(|| d.description()),
                percent: open(percent),
                value: open(s.value),
                target: open(d.target),
                days: open(s.days),
                days_target: open(d.days),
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
/// DARKCORE-Erfolge stehen im Spiele-Rückblick.
pub fn unlocked_between(db: &Database, from: NaiveDate, to: NaiveDate, group: Group) -> AppResult<Vec<WeekUnlock>> {
    let unlocks = unlocks(db)?;
    let mut hits: Vec<(&str, WeekUnlock)> = CATALOG
        .iter()
        .filter(|d| (d.group() == Group::Music) == (group == Group::Music))
        .filter_map(|d| {
            let at = &unlocks.get(d.id)?.at;
            let day = parse_iso(at)?.with_timezone(&chrono::Local).date_naive();
            (day >= from && day <= to).then(|| (at.as_str(), WeekUnlock { id: d.id, name: d.name(), tier: d.rarity(), category: d.category }))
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
        compute(plays, &Extra::default(), &Utc, today.parse().unwrap()).into_iter().find(|s| s.id == id).unwrap()
    }
    /// `n` Tage hintereinander ab dem 1.1.2026, je `mins` Minuten ab 18 Uhr
    fn daily(game: i64, n: i64, mins: i64) -> Vec<Play> {
        (0..n).map(|i| play(game, t("2026-01-01T18:00:00Z") + Duration::days(i), mins)).collect()
    }

    #[test]
    fn ids_are_unique() {
        let ids: HashSet<_> = CATALOG.iter().map(|d| d.id).collect();
        assert_eq!((ids.len(), CATALOG.len()), (151, 151));
        assert_eq!([Group::Games, Group::Music, Group::App].map(|g| CATALOG.iter().filter(|d| d.group() == g).count()), [77, 45, 29]);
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
        let all = compute(&daily(1, 2, 90), &Extra { completed: vec![(1, when), (2, when)], ..Default::default() }, &Utc, "2026-01-03".parse().unwrap());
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
        assert!(at("2026-10-31T20:00:00Z", 20, "hidden-7").is_some());
        assert_eq!(at("2026-11-01T00:00:00Z", 60, "hidden-7"), None);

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

    #[test]
    fn long_term_habits() {
        // Montag, 5.1.2026: vier Wochen lang montags und samstags je 30 Minuten um 18 Uhr
        let start = t("2026-01-05T18:00:00Z");
        let p: Vec<Play> = (0..4).flat_map(|w| [0, 5].map(|d| play(1, start + Duration::days(7 * w + d), 30))).collect();
        assert_eq!(state(&p, "weeks-4").at, Some(start + Duration::days(26) + Duration::minutes(30)));
        assert_eq!((state(&p, "weekend-5").value, state(&p, "afterwork-10").value, state(&p, "days-30").value), (4, 4, 8));
        // Offene Stufe: aktuelle Serie, nach zwei Wochen Pause wieder 0
        assert_eq!(state_on(&p, "weeks-12", "2026-02-04").value, 4);
        assert_eq!(state_on(&p, "weeks-12", "2026-02-20").value, 0);
        // Nur ein Tag in der Woche reicht nicht
        let single: Vec<Play> = (0..6).map(|w| play(1, start + Duration::days(7 * w), 30)).collect();
        assert_eq!(state(&single, "weeks-4").value, 0);

        // Treue: 20 Spieltage im Abstand von 10 Tagen = 190 Tage
        let loyal: Vec<Play> = (0..20).map(|i| play(7, start + Duration::days(10 * i), 30)).collect();
        let s = state(&loyal, "loyal-180");
        assert_eq!((s.value, s.days, s.game, s.at.is_some()), (190, 20, Some(7), true));
        assert_eq!(state(&loyal[..19], "loyal-180").at, None);

        // Rückkehr nach 30 Tagen; Zeitkapsel erst nach einem Jahr
        let back = [play(1, start, 30), play(1, start + Duration::days(31), 30), play(1, start + Duration::days(400), 30)];
        assert_eq!(state(&back, "rediscover-3").value, 2);
        assert!(state(&back, "hidden-9").at.is_some() && state(&back[..2], "hidden-9").at.is_none());
    }

    #[test]
    fn long_sessions_need_measured_time() {
        let start = t("2026-01-01T12:00:00Z");
        let measured = |mins: i64| Play { active: Some(mins * 60), ..play(1, start, 240) };
        assert_eq!(state(&[play(1, start, 72 * 60)], "long-1").at, None, "ohne Messung");
        assert_eq!(state(&[measured(170)], "long-1").at, None);
        assert_eq!(state(&[measured(180)], "long-1").value, 1);
    }

    #[test]
    fn genres_fresh_games_and_more_secrets() {
        let start = t("2026-01-01T12:00:00Z");
        let genres = HashMap::from([(1, vec![0, 1]), (2, vec![1, 2]), (3, vec![5])]);
        let plays = [play(1, start, 30), play(2, start + Duration::days(1), 30), play(3, start + Duration::days(2), 10)];
        let all = compute(&plays, &Extra { genres, ..Default::default() }, &Utc, "2026-02-01".parse().unwrap());
        assert_eq!(all.iter().find(|s| s.id == "genres-3").unwrap().value, 3);

        // Im ersten Monat ist jedes Spiel neu, das zählt nicht
        let new = |from: i64| (0..3).map(|i| play(i, start + Duration::days(from + i * 5), 30)).collect::<Vec<_>>();
        assert_eq!(state(&new(0), "fresh-3").value, 0);
        let later: Vec<Play> = [play(9, start, 30)].into_iter().chain(new(40)).collect();
        assert!(state(&later, "fresh-3").at.is_some());

        assert!(state(&[play(1, t("2026-02-13T12:00:00Z"), 20)], "hidden-8").at.is_some());
        assert!(state(&[play(1, t("2026-01-13T12:00:00Z"), 20)], "hidden-8").at.is_none());
        let clock: Vec<Play> = (0..24).map(|h| play(1, start + Duration::hours(25 * h), 20)).collect();
        assert!(state(&clock, "hidden-10").at.is_some() && state(&clock[..23], "hidden-10").at.is_none());
        assert_eq!(state(&daily(1, 3, 446), "hidden-11").at, Some(t("2026-01-03T18:00:00Z") + Duration::minutes(446)));
        assert!(state(&daily(1, 3, 440), "hidden-11").at.is_none());
    }

    #[test]
    fn perfect_late_and_library() {
        let start = t("2026-01-01T12:00:00Z");
        let at = |d: i64| start + Duration::days(d);
        let extra = Extra {
            completed: vec![(1, at(400)), (2, at(5))],
            perfect: vec![(2, at(6)), (3, at(6))],
            library: vec![(1, at(0), true), (2, at(0), false), (3, at(0), false), (4, at(9), true)],
            ..Default::default()
        };
        let all = compute(&[play(1, start, 150), play(2, start, 150)], &extra, &Utc, "2027-06-01".parse().unwrap());
        let get = |id: &str| all.iter().find(|s| s.id == id).unwrap();
        assert_eq!((get("perfect-1").value, get("perfect-1").at, get("perfect-1").game), (1, Some(at(6)), Some(2)));
        assert_eq!(get("hidden-12").at, Some(at(400)));
        assert_eq!(get("library-10").value, 3, "von Hand hinzugefügt und nie gespielt zählt nicht");
    }

    #[test]
    fn app_achievements_come_from_real_entries() {
        let db = Database::open_in_memory().unwrap();
        let day = |d: u32, h: u32| Utc.with_ymd_and_hms(2026, 6, d, h, 0, 0).unwrap();
        for (i, area) in AREAS.iter().take(10).enumerate() {
            record_use(&db, area, day(1, 8 + (i % 4) as u32)).unwrap();
        }
        for d in 2..=7 {
            record_use(&db, "dashboard", day(d, 9)).unwrap();
            record_use(&db, "dashboard", day(d, 10)).unwrap();
        }
        assert!(record_use(&db, "erfunden", day(1, 9)).is_err());
        record_use(&db, "egg:konami", day(8, 9)).unwrap();
        // 8 fehlerfreie Runden an einem Tag: höchstens 3 zählen
        for _ in 0..8 {
            crate::db::quiz::finish(&db, "gaming", 10, 10, "2026-06-01T10:00:00Z").unwrap();
        }
        sync(&db).unwrap();
        let list = list(&db).unwrap();
        let get = |id: &str| list.iter().find(|a| a.id == id).unwrap();
        assert_eq!((get("app-days-7").value, get("app-days-7").percent, get("areas-10").percent), (7, 100, 100));
        assert_eq!((get("quiz-5").value, get("quiz-perfect-1").percent, get("quiz-perfect-10").value), (3, 100, 3));
        assert!(get("app-hidden-2").name.is_some() && get("app-hidden-3").name.is_some() && get("app-hidden-1").name.is_none());
        assert_eq!(get("collection-10").value, 6);
        assert_eq!(get("app-hidden-1").tier, Tier::Secret);
        let rank = crate::ranks::state(&db).unwrap();
        assert_eq!(rank.rp, list.iter().filter(|a| a.unlocked_at.is_some()).map(|a| a.rp).sum::<i64>());
        // Zweiter Abgleich und Neu-Berechnen ändern nichts an den Punkten
        sync(&db).unwrap();
        recompute(&db).unwrap();
        assert_eq!(crate::ranks::state(&db).unwrap(), rank);
    }

    /// Eichung: Wie lange brauchen verschiedene Spieler bis zu welchem Rang? (Tabelle in docs/RANKS.md)
    #[test]
    fn ranks_take_the_time_they_should() {
        use crate::ranks::{label, step_for, CORE, STEPS};
        // Name, Spieltage je Woche, Minuten je Spieltag, Spiele gleichzeitig, neues Spiel alle x Tage, durchgespielt jedes n-te, Musik in Stunden
        let types = [("Gelegentlich", 2, 90, 2, 45, 4, 0), ("Regelmäßig", 4, 120, 3, 30, 3, 0), ("Regelmäßig + Musik", 4, 120, 3, 30, 3, 2), ("Viel", 6, 210, 4, 18, 3, 0), ("Viel + Musik", 6, 210, 4, 18, 3, 3)];
        let begin = t("2026-01-05T18:00:00Z");
        let mut core = Vec::new();
        for (name, days, mins, parallel, every, nth, music) in types {
            let (mut plays, mut extra, mut listens) = (Vec::new(), Extra::default(), Vec::new());
            let mut open = Vec::new();
            for day in 0..365 * 6i64 {
                if day % 7 >= 7 - days {
                    let game = (day / every - (day / 7) % parallel).max(0);
                    let hour = [0, 0, -3, 1, 0, 2, 0][(day % 7) as usize];
                    plays.push(Play { active: Some(mins * 60), ..play(game, begin + Duration::days(day) + Duration::hours(hour), mins) });
                    open.push(begin + Duration::days(day));
                }
                if day % every == 0 {
                    let g = day / every;
                    extra.library.push((g, begin + Duration::days(day), true));
                    extra.genres.insert(g, vec![(g % 13) as usize]);
                    if g % nth == 0 {
                        extra.completed.push((g, begin + Duration::days(day + 2 * every)));
                    }
                }
                for i in 0..music * 15 {
                    let artist = (day / 20 + i % 7) % 400;
                    listens.push(listen(&format!("S{}", (day / 5 + i) % 900), &format!("A{artist}"), &format!("L{artist}"), begin + Duration::days(day) + Duration::minutes(4 * i), 4));
                }
            }
            let today = "2032-01-05".parse().unwrap();
            let mut states = compute(&plays, &extra, &Utc, today);
            states.extend(compute_music(&listens, &Utc, today));
            for d in CATALOG.iter().filter(|d| d.category == C::AppDays) {
                let mut s = states[0].clone();
                (s.id, s.at) = (d.id, open.get(d.target as usize - 1).copied());
                states.push(s);
            }
            let mut hits: Vec<_> = states.iter().filter_map(|s| s.at.map(|at| (at, s.id))).collect();
            hits.sort();
            for d in CATALOG.iter().filter(|d| d.category == C::Collection) {
                hits.extend(hits.get(d.target as usize - 1).map(|h| (h.0, d.id)));
            }
            hits.sort();
            let (mut rp, mut reached) = (0, vec![None; STEPS.len()]);
            for (at, id) in &hits {
                rp += CATALOG.iter().find(|d| d.id == *id).unwrap().rp();
                (0..=step_for(rp)).for_each(|s| {
                    reached[s].get_or_insert((*at - begin).num_days());
                });
            }
            let line: Vec<String> = (0..STEPS.len()).step_by(3).map(|s| format!("{} {}", label(s), reached[s].map_or("—".into(), |d| format!("{d} T")))).collect();
            println!("{name:<20} {rp:>5} RP  {}", line.join(" · "));
            for m in [1, 3, 6, 12, 24, 36] {
                let rp: i64 = hits.iter().filter(|h| h.0 <= begin + Duration::days(30 * m)).map(|h| CATALOG.iter().find(|d| d.id == h.1).unwrap().rp()).sum();
                print!("  {m} Mon. {rp}");
            }
            println!();
            core.push(reached[CORE]);
        }
        assert!(core.iter().flatten().all(|d| *d >= 365), "CORE braucht mehr als ein Jahr: {core:?}");
        assert!(core[3].is_some_and(|d| d <= 365 * 4), "ohne Musik erreichbar: {core:?}");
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

    #[test]
    fn the_mini_mode_only_reads() {
        let db = Database::open_in_memory().unwrap();
        crate::demo::seed(&db, Utc::now()).unwrap();
        let ids = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let pins = ids(&["total-250", "gibt-es-nicht", "total-25", "hidden-1"]);
        let shown = pinned(&db, &pins).unwrap();
        assert!(shown.iter().all(|a| a.unlocked_at.is_none()), "noch nichts freigeschaltet");
        assert!(!sync(&db).unwrap().is_empty(), "der Tracker meldet die Erfolge danach noch als neu");
        // Nach dem Freischalten: Reihenfolge der Auswahl, gleiche Werte wie auf der Erfolge-Seite, Geheimes bleibt geheim
        let all = list(&db).unwrap();
        let shown = pinned(&db, &pins).unwrap();
        assert_eq!(shown[..2].iter().map(|a| a.id).collect::<Vec<_>>(), ["total-250", "total-25"]);
        for a in &shown {
            let same = all.iter().find(|b| b.id == a.id).unwrap();
            assert!(a.name.is_some());
            assert_eq!((a.percent, a.name, &a.unlocked_at), (same.percent, same.name, &same.unlocked_at));
        }
        // Lauter erreichte: ohne Berechnung, trotzdem 100 %
        let quick = pinned(&db, &ids(&["total-25"])).unwrap();
        assert_eq!((quick.len(), quick[0].percent), (1, 100));
        assert!(pinned(&db, &[]).unwrap().is_empty());
    }
}
