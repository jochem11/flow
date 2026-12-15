//! The API end to end against a fresh database per test (`sqlx::test` makes one
//! on the server in DATABASE_URL), with mail captured in memory.
//! Run: `DATABASE_URL=postgres://localhost/postgres cargo test -p flow-server`

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use flow_server::config::Config;
use flow_server::mail::Mailer;
use flow_server::{AppState, routes};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

fn config() -> Config {
    Config {
        database_url: String::new(),
        public_url: "http://flow.test".into(),
        bind: String::new(),
        web_dir: None,
        allowed_origins: vec![],
        google: None,
        smtp: None,
        mail_from: "Flow <no-reply@flow.test>".into(),
        mail_outbox: None,
        desktop_scheme: "flowapp".into(),
        trust_proxy: true,
    }
}

struct Server {
    app: Router,
    state: AppState,
}

/// One person's way of calling the API: as the desktop app (a token), as a
/// browser (cookies), or with nothing.
#[derive(Clone, Default)]
struct As {
    token: Option<String>,
    cookies: Vec<String>,
    share: Option<String>,
    /// Leave out the X-Flow header (to test the CSRF rule)
    no_header: bool,
}

impl Server {
    fn new(pool: PgPool) -> Server {
        let state = AppState::new(pool, config(), Mailer::Memory(Default::default()));
        Server { app: routes::app(state.clone()), state }
    }

    async fn call(&self, who: &As, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value, Vec<String>) {
        let mut req = Request::builder().method(method).uri(format!("/api{path}")).header("content-type", "application/json");
        if let Some(t) = &who.token {
            req = req.header("authorization", format!("Bearer {t}"));
        }
        if !who.cookies.is_empty() {
            req = req.header("cookie", who.cookies.join("; "));
        }
        if let Some(s) = &who.share {
            req = req.header("x-flow-share", s);
        }
        if !who.no_header {
            req = req.header("x-flow", "1");
        }
        let body = body.map_or(Body::empty(), |b| Body::from(b.to_string()));
        let res = self.app.clone().oneshot(req.body(body).unwrap()).await.unwrap();
        let status = res.status();
        let cookies = res.headers().get_all("set-cookie").iter().map(|v| v.to_str().unwrap().split(';').next().unwrap().to_string()).collect();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null), cookies)
    }

    async fn ok(&self, who: &As, method: &str, path: &str, body: Option<Value>) -> Value {
        let (status, v, _) = self.call(who, method, path, body).await;
        assert!(status.is_success(), "{method} {path}: {status} {v}");
        v
    }

    async fn status(&self, who: &As, method: &str, path: &str, body: Option<Value>) -> StatusCode {
        self.call(who, method, path, body).await.0
    }

    /// Registers as the desktop app would (gets a token back).
    async fn register(&self, email: &str, name: &str) -> As {
        let req = Request::builder()
            .method("POST")
            .uri("/api/auth/register")
            .header("content-type", "application/json")
            .header("x-flow-client", "desktop")
            .body(Body::from(json!({ "email": email, "name": name, "password": "correct horse" }).to_string()))
            .unwrap();
        let res = self.app.clone().oneshot(req).await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let v: Value = serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap();
        As { token: Some(v["token"].as_str().unwrap().to_string()), ..As::default() }
    }

    /// The token from the last mail to someone that has a link with `path` in it.
    fn link_token(&self, to: &str, path: &str) -> String {
        let mail = self.state.mailer.sent().into_iter().rev().find(|m| m.to == to && m.text.contains(path)).unwrap_or_else(|| panic!("no mail to {to} with {path}"));
        let start = mail.text.find(path).unwrap() + path.len();
        mail.text[start..].split_whitespace().next().unwrap().to_string()
    }
}

#[sqlx::test(migrations = "./migrations")]
async fn accounts(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("Ann@Example.com", "Ann").await;
    let me = s.ok(&ann, "GET", "/auth/me", None).await;
    assert_eq!((me["user"]["email"].as_str(), me["emailVerified"].as_bool()), (Some("ann@example.com"), Some(false)));

    // Verifying with the mailed link
    let token = s.link_token("ann@example.com", "/verify/");
    assert_eq!(s.ok(&As::default(), "POST", "/auth/verify", Some(json!({ "token": token }))).await["emailVerified"], true);
    assert_eq!(s.status(&As::default(), "POST", "/auth/verify", Some(json!({ "token": token }))).await, StatusCode::BAD_REQUEST, "only once");

    // Same address again, wrong password, logged out
    assert_eq!(s.status(&As::default(), "POST", "/auth/register", Some(json!({ "email": "ann@example.com", "name": "X", "password": "12345678" }))).await, StatusCode::CONFLICT);
    assert_eq!(s.status(&As::default(), "POST", "/auth/login", Some(json!({ "email": "ann@example.com", "password": "wrong one" }))).await, StatusCode::UNAUTHORIZED);
    assert_eq!(s.status(&As::default(), "GET", "/auth/me", None).await, StatusCode::UNAUTHORIZED);

    // In a browser: a cookie, and changes need the X-Flow header
    let (status, _, cookies) = s.call(&As::default(), "POST", "/auth/login", Some(json!({ "email": "ann@example.com", "password": "correct horse" }))).await;
    assert_eq!(status, StatusCode::OK);
    let browser = As { cookies, ..As::default() };
    s.ok(&browser, "GET", "/projects", None).await;
    assert_eq!(s.status(&As { no_header: true, ..browser.clone() }, "POST", "/projects", Some(json!({ "name": "P" }))).await, StatusCode::FORBIDDEN);

    // Forgot the password: a new one logs out everywhere else
    s.ok(&As::default(), "POST", "/auth/forgot", Some(json!({ "email": "ann@example.com" }))).await;
    s.ok(&As::default(), "POST", "/auth/forgot", Some(json!({ "email": "nobody@example.com" }))).await;
    let reset = s.link_token("ann@example.com", "/reset/");
    s.ok(&As::default(), "POST", "/auth/reset", Some(json!({ "token": reset, "password": "a new password" }))).await;
    assert_eq!(s.status(&ann, "GET", "/auth/me", None).await, StatusCode::UNAUTHORIZED);
    s.ok(&As::default(), "POST", "/auth/login", Some(json!({ "email": "ann@example.com", "password": "a new password" }))).await;
}

/// A project with one flowchart board, owned by Ann.
async fn project(s: &Server, ann: &As) -> (String, String) {
    let p = s.ok(ann, "POST", "/projects", Some(json!({ "name": "Shop" }))).await;
    let id = p["id"].as_str().unwrap().to_string();
    assert_eq!(p["role"], "owner");
    let d = s.ok(ann, "POST", &format!("/projects/{id}/documents"), Some(json!({ "folderId": null, "name": "Flow", "kind": "flow" }))).await;
    (id, d["id"].as_str().unwrap().to_string())
}

fn flow_doc(project: &str, doc: &str, text: &str) -> Value {
    json!({ "id": doc, "projectId": project, "folderId": null, "order": 1, "name": "Flow",
            "content": { "kind": "flow", "data": { "camera": { "x": 0, "y": 0, "zoom": 1 }, "edges": [],
              "nodes": [{ "id": "n", "kind": "box", "x": 0, "y": 0, "w": 100, "h": 50, "text": text, "color": "white" }] } } })
}

