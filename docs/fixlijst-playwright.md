# Fixlijst uit de Playwright-test (20 november 2026)

Drie echte bugs en tien kleinere punten, gevonden met Playwright (headless Chromium) tegen
`http://localhost:8080` op branch `wiki`. Er waren geen JavaScript-fouten en geen mislukte
netwerkrequests; de enige 4xx-responses kwamen van foutpaden die bewust zijn opgezocht (fout
wachtwoord, ongeldige links).

Vink elk punt af zodra het gefixt is. Stand 8 december: alles gefixt. Paden zijn relatief aan de root van de repo.

## Bugs

- [x] **Owner-paneel (wie mag wat op dit board) is onzichtbaar, op elk board**

  Klik op "Owner" in de topbalk: het paneel `.access-panel` opent wel (380×252 px, met inhoud),
  maar je ziet alleen een dunne lijn onder de topbalk. Oorzaak: `.doc-header { overflow: hidden }`
  in [src/styles/03-panels.css:436](../src/styles/03-panels.css#L436), bedoeld voor het inklappen
  van de topbalk. Het paneel staat in
  [src/workspace/sharing/ShareDialog.tsx:362](../src/workspace/sharing/ShareDialog.tsx#L362)
  binnen de header en wordt daardoor afgeknipt. Cards en More werken wel, omdat die buiten de
  header worden getekend.

  Fixrichting: render het paneel via een `Portal` (zoals [src/ui/Dialog.tsx](../src/ui/Dialog.tsx))
  met `position: fixed`, of zet de overflow alleen op de onderdelen die inklappen.

  Gefixt met [src/ui/Popover.tsx](../src/ui/Popover.tsx); het Checks-paneel van diagrammen in de
  topbalk had hetzelfde probleem en gebruikt die nu ook.

- [x] **Velden met class `panel-field` missen hun opmaak, en worden rood zodra je erin klikt**

  Commit `d84c519` ("Lite: no code features…") verwijderde de basisregel voor
  `.lang-select, .vis-select, .panel-field, .type-input` (hoogte 28px, padding 0 7px, rand 1px
  `--panel-border`, radius 6px, `background: var(--bg)`, `font-size: 12.5px`). Daardoor tonen de
  velden de browser-standaard (2px inset). Ook zijn de `:focus`-selectors in de `.invalid`-regel
  beland, in [src/styles/19-class-panel.css:45](../src/styles/19-class-panel.css#L45): elk
  gefocust veld krijgt kleur en rand `--danger` (#d6455d).

  Waar zichtbaar: de Account-dialoog, de chart-editor (titel, assen, story-select) en het
  Class-diagrampaneel. In dat laatste lopen de velden "Type" en "void" ook rechts het paneel uit.

  Fixrichting: zet de basisregel terug (zonder `.lang-select`) en maak `:focus` weer
  `border-color: var(--accent)`, los van `.invalid`.

- [x] **Cmd+K in een document plakt de URL achter de selectie in plaats van de selectie te linken**

  Selecteer tekst, druk Cmd+K, plak een URL en druk Enter: het resultaat is
  `woord<a>https://…</a>`. Met de linkknop in de toolbar wordt de selectie wel correct gelinkt.
  De handler staat in [src/boards/text/RichTextEditor.tsx:319](../src/boards/text/RichTextEditor.tsx#L319);
  bij het toepassen (rond [regel 302](../src/boards/text/RichTextEditor.tsx#L302)) is
  `editor.state.selection.empty` waar, dus de editor heeft de selectie dan al verloren.

  Eerst handmatig nagaan in een echte browser: dit is alleen headless gezien.

  **Geen bug** (8 december): Playwright drukte Cmd+K in dezelfde milliseconde als de selectie werd
  gemaakt, voordat de editor die had overgenomen. Met een normale pauze wordt de selectie gelinkt.

## Layout en kleinere punten

- [x] **Kanban-kaartdialoog: sluitknop staat midden bovenin**

  In een dialoog van x=250 tot 1190 staat × op x=732: rechts van de linkerkolom in plaats van
  rechtsboven. Ook op mobiel. Component:
  [src/boards/kanban/KanbanCardDialog.tsx](../src/boards/kanban/KanbanCardDialog.tsx) (`.kd-top`).

- [x] **Kanban-kaartdialoog: datumveld "Due" steekt buiten de rechterkolom**

  Het veld eindigt op x=1187, 3px van de rand van de dialoog; de andere velden stoppen op 1165.

- [x] **`[[`-suggesties in de wiki noemen elk diagram "Flowchart"**

  Activity diagram, Class diagram en Mind map krijgen het label Flowchart. Oorzaak:
  `KIND_LABEL[d.kind]` in [src/wiki/editor/docLink.tsx:34](../src/wiki/editor/docLink.tsx#L34);
  elk diagram heeft kind `flow`. Gebruik het diagramtype, zoals de sidebar al doet.

- [x] **Sjabloonkiezer heet "New eer diagram"**

  Door `.toLowerCase()` in [src/workspace/BoardDialogs.tsx:100](../src/workspace/BoardDialogs.tsx#L100).

- [x] **Cmd+K-zoekresultaten tonen ruwe markdown en HTML**

  Zoek op tekst in een tabelcel: het fragment toont `--- | --- | <br>celtekst<br> | cel2<br>`.
  Strip markdown-syntax en tags uit het fragment.

- [x] **Naamveld van een board is een paar pixels te smal**

  "PW Document" wordt "PW Documen": `scrollWidth` 112 tegen `clientWidth` 109 in
  `input[aria-label="Document name"]`. Ook in de gastweergave, waar ruimte genoeg is.

- [x] **Commentaarformulier: label "On the board" overlapt de rand van het tekstvak**

  Zichtbaar na Comments → New comment. Label-tekst:
  [src/workspace/comments/Comments.tsx:56](../src/workspace/comments/Comments.tsx#L56).

- [x] **Te kort nieuw wachtwoord: knop wordt alleen uitgeschakeld**

  In Account settings geeft "Change password" geen uitleg. Toon bijvoorbeeld "Minimaal 8 tekens"
  (de server-regel in `check_password`, [server/src/auth.rs:257](../server/src/auth.rs#L257)).

- [x] **Na uitloggen kom je op "Open this board in the Flow app?"**

  De URL blijft `/d/<board>`, dus je krijgt de app-keuze in plaats van het inlogscherm. Ga na
  uitloggen naar `/`.

- [x] **Melding voor een ongeldige uitnodiging is krom**

  Er staat "This invitation (it may have expired or been answered) not found", omdat
  `AppError::not_found` er " not found" achter plakt. Plekken:
  [server/src/routes/members.rs:332](../server/src/routes/members.rs#L332) en
  [:376](../server/src/routes/members.rs#L376). Gebruik een eigen 404 met een hele zin.

- [x] **Kleine dingen in de diagrammen** (test ze op de borden in project "Testborden", zie onderaan)

  1. Cmd+F zoomde in de test naar 400%. Oorzaak: het zoekveld kreeg pas iets later de focus,
     dus letters die je direct na Cmd+F typt gingen naar het board (daar zijn het sneltoetsen).
     Nu krijgt het veld meteen de focus, en een vorige zoekterm staat geselecteerd.
     Bord **Test: zoeken**: druk Cmd+F en typ meteen "Keuze".
  2. De werkbalk van een geselecteerde lijn dekte het blok erboven af. Nu kiest hij een plek
     die geen blok bedekt. Bord **Test: lijn-werkbalk**: klik op een lijn tussen twee blokken.
  3. Het label van een bericht aan zichzelf liep over de activatiebalk. Nu staat het rechts van
     de lus, ook in de export. Bord **Test: sequence-labels**: kijk naar "Wachtwoord controleren
     tegen de hash", "Sessie maken…" en "Token bewaren", en exporteer naar SVG.

## Toegankelijkheid

- [x] **Dialogen missen `role="dialog"` en `aria-modal`**

  Het gaat om [src/ui/Dialog.tsx](../src/ui/Dialog.tsx) (gebruikt door Share, Account, Version
  history, de sjabloonkiezer en meer), [src/ui/PreviewDialog.tsx](../src/ui/PreviewDialog.tsx),
  [src/boards/eer/SqlImportDialog.tsx](../src/boards/eer/SqlImportDialog.tsx),
  [src/boards/flow/DiagramImportDialog.tsx](../src/boards/flow/DiagramImportDialog.tsx) en
  [src/account/UploadDialog.tsx](../src/account/UploadDialog.tsx). De kanban-kaartdialoog heeft
  het wel. Focus-trapping is niet getest.

- [x] **Uitklappijltjes in de sidebar hebben geen toegankelijke naam**

  `button.twisty` naast projecten heeft geen tekst, `title` of `aria-label`. Geef ze bijvoorbeeld
  `aria-label="Uitklappen"` met `aria-expanded`.

## Niet getest

Alles wat een echte mail verstuurt is overgeslagen, omdat `.env` Gmail SMTP gebruikt.

- Registratie afronden, e-mail bevestigen, wachtwoord resetten, e-mail wijzigen
- Iemand uitnodigen voor een project of board
- Inloggen met Google
- Account verwijderen (alleen met fout wachtwoord geprobeerd)
- Samenwerken met twee gebruikers: presence, cursors, inbox-meldingen, mentions
- Offline gebruik en de desktop-app (deep links)
- "Complete sprint" op kanban en de timer tot het einde

## Testdata en opnieuw testen

In de lokale Postgres op de Mac staat een testgebruiker die direct in de database is aangemaakt,
zodat er geen mail werd verstuurd. Die werkt alleen op localhost.

| Wat | Waarde |
| --- | --- |
| Gebruiker | `playwright-test@flow.test` / `PlaywrightTest123!` |
| User-id | `pwtest-91c42e6a-9c14-420d-bc7b-874ad8b15449` |
| Projecten | "Welcome to Flow", twee keer "PW Testproject" (één is leeg) en "Testborden" |
| Gepubliceerde wiki | `http://localhost:8080/w/cuMuEb3qA3JnlwVZX4_Fow` |
| Publieke deellink | `http://localhost:8080/b/xyHDd9H_liRORPYIANkyTw` (PW Document) |

Zo test je opnieuw:

1. Log in als de testgebruiker op `http://localhost:8080`.
2. Open een board uit "PW Testproject" of "Testborden" en kies "Continue in the browser".
3. Volg het punt uit deze lijst.

Het project **Testborden** heeft drie borden om de diagrampunten mee na te lopen: *Test: zoeken*
(28 blokken, met "Keuze" helemaal achteraan), *Test: lijn-werkbalk* (blokken dicht op elkaar,
korte lijnen) en *Test: sequence-labels* (berichten aan zichzelf met lange labels).

- [ ] Testgebruiker en zijn projecten opruimen als alles getest is
