//! Text document (notes, specs, ...).
//!
//! Kept twice: `html`, the document with all its formatting (fonts, colors,
//! alignment, tables, as the editor writes it), and `markdown`, the same text
//! with what Markdown can hold, for diffs, exports and older apps. Documents from
//! before `html` only have `markdown`; the editor opens them from that.

use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextDoc {
    pub markdown: String,
    /// The document with all its formatting, as HTML (the editor's own); missing: only `markdown`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub html: Option<String>,
}