#[sqlx::test(migrations = "./migrations")]
async fn roles(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let bob = s.register("bob@example.com", "Bob").await;
    let (pid, did) = project(&s, &ann).await;
    let doc = format!("/documents/{did}");

    // Bob is not in it: nothing to see, not even that it exists
    assert_eq!(s.ok(&bob, "GET", "/projects", None).await, json!([]));
    assert_eq!(s.status(&bob, "GET", &doc, None).await, StatusCode::NOT_FOUND);

    // Ann invites Bob: a mail asking whether he wants to join; nothing changes until he accepts
    let invited = s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "bob@example.com", "role": "viewer" }))).await;
    assert_eq!(invited["email"], "bob@example.com");
    let mail = s.state.mailer.sent().into_iter().rev().find(|m| m.to == "bob@example.com" && m.text.contains("/invite/")).unwrap();
    assert!(mail.text.contains("you can view") && mail.text.contains("accept or decline"), "{}", mail.text);
    let verify = s.link_token("bob@example.com", "/verify/");
    s.ok(&As::default(), "POST", "/auth/verify", Some(json!({ "token": verify }))).await;
    assert_eq!(s.status(&bob, "GET", &doc, None).await, StatusCode::NOT_FOUND, "not before he accepts");
    // He sees it in the app too, and accepts there
    let mine = s.ok(&bob, "GET", "/invites/mine", None).await;
    assert_eq!((mine.as_array().unwrap().len(), mine[0]["role"].as_str()), (1, Some("viewer")));
    s.ok(&bob, "POST", "/invites/respond", Some(json!({ "id": mine[0]["id"], "accept": true }))).await;
    assert!(s.state.mailer.sent().iter().any(|m| m.to == "ann@example.com" && m.subject.contains("accepted")));
    let projects = s.ok(&bob, "GET", "/projects", None).await;
    assert_eq!(projects[0]["role"], "viewer");

    // A viewer reads but cannot change anything
    s.ok(&bob, "GET", &doc, None).await;
    assert_eq!(s.status(&bob, "PUT", &doc, Some(flow_doc(&pid, &did, "Bob was here"))).await, StatusCode::FORBIDDEN);
    assert_eq!(s.status(&bob, "POST", &format!("{doc}/comments"), Some(json!({ "body": "hi" }))).await, StatusCode::FORBIDDEN);
    assert_eq!(s.status(&bob, "PUT", &format!("/projects/{pid}/members/{}", "x"), Some(json!({ "role": "editor" }))).await, StatusCode::FORBIDDEN);

    // Editor in the project
    let bob_id = s.ok(&bob, "GET", "/auth/me", None).await["user"]["id"].as_str().unwrap().to_string();
    s.ok(&ann, "PUT", &format!("/projects/{pid}/members/{bob_id}"), Some(json!({ "role": "editor" }))).await;
    s.ok(&bob, "PUT", &doc, Some(flow_doc(&pid, &did, "Bob was here"))).await;
    assert_eq!(s.ok(&ann, "GET", &doc, None).await["content"]["data"]["nodes"][0]["text"], "Bob was here");

    // This board only: commenter, then hidden
    s.ok(&ann, "PUT", &format!("{doc}/roles/{bob_id}"), Some(json!({ "role": "commenter" }))).await;
    assert_eq!(s.status(&bob, "PUT", &doc, Some(flow_doc(&pid, &did, "again"))).await, StatusCode::FORBIDDEN);
    s.ok(&bob, "POST", &format!("{doc}/comments"), Some(json!({ "body": "Looks good", "anchor": { "kind": "node", "id": "n" } }))).await;
    s.ok(&ann, "PUT", &format!("{doc}/roles/{bob_id}"), Some(json!({ "role": "none" }))).await;
    assert_eq!(s.ok(&bob, "GET", &format!("/projects/{pid}/documents"), None).await, json!([]));
    assert_eq!(s.status(&bob, "GET", &doc, None).await, StatusCode::NOT_FOUND);
    // Back to the project role
    s.ok(&ann, "PUT", &format!("{doc}/roles/{bob_id}"), Some(json!({ "role": null }))).await;
    assert_eq!(s.ok(&bob, "GET", &format!("/projects/{pid}/documents"), None).await[0]["role"], "editor");

    // The Share dialog
    let access = s.ok(&ann, "GET", &format!("{doc}/access"), None).await;
    assert_eq!(access["members"].as_array().unwrap().len(), 2);
    assert_eq!(access["link"]["access"], "restricted");
    // A co-owner manages people, but does not delete the project
    s.ok(&ann, "PUT", &format!("/projects/{pid}/members/{bob_id}"), Some(json!({ "role": "coOwner" }))).await;
    s.ok(&bob, "GET", &format!("/projects/{pid}/invites"), None).await;
    s.ok(&bob, "PUT", &format!("{doc}/link"), Some(json!({ "access": "view" }))).await;
    assert_eq!(s.ok(&bob, "GET", &format!("{doc}/access"), None).await["role"], "coOwner");
    assert_eq!(s.status(&bob, "PUT", &format!("{doc}/roles/{bob_id}"), Some(json!({ "role": "viewer" }))).await, StatusCode::BAD_REQUEST, "co-owners keep full access");
    let ann_id = s.ok(&ann, "GET", "/auth/me", None).await["user"]["id"].as_str().unwrap().to_string();
    assert_eq!(s.status(&bob, "PUT", &format!("/projects/{pid}/members/{ann_id}"), Some(json!({ "role": "viewer" }))).await, StatusCode::NOT_FOUND, "the owner stays owner");
    // Only the owner deletes the project; Bob can leave it
    assert_eq!(s.status(&bob, "DELETE", &format!("/projects/{pid}"), None).await, StatusCode::FORBIDDEN);
    s.ok(&bob, "DELETE", &format!("/projects/{pid}/members/{bob_id}"), None).await;
    assert_eq!(s.ok(&bob, "GET", "/projects", None).await, json!([]));
}

#[sqlx::test(migrations = "./migrations")]
async fn invite_to_one_board(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, did) = project(&s, &ann).await;
    let other = s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Secret", "kind": "text" }))).await;
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "cat@example.com", "role": "editor", "documentId": did }))).await;

    // Cat signs up later and opens the invitation from the mail
    let token = s.link_token("cat@example.com", "/invite/");
    assert_eq!(s.ok(&As::default(), "GET", &format!("/invites/{token}"), None).await["documentName"], "Flow");
    let cat = s.register("cat@example.com", "Cat").await;
    let dan = s.register("dan@example.com", "Dan").await;
    assert_eq!(s.status(&dan, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await, StatusCode::FORBIDDEN, "not his address");
    s.ok(&cat, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await;

    // She sees the project with only that board, and can edit it
    let docs = s.ok(&cat, "GET", &format!("/projects/{pid}/documents"), None).await;
    assert_eq!((docs.as_array().unwrap().len(), docs[0]["role"].as_str()), (1, Some("editor")));
    s.ok(&cat, "PUT", &format!("/documents/{did}"), Some(flow_doc(&pid, &did, "Cat"))).await;
    assert_eq!(s.status(&cat, "GET", &format!("/documents/{}", other["id"].as_str().unwrap()), None).await, StatusCode::NOT_FOUND);
    // but not create boards in the project
    assert_eq!(s.status(&cat, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "X", "kind": "flow" }))).await, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrations = "./migrations")]
