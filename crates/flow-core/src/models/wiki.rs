//! The wiki of a project (switched on per project): pages are text documents
//! with a `PageMeta`, in a tree of their own (`parent_id`), next to the boards.
//! Pages link boards and other pages, embed boards, and name kanban tickets.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::DocumentKind;

/// What makes a text document a wiki page, and where it is in the page tree.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PageMeta {
    /// The page it is under; none: at the top of the wiki
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub status: PageStatus,
    /// Who looks after it (a user id)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub owner_id: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[specta(optional)]
    pub labels: Vec<String>,
    /// The wiki's home page (one per project)
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[specta(optional)]
    pub home: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PageStatus {
    #[default]
    Draft,
    InReview,
    Published,
}

/// A project's wiki.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Wiki {
    /// Switched on: the project shows its pages
    pub enabled: bool,
    /// Published as a read-only site at `/w/<token>` (server only)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub published_token: Option<String>,
}

/// A project's wiki as its public site shows it (`/w/<token>`): only its published pages.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PublicWiki {
    pub project_name: String,
    pub pages: Vec<PublicPage>,
    /// The boards shown in those pages (only those can be read through the link)
    #[serde(default)]
    pub boards: Vec<PublicBoard>,
    /// The project's look (accent, font)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub brand: Option<super::Brand>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PublicPage {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub parent_id: Option<String>,
    pub order: f64,
    #[serde(default)]
    pub home: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PublicBoard {
    pub id: String,
    pub name: String,
    pub kind: DocumentKind,
}

/// A page (or card) that links to a board or page.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Backlink {
    pub document_id: String,
    pub name: String,
    pub kind: DocumentKind,
    /// A wiki page (else a board)
    pub page: bool,
}

/// A kanban card, by its ticket id (`SB-12`), as a page shows it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TicketRef {
    pub key: String,
    pub board_id: String,
    pub card_id: String,
    pub title: String,
    /// The column it is in
    pub status: String,
    pub done: bool,
}

/// Would putting `page` under `parent` make a loop (`parent` is `page`, or inside it)?
/// `parent_of` gives each page's parent.
pub fn makes_loop<'a>(page: &str, parent: Option<&'a str>, parent_of: impl Fn(&str) -> Option<&'a str>) -> bool {
    let mut at = parent;
    let mut steps = 0;
    while let Some(p) = at {
        if p == page {
            return true;
        }
        steps += 1;
        // A tree that already holds a loop (it should not): stop instead of going round
        if steps > 10_000 {
            return true;
        }
        at = parent_of(p);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn page_meta_reads_old_and_short_json() {
        let p: PageMeta = serde_json::from_str("{}").unwrap();
        assert_eq!(p, PageMeta::default());
        assert_eq!(p.status, PageStatus::Draft);
        let p: PageMeta = serde_json::from_str(r#"{"parentId":"a","status":"inReview","labels":["x"],"home":true}"#).unwrap();
        assert_eq!((p.parent_id.as_deref(), p.status, p.labels.len(), p.home), (Some("a"), PageStatus::InReview, 1, true));
        // Written short: defaults are left out
        assert_eq!(serde_json::to_string(&PageMeta::default()).unwrap(), r#"{"status":"draft"}"#);
        let w: Wiki = serde_json::from_str(r#"{"enabled":true}"#).unwrap();
        assert!(w.enabled && w.published_token.is_none());
    }

    #[test]
    fn refuses_a_page_under_itself_or_its_own_children() {
        // a > b > c
        let parents: HashMap<&str, &str> = [("b", "a"), ("c", "b")].into();
        let of = |id: &str| parents.get(id).copied();
        assert!(makes_loop("a", Some("a"), of));
        assert!(makes_loop("a", Some("c"), of));
        assert!(!makes_loop("c", Some("a"), of));
        assert!(!makes_loop("b", None, of));
        // A tree that is already broken does not hang
        let broken: HashMap<&str, &str> = [("x", "y"), ("y", "x")].into();
        assert!(makes_loop("z", Some("x"), |id: &str| broken.get(id).copied()));
    }
}
