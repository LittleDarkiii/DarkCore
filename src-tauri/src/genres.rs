//! Genres für die Erfolge: führt die Kategorien des Nutzers und die Steam-Genres (Game Discovery) auf eine
//! feste Liste zusammen. Sammelbegriffe wie „Indie“, „Mehrspieler“ oder „Open World“ sind keine Genres.

/// (Steam-Nummern, Namen in Kleinbuchstaben – deutsch und englisch, wie Nutzer ihre Kategorien nennen)
const GENRES: &[(&[u32], &[&str])] = &[
    (&[19], &["action"]),
    (&[21], &["adventure", "abenteuer"]),
    (&[122], &["rpg", "rollenspiel", "rollenspiele", "jrpg", "arpg"]),
    (&[9, 1676, 1741], &["strategie", "strategy", "rts", "echtzeitstrategie", "rundenstrategie"]),
    (&[599, 87918, 10235], &["simulation", "simulator", "sim", "farming", "lebenssimulation"]),
    (&[1643, 4328, 12472], &["aufbau", "aufbauspiel", "building", "city builder", "management", "automation"]),
    (&[701], &["sport", "sports"]),
    (&[699], &["rennspiel", "rennspiele", "racing"]),
    (&[1774, 1663, 176981], &["shooter", "fps", "ego-shooter", "battle royale"]),
    (&[1667], &["horror"]),
    (&[1662], &["survival", "überleben"]),
    (&[1664, 1698], &["puzzle", "rätsel", "knobeln", "point & click"]),
    (&[1625, 1628], &["platformer", "plattformer", "jump 'n' run", "jump and run", "metroidvania"]),
    (&[1716, 3959], &["roguelike", "roguelite"]),
    (&[29482], &["souls-like", "soulslike", "souls"]),
    (&[3810], &["sandbox"]),
    (&[1743, 1646], &["kampfspiel", "fighting", "beat 'em up", "hack and slash"]),
    (&[128], &["mmo", "mmorpg"]),
    (&[1718], &["moba"]),
    (&[1666], &["kartenspiel", "card game", "deckbuilder"]),
    (&[1752], &["rhythmus", "rhythm", "musikspiel"]),
    (&[3799], &["visual novel"]),
    (&[1687], &["stealth", "schleichen"]),
    (&[1645], &["tower defense"]),
    (&[7178], &["party", "partyspiel", "party game"]),
];

/// So viele Genres zählen je Spiel – sonst brächte ein einziges Spiel ein halbes Dutzend
pub const PER_GAME: usize = 2;

pub fn by_name(name: &str) -> Option<usize> {
    let n = name.trim().to_lowercase();
    GENRES.iter().position(|(_, names)| names.contains(&n.as_str()))
}

pub fn by_tag(tag: u32) -> Option<usize> {
    GENRES.iter().position(|(tags, _)| tags.contains(&tag))
}

/// Merkt sich ein Genre, solange für das Spiel noch Platz ist.
pub fn add(list: &mut Vec<usize>, genre: Option<usize>) {
    if let Some(g) = genre.filter(|g| !list.contains(g)) {
        if list.len() < PER_GAME {
            list.push(g);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn categories_and_tags_meet_in_one_list() {
        assert_eq!(by_name(" Rollenspiel "), by_tag(122));
        assert_eq!(by_name("FPS"), by_tag(1774));
        assert_eq!((by_name("Favoriten 2024"), by_name("Indie"), by_tag(492)), (None, None, None));
        let mut l = Vec::new();
        [Some(1), None, Some(1), Some(2), Some(3)].into_iter().for_each(|g| add(&mut l, g));
        assert_eq!(l, vec![1, 2]);
    }
}
