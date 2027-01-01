# DunneLearn: Einrichtung und Anleitung

**Sprachen:** [English](../en/GUIDE.md) · **Deutsch** · [Français](../fr/GUIDE.md) · [Español](../es/GUIDE.md) · [日本語](../ja/GUIDE.md)

DunneLearn ist eine kostenlose, quelloffene Lese-App (Open Source) für Menschen, die eine Sprache lernen. Öffne eine Webseite, füge einen Text ein oder zieh ein Bild hinein: DunneLearn zeigt den Text in der Sprache, die du lernst, und daneben eine Übersetzung in deine eigene Sprache. Notizen am Rand erklären die Grammatik und die Wörter. Du kannst **Deutsch, Französisch, Spanisch, Japanisch oder Englisch** lernen, und deine eigene Sprache kann eine von etwa 25 sein.

Diese Anleitung ist für alle gedacht, nicht nur für technisch versierte Menschen. Wenn dir ein Schritt schwierig vorkommt, bitte jemanden, ihn gemeinsam mit dir zu machen: einen Freund, eine Freundin, jemanden aus der Familie oder einen KI-Assistenten. In [AI-HELPER.md](AI-HELPER.md) steht, wie du dir von einem KI-Assistenten helfen lässt, und dort findest du auch eine Nachricht, die du hineinkopieren kannst.

---

## ⚠️ Bitte zuerst lesen: 7 Sicherheitsregeln

1. **Lade DunneLearn nur von <https://dunnecorp.com/download> herunter** (oder von der offiziellen GitHub-Seite, auf die dort verlinkt wird). Kopien von anderen Websites könnten so verändert worden sein, dass sie deine API-Schlüssel stehlen.

2. **Deine Konten gehören nur dir.** Benutz dein eigenes Konto bei Anthropic oder Google. Gib deine Passwörter nicht weiter, und lass andere Menschen DunneLearn nicht mit deinem Konto benutzen.

