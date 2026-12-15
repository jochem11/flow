//! One model over the diagrams of a project: its classes (on class diagrams, or
//! any flow board), and for each the blocks elsewhere that are one of them
//! (`Node.model_ref`: lifelines, instances, objects). Read by the server for
//! `GET /projects/{id}/classes`; the app shows the names live and "Used in".

use serde::Serialize;

use crate::models::{FlowDoc, NodeKind};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelClass {
    pub document_id: String,
    pub document_name: String,
    pub node_id: String,
    /// As written (the first line of its head that is not a «stereotype»)
    pub name: String,
    /// The blocks on other boards (or this one) that are one of it
    pub used_in: Vec<ModelUse>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelUse {
    pub document_id: String,
    pub document_name: String,
    pub node_id: String,
}

/// A class's name as written: its head's first line that is not a «stereotype»
pub fn class_title(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .take_while(|l| *l != "--")
        .find(|l| !l.is_empty() && !l.starts_with('«') && !l.starts_with("<<"))
        .unwrap_or("")
        .to_string()
}

/// The classes on these boards (id, name, content), with where each is used
pub fn model_index(boards: &[(String, String, &FlowDoc)]) -> Vec<ModelClass> {
    let mut classes: Vec<ModelClass> = boards
        .iter()
        .flat_map(|(id, name, flow)| {
            flow.nodes.iter().filter(|n| n.kind == NodeKind::Class).map(move |n| ModelClass {
                document_id: id.clone(),
                document_name: name.clone(),
                node_id: n.id.clone(),
                name: class_title(&n.text),
                used_in: vec![],
            })
        })
        .collect();
    for (id, name, flow) in boards {
        for n in &flow.nodes {
            let Some(r) = &n.model_ref else { continue };
            if let Some(c) = classes.iter_mut().find(|c| c.document_id == r.document_id && c.node_id == r.node_id) {
                c.used_in.push(ModelUse { document_id: id.clone(), document_name: name.clone(), node_id: n.id.clone() });
            }
        }
    }
    classes.sort_by(|a, b| a.document_name.cmp(&b.document_name).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    classes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_skip_stereotypes() {
        assert_eq!(class_title("«interface»\nPayable\n--\n+ pay()"), "Payable");
        assert_eq!(class_title("Order"), "Order");
        assert_eq!(class_title("--\nx: int"), "");
    }

    #[test]
    fn classes_with_where_they_are_used() {
        let classes: FlowDoc = serde_json::from_str(
            r#"{ "camera": { "x": 0, "y": 0, "zoom": 1 }, "edges": [], "nodes": [
              { "id": "o", "kind": "class", "x": 0, "y": 0, "w": 100, "h": 100, "text": "Order\n--\ntotal: int", "color": "white" },
              { "id": "c", "kind": "class", "x": 0, "y": 0, "w": 100, "h": 100, "text": "«abstract»\nCustomer", "color": "white" } ] }"#,
        )
        .unwrap();
        let seq: FlowDoc = serde_json::from_str(
            r#"{ "camera": { "x": 0, "y": 0, "zoom": 1 }, "edges": [], "nodes": [
              { "id": "l", "kind": "lifeline", "x": 0, "y": 0, "w": 100, "h": 300, "text": ": Order", "color": "white",
                "modelRef": { "documentId": "classes", "nodeId": "o" } },
              { "id": "x", "kind": "lifeline", "x": 0, "y": 0, "w": 100, "h": 300, "text": "Gone", "color": "white",
                "modelRef": { "documentId": "classes", "nodeId": "nope" } } ] }"#,
        )
        .unwrap();
        let index = model_index(&[("classes".into(), "Domain".into(), &classes), ("seq".into(), "Checkout".into(), &seq)]);
        assert_eq!(index.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), vec!["Customer", "Order"]);
        assert!(index[0].used_in.is_empty());
        assert_eq!(index[1].used_in, vec![ModelUse { document_id: "seq".into(), document_name: "Checkout".into(), node_id: "l".into() }]);
    }
}