async fn share_links_and_guests(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let eve = s.register("eve@example.com", "Eve").await;
    let (_, did) = project(&s, &ann).await;
    let doc = format!("/documents/{did}");
    let link = s.ok(&ann, "GET", &format!("{doc}/access"), None).await["link"].clone();
    let token = link["token"].as_str().unwrap().to_string();
    let nobody = As::default();

    // Restricted: log in first, and then only with access
    assert_eq!(s.status(&nobody, "GET", &format!("/share/{token}"), None).await, StatusCode::UNAUTHORIZED);
    assert_eq!(s.status(&eve, "GET", &format!("/share/{token}"), None).await, StatusCode::FORBIDDEN);
    assert_eq!(s.status(&As { share: Some(token.clone()), ..As::default() }, "GET", &doc, None).await, StatusCode::UNAUTHORIZED);

    // Anyone with the link can comment
    s.ok(&ann, "PUT", &format!("{doc}/link"), Some(json!({ "access": "comment" }))).await;
    assert_eq!(s.ok(&nobody, "GET", &format!("/share/{token}"), None).await["role"], "commenter");
    let guest = As { share: Some(token.clone()), ..As::default() };
    s.ok(&guest, "GET", &doc, None).await;
    assert_eq!(s.status(&guest, "PUT", &doc, Some(json!({}))).await, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(s.status(&guest, "POST", &format!("{doc}/comments"), Some(json!({ "body": "Nice" }))).await, StatusCode::UNAUTHORIZED, "a guest needs a name");
    let (_, g, cookies) = s.call(&guest, "POST", "/guest", Some(json!({ "name": "Gus" }))).await;
    assert_eq!(g["name"], "Gus");
    let gus = As { cookies, ..guest.clone() };
    let c = s.ok(&gus, "POST", &format!("{doc}/comments"), Some(json!({ "body": "Nice", "anchor": { "kind": "point", "x": 10, "y": 20 } }))).await;
    assert_eq!((c["author"]["name"].as_str(), c["author"]["userId"].is_null()), (Some("Gus"), true));
    assert_eq!(s.status(&As { no_header: true, ..gus.clone() }, "POST", &format!("{doc}/comments"), Some(json!({ "body": "x" }))).await, StatusCode::FORBIDDEN);
    // A reply from Ann, and she resolves the thread
    let cid = c["id"].as_str().unwrap();
    s.ok(&ann, "POST", &format!("{doc}/comments"), Some(json!({ "body": "Thanks", "parentId": cid }))).await;
    s.ok(&ann, "PUT", &format!("/comments/{cid}/resolve"), Some(json!({ "resolved": true }))).await;
    assert_eq!(s.status(&eve, "GET", &format!("{doc}/comments"), None).await, StatusCode::NOT_FOUND, "Eve has no access without the link");
    let all = s.ok(&gus, "GET", &format!("{doc}/comments"), None).await;
    assert_eq!((all.as_array().unwrap().len(), all[1]["anchor"]["kind"].as_str()), (2, Some("point")));
    // Gus cannot edit Ann's reply
    let reply = all[1]["id"].as_str().unwrap();
    assert_eq!(s.status(&gus, "PUT", &format!("/comments/{reply}"), Some(json!({ "body": "changed" }))).await, StatusCode::FORBIDDEN);

    // A new link: the old one stops working
    s.ok(&ann, "POST", &format!("{doc}/link/rotate"), None).await;
    assert_eq!(s.status(&nobody, "GET", &format!("/share/{token}"), None).await, StatusCode::NOT_FOUND);
    assert_eq!(s.status(&gus, "GET", &doc, None).await, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = "./migrations")]
async fn folders_and_upload(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    // A project from the desktop app keeps its ids
    let pid = "11111111-1111-4111-8111-111111111111";
    s.ok(&ann, "POST", "/projects", Some(json!({ "name": "Old", "id": pid, "folders": [{ "id": "f1", "name": "Design", "parentId": null, "order": 1 }] }))).await;
    let did = "d1d1d1d1-0000-4000-8000-000000000001";
    let mut doc = flow_doc(pid, did, "Hi");
    doc["folderId"] = json!("f1");
    assert_eq!(s.status(&ann, "POST", &format!("/projects/{pid}/upload"), Some(doc.clone())).await, StatusCode::CREATED);
    assert_eq!(s.status(&ann, "POST", &format!("/projects/{pid}/upload"), Some(doc)).await, StatusCode::CONFLICT);

    let sub = s.ok(&ann, "POST", &format!("/projects/{pid}/folders"), Some(json!({ "name": "Sub", "parentId": "f1" }))).await;
    assert_eq!(s.status(&ann, "PUT", &format!("/projects/{pid}/folders/f1/move"), Some(json!({ "parentId": sub["id"], "order": 1 }))).await, StatusCode::BAD_REQUEST);
    s.ok(&ann, "DELETE", &format!("/projects/{pid}/folders/f1"), None).await;
    let docs = s.ok(&ann, "GET", &format!("/projects/{pid}/documents"), None).await;
    assert!(docs[0]["folderId"].is_null(), "the board moved up to the root");

    // Tools for the web version
    let arranged = s.ok(&ann, "POST", "/tools/layout", Some(json!({ "nodes": [], "edges": [] }))).await;
    assert_eq!(arranged, json!({ "nodes": [], "edges": [] }));
    assert_eq!(s.status(&As::default(), "POST", "/tools/layout", Some(json!({ "nodes": [], "edges": [] }))).await, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = "./migrations")]
async fn declining(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, did) = project(&s, &ann).await;
    let eve = s.register("eve@example.com", "Eve").await;
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "eve@example.com", "role": "editor", "documentId": did }))).await;
    let token = s.link_token("eve@example.com", "/invite/");
    s.ok(&eve, "POST", "/invites/respond", Some(json!({ "token": token, "accept": false }))).await;
    assert!(s.state.mailer.sent().iter().any(|m| m.to == "ann@example.com" && m.subject.contains("declined")));
    assert_eq!(s.status(&eve, "GET", &format!("/documents/{did}"), None).await, StatusCode::NOT_FOUND);
    assert_eq!(s.status(&eve, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await, StatusCode::NOT_FOUND, "answered already");
    assert_eq!(s.ok(&ann, "GET", &format!("/projects/{pid}/invites"), None).await, json!([]));
}

#[sqlx::test(migrations = "./migrations")]
async fn versions_and_templates(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let bob = s.register("bob@example.com", "Bob").await;
    let (pid, did) = project(&s, &ann).await;
    let doc = format!("/documents/{did}");

    // The first save keeps a version by itself; the next one within half an hour does not
    s.ok(&ann, "PUT", &doc, Some(flow_doc(&pid, &did, "First"))).await;
    s.ok(&ann, "PUT", &doc, Some(flow_doc(&pid, &did, "Second"))).await;
    let versions = s.ok(&ann, "GET", &format!("{doc}/versions"), None).await;
    assert_eq!(versions.as_array().unwrap().len(), 1);
    assert_eq!((versions[0]["name"].as_str(), versions[0]["createdBy"].as_str()), (None, Some("Ann")));

    // One kept by hand, with a name; it has the board as it is now
    let named = s.ok(&ann, "POST", &format!("{doc}/versions"), Some(json!({ "name": "Before the review" }))).await;
    assert_eq!(named["name"], "Before the review");
    let v = s.ok(&ann, "GET", &format!("{doc}/versions/{}", named["id"].as_str().unwrap()), None).await;
    assert_eq!(v["content"]["data"]["nodes"][0]["text"], "Second");
    assert_eq!(s.status(&ann, "POST", &format!("{doc}/versions"), Some(json!({ "name": "  " }))).await, StatusCode::BAD_REQUEST);
    // Not for someone without access
    assert_eq!(s.status(&bob, "GET", &format!("{doc}/versions"), None).await, StatusCode::NOT_FOUND);

    // A template from the board, then a new board from it
    let t = s.ok(&ann, "POST", "/templates", Some(json!({ "name": "My flow", "documentId": did }))).await;
    assert_eq!((t["name"].as_str(), t["kind"].as_str()), (Some("My flow"), Some("flow")));
    let full = s.ok(&ann, "GET", &format!("/templates/{}", t["id"].as_str().unwrap()), None).await;
    let made = s
        .ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Copy", "kind": "flow", "content": full["content"] })))
        .await;
    let copy = s.ok(&ann, "GET", &format!("/documents/{}", made["id"].as_str().unwrap()), None).await;
    assert_eq!(copy["content"]["data"]["nodes"][0]["text"], "Second");
    // Content of another kind is refused
    assert_eq!(
        s.status(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "X", "kind": "text", "content": full["content"] }))).await,
        StatusCode::BAD_REQUEST
    );
    // Templates are one's own; Bob cannot make one from a board he cannot see
    assert_eq!(s.ok(&bob, "GET", "/templates", None).await, json!([]));
    assert_eq!(s.status(&bob, "GET", &format!("/templates/{}", t["id"].as_str().unwrap()), None).await, StatusCode::NOT_FOUND);
    assert_eq!(s.status(&bob, "POST", "/templates", Some(json!({ "name": "Mine", "documentId": did }))).await, StatusCode::NOT_FOUND);
    s.ok(&ann, "DELETE", &format!("/templates/{}", t["id"].as_str().unwrap()), None).await;
    assert_eq!(s.ok(&ann, "GET", "/templates", None).await, json!([]));
}

