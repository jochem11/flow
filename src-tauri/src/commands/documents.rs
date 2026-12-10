//! Documents. Each document is one JSON file in `projects/<id>/docs/`.

use tauri::AppHandle;

use flow_core::folders::ensure_folder_exists;
use super::projects::load_project;
use crate::CmdResult;
use crate::models::{makes_loop, DocContent, Document, DocumentKind, DocumentMeta, PageMeta, PageStatus, TextDoc};
use crate::storage;

/// All documents of a project without their content, sorted by `order`.
#[tauri::command]
#[specta::specta]
pub fn list_documents(app: AppHandle, project_id: String) -> CmdResult<Vec<DocumentMeta>> {
    let dir = storage::docs_dir(&app, &project_id)?;
    let docs: Vec<Document> = storage::read_all_json(&dir)?;

    // `into_iter` hands each document over to `into_meta`, so nothing is cloned.
    let mut metas: Vec<DocumentMeta> = docs.into_iter().map(Document::into_meta).collect();
    metas.sort_by(|a, b| a.order.total_cmp(&b.order));
    Ok(metas)
}

#[tauri::command]
#[specta::specta]
pub fn load_document(app: AppHandle, project_id: String, id: String) -> CmdResult<Document> {
    storage::read_json(&storage::doc_path(&app, &project_id, &id)?)
}

/// Called by the frontend's autosave, shortly after every change. A page's
/// place in the wiki is kept as it is on disk (`set_page` changes it), as on the server.
#[tauri::command]
#[specta::specta]
pub fn save_document(app: AppHandle, mut doc: Document) -> CmdResult<()> {
    let path = storage::doc_path(&app, &doc.project_id, &doc.id)?;
    if let Ok(old) = storage::read_json::<Document>(&path) {
        doc.page = old.page;
    }
    doc.updated_at = Some(storage::now_ms()?);
    storage::write_json(&path, &doc)
}

fn write(app: &AppHandle, mut doc: Document) -> CmdResult<()> {
    let path = storage::doc_path(app, &doc.project_id, &doc.id)?;
    doc.updated_at = Some(storage::now_ms()?);
    storage::write_json(&path, &doc)
}

/// The order after the last page under `parent`
fn next_page_order(app: &AppHandle, project_id: &str, parent: Option<&str>) -> CmdResult<f64> {
    Ok(list_documents(app.clone(), project_id.to_string())?
        .iter()
        .filter(|d| d.page.as_ref().is_some_and(|p| p.parent_id.as_deref() == parent))
        .map(|d| d.order.floor())
        .fold(0.0, f64::max)
        + 1.0)
}

/// A page's place in the wiki, status and labels; or a document into (`page`) or out of (none) the wiki.
#[tauri::command]
#[specta::specta]
pub fn set_page(app: AppHandle, project_id: String, id: String, page: Option<PageMeta>, order: Option<f64>) -> CmdResult<()> {
    let mut doc = load_document(app.clone(), project_id.clone(), id.clone())?;
    if !matches!(doc.content, DocContent::Text(_)) {
        return Err("Only a document can be a wiki page".into());
    }
    let docs = list_documents(app.clone(), project_id.clone())?;
    let parents: std::collections::HashMap<String, Option<String>> =
        docs.iter().filter_map(|d| d.page.as_ref().map(|p| (d.id.clone(), p.parent_id.clone()))).collect();
    let old_home = doc.page.as_ref().is_some_and(|p| p.home);
    let moved = page.as_ref().map(|p| p.parent_id.clone()) != doc.page.as_ref().map(|p| p.parent_id.clone());
    match page {
        None if old_home => return Err("The home page stays in the wiki".into()),
        None => {
            doc.page = None;
            // Its pages go to the top of the tree
            for d in docs.iter().filter(|d| d.page.as_ref().is_some_and(|p| p.parent_id.as_deref() == Some(id.as_str()))) {
                let mut child = load_document(app.clone(), project_id.clone(), d.id.clone())?;
                if let Some(p) = child.page.as_mut() {
                    p.parent_id = None;
                }
                write(&app, child)?;
            }
        }
        Some(mut p) => {
            if let Some(parent) = &p.parent_id {
                if !parents.contains_key(parent) {
                    return Err("The page to put it under is not in this wiki".into());
                }
            }
            if makes_loop(&id, p.parent_id.as_deref(), |x| parents.get(x).and_then(|p| p.as_deref())) {
                return Err("A page cannot go under itself or under one of its own pages".into());
            }
            p.home = old_home;
            if order.is_none() && moved {
                doc.order = next_page_order(&app, &project_id, p.parent_id.as_deref())?;
            }
            doc.folder_id = None;
            doc.page = Some(p);
        }
    }
    if let Some(o) = order {
        doc.order = o;
    }
    write(&app, doc)
}