3. **Behandle einen API-Schlüssel wie eine Kreditkartennummer.** Ein *API-Schlüssel* (englisch „API key“) ist ein langes Passwort von Anthropic (es beginnt mit `sk-ant-`) oder von Google. Wer ihn hat, kann das Geld auf diesem Konto ausgeben.
   - Gib ihn nur in DunneLearn unter **⚙ Einstellungen → Engines → API-Schlüssel** ein. DunneLearn bewahrt ihn im Schlüsselbund deines Systems auf (dem Passwort-Tresor, den dein Computer oder dein Telefon eingebaut hat) und zeigt ihn nie wieder an.
   - Füg ihn **niemals** in eine E-Mail, eine Chat-Nachricht, ein Dokument oder einen KI-Assistenten ein.
   - Wenn du glaubst, dass er in falsche Hände geraten ist, lösch ihn sofort (unter <https://platform.claude.com> oder <https://aistudio.google.com>) und erstell einen neuen.

4. **Deine Bibliothek ist dein Tagebuch.** DunneLearn speichert deinen Leseverlauf, deinen Wortschatz, deine Lernkarten, die Bilder, die du hineingezogen hast, die Texte, die du eingefügt hast, und deine Ausgaben in seinem Datenordner (siehe [Deine Bibliothek](#deine-bibliothek)). Lade ihn nicht hoch, verschick ihn nicht per E-Mail und leg ihn nicht auf GitHub.

5. **Was du liest, wird an die Engine geschickt, die du wählst.** Mit **Claude** geht jeder Absatz und jedes Bild an Anthropic, mit **Gemini** an Google, damit sie übersetzt und erklärt werden. Für Nachrichten, Artikel und Bücher ist das in Ordnung. Füg nichts Privates oder Vertrauliches ein, zum Beispiel Briefe anderer Menschen, Unterlagen von der Arbeit, medizinische Informationen oder Passwörter. Mit **Ollama** bleibt alles auf deinen eigenen Computern.

6. **Die Notizen können falsch sein.** Die Modelle sind sehr gut, machen aber Fehler. Das kommt eher bei Notizen mit der Markierung **„nachprüfen“** vor. Diese stammen von den günstigeren oder kleineren Modellen. Wenn dir etwas seltsam vorkommt, schlag es in einem Wörterbuch nach.

7. **Schalte den Schutz deines Computers nicht ab.** Für die Installation von DunneLearn brauchst du nie `sudo`, nie dein Passwort in einem Terminal, und du musst weder Gatekeeper noch SmartScreen noch dein Antivirenprogramm abschalten. Wenn dir jemand das sagt, hör auf.

---

## Was du brauchst

- **Einen Computer oder ein Tablet:**
  - **Mac** mit macOS 13 (Ventura) oder neuer, mit Apple-Chip oder Intel.
  - **Windows** 10 oder 11 (64 Bit).
  - **Linux** (64 Bit; Ubuntu 22.04 oder neuer oder ein ähnliches System).
  - **iPad oder iPhone** mit iOS/iPadOS 18 oder neuer: kommt noch, über Apples App TestFlight.
- **Eine Internetverbindung.**
- **Eine „Engine“**, die das Übersetzen übernimmt. Du kannst mehr als eine einrichten und jederzeit wechseln:

| Engine | Was du brauchst | Was es kostet |
|---|---|---|
| **Claude** (von Anthropic) | Ein API-Konto bei Anthropic mit Guthaben und einen API-Schlüssel | Du zahlst nur, was du verbrauchst. Mit dem Standardmodell höchstens etwa ein halber US-Cent pro Absatz, also rund 10 Cent für einen langen Artikel. |
| **Gemini** (von Google) | Ein Konto bei Google AI Studio und einen API-Schlüssel | Du zahlst nur, was du verbrauchst, etwa dreimal so viel wie bei Claude: mit dem Standardmodell rund 1 US-Cent pro Absatz. Google bietet auch eine kostenlose Stufe an, kann dann aber das, was du liest, zur Verbesserung seiner Produkte verwenden. |
| **Ollama** (auf deinem eigenen Computer) | Die kostenlose App Ollama und ein darin heruntergeladenes Modell | Kostenlos. Braucht einen leistungsstarken Computer (16 GB Arbeitsspeicher oder mehr sind ein guter Anfang); die Notizen sind einfacher als bei Claude oder Gemini. Ein iPad oder iPhone kann Ollama auf einem Computer zu Hause nutzen. |

DunneLearn hört auf, Claude und Gemini zu benutzen, wenn eine monatliche Ausgabengrenze erreicht ist: 5 US-Dollar, solange du das nicht änderst. Die Kosten oben wurden im Dezember 2026 mit vollen Absätzen von etwa 35 Wörtern gemessen; kurze kosten weniger. Dieselbe Seite noch einmal zu lesen kostet nichts.

---

## Installation

### Auf einem Mac

1. Lade auf <https://dunnecorp.com/download> **DunneLearn für macOS** herunter (eine `.dmg`-Datei).
2. Doppelklicke darauf. Zieh im Fenster, das sich öffnet, **DunneLearn** auf den Ordner **Programme**.
3. Öffne DunneLearn aus **Programme** (oder drück **⌘ Leertaste** und tipp *DunneLearn*). Beim ersten Mal fragt dein Mac, ob er eine aus dem Internet geladene App öffnen soll: Klick auf **Öffnen**. DunneLearn ist signiert und von Apple geprüft, deshalb kommt keine weitere Warnung.

### Unter Windows

1. Lade auf <https://dunnecorp.com/download> **DunneLearn für Windows** herunter (eine Datei, die auf `-setup.exe` endet).
2. Doppelklicke darauf. Windows zeigt eventuell einen blauen Kasten, *„Der Computer wurde durch Windows geschützt“*, weil DunneLearn neu und für Windows noch nicht signiert ist. Klick auf **Weitere Informationen**, prüf, dass die App **DunneLearn** heißt, und klick dann auf **Trotzdem ausführen**. (Schalte SmartScreen nicht ab.)
3. Folge dem Installationsprogramm. Danach findest du DunneLearn im Startmenü.

Wenn das Installationsprogramm sagt, dass es **WebView2** braucht, lass es herunterladen: Das ist der Teil von Windows, der das Fenster von DunneLearn zeichnet, und die meisten Computer mit Windows 10 und 11 haben ihn schon.

### Unter Linux

1. Lade auf <https://dunnecorp.com/download> eines davon herunter:
   - das **`.deb`** für Ubuntu, Debian und ähnliche Systeme: Öffne es mit deiner Softwareverwaltung, oder führ in einem Terminal `sudo apt install ./DunneLearn_*.deb` aus (das ist die einzige Stelle, an der `sudo` normal ist: Es ist das Installationsprogramm deines Systems);
   - oder das **AppImage** für jedes andere System: Rechtsklick darauf → **Eigenschaften** → erlauben, es als Programm auszuführen, dann doppelklicke darauf.
2. DunneLearn bewahrt API-Schlüssel im Schlüsselbund deiner Arbeitsoberfläche auf (GNOME Keyring oder KWallet). Wenn der Schlüsselbund gesperrt ist, bittet dich deine Arbeitsoberfläche beim Start von DunneLearn eventuell, ihn zu entsperren. Das ist so gewollt.

### Auf einem iPad oder iPhone

DunneLearn für iPad und iPhone kommt über **TestFlight**, Apples App zum Ausprobieren von Apps, bevor sie im App Store sind. Auf der Download-Seite steht, sobald es so weit ist. Dann:

1. Installier **TestFlight** aus dem App Store.
2. Öffne den Einladungslink, den du bekommen hast (oder den öffentlichen TestFlight-Link auf der Download-Seite), und tipp auf **Akzeptieren** und dann auf **Installieren**.
3. Öffne DunneLearn von deinem Home-Bildschirm. TestFlight-Versionen laufen 90 Tage; TestFlight sagt dir, wenn eine neue bereit ist.

Dein iPad oder iPhone hat eine eigene Bibliothek: Was du auf deinem Computer liest, erscheint dort nicht.

---

## Eine Engine verbinden

Öffne DunneLearn und klick oben rechts auf **⚙** (Einstellungen). Wähl **A**, **B** oder **C**, oder mehr als eine.

**A. Claude (Anthropic)**

1. Geh auf <https://platform.claude.com>, erstell ein Konto und lade unter **Billing** Guthaben auf. Wenn du schon dort bist, leg als zusätzliches Sicherheitsnetz eine monatliche Ausgabengrenze fest.
2. Öffne **API Keys** und erstell einen Schlüssel. Kopier ihn. Er beginnt mit `sk-ant-`.
3. Öffne in DunneLearn **⚙ → Engines → API-Schlüssel**. Füg den Schlüssel unter **API-Schlüssel für Claude** ein und klick auf **Speichern**. Dort steht dann **Schlüssel gespeichert**, und der Schlüssel wird nie wieder angezeigt.

**B. Gemini (Google)**

1. Geh auf <https://aistudio.google.com>, melde dich mit deinem Google-Konto an und wähl **Get API key**. Wenn du nach Verbrauch zahlen willst statt die kostenlose Stufe zu nutzen, richte dort die Abrechnung ein.
2. Erstell einen Schlüssel und kopier ihn.
3. Öffne in DunneLearn **⚙ → Engines → API-Schlüssel**. Füg ihn unter **API-Schlüssel für Gemini** ein und klick auf **Speichern**.

Auf einem Mac fragt macOS eventuell beim ersten Mal, wenn DunneLearn einen Schlüssel benutzt, ob DunneLearn ihn aus deinem Schlüsselbund verwenden darf. Klick auf **Immer erlauben**.

**C. Ollama (kostenlos, auf deinem eigenen Computer)**

1. Lade Ollama von <https://ollama.com> herunter und öffne es.
2. Lade ein Modell herunter. Öffne das Terminal (Mac, Linux) oder PowerShell (Windows) und tipp zum Beispiel (das sind mehrere Gigabyte, es dauert also eine Weile):

   ```
   ollama pull qwen3
   ```

   Größere Modelle schreiben bessere Notizen, brauchen aber mehr Arbeitsspeicher. Wenn DunneLearn sagt, dass Ollama zu langsam ist, probier ein kleineres.
3. Öffne in DunneLearn **⚙ → Engines → Ollama**. Wenn Ollama auf diesem Computer läuft, lass die Adresse leer, klick auf **Modelle suchen** und wähl das Modell.

**Ollama auf einem anderen Computer** (zum Beispiel ein starker PC zu Hause für dein iPad oder einen kleinen Laptop)

1. Stell auf diesem Computer ein, dass Ollama Verbindungen aus deinem Heimnetz annimmt: Schalte in den Einstellungen der Ollama-App *Expose Ollama to the network* ein. Mach das nur in deinem eigenen Heimnetz.
2. Such in den Netzwerkeinstellungen dieses Computers seine Adresse. Sie sieht aus wie `192.168.1.20`.
3. Öffne in DunneLearn **⚙ → Engines → Ollama**. Gib die Adresse ganz oben im Ollama-Kasten unter **Adresse** ein und klick auf **Modelle suchen**. (Ein iPad oder iPhone fragt einmal, ob DunneLearn Geräte in deinem lokalen Netzwerk finden darf: Tipp auf **Erlauben**.)
4. Wähl unter **Modell** eines aus. Die Liste zeigt alle Modelle, die dieser Computer hat; du kannst jederzeit wechseln.
5. Wähl unter **Annotations-Engine** **Ollama**. Der Kasten „Zwei Schritte vor dem Start“ auf der Startseite ist dann weg.

**Diesen Computer teilen** mit anderen Geräten oder Programmen (freiwillig), damit nicht alle gleichzeitig seine Grafikkarte benutzen. Mach zuerst die fünf Schritte oben.

1. Lade auf diesem Computer DunneTurnstile herunter (kostenlos, <https://github.com/aacloudguy/dunneturnstile/releases/latest>) und mach einen Doppelklick auf das Installationsprogramm. Es fragt auf Englisch, ob andere Geräte in deinem Heimnetz sich dort abwechseln dürfen: Antworte **Yes**, wenn DunneLearn auf einem anderen Gerät läuft. (Unter Windows ist es noch nicht signiert: Klick auf **Weitere Informationen → Trotzdem ausführen**.)
2. Schalte in DunneLearn unter **⚙ → Engines → Ollama** **Mit anderen Programmen abwechseln** ein. Lass die Adresse unter **Erweitert** leer: DunneLearn sucht von selbst dort, wo Ollama ist.
3. Wenn nach einem Code gefragt wird, geh auf diesem Computer auf die Seite von DunneTurnstile. Das Installationsprogramm öffnet sie; später geht das unter Windows über das Symbol neben der Uhr, auf einem Mac oder unter Linux mit `~/.local/bin/dunneturnstile open` im Terminal. Wähl **An app** und klick auf **Add a device**.
4. Gib die 12 Ziffern in DunneLearn ein und klick auf **Verbinden**. Dort steht dann, dass DunneLearn verbunden ist. Ein Code gilt einmal und 10 Minuten lang.

Die Verbindung ist verschlüsselt, und DunneLearn prüft, ob es mit dem Computer spricht, der den Code gemacht hat. Ohne DunneTurnstile funktioniert Ollama wie gewohnt. Es ist für dein Heimnetz gemacht, nicht für das Internet.

---

## Für dich einrichten

All das findest du unter **⚙ Einstellungen**. Die Bereiche stehen oben im Seitenfeld.

1. **⚙ → Leseeinstellungen → Deine Sprache.** Wähl die Sprache, die du am besten sprichst. Übersetzungen, Wortbedeutungen, Notizen und der Lernmodus werden dann in dieser Sprache geschrieben.
2. **Wähl die Sprache, die du lernst**, mit den Sprachknöpfen in der Symbolleiste (**DE · FR · ES · JA · EN**).
3. **⚙ → Leseeinstellungen → Dein Niveau:** Wähl für jede Sprache, die du lernst, **Anfänger**, **Mittelstufe**, **Wiedereinsteiger (vor langer Zeit gelernt)** oder **Fortgeschritten**. Die Notizen werden für dieses Niveau geschrieben.
4. **⚙ → Engines → Annotations-Engine:** Wähl die Engine, die du verbunden hast. Eine Engine, die nicht bereit ist, sagt, warum, und was zu tun ist.
5. Wenn du willst, unter **Bei einem Nutzungslimit wechseln zu:** Wähl eine zweite Engine. DunneLearn nutzt sie, wenn die erste an ein Limit stößt.

> **„Deine Sprache“, „Dein Niveau“ und „Sprache der Oberfläche“ sind drei verschiedene Dinge.**
>
> - **Deine Sprache** ist die Sprache, die du *sprichst*. Sie bestimmt, welche Sprachen du *lernen* kannst: Deine eigene Sprache verschwindet aus den Sprachknöpfen und aus der Liste **Dein Niveau**, und **EN** (Englisch) erscheint dort, wenn deine Sprache nicht Englisch ist. Wenn du also **Deine Sprache** änderst, ändert sich auch die Liste **Dein Niveau**. Das ist Absicht.
> - **Dein Niveau** ist, wie gut du jede Sprache kannst, die du lernst.
> - **⚙ → Sprache der Oberfläche** ändert nur die Wörter von DunneLearn selbst: seine Knöpfe, Menüs und Meldungen. Sie kann Englisch, Deutsch, Französisch, Spanisch oder Japanisch sein, oder **Wie auf diesem Computer**. Sie ändert nicht, was du lernst, in welcher Sprache die Übersetzungen geschrieben werden, oder die Liste der Niveaus.
>
> Ein Beispiel: Jemand, der Deutsch spricht und Englisch und Französisch lernt, wählt **Deine Sprache: Deutsch**. Die Sprachknöpfe zeigen dann **FR · ES · JA · EN**, und **Dein Niveau** listet diese vier. Mit **Sprache der Oberfläche: Wie auf diesem Computer** zeigt ein deutscher Computer auch die Knöpfe von DunneLearn auf Deutsch.

---

## Im Alltag

- **Eine Seite öffnen:** Tipp oder füg eine Adresse in die Leiste oben ein und drück **Return** (oder **Eingabe**), oder klick auf der Startseite auf ein Lesezeichen. Links öffnen sich in DunneLearn, und **‹ ›** funktionieren wie die Knöpfe Zurück und Vorwärts in einem Browser.
- **Einen Text einfügen:** Auf der Startseite nimmt **Text einfügen** eine E-Mail, einen Artikel oder den Text eines Comics an, in der Sprache, die du lernst, oder in deiner eigenen Sprache.
- **Seiten in der Sprache, die du lernst,** bekommen eine Übersetzung in deine Sprache. **Seiten in deiner eigenen Sprache** werden in die Sprache übersetzt, die du lernst.
- **Zeig auf ein Wort** (oder tipp darauf, auf einem Touchscreen), um seine Karte zu sehen: Grundform, Geschlecht oder Höflichkeit, Grammatik und Bedeutung. **Klick** auf ein Wort, damit die Karte offen bleibt.
- **Farben der Unterstreichung**
  - **Deutsch, Französisch und Spanisch** zeigen das Geschlecht: **blau** männlich, **rot** weiblich, **grün** sächlich (nur Deutsch), **lila** Plural.
  - **Japanisch** zeigt die Höflichkeit. Lockere Wörter haben keine Linie. **Blau** ist höflich, **lila** (doppelte Linie) ist ehrerbietig, **bernsteinfarben** ist bescheiden.
  - **Englisch** hat keine Farben: Englische Nomen haben kein Geschlecht.
- **Japanisch:** Kleine Lesungen (Furigana) erscheinen über den Kanji. Schalte sie im Menü **Ansicht** ein oder aus.
- **Notizen am Rand:** Nummerierte farbige Punkte verbinden ein Wort mit der Notiz in derselben Farbe. Im Menü **Ansicht** stellst du ein, wie viele Notizen du siehst und ob die Übersetzung neben dem Text steht oder in eine Zeile darunter eingeklappt wird.
- **Anhören:** Zeig auf einen Satz und klick auf **🔊**, um ihn vorlesen zu lassen.
- **Wortschatz:** Der Knopf Wortschatz listet jedes Wort auf, das du dir angesehen hast, eine Liste pro Sprache. Wörter, die du schon oft gesehen hast, verblassen, damit neue auffallen.
- **Bilder** (Manga, Comics, Schilder, Speisekarten, Fotos): Zieh auf der Startseite ein Bild hinein, füg eines ein (**⌘V** auf einem Mac, sonst **Strg+V**), oder klick, um eines auszuwählen. Jede Sprechblase und jedes Stück Text wird zu einer Zeile mit Übersetzung und Notizen. (Mit Ollama braucht das ein Modell, das Bilder lesen kann.)
- **Artikel hinter einer Bezahlschranke, oder eine Website, die DunneLearn blockiert?** Kopier den Text in deinem normalen Browser und füg ihn auf der Startseite ein. (Reddit lässt seit November 2026 keine Apps wie DunneLearn mehr mitlesen; seine Links öffnen sich in deinem Browser.)
- **Aussehen und Textgröße:** Der Knopf **Aussehen und Textgröße** in der Symbolleiste (**Aa** auf einem Telefon) oder **⚙ → Darstellung** hat die Farben (Tag, Nacht, Sepia, Papier), den Kontrast und die Textgröße.
- **Kosten:** Alles wird gespeichert, deshalb ist es kostenlos, dieselbe Seite noch einmal zu lesen. **⚙ → Engines** zeigt, was Claude und Gemini diesen Monat gekostet haben.

---

## Lernmodus (freiwillig)

Der Lernmodus hilft dir, dir zu merken, was du liest. Er ist aus, bis du ihn unter **⚙ → Lernmodus → Lernmodus einschalten** einschaltest.

- **Wörter behalten:** In der Karte eines Worts macht **Lernen** eine Karte, bei der du das Wort in seinen Satz tippst; **Selbst sagen** zeigt die Übersetzung, und du tippst das Wort. Ein ☆ an einer Notiz am Rand behält den Inhalt der Notiz. Am Ende einer Seite kannst du unter **Wörter, die du hier nachgeschaut hast** mehrere auf einmal anhaken.
- **Buch zuklappen:** Am Ende einer Seite blendet **Buch zuklappen** den Text aus. Schreib auf, woran du dich erinnerst, in einer der beiden Sprachen; ein paar Wörter reichen. DunneLearn vergleicht es mit der Seite, sagt dir, woran du dich erinnert hast, was du verpasst hast und was nicht stimmte, und **Behalten** macht aus den Kernpunkten Karten. Was du schreibst, wird zum Vergleichen an deine Engine geschickt; DunneLearn behält nur das Ergebnis.
- **Wiederholen:** Der Knopf **Wiederholen** zeigt die Karten, die fällig sind. DunneLearn verteilt sie so, dass jede kurz bevor du sie vergessen würdest wiederkommt. Die Dauer einer Runde, die neuen Karten pro Tag und wie viel du behalten willst, stellst du unter **⚙ → Lernmodus** ein.

---

## Deine Bibliothek

DunneLearn bewahrt alles, was du gelesen hast, deinen Wortschatz, deine Lernkarten, Bilder und Ausgaben in einem Ordner auf deinem Gerät auf:

| System | Ordner |
|---|---|
| Mac | `~/Library/Application Support/com.dunnecorp.dunnelearn` (im Finder: **Gehe zu → Gehe zu Ordner …** und dort einfügen) |
| Windows | `%APPDATA%\com.dunnecorp.dunnelearn` (in die Adressleiste des Datei-Explorers einfügen) |
| Linux | `~/.local/share/com.dunnecorp.dunnelearn` |
| iPad, iPhone | in der App (er ist im Backup deines Geräts enthalten) |

- **Sichere ihn** mit deinem normalen Backup (Time Machine, Dateiversionsverlauf …). Beende DunneLearn vorher, wenn du den Ordner von Hand kopierst.
- **Ein neuer Computer:** Installier DunneLearn dort, beende es und kopier den Ordner an dieselbe Stelle, bevor du zu lesen beginnst.
- **Der Datenordner eines früheren DunneLearn:** Solange die Bibliothek noch leer ist, kopiert **⚙ → Leseverlauf → Aus einem DunneLearn-Ordner kopieren…** seinen Verlauf, seinen Wortschatz und seine Bilder herüber. Der alte Ordner wird nur gelesen, nie verändert.

## Weitere Einstellungen ändern

Fast alles findest du unter ⚙. Ein paar Einstellungen stehen in einer kleinen Textdatei, **`settings.toml`**, im oben genannten Bibliotheksordner. Wenn es sie noch nicht gibt, leg sie mit einem einfachen Texteditor an (TextEdit im Modus „Reiner Text“, Editor …), und starte DunneLearn neu, nachdem du sie geändert hast. Zum Beispiel:

```toml
[annotation]
monthly_cap_usd = 10.00          # höchstens so viel darf DunneLearn in einem Monat für Claude und Gemini ausgeben

[claude]
model = "claude-sonnet-5-6"      # reichhaltigere Notizen, zu einem höheren Preis
```

Du kannst dort auch deine eigenen Lesezeichen für die Startseite eintragen (`[[bookmarks]]`, wie in der `config.toml` von DunneLearn); sie ersetzen die eingebaute Liste. Wenn du unsicher bist, frag, wer dir hilft.

---

## Wenn etwas schiefgeht

| Was du siehst | Was du tun kannst |
|---|---|
| Windows sagt *„Der Computer wurde durch Windows geschützt“* | Klick auf **Weitere Informationen** und dann auf **Trotzdem ausführen** (siehe *Unter Windows*). |
| ⚙ sagt **„Kein API-Schlüssel für Claude gespeichert.“** oder **„Kein API-Schlüssel für Gemini gespeichert.“** | Speicher einen Schlüssel unter **⚙ → Engines → API-Schlüssel** (siehe *Eine Engine verbinden*). |
| *„Anthropic hat den API-Schlüssel abgelehnt“* oder *„Google hat den Gemini-API-Schlüssel abgelehnt“* | Erstell einen neuen Schlüssel, füg ihn unter **⚙ → Engines → API-Schlüssel** ein und klick auf **Speichern**. |
| *„Guthaben für die Anthropic-API aufgebraucht“* oder *„Die Gemini-Abrechnung in Google AI Studio braucht deine Aufmerksamkeit“* | Lade unter <https://platform.claude.com> (**Billing**) Guthaben auf, oder prüf die Abrechnung in Google AI Studio. |
| *„… hat ein Nutzungslimit erreicht“* | Warte ein wenig, oder klick auf den Knopf, um vorerst eine andere Engine zu nutzen. Damit das automatisch passiert, wähl unter **⚙ → Engines** eine zweite Engine. |
| Eine Meldung über das **monatliche Ausgabenlimit** | Du hast deine Ausgabengrenze erreicht. Seiten, die du schon gelesen hast, funktionieren weiter, und Ollama läuft weiter. Warte bis zum nächsten Monat, oder erhöh `monthly_cap_usd` (siehe *Weitere Einstellungen ändern*). |
| *„Ollama unter … ist nicht erreichbar“* oder *„Ollama läuft nicht“* | Öffne die Ollama-App auf diesem Computer. Bei einem anderen Computer prüf seine Adresse und ob er Verbindungen aus deinem Netz annimmt. |
| *„DunneLearn wechselt sich auf … ab, sucht Ollama aber auf …“*, oder der Kasten „Zwei Schritte vor dem Start“ auf der Startseite verschwindet nicht | DunneLearn weiß noch nicht, wo Ollama ist oder welches Modell es nehmen soll. Gib unter **⚙ → Engines → Ollama** die Adresse dieses Computers unter **Adresse** ein (nicht unter **Erweitert**), klick auf **Modelle suchen** und wähl unter **Modell** eines aus. |
| *„Das Modell … ist nicht installiert“* | Führ den angezeigten Befehl `ollama pull …` aus, oder wähl unter **⚙ → Engines → Ollama** ein anderes Modell. |
| *„Ollama hat länger als … s gebraucht“* | Dieser Computer ist für dieses Modell vielleicht zu langsam. Probier ein kleineres, oder nutz Claude oder Gemini. |
| *„Zu lang für den Kontext dieses Modells“* | Der Absatz hat nicht in den Arbeitsbereich des Modells gepasst. Probier ein anderes Modell, oder bitte jemanden, der dir hilft, `num_ctx` für Ollama zu erhöhen. |
| *„kann keine Bilder lesen“* | Das Ollama-Modell kann nicht sehen. Nutz für Bilder ein Modell, das Bilder lesen kann, oder Claude oder Gemini. |
| *„wartet auf …, bis es an der Reihe ist“* | Ein anderes Programm benutzt diesen Computer gerade. DunneLearn fängt von selbst an, sobald es an der Reihe ist. Wenn du nicht warten willst, schalte unter **⚙ → Engines → Ollama** **Mit anderen Programmen abwechseln** aus. |
| *„DunneTurnstile auf … verlangt einen Code“* | Öffne auf diesem Computer die Seite von DunneTurnstile und klick auf **Add a device**. Klick in DunneLearn auf **Code eingeben** und gib die 12 Ziffern ein. |
| *„… zeigt ein anderes Zertifikat als bisher“* | Wenn DunneTurnstile auf diesem Computer neu eingerichtet wurde, hol dir dort mit **Add a device** einen neuen Code. Wenn das niemand getan hat, antwortet vielleicht etwas anderes in deinem Netz an seiner Stelle: Schalte **Mit anderen Programmen abwechseln** nur aus, wenn du sicher bist, dass der Computer frei ist. |
| *„Das DunneTurnstile auf … ist zu alt“* | Installier auf diesem Computer die aktuelle Version und hol dir dort einen neuen Code. |
| *„DunneLearn wurde auf … angehalten“* | Jemand brauchte diesen Computer für etwas anderes. Es geht nichts verloren: Klick auf **Weiter**, wenn er wieder frei ist. |
| **🔊 sagt nichts** oder benutzt die falsche Stimme | Installier eine Stimme für die Sprache. **Mac:** Systemeinstellungen → Bedienungshilfen → Gesprochene Inhalte → Systemstimme → Stimmen verwalten. **Windows:** Einstellungen → Zeit und Sprache → Sprachausgabe → Stimmen hinzufügen. **iPad, iPhone:** Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen. **Linux:** Installier speech-dispatcher und eine Stimme (zum Beispiel espeak-ng). Starte DunneLearn dann neu. |
| Ein Absatz zeigt einen Fehler und **erneut versuchen** | Lies die Meldung daneben und such sie in dieser Tabelle. Klick dann auf **erneut versuchen**. |
| Die ganze Seite sagt **„Das hat leider nicht geklappt.“** | Die Website blockiert DunneLearn, oder sie hat eine Bezahlschranke. Kopier den Text in deinem normalen Browser und füg ihn auf der Startseite ein. |
| Unter Linux bittet dich ein Fenster, **deinen Schlüsselbund zu entsperren** | Dort bewahrt DunneLearn die API-Schlüssel auf. Entsperr ihn mit deinem Anmeldepasswort. |

Wenn du nicht weiterkommst, frag jemanden, der dir hilft, und zeig ihm [AGENTS.md](../../AGENTS.md). **Bevor du ein Bildschirmfoto oder kopierten Text weitergibst, prüf, dass kein API-Schlüssel darin steht.** Wenn du ein Problem meldest, sag dazu, welche Version du benutzt: Sie steht ganz unten unter ⚙.

---

## Auf eine neue Version aktualisieren

Lade die neue Version von <https://dunnecorp.com/download> herunter und installier sie über die alte, genauso wie beim ersten Mal. Deine Bibliothek bleibt, wo sie ist. Auf einem iPad oder iPhone bietet TestFlight das Update an.

## DunneLearn entfernen

1. **Mac:** Zieh DunneLearn aus Programme in den Papierkorb. **Windows:** Einstellungen → Apps → DunneLearn → Deinstallieren. **Linux:** Entfern das Paket, oder lösch das AppImage. **iPad, iPhone:** Halte das Symbol gedrückt → App entfernen.
2. Wenn du auch deine Bibliothek loswerden willst, lösch ihren Ordner (siehe *Deine Bibliothek*).
3. Lösch deine API-Schlüssel unter <https://platform.claude.com> und <https://aistudio.google.com>. Um sie auch vom Computer zu entfernen, nutz vor der Deinstallation **⚙ → Engines → API-Schlüssel → Entfernen**.