#[sqlx::test(migrations = "./migrations")]
async fn images(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let bob = s.register("bob@example.com", "Bob").await;
    let (pid, did) = project(&s, &ann).await;
    let upload = |who: &As, doc: &str, mime: &str, body: Vec<u8>| {
        let mut req = Request::builder()
            .method("POST")
            .uri(format!("/api/documents/{doc}/files"))
            .header("content-type", mime)
            .header("x-file-name", "my%20photo.png")
            .header("x-flow", "1");
        if let Some(t) = &who.token {
            req = req.header("authorization", format!("Bearer {t}"));
        }
        let app = s.app.clone();
        async move {
            let res = app.oneshot(req.body(Body::from(body)).unwrap()).await.unwrap();
            let status = res.status();
            let v: Value = serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap_or(Value::Null);
            (status, v)
        }
    };
    let png = vec![0x89, b'P', b'N', b'G', 1, 2, 3];
    let (status, file) = upload(&ann, &did, "image/png", png.clone()).await;
    assert_eq!(status, StatusCode::OK, "{file}");
    assert_eq!(file["name"], "my photo.png");
    let id = file["id"].as_str().unwrap().to_string();

    // Ann gets it back as it was; Bob, who cannot see the board, does not
    let req = Request::builder().uri(format!("/api/files/{id}")).header("authorization", format!("Bearer {}", ann.token.as_ref().unwrap())).body(Body::empty()).unwrap();
    let res = s.app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.headers()["content-type"], "image/png");
    assert_eq!(res.into_body().collect().await.unwrap().to_bytes().to_vec(), png);
    assert_eq!(s.status(&bob, "GET", &format!("/files/{id}"), None).await, StatusCode::NOT_FOUND);

    // No SVG (scripts), nothing empty, not on a board Bob cannot edit
    assert_eq!(upload(&ann, &did, "image/svg+xml", b"<svg/>".to_vec()).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(upload(&ann, &did, "image/png", vec![]).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(upload(&bob, &did, "image/png", png.clone()).await.0, StatusCode::NOT_FOUND);

    // Pasted on another board: a copy that belongs to that board
    let other = s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Other", "kind": "flow" }))).await;
    let copied = s.ok(&ann, "POST", &format!("/files/{id}/copy"), Some(json!({ "documentId": other["id"] }))).await;
    assert_ne!(copied["id"], file["id"]);
    s.ok(&ann, "DELETE", &format!("/documents/{did}"), None).await;
    assert_eq!(s.status(&ann, "GET", &format!("/files/{id}"), None).await, StatusCode::NOT_FOUND, "gone with its board");
    assert_eq!(s.status(&ann, "GET", &format!("/files/{}", copied["id"].as_str().unwrap()), None).await, StatusCode::OK);
}

#[sqlx::test(migrations = "./migrations")]
async fn trash_stars_recent(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, did) = project(&s, &ann).await;
    let doc = format!("/documents/{did}");

    // Opened and starred
    s.ok(&ann, "POST", &format!("{doc}/opened"), Some(json!({}))).await;
    assert_eq!(s.ok(&ann, "GET", "/recent", None).await[0]["documentId"], did.as_str());
    s.ok(&ann, "PUT", &format!("/stars/{did}"), Some(json!({ "kind": "document" }))).await;
    s.ok(&ann, "PUT", &format!("/stars/{pid}"), Some(json!({ "kind": "project" }))).await;
    assert_eq!(s.ok(&ann, "GET", "/stars", None).await.as_array().unwrap().len(), 2);
    s.ok(&ann, "DELETE", &format!("/stars/{pid}"), None).await;
    assert_eq!(s.ok(&ann, "GET", "/stars", None).await, json!([{ "itemId": did, "kind": "document" }]));

    // Deleting a board puts it in the trash: gone everywhere, back with restore
    s.ok(&ann, "DELETE", &doc, None).await;
    assert_eq!(s.status(&ann, "GET", &doc, None).await, StatusCode::NOT_FOUND);
    assert_eq!(s.ok(&ann, "GET", &format!("/projects/{pid}/documents"), None).await, json!([]));
    assert_eq!(s.ok(&ann, "GET", "/recent", None).await, json!([]));
    let trash = s.ok(&ann, "GET", "/trash", None).await;
    assert_eq!((trash[0]["id"].as_str(), trash[0]["kind"].as_str(), trash[0]["projectName"].as_str()), (Some(did.as_str()), Some("document"), Some("Shop")));
    s.ok(&ann, "POST", &format!("/trash/{did}/restore"), Some(json!({}))).await;
    s.ok(&ann, "GET", &doc, None).await;
    assert_eq!(s.ok(&ann, "GET", "/trash", None).await, json!([]));

    // Someone else cannot see or restore Ann's trash
    let bob = s.register("bob@example.com", "Bob").await;
    s.ok(&ann, "DELETE", &doc, None).await;
    assert_eq!(s.ok(&bob, "GET", "/trash", None).await, json!([]));
    assert_eq!(s.status(&bob, "POST", &format!("/trash/{did}/restore"), Some(json!({}))).await, StatusCode::NOT_FOUND);
    // Deleted for good
    s.ok(&ann, "DELETE", &format!("/trash/{did}"), None).await;
    assert_eq!(s.status(&ann, "POST", &format!("/trash/{did}/restore"), Some(json!({}))).await, StatusCode::NOT_FOUND);

    // A project too, for its owner
    s.ok(&ann, "DELETE", &format!("/projects/{pid}"), None).await;
    assert_eq!(s.ok(&ann, "GET", "/projects", None).await, json!([]));
    assert_eq!(s.ok(&ann, "GET", "/trash", None).await[0]["kind"], "project");
    s.ok(&ann, "POST", &format!("/trash/{pid}/restore"), Some(json!({}))).await;
    assert_eq!(s.ok(&ann, "GET", "/projects", None).await[0]["id"], pid.as_str());
}

#[sqlx::test(migrations = "./migrations")]
async fn search_inside_boards(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, did) = project(&s, &ann).await;
    s.ok(&ann, "PUT", &format!("/documents/{did}"), Some(flow_doc(&pid, &did, "Check the stock levels"))).await;

    let hits = s.ok(&ann, "GET", "/search?q=STOCK", None).await;
    assert_eq!((hits[0]["documentId"].as_str(), hits[0]["snippet"].as_str()), (Some(did.as_str()), Some("Check the stock levels")));
    // Too short, no match, % taken literally
    assert_eq!(s.ok(&ann, "GET", "/search?q=s", None).await, json!([]));
    assert_eq!(s.ok(&ann, "GET", "/search?q=nothing%20like%20it", None).await, json!([]));
    assert_eq!(s.ok(&ann, "GET", "/search?q=%25", None).await, json!([]));
    // Not for someone without access, nor once it is in the trash
    let bob = s.register("bob@example.com", "Bob").await;
    assert_eq!(s.ok(&bob, "GET", "/search?q=stock", None).await, json!([]));
    s.ok(&ann, "DELETE", &format!("/documents/{did}"), None).await;
    assert_eq!(s.ok(&ann, "GET", "/search?q=stock", None).await, json!([]));
}

#[sqlx::test(migrations = "./migrations")]
async fn sign_up_limit_per_address(pool: PgPool) {
    let s = Server::new(pool);
    // Behind the (trusted) proxy: the address is the first in X-Forwarded-For
    let sign_up = |n: usize, ip: &'static str| {
        let req = Request::builder()
            .method("POST")
            .uri("/api/auth/register")
            .header("content-type", "application/json")
            .header("x-forwarded-for", format!("{ip}, 10.0.0.1"))
            .body(Body::from(json!({ "email": format!("user{n}@example.com"), "name": "U", "password": "correct horse" }).to_string()))
            .unwrap();
        s.app.clone().oneshot(req)
    };
    for n in 0..10 {
        assert_eq!(sign_up(n, "203.0.113.7").await.unwrap().status(), StatusCode::OK, "sign-up {n}");
    }
    assert_eq!(sign_up(10, "203.0.113.7").await.unwrap().status(), StatusCode::TOO_MANY_REQUESTS);
    // Someone else is not affected
    assert_eq!(sign_up(11, "198.51.100.2").await.unwrap().status(), StatusCode::OK);
}