/// Makes the wiki's home page (when switching the wiki on for the first time).
pub(crate) fn create_home_page(app: &AppHandle, project_id: &str) -> CmdResult<()> {
    let docs = list_documents(app.clone(), project_id.to_string())?;
    if docs.iter().any(|d| d.page.as_ref().is_some_and(|p| p.home)) {
        return Ok(());
    }
    let doc = Document {
        id: storage::new_id(),
        project_id: project_id.to_string(),
        folder_id: None,
        order: 0.0,
        name: "Home".into(),
        content: DocContent::Text(TextDoc { markdown: "# Home\n\nThis is the wiki of this project: pages with what the team knows, next to the boards.\n".into(), html: None }),
        updated_at: None,
        page: Some(PageMeta { status: PageStatus::Published, home: true, ..Default::default() }),
    };
    write(app, doc)
}

/// Creates an empty document of the given kind at the end of its folder.
#[tauri::command]
#[specta::specta]
pub fn create_document(
    app: AppHandle,
    project_id: String,
    folder_id: Option<String>,
    name: String,
    kind: DocumentKind,
    page: Option<PageMeta>,
) -> CmdResult<Document> {
    ensure_folder_exists(&load_project(&app, &project_id)?, folder_id.as_deref())?;
    if page.is_some() && kind != DocumentKind::Text {
        return Err("Only a document can be a wiki page".into());
    }
    // A page goes last under its parent page, not in a folder
    let page = page.map(|p| PageMeta { home: false, ..p });
    let folder_id = if page.is_some() { None } else { folder_id };
    let order = match &page {
        Some(p) => next_page_order(&app, &project_id, p.parent_id.as_deref())?,
        None => list_documents(app.clone(), project_id.clone())?
            .iter()
            .filter(|d| d.folder_id == folder_id && d.page.is_none())
            .map(|d| d.order)
            .fold(0.0, f64::max)
            + 1.0,
    };

    let doc = Document {
        id: storage::new_id(),
        project_id,
        folder_id,
        order,
        name,
        content: DocContent::empty(kind),
        updated_at: None,
        page,
    };
    write(&app, doc.clone())?;
    Ok(doc)
}

/// Renames a document without the frontend having to send its content.
#[tauri::command]
#[specta::specta]
pub fn rename_document(
    app: AppHandle,
    project_id: String,
    id: String,
    name: String,
) -> CmdResult<()> {
    if name.trim().is_empty() {
        return Err("name cannot be empty".into());
    }
    let path = storage::doc_path(&app, &project_id, &id)?;
    let mut doc: Document = storage::read_json(&path)?;
    doc.name = name;
    storage::write_json(&path, &doc)
}

/// Moves a document to another folder (`None` = project root) and/or position.
#[tauri::command]
#[specta::specta]
pub fn move_document(
    app: AppHandle,
    project_id: String,
    id: String,
    folder_id: Option<String>,
    order: f64,
) -> CmdResult<()> {
    ensure_folder_exists(&load_project(&app, &project_id)?, folder_id.as_deref())?;

    let path = storage::doc_path(&app, &project_id, &id)?;
    let mut doc: Document = storage::read_json(&path)?;
    doc.folder_id = folder_id;
    doc.order = order;
    storage::write_json(&path, &doc)
}

/// Deletes a document. A document that is already gone counts as success.
#[tauri::command]
#[specta::specta]
pub fn delete_document(app: AppHandle, project_id: String, id: String) -> CmdResult<()> {
    storage::remove_file(&storage::doc_path(&app, &project_id, &id)?)
}