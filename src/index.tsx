/* @refresh reload */
import { render } from "solid-js/web";
// The chosen theme, before anything is drawn
import "./core/theme";
import App from "./app/App";
import { inTauri } from "./core/server";
import { parseRoute } from "./app/route";
import { PublicWiki } from "./wiki/publish/PublicWiki";

// A published wiki (/w/<token>) is read without logging in: only it, not the app
const route = inTauri ? null : parseRoute(location.pathname);
render(() => (route?.kind === "wiki" ? <PublicWiki token={route.token} page={route.page} /> : <App />), document.getElementById("root") as HTMLElement);

// The web version opens without a connection too (public/sw.js); the desktop app has its files with it
if (import.meta.env.PROD && !inTauri && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
