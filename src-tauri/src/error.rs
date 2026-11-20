//! Einheitlicher Fehlertyp. Jeder Fehler wird als lesbarer Text ans Frontend geschickt.

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Datenbankfehler: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("Dateisystemfehler: {0}")]
    Io(#[from] std::io::Error),

    #[error("Ungültige Eingabe: {0}")]
    Invalid(String),

    #[error("Nicht gefunden: {0}")]
    NotFound(String),

    #[error("Start fehlgeschlagen: {0}")]
    Launch(String),

    #[error("Netzwerkfehler: {0}")]
    Network(String),

    #[error("Interner Fehler: {0}")]
    Internal(String),
}

impl serde::Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
