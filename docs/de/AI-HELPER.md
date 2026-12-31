# Hilfe von einem KI-Assistenten bekommen

**Sprachen:** [English](../en/AI-HELPER.md) · **Deutsch** · [Français](../fr/AI-HELPER.md) · [Español](../es/AI-HELPER.md) · [日本語](../ja/AI-HELPER.md)

Ein KI-Assistent wie ChatGPT, Claude, Gemini oder Copilot kann dich Schritt für Schritt durch die Installation und Einrichtung von DunneLearn führen. Auf dieser Seite steht, wie du das sicher machst, und du findest hier eine Nachricht zum Kopieren und Einfügen.

DunneLearn hat eine Datei namens **`AGENTS.md`**, die für KI-Assistenten geschrieben ist: Sie erklärt ihnen, wie DunneLearn installiert und eingerichtet wird und welche Sicherheitsregeln sie einhalten müssen. **Achte darauf, dass dein Assistent sie liest.** Du findest sie auf der GitHub-Seite von DunneLearn (verlinkt auf <https://dunnecorp.com/download>): Öffne dort `AGENTS.md` und nutz **Download raw file** (den Knopf ⤓), oder kopier ihren Text.

---

## Wähl, wie du dir helfen lässt

### Möglichkeit 1: Ein Chat-Assistent in deinem Webbrowser (am einfachsten)

Zum Beispiel **ChatGPT** (chatgpt.com), **Claude** (claude.ai), **Gemini** (gemini.google.com) oder **Microsoft Copilot** (copilot.microsoft.com).

1. Beginn einen neuen Chat.
2. **Häng `AGENTS.md` an**: Zieh die heruntergeladene Datei in das Chat-Fenster, oder benutz den Knopf 📎 / **+**. Wenn du keine Dateien anhängen kannst, füg ihren Text in den Chat ein.
3. Kopier **die Nachricht weiter unten**, füll die Stellen in [eckigen Klammern] aus und schick sie ab.
4. Mach immer nur einen Schritt auf einmal. Wenn der Assistent fragt, was du siehst, beschreib es, oder kopier die Meldung aus DunneLearn und füg sie in den Chat ein.

Ein Chat-Assistent **kann deinen Bildschirm nicht sehen und deinen Computer nicht bedienen**. Du machst jeden Schritt selbst, so behältst du die Kontrolle.

### Möglichkeit 2: Ein Assistent, der auf deinem Computer arbeitet (für Menschen, die sich schon etwas besser auskennen)

Zum Beispiel **Claude Code**, **OpenAI Codex**, **Gemini CLI**, **Cursor** oder **GitHub Copilot** in VS Code. Diese Assistenten können Befehle für dich ausführen, was du für DunneLearn selten brauchst: Die Installation ist ein ganz normaler Download. Am nützlichsten sind sie für Ollama, oder wenn etwas schiefgeht.

Sie fragen nach, bevor sie einen Befehl ausführen. **Lies, was jeder Befehl macht, bevor du zustimmst.** Wenn er nicht zur Anleitung oder zu den Regeln weiter unten passt, sag Nein.

**Schalte keinen Modus wie „auto-approve“, „YOLO“, „full auto“ oder „skip permissions“ ein.** Der Assistent muss dich vor jedem Befehl fragen.

### Möglichkeit 3: Ein Mensch

Ein Freund, eine Freundin oder jemand aus der Familie kann dir mit [GUIDE.md](GUIDE.md) und `AGENTS.md` helfen. Die Sicherheitsregeln gelten auch für diese Person.

---

## Die Nachricht zum Kopieren

Kopier alles im Kasten, änder die Stellen in [eckigen Klammern] und schick es zusammen mit `AGENTS.md` an deinen Assistenten.

```text
Hallo! Bitte hilf mir, DunneLearn zu installieren und einzurichten. Das ist
eine Lese-App für Menschen, die eine Sprache lernen. Ich bin kein technisch
versierter Mensch.

Lies bitte zuerst die angehängte Datei AGENTS.md und halte dich an ihre
Anweisungen und Sicherheitsregeln.

So wünsche ich mir deine Hilfe:
- Antworte bitte auf Deutsch, in einfachen, alltäglichen Worten, und
  erkläre jeden Fachbegriff.
- Gib mir immer nur EINEN Schritt. Warte, bis ich sage, dass es geklappt
  hat (oder dir sage, was ich sehe), bevor du mir den nächsten Schritt gibst.
- Sag mir vor jedem Befehl in einem Satz, was er macht.
- Wenn etwas schiefgeht, hilf mir in Ruhe, es zu verstehen. Geh nicht
  hastig weiter.

Sicherheitsregeln, an die du dich halten musst:
- Frag niemals nach meinem API-Schlüssel, meinen Passwörtern oder nach
  etwas aus der Bibliothek von DunneLearn, und schreib sie niemals in eine
  Datei oder einen Befehl. Meinen API-Schlüssel füge ich selbst in den
  Einstellungen von DunneLearn ein (Engines, API-Schlüssel).
- Schick mich für DunneLearn nur zu dunnecorp.com/download oder zur
  GitHub-Seite von DunneLearn, für Ollama nur zu ollama.com und für
  DunneTurnstile nur zu github.com/aacloudguy/dunneturnstile. Keine
  anderen Downloads oder Skripte.
- Gib mir keinen Befehl, der "sudo" benutzt (außer zum Installieren der
  .deb-Datei von DunneLearn unter Linux, wie es in der Anleitung steht).
- Mach DunneLearn nicht von anderen Computern aus erreichbar, und sag mir
  nicht, dass ich Gatekeeper, SmartScreen oder mein Antivirenprogramm
  abschalten soll.
- Lade keine meiner DunneLearn-Dateien hoch, veröffentliche sie nicht und
  gib sie nicht weiter.
- Wenn du in dem, was ich einfüge, jemals einen API-Schlüssel siehst
  (Schlüssel von Anthropic beginnen mit "sk-ant-"), hör auf und sag mir,
  dass ich diesen Schlüssel löschen und einen neuen erstellen soll.
- Wenn du AGENTS.md nicht lesen kannst, sag mir das, bevor du mir
  irgendeinen Befehl gibst.

Über mich:
- Mein Computer: [Mac / Windows / Linux / iPad / iPhone, und das Modell,
  wenn ich es weiß, oder "Ich weiß es nicht"]
- Die Sprache, die ich am besten spreche: [zum Beispiel Deutsch, Englisch,
  Italienisch …]
- Die Sprache, die ich lernen möchte: [Deutsch / Französisch / Spanisch /
  Japanisch / Englisch]
- Die Engine, die ich benutzen möchte: [Claude / Gemini / Ollama auf meinem
  eigenen Computer / ich bin nicht sicher, bitte hilf mir bei der Wahl]
```

---

## Warnzeichen: Hör auf, wenn dein Helfer …

- **nach deinem API-Schlüssel oder einem Passwort fragt.** Er braucht beides niemals. Deinen Schlüssel fügst du nur in DunneLearn unter **⚙ → Engines → API-Schlüssel** ein.
- **dir einen Befehl gibt, der mit `sudo` beginnt**, oder dich bittet, dein Passwort in ein Terminal einzugeben (die einzige Ausnahme ist die Installation der `.deb`-Datei von DunneLearn unter Linux).
- **„einen Port öffnen“, „im Netzwerk freigeben“, einen Tunnel einrichten oder „es öffentlich machen“ möchte.**
- **deine Dateien hochladen, „pushen“ oder veröffentlichen möchte**, oder die Bibliothek von DunneLearn irgendwohin schicken möchte.
- **den Schutz deines Computers abschalten möchte**: Gatekeeper, SmartScreen, dein Antivirenprogramm oder deine Firewall.
- **dich DunneLearn von irgendwo anders herunterladen lässt als von dunnecorp.com oder seiner GitHub-Seite.**
- **dir Befehle gibt, die nicht aus der Anleitung oder aus `AGENTS.md` stammen**, und nicht erklären kann, warum sie nötig sind.

Wenn so etwas passiert, sag Nein und hol dir Hilfe von jemandem, dem du vertraust.

**Bevor du Text oder ein Bildschirmfoto in einen Chat einfügst, prüf, dass kein API-Schlüssel darin steht** (ein langer Code; die von Anthropic beginnen mit `sk-ant-`). Falls doch einmal ein Schlüssel irgendwo eingefügt wurde, lösch ihn (unter <https://platform.claude.com> oder <https://aistudio.google.com>) und erstell einen neuen.