/// Bob (in the project) and Cy (not) are mentioned: only Bob hears of it, in his
/// inbox and by mail; Ann hears of Bob's answer; the project's activity tells it all.
#[sqlx::test(migrations = "./migrations")]
async fn mentions_inbox_activity(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let bob = s.register("bob@example.com", "Bob").await;
    let cy = s.register("cy@example.com", "Cy").await;
    let (pid, did) = project(&s, &ann).await;
    let doc = format!("/documents/{did}");
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "bob@example.com", "role": "editor" }))).await;
    let verify = s.link_token("bob@example.com", "/verify/");
    s.ok(&As::default(), "POST", "/auth/verify", Some(json!({ "token": verify }))).await;
    let mine = s.ok(&bob, "GET", "/invites/mine", None).await;
    s.ok(&bob, "POST", "/invites/respond", Some(json!({ "id": mine[0]["id"], "accept": true }))).await;
    let id_of = |v: Value| v["user"]["id"].as_str().unwrap().to_string();
    let (bob_id, cy_id) = (id_of(s.ok(&bob, "GET", "/auth/me", None).await), id_of(s.ok(&cy, "GET", "/auth/me", None).await));

    let body = format!("@[Bob]({bob_id}) and @[Cy]({cy_id}): is this right?");
    let thread = s.ok(&ann, "POST", &format!("{doc}/comments"), Some(json!({ "body": body, "anchor": { "kind": "node", "id": "n" } }))).await;
    let inbox = s.ok(&bob, "GET", "/inbox", None).await;
    assert_eq!(inbox["unread"], 1);
    assert_eq!((inbox["items"][0]["kind"].as_str(), inbox["items"][0]["actor"].as_str()), (Some("mention"), Some("Ann")));
    assert_eq!(inbox["items"][0]["excerpt"], "@Bob and @Cy: is this right?");
    assert_eq!(inbox["items"][0]["documentName"], "Flow");
    assert!(s.state.mailer.sent().iter().any(|m| m.to == "bob@example.com" && m.subject == "Ann mentioned you on Flow"));
    // Cy cannot see the board: nothing for him
    assert_eq!(s.ok(&cy, "GET", "/inbox", None).await["unread"], 0);
    assert!(!s.state.mailer.sent().iter().any(|m| m.to == "cy@example.com" && m.subject.contains("mentioned")));

    // Bob answers: Ann hears of it (not Bob himself)
    s.ok(&bob, "POST", &format!("{doc}/comments"), Some(json!({ "body": "Yes", "parentId": thread["id"] }))).await;
    let inbox = s.ok(&ann, "GET", "/inbox", None).await;
    assert_eq!((inbox["unread"].as_u64(), inbox["items"][0]["kind"].as_str()), (Some(1), Some("reply")));
    assert_eq!(s.ok(&bob, "GET", "/inbox", None).await["unread"], 1);
    // Read
    s.ok(&bob, "PUT", "/inbox/read", Some(json!({}))).await;
    assert_eq!(s.ok(&bob, "GET", "/inbox", None).await["unread"], 0);

    // Activity: edits close together are one entry; renames keep the old name
    s.ok(&bob, "PUT", &doc, Some(flow_doc(&pid, &did, "one"))).await;
    s.ok(&bob, "PUT", &doc, Some(flow_doc(&pid, &did, "two"))).await;
    s.ok(&ann, "PUT", &format!("{doc}/name"), Some(json!({ "name": "Order flow" }))).await;
    let feed = s.ok(&ann, "GET", &format!("/projects/{pid}/activity"), None).await;
    let kinds: Vec<&str> = feed.as_array().unwrap().iter().map(|a| a["kind"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["renamed", "edited", "commented", "commented", "joined", "created"]);
    assert_eq!((feed[0]["detail"].as_str(), feed[0]["documentName"].as_str()), (Some("Flow"), Some("Order flow")));
    assert_eq!((feed[1]["actor"].as_str(), feed[1]["count"].as_u64()), (Some("Bob"), Some(2)));
    // Not for someone outside the project
    assert_eq!(s.status(&cy, "GET", &format!("/projects/{pid}/activity"), None).await, StatusCode::NOT_FOUND);
}

/// Name, password (other devices logged out), devices, email (confirmed again),
/// giving a project away, and deleting an account (not while others share one).
#[sqlx::test(migrations = "./migrations")]
async fn account_settings(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let bob = s.register("bob@example.com", "Bob").await;
    let login = |email: &'static str, password: &'static str| {
        let s = &s;
        async move {
            let req = Request::builder()
                .method("POST")
                .uri("/api/auth/login")
                .header("content-type", "application/json")
                .header("x-flow-client", "desktop")
                .body(Body::from(json!({ "email": email, "password": password }).to_string()))
                .unwrap();
            let res = s.app.clone().oneshot(req).await.unwrap();
            let status = res.status();
            let v: Value = serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap_or(Value::Null);
            (status, As { token: v["token"].as_str().map(String::from), ..As::default() })
        }
    };
    let (_, ann_laptop) = login("ann@example.com", "correct horse").await;

    // Name
    assert_eq!(s.ok(&ann, "PUT", "/account/name", Some(json!({ "name": "Ann Lee" }))).await["user"]["name"], "Ann Lee");
    assert_eq!(s.status(&ann, "PUT", "/account/name", Some(json!({ "name": "  " }))).await, StatusCode::BAD_REQUEST);

    // Devices: two, this one marked
    let list = s.ok(&ann, "GET", "/account/sessions", None).await;
    assert_eq!(list.as_array().unwrap().len(), 2);
    assert_eq!(list.as_array().unwrap().iter().filter(|x| x["current"] == true).count(), 1);

    // Password: the current one is needed; then the laptop is logged out
    assert_eq!(s.status(&ann, "PUT", "/account/password", Some(json!({ "current": "wrong", "newPassword": "battery staple" }))).await, StatusCode::FORBIDDEN);
    s.ok(&ann, "PUT", "/account/password", Some(json!({ "current": "correct horse", "newPassword": "battery staple" }))).await;
    assert_eq!(s.status(&ann_laptop, "GET", "/auth/me", None).await, StatusCode::UNAUTHORIZED);
    assert_eq!(login("ann@example.com", "battery staple").await.0, StatusCode::OK);
    // Logging out one device by its id
    let other = s.ok(&ann, "GET", "/account/sessions", None).await.as_array().unwrap().iter().find(|x| x["current"] == false).unwrap()["id"].as_str().unwrap().to_string();
    s.ok(&ann, "DELETE", &format!("/account/sessions/{other}"), None).await;
    assert_eq!(s.ok(&ann, "GET", "/account/sessions", None).await.as_array().unwrap().len(), 1);

    // Email: the password again, not someone else's address, then confirmed by mail
    assert_eq!(s.status(&ann, "PUT", "/account/email", Some(json!({ "email": "bob@example.com", "password": "battery staple" }))).await, StatusCode::CONFLICT);
    let me = s.ok(&ann, "PUT", "/account/email", Some(json!({ "email": "ann@lee.example", "password": "battery staple" }))).await;
    assert_eq!((me["user"]["email"].as_str(), me["emailVerified"].as_bool()), (Some("ann@lee.example"), Some(false)));
    let verify = s.link_token("ann@lee.example", "/verify/");
    s.ok(&As::default(), "POST", "/auth/verify", Some(json!({ "token": verify }))).await;

    // A project shared with Bob: Ann cannot delete her account yet
    let (pid, _) = project(&s, &ann).await;
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "bob@example.com", "role": "editor" }))).await;
    let verify = s.link_token("bob@example.com", "/verify/");
    s.ok(&As::default(), "POST", "/auth/verify", Some(json!({ "token": verify }))).await;
    let mine = s.ok(&bob, "GET", "/invites/mine", None).await;
    s.ok(&bob, "POST", "/invites/respond", Some(json!({ "id": mine[0]["id"], "accept": true }))).await;
    let (status, err, _) = s.call(&ann, "DELETE", "/account", Some(json!({ "password": "battery staple" }))).await;
    assert_eq!(status, StatusCode::CONFLICT, "{err}");
    assert!(err.to_string().contains("Shop"));

    // She gives it to Bob, and becomes co-owner
    let bob_id = s.ok(&bob, "GET", "/auth/me", None).await["user"]["id"].as_str().unwrap().to_string();
    assert_eq!(s.status(&bob, "POST", &format!("/projects/{pid}/transfer"), Some(json!({ "userId": bob_id }))).await, StatusCode::FORBIDDEN);
    s.ok(&ann, "POST", &format!("/projects/{pid}/transfer"), Some(json!({ "userId": bob_id }))).await;
    assert_eq!(s.ok(&bob, "GET", "/projects", None).await[0]["role"], "owner");
    assert_eq!(s.ok(&ann, "GET", "/projects", None).await[0]["role"], "coOwner");

    // Now she can go; her own projects go with her, Bob's stays
    assert_eq!(s.status(&ann, "DELETE", "/account", Some(json!({ "password": "wrong" }))).await, StatusCode::FORBIDDEN);
    s.ok(&ann, "DELETE", "/account", Some(json!({ "password": "battery staple" }))).await;
    assert_eq!(s.status(&ann, "GET", "/auth/me", None).await, StatusCode::UNAUTHORIZED);
    assert_eq!(login("ann@lee.example", "battery staple").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(s.ok(&bob, "GET", "/projects", None).await.as_array().unwrap().len(), 1);
}

