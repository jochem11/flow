# Running a server

[← Flow](../README.md) · **Running a server** · [For developers](development.md)

Flow has no central service: you run the server yourself, and your data stays with you. The
server is Rust with PostgreSQL. It serves the web version, and the desktop app talks to it.

## Trying it

Needs [Docker](https://www.docker.com/products/docker-desktop/):

```bash
git clone https://github.com/jochem11/flow.git
cd flow
docker compose up --build
```

Then open <http://localhost:8080> and sign up. Mails are written to the `outbox` folder instead
of being sent.

## Running it for real

`prod.env.example` lists the settings: the address, mail and Google sign-in. Copy it to
`prod.env`, fill it in, and start the production server:

```bash
cp prod.env.example prod.env # once: passwords, mail, address (see the comments in it)
npm run server:prod          # the production server in the background, on http://localhost:8090
npm run server:prod:logs     # whether mail and Google sign-in are on
npm run server:prod:stop
```

To reach it from other devices:

1. Set `PUBLIC_URL` to its `https://` address (cookies are then secure).
2. Either turn on the Cloudflare Tunnel in `prod.env`, or put a TLS proxy in front (Caddy, nginx)
   that also passes WebSockets (`/api/ws/…`). The tunnel needs no open ports, and works on your
   own computer and in the cloud alike. A private network such as Tailscale works too.

## Settings

All from environment variables or `server/.env` (see `server/src/config.rs`):

| Variable                                                            |                                                                                                                         |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | `postgres://…` (required); tables are created and updated on start                                                      |
| `PUBLIC_URL`                                                        | where people reach the server; used in mails and links (default `http://localhost:8080`)                                |
| `BIND`                                                              | the address to listen on (default `0.0.0.0:8080`)                                                                       |
| `WEB_DIR`                                                           | the web build to serve (`npm run build` → `dist`)                                                                       |
| `ALLOWED_ORIGINS`                                                   | other origins that may call the API (the desktop app, the Vite dev server)                                              |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                          | Google sign-in (off when not set)                                                                                       |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | sending mail                                                                                                            |
| `MAIL_OUTBOX`                                                       | write mails to this folder instead (development)                                                                        |
| `TRUST_PROXY`                                                       | `1` behind a proxy that sets `X-Forwarded-For` (Caddy, a tunnel): rate limits per client address                        |
| `DESKTOP_SCHEME`                                                    | the desktop app's link scheme, for links from mails and Google sign-in (default `flowapp`; Flow Dev uses `flowapp-dev`) |

### Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials): *Create
   credentials → OAuth client ID → Web application*.
2. *Authorized redirect URI*: `<PUBLIC_URL>/api/auth/google/callback`
   (e.g. `http://localhost:8080/api/auth/google/callback`).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The login screen then shows *Continue with
   Google*. The desktop app opens the browser for it, and gets the session back on a local port.

The button only shows on a server that has both set: check it with
`curl <PUBLIC_URL>/api/auth/providers`. An account made with a password and a Google account with
the same (verified) address become one account.

### Mail

Sign-up confirmations, password resets, invitations and access requests are sent over SMTP. Any
provider works: Resend, Mailgun, Postmark, Gmail… Without `SMTP_HOST`, mails go to `MAIL_OUTBOX`
as JSON files, or only to the log.

## Development and production

Two of everything, side by side on one computer:

|             | Development                                                    | Production                                         |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------- |
| Desktop app | **Flow Dev** (`nl.jochem.flowapp.dev`, links `flowapp-dev://`) | **Flow** (`nl.jochem.flowapp`, links `flowapp://`) |
| Its server  | `http://localhost:8080` (`.env.development`)                   | `VITE_SERVER_URL` in `.env.production`             |
| Server      | `docker-compose.yml` + `.env`, or `cargo run` + `server/.env`  | `docker-compose.prod.yml` + `prod.env`             |
| Mail        | to `./outbox` until `SMTP_HOST` is set                         | SMTP (required)                                    |
| Database    | its own                                                        | its own (`flow-prod`, apart from development's)    |

Flow and Flow Dev each keep their own local projects, settings and sign-in.

```bash
npm run start:dev            # all of development at once: the server in Docker + Flow Dev
npm run start:dev:web        # the same with the web version (http://localhost:1420)
npm run app:dev              # Flow Dev, live reloading, against localhost:8080
npm run app:build:dev        # Flow Dev as an installable app
npm run app:build            # Flow for production (set VITE_SERVER_URL in .env.production first)
npm run server:dev           # the server + PostgreSQL in Docker, on http://localhost:8080
```

## The desktop app

- **Your server.** The released builds start out pointing at the author's own server. On the
  login screen, open *Server* at the bottom and fill in the address of yours.
- **The first start.** The builds are not signed with a paid certificate. The first time, Windows
  asks *More info → Run anyway*, and macOS asks *System Settings → Privacy & Security → Open
  Anyway*.
- **Matching versions.** Keep the server and the app at the same version: a newer app needs the
  routes and tables of a newer server.

### Releasing it

When a tag with the new version is pushed, GitHub builds Flow for Windows and Mac
(`.github/workflows/desktop-app.yml`) and puts the installers on a release:

```bash
git tag app-v0.4.1 && git push origin app-v0.4.1
```

- **Updating.** An installed Flow looks at the latest release when it starts, and offers *Update
  and restart* (`src/core/version.ts`).
- **The signing key.** Updates are signed. The private key is the repository secret
  `TAURI_SIGNING_PRIVATE_KEY`, and its public half is in `src-tauri/tauri.conf.json`. Without
  that key no installed app accepts an update any more, so keep a copy of it.
- **The server first.** Update the server before or together with the app. Its new tables are
  made on start (`server/migrations/`).

## Backups

Everything, uploaded files included, is in PostgreSQL, so backing up is one `pg_dump`:

```bash
docker compose -p flow-prod exec -T db pg_dump -U flow flow > flow-backup.sql
```
