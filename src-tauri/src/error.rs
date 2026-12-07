//! Einheitlicher Fehlertyp. Jeder Fehler wird als lesbarer Text ans Frontend geschickt.

#[derive(Debug)]
pub enum AppError {
    Db(rusqlite::Error),
    Io(std::io::Error),
    Invalid(String),
    NotFound(String),
    Launch(String),
    Network(String),
    Internal(String),
}

impl std::fmt::Display for AppError {
    // Die Meldung erscheint so in der Oberfläche – deshalb in der aktiven Sprache
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (prefix, detail) = match self {
            AppError::Db(e) => (tr!("Datenbankfehler", "Database error"), e.to_string()),
            AppError::Io(e) => (tr!("Dateisystemfehler", "File system error"), e.to_string()),
            AppError::Invalid(m) => (tr!("Ungültige Eingabe", "Invalid input"), m.clone()),
            AppError::NotFound(m) => (tr!("Nicht gefunden", "Not found"), m.clone()),
            AppError::Launch(m) => (tr!("Start fehlgeschlagen", "Launch failed"), m.clone()),
            AppError::Network(m) => (tr!("Netzwerkfehler", "Network error"), m.clone()),
            AppError::Internal(m) => (tr!("Interner Fehler", "Internal error"), m.clone()),
        };
        write!(f, "{prefix}: {detail}")
    }
}

impl std::error::Error for AppError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            AppError::Db(e) => Some(e),
            AppError::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        AppError::Db(e)
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e)
    }
}

impl serde::Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