#[sqlx::test(migrations = "./migrations")]
async fn wiki(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let eve = s.register("eve@example.com", "Eve").await;
    let (project, board) = project(&s, &ann).await;

    // Off: no pages; on: a home page
    assert_eq!(s.status(&ann, "POST", &format!("/projects/{project}/documents"), Some(json!({ "name": "P", "kind": "text", "page": {} }))).await, StatusCode::BAD_REQUEST);
    let p = s.ok(&ann, "PUT", &format!("/projects/{project}/wiki"), Some(json!({ "enabled": true }))).await;
    assert_eq!(p["wiki"]["enabled"], true);
    let new_page = |name: &str, parent: Option<&str>| json!({ "name": name, "kind": "text", "page": parent.map_or(json!({}), |p| json!({ "parentId": p })) });
    let a = s.ok(&ann, "POST", &format!("/projects/{project}/documents"), Some(new_page("A", None))).await["id"].as_str().unwrap().to_string();
    let b = s.ok(&ann, "POST", &format!("/projects/{project}/documents"), Some(new_page("B", Some(&a)))).await["id"].as_str().unwrap().to_string();
    assert_eq!(s.status(&ann, "POST", &format!("/projects/{project}/documents"), Some(json!({ "name": "X", "kind": "flow", "page": {} }))).await, StatusCode::BAD_REQUEST, "only documents are pages");
    let docs = s.ok(&ann, "GET", &format!("/projects/{project}/documents"), None).await;
    let home = docs.as_array().unwrap().iter().find(|d| d["page"]["home"] == true).unwrap()["id"].as_str().unwrap().to_string();

    // A page under its own page: refused
    assert_eq!(s.status(&ann, "PUT", &format!("/documents/{a}/page"), Some(json!({ "page": { "parentId": b } }))).await, StatusCode::BAD_REQUEST);
    assert_eq!(s.status(&ann, "PUT", &format!("/documents/{home}/page"), Some(json!({ "page": null }))).await, StatusCode::BAD_REQUEST, "home stays");

    // A links the board; the board's backlinks show A (not to someone without access)
    let html = format!(r#"<p>See <a data-doc="{board}" href="/d/{board}">Board</a></p><div data-embed="{board}"></div>"#);
    s.ok(&ann, "PUT", &format!("/documents/{a}"), Some(json!({ "id": a, "projectId": project, "folderId": null, "order": 1.0, "name": "A", "content": { "kind": "text", "data": { "markdown": "See", "html": html } } }))).await;
    let links = s.ok(&ann, "GET", &format!("/documents/{board}/backlinks"), None).await;
    assert_eq!(links.as_array().unwrap().iter().map(|l| l["name"].as_str().unwrap()).collect::<Vec<_>>(), vec!["A"]);
    assert_eq!(s.status(&eve, "GET", &format!("/documents/{board}/backlinks"), None).await, StatusCode::NOT_FOUND);

    // Published: only pages with the status published, and the boards they embed
    assert_eq!(s.status(&eve, "PUT", &format!("/projects/{project}/wiki/publish"), Some(json!({ "published": true }))).await, StatusCode::NOT_FOUND);
    let p = s.ok(&ann, "PUT", &format!("/projects/{project}/wiki/publish"), Some(json!({ "published": true }))).await;
    let token = p["wiki"]["publishedToken"].as_str().unwrap().to_string();
    let nobody = As::default();
    let tree = s.ok(&nobody, "GET", &format!("/wiki/{token}"), None).await;
    assert_eq!(tree["pages"].as_array().unwrap().len(), 1, "only the home page is published: {tree}");
    assert_eq!(s.status(&nobody, "GET", &format!("/wiki/{token}/documents/{a}"), None).await, StatusCode::NOT_FOUND, "a draft");
    assert_eq!(s.status(&nobody, "GET", &format!("/wiki/{token}/documents/{board}"), None).await, StatusCode::NOT_FOUND, "embedded only in a draft");
    s.ok(&ann, "PUT", &format!("/documents/{a}/page"), Some(json!({ "page": { "status": "published" } }))).await;
    s.ok(&nobody, "GET", &format!("/wiki/{token}/documents/{a}"), None).await;
    assert_eq!(s.ok(&nobody, "GET", &format!("/wiki/{token}/documents/{board}"), None).await["id"], board.as_str(), "embedded in a published page");
    s.ok(&nobody, "GET", &format!("/wiki/{token}/documents/{board}/drawing"), None).await;
    assert_eq!(s.status(&nobody, "GET", &format!("/wiki/{token}/documents/{b}"), None).await, StatusCode::NOT_FOUND, "b is a draft");
    assert_eq!(s.status(&nobody, "GET", &format!("/wiki/wrong-token-1/documents/{a}"), None).await, StatusCode::NOT_FOUND);
    // Through the link nothing can be changed
    assert_ne!(s.status(&nobody, "PUT", &format!("/documents/{a}/page"), Some(json!({ "page": { "status": "draft" } }))).await, StatusCode::NO_CONTENT);

    // Unpublished: the link stops working
    s.ok(&ann, "PUT", &format!("/projects/{project}/wiki/publish"), Some(json!({ "published": false }))).await;
    assert_eq!(s.status(&nobody, "GET", &format!("/wiki/{token}"), None).await, StatusCode::NOT_FOUND);
}

fn kanban_doc(project: &str, doc: &str, name: &str, card: &str, entries: Value, spent: f64) -> Value {
    json!({ "id": doc, "projectId": project, "folderId": null, "order": 1, "name": name,
            "content": { "kind": "kanban", "data": { "key": "SB", "columns": [ { "id": "c", "title": "Doing", "cards": [
              { "id": card, "number": 1, "title": card, "description": "", "spentHours": spent, "timeEntries": entries } ] } ] } } })
}

#[sqlx::test(migrations = "./migrations")]
async fn time_report(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, _) = project(&s, &ann).await;
    let board = |name: &'static str| {
        let (s, ann, pid) = (&s, &ann, pid.clone());
        async move { s.ok(ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": name, "kind": "kanban" }))).await["id"].as_str().unwrap().to_string() }
    };
    let (open, secret) = (board("Open").await, board("Secret").await);
    const H: u64 = 3_600_000;
    let entry = |id: &str, from: u64, to: u64| json!({ "id": id, "startedAt": from * H, "endedAt": to * H, "userId": "u1", "userName": "Ann" });
    s.ok(&ann, "PUT", &format!("/documents/{open}"), Some(kanban_doc(&pid, &open, "Open", "work", json!([entry("e1", 1, 3), entry("e2", 30, 31)]), 5.0))).await;
    s.ok(&ann, "PUT", &format!("/documents/{secret}"), Some(kanban_doc(&pid, &secret, "Secret", "hidden", json!([entry("e3", 2, 4)]), 2.0))).await;

    // Ann sees both boards, all sessions, and the 2 hours typed in on "work" (5h total, 3h in sessions)
    let all = s.ok(&ann, "GET", &format!("/projects/{pid}/time"), None).await;
    assert_eq!(all["boards"].as_array().unwrap().len(), 2);
    assert_eq!(all["entries"].as_array().unwrap().len(), 3);
    let work = all["cards"].as_array().unwrap().iter().find(|c| c["id"] == "work").unwrap();
    assert_eq!((work["ticket"].as_str(), work["undatedHours"].as_f64()), (Some("SB-1"), Some(2.0)));

    // A period keeps the sessions that overlap it
    let day1 = s.ok(&ann, "GET", &format!("/projects/{pid}/time?from={}&to={}", 0, 24 * H), None).await;
    assert_eq!(day1["entries"].as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap()).collect::<Vec<_>>(), ["e1", "e3"]);

    // Cat, invited to the "Open" board only, does not see the other board's time
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "cat@example.com", "role": "viewer", "documentId": open }))).await;
    let token = s.link_token("cat@example.com", "/invite/");
    let cat = s.register("cat@example.com", "Cat").await;
    s.ok(&cat, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await;
    let hers = s.ok(&cat, "GET", &format!("/projects/{pid}/time"), None).await;
    assert_eq!(hers["boards"].as_array().unwrap().iter().map(|b| b["name"].as_str().unwrap()).collect::<Vec<_>>(), ["Open"]);
    assert!(hers["entries"].as_array().unwrap().iter().all(|e| e["boardId"] == open.as_str()));

    // Someone outside the project gets nothing
    let dan = s.register("dan@example.com", "Dan").await;
    assert_eq!(s.status(&dan, "GET", &format!("/projects/{pid}/time"), None).await, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "./migrations")]
