//! One model over a project's diagrams: its classes, and where each is used
//! (flow-core model.rs). Only the boards the caller may see are read.

use axum::extract::{Path, State};
use axum::routing::get;
use axum::{Json, Router};
use flow_core::model::{model_index, ModelClass};
use flow_core::models::DocContent;

use super::wiki::visible_docs;
use crate::auth::Caller;
use crate::error::ApiResult;
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/projects/{id}/classes", get(classes))
}

async fn classes(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<Json<Vec<ModelClass>>> {
    let docs = visible_docs(&state, &caller, &id, "flow").await?;
    let boards: Vec<_> = docs
        .iter()
        .filter_map(|(id, name, content)| match &content.0 {
            DocContent::Flow(flow) => Some((id.clone(), name.clone(), flow)),
            _ => None,
        })
        .collect();
    Ok(Json(model_index(&boards)))
}