async fn time_not_on_a_card(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, flow) = project(&s, &ann).await;
    let secret = s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Secret notes", "kind": "text" }))).await["id"].as_str().unwrap().to_string();
    const H: i64 = 3_600_000;
    let log = format!("/projects/{pid}/time-entries");

    // Ann logs research on the flowchart, and a meeting on a board Bob will not see
    let research = s.ok(&ann, "POST", &log, Some(json!({ "startedAt": H, "endedAt": 3 * H, "activity": "Compared payment providers", "category": "Research", "documentId": flow }))).await;
    assert_eq!((research["category"].as_str(), research["userId"].is_string()), (Some("Research"), true));
    s.ok(&ann, "POST", &log, Some(json!({ "startedAt": 4 * H, "endedAt": 5 * H, "category": "Meeting", "documentId": secret }))).await;
    // What it was is needed, the end after the start, and the board in this project
    assert_eq!(s.status(&ann, "POST", &log, Some(json!({ "startedAt": H, "endedAt": 2 * H }))).await, StatusCode::BAD_REQUEST);
    assert_eq!(s.status(&ann, "POST", &log, Some(json!({ "startedAt": 2 * H, "endedAt": H, "category": "Research" }))).await, StatusCode::BAD_REQUEST);
    assert_eq!(s.status(&ann, "POST", &log, Some(json!({ "startedAt": H, "endedAt": 2 * H, "category": "Research", "documentId": "elsewhere" }))).await, StatusCode::BAD_REQUEST);

    // In the report, with the categories used
    let report = s.ok(&ann, "GET", &format!("/projects/{pid}/time"), None).await;
    let entries = report["entries"].as_array().unwrap();
    assert_eq!(entries.len(), 2);
    assert!(entries.iter().all(|e| e["cardId"].is_null()));
    assert_eq!(entries[0]["activity"], "Compared payment providers");
    assert_eq!(report["categories"], json!(["Meeting", "Research"]));
    assert_eq!(report["boards"].as_array().unwrap().len(), 2, "the boards the time is about");

    // A timer: one at a time per person
    let first = s.ok(&ann, "POST", &log, Some(json!({ "startedAt": 10 * H, "category": "Support" }))).await;
    assert!(first["endedAt"].is_null());
    let second = s.ok(&ann, "POST", &log, Some(json!({ "startedAt": 11 * H, "category": "Review" }))).await;
    let running = s.ok(&ann, "GET", "/time-entries/running", None).await;
    assert_eq!(running["id"], second["id"]);
    let report = s.ok(&ann, "GET", &format!("/projects/{pid}/time"), None).await;
    let support = report["entries"].as_array().unwrap().iter().find(|e| e["id"] == first["id"]).unwrap().clone();
    assert!(support["endedAt"].is_number(), "the first timer stopped");
    // Stopping it
    let stopped = s.ok(&ann, "PUT", &format!("/time-entries/{}", second["id"].as_str().unwrap()), Some(json!({ "startedAt": 11 * H, "endedAt": 12 * H, "category": "Review" }))).await;
    assert_eq!(stopped["endedAt"].as_i64(), Some(12 * H));
    assert_eq!(s.ok(&ann, "GET", "/time-entries/running", None).await, Value::Null);

    // Bob, a viewer of the project with no access to the secret notes: he sees the time,
    // not which hidden board it was about, and cannot log or change any
    s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": "bob@example.com", "role": "viewer" }))).await;
    let token = s.link_token("bob@example.com", "/invite/");
    let bob = s.register("bob@example.com", "Bob").await;
    s.ok(&bob, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await;
    let bob_id = s.ok(&bob, "GET", "/auth/me", None).await["user"]["id"].as_str().unwrap().to_string();
    s.ok(&ann, "PUT", &format!("/documents/{secret}/roles/{bob_id}"), Some(json!({ "role": "none" }))).await;
    let his = s.ok(&bob, "GET", &format!("/projects/{pid}/time"), None).await;
    let meeting = his["entries"].as_array().unwrap().iter().find(|e| e["category"] == "Meeting").unwrap().clone();
    assert!(meeting["boardId"].is_null(), "the hidden board is not named");
    assert!(!his["boards"].as_array().unwrap().iter().any(|b| b["name"] == "Secret notes"));
    assert_eq!(s.status(&bob, "POST", &log, Some(json!({ "startedAt": H, "endedAt": 2 * H, "category": "Research" }))).await, StatusCode::FORBIDDEN);

    // As an editor he logs his own, and cannot change Ann's; Ann (the owner) can remove his
    s.ok(&ann, "PUT", &format!("/projects/{pid}/members/{bob_id}"), Some(json!({ "role": "editor" }))).await;
    let bobs = s.ok(&bob, "POST", &log, Some(json!({ "startedAt": 20 * H, "endedAt": 21 * H, "activity": "Read the docs" }))).await;
    assert_eq!(bobs["userName"], "Bob");
    let rid = research["id"].as_str().unwrap();
    assert_eq!(s.status(&bob, "PUT", &format!("/time-entries/{rid}"), Some(json!({ "startedAt": H, "endedAt": 9 * H, "category": "Research" }))).await, StatusCode::FORBIDDEN);
    assert_eq!(s.status(&bob, "DELETE", &format!("/time-entries/{rid}"), None).await, StatusCode::FORBIDDEN);
    assert_eq!(s.status(&ann, "DELETE", &format!("/time-entries/{}", bobs["id"].as_str().unwrap()), None).await, StatusCode::NO_CONTENT);
}

/// A kanban board with one sprint: card A (3 points, 4h) in `a_in`, card B (2 points) done
fn burn_doc(project: &str, doc: &str, a_in: &str) -> Value {
    let a = json!({ "id": "a", "title": "A", "description": "", "sprintId": "s1", "points": 3, "expectedHours": 4 });
    let b = json!({ "id": "b", "title": "B", "description": "", "sprintId": "s1", "points": 2 });
    let (todo, done) = if a_in == "done" { (json!([]), json!([a, b])) } else { (json!([a]), json!([b])) };
    json!({ "id": doc, "projectId": project, "folderId": null, "order": 1, "name": "Sprints", "content": { "kind": "kanban", "data": {
        "sprints": [{ "id": "s1", "name": "Sprint 1", "state": "active", "startDate": "2026-12-01", "endDate": "2026-12-14" }],
        "columns": [{ "id": "todo", "title": "To do", "cards": todo }, { "id": "done", "title": "Done", "done": true, "cards": done }]
    } } })
}

#[sqlx::test(migrations = "./migrations")]
async fn burn(pool: PgPool) {
    let db = pool.clone();
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, flow) = project(&s, &ann).await;
    let id = s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Sprints", "kind": "kanban" }))).await["id"].as_str().unwrap().to_string();
    let path = format!("/documents/{id}/burn");
    let events = |v: &Value| v["events"].as_array().unwrap().clone();

    // Saved: a row for the whole board and one for the sprint
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "todo"))).await;
    let first = s.ok(&ann, "GET", &path, None).await;
    assert_eq!(first["sprints"][0]["name"], "Sprint 1");
    let e = events(&first);
    assert_eq!(e.len(), 2);
    let sprint = e.iter().find(|x| x["sprintId"] == "s1").unwrap();
    assert_eq!((sprint["total"]["points"].as_f64(), sprint["done"]["points"].as_f64(), sprint["total"]["hours"].as_f64()), (Some(5.0), Some(2.0), Some(4.0)));
    assert!(e.iter().any(|x| x["sprintId"].is_null()), "the whole board");

    // The same again: nothing new; card A done: a row for each again
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "todo"))).await;
    assert_eq!(events(&s.ok(&ann, "GET", &path, None).await).len(), 2);
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "done"))).await;
    let e = events(&s.ok(&ann, "GET", &path, None).await);
    assert_eq!(e.len(), 4);
    assert_eq!(e.last().unwrap()["done"]["cards"].as_u64(), Some(2));

    // A board from before rows were kept: its past comes from its saved versions
    sqlx::query("DELETE FROM kanban_burn").execute(&db).await.unwrap();
    sqlx::query("UPDATE document_versions SET created_at = now() - interval '3 days'").execute(&db).await.unwrap();
    let e = events(&s.ok(&ann, "GET", &path, None).await);
    assert_eq!(e.len(), 4, "two from the version (A not done), two for now (A done)");
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as f64;
    assert!(e[0]["at"].as_f64().unwrap() < now - 2.0 * 86_400_000.0);
    assert_eq!(e[0]["done"]["cards"].as_u64(), Some(1));

    // Only a kanban board has one, and only for who may see it
    assert_eq!(s.status(&ann, "GET", &format!("/documents/{flow}/burn"), None).await, StatusCode::BAD_REQUEST);
    let dan = s.register("dan@example.com", "Dan").await;
    assert_eq!(s.status(&dan, "GET", &path, None).await, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "./migrations")]
async fn card_events(pool: PgPool) {
    let db = pool.clone();
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, flow) = project(&s, &ann).await;
    let id = s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Sprints", "kind": "kanban" }))).await["id"].as_str().unwrap().to_string();
    let path = format!("/documents/{id}/card-events");
    let kinds = |v: Value| v.as_array().unwrap().iter().map(|e| format!("{}:{}", e["cardId"].as_str().unwrap(), e["kind"].as_str().unwrap())).collect::<Vec<_>>();

    // The first save: both cards added, B (in Done) also done; who saved it is kept
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "todo"))).await;
    let first = s.ok(&ann, "GET", &path, None).await;
    assert_eq!(kinds(first.clone()), ["a:added", "b:added", "b:done"]);
    assert!(first[0]["userId"].is_string());

    // A moves to Done; the same again changes nothing
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "done"))).await;
    s.ok(&ann, "PUT", &format!("/documents/{id}"), Some(burn_doc(&pid, &id, "done"))).await;
    let all = s.ok(&ann, "GET", &path, None).await;
    assert_eq!(kinds(all.clone())[3..], ["a:moved", "a:done"]);
    assert_eq!((all[3]["from"].as_str(), all[3]["to"].as_str()), (Some("todo"), Some("done")));

    // From a time on
    let later = s.ok(&ann, "GET", &format!("{path}?from={}", all[3]["at"].as_f64().unwrap() as u64), None).await;
    assert_eq!(kinds(later), ["a:moved", "a:done"]);

    // A board from before they were kept: its past from its versions
    sqlx::query("DELETE FROM card_events").execute(&db).await.unwrap();
    sqlx::query("UPDATE document_versions SET created_at = now() - interval '2 days'").execute(&db).await.unwrap();
    assert_eq!(kinds(s.ok(&ann, "GET", &path, None).await), ["a:added", "b:added", "b:done", "a:moved", "a:done"]);

    // Only of a kanban board, and only for who may see it
    assert_eq!(s.status(&ann, "GET", &format!("/documents/{flow}/card-events"), None).await, StatusCode::BAD_REQUEST);
    let dan = s.register("dan@example.com", "Dan").await;
    assert_eq!(s.status(&dan, "GET", &path, None).await, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "./migrations")]
async fn scrum_roles(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, flow) = project(&s, &ann).await;
    let mut joined = Vec::new();
    for (email, name) in [("bob@example.com", "Bob"), ("cat@example.com", "Cat")] {
        s.ok(&ann, "POST", &format!("/projects/{pid}/invites"), Some(json!({ "email": email, "role": "editor" }))).await;
        let token = s.link_token(email, "/invite/");
        let who = s.register(email, name).await;
        s.ok(&who, "POST", "/invites/respond", Some(json!({ "token": token, "accept": true }))).await;
        let id = s.ok(&who, "GET", "/auth/me", None).await["user"]["id"].as_str().unwrap().to_string();
        joined.push((who, id));
    }
    let (bob, bob_id) = &joined[0];
    let cat_id = &joined[1].1;
    let roles = |v: Value| v.as_array().unwrap().iter().map(|m| format!("{}:{}", m["user"]["name"].as_str().unwrap(), m["scrumRole"].as_str().unwrap_or("-"))).collect::<Vec<_>>();
    let set = |user: &str, role: Value| (format!("/projects/{pid}/members/{user}/scrum-role"), json!({ "scrumRole": role }));

    // Bob is the Product Owner; then Cat is, and Bob becomes a Developer (one Product Owner)
    let (path, body) = set(bob_id, json!("productOwner"));
    s.ok(&ann, "PUT", &path, Some(body)).await;
    let (path, body) = set(cat_id, json!("productOwner"));
    s.ok(&ann, "PUT", &path, Some(body)).await;
    assert_eq!(roles(s.ok(&ann, "GET", &format!("/projects/{pid}/members"), None).await), ["Ann:-", "Bob:developer", "Cat:productOwner"]);
    // None again
    let (path, body) = set(cat_id, Value::Null);
    s.ok(&ann, "PUT", &path, Some(body)).await;

    // A board's people carry it too (the kanban board shows it)
    let access = s.ok(&ann, "GET", &format!("/documents/{flow}/access"), None).await;
    let bob_there = access["members"].as_array().unwrap().iter().find(|m| m["user"]["name"] == "Bob").unwrap().clone();
    assert_eq!(bob_there["scrumRole"], "developer");

    // Only who manages the people sets it
    let (path, body) = set(cat_id, json!("scrumMaster"));
    assert!(s.status(bob, "PUT", &path, Some(body)).await.is_client_error());
}

#[sqlx::test(migrations = "./migrations")]
async fn project_classes(pool: PgPool) {
    let s = Server::new(pool);
    let ann = s.register("ann@example.com", "Ann").await;
    let (pid, _) = project(&s, &ann).await;
    let board = |nodes: Value| json!({ "kind": "flow", "data": { "camera": { "x": 0, "y": 0, "zoom": 1 }, "edges": [], "nodes": nodes } });
    let classes = s
        .ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Domain", "kind": "flow",
            "content": board(json!([{ "id": "o", "kind": "class", "x": 0, "y": 0, "w": 100, "h": 100, "text": "Order\n--\ntotal: int", "color": "white" }])) })))
        .await["id"]
        .as_str()
        .unwrap()
        .to_string();
    s.ok(&ann, "POST", &format!("/projects/{pid}/documents"), Some(json!({ "folderId": null, "name": "Checkout", "kind": "flow",
        "content": board(json!([{ "id": "l", "kind": "lifeline", "x": 0, "y": 0, "w": 100, "h": 300, "text": "order : Order", "color": "white",
          "modelRef": { "documentId": classes, "nodeId": "o" } }])) })))
        .await;
    let list = s.ok(&ann, "GET", &format!("/projects/{pid}/classes"), None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);
    assert_eq!(list[0]["name"], "Order");
    assert_eq!(list[0]["documentName"], "Domain");
    assert_eq!(list[0]["usedIn"][0]["documentName"], "Checkout");
    assert_eq!(list[0]["usedIn"][0]["nodeId"], "l");
    // Not for who is not in the project
    let dan = s.register("dan@example.com", "Dan").await;
    assert_ne!(s.status(&dan, "GET", &format!("/projects/{pid}/classes"), None).await, StatusCode::OK);
}
