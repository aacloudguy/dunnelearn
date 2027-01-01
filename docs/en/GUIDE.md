# DunneLearn: setup and user guide

**Languages:** **English** · [Deutsch](../de/GUIDE.md) · [Français](../fr/GUIDE.md) · [Español](../es/GUIDE.md) · [日本語](../ja/GUIDE.md)

DunneLearn is a free, open-source reading app for language learners. Open a web page, paste a text or drop in a picture, and it shows the text in the language you're learning next to a translation into your own language. Margin notes explain the grammar and the words. You can learn **German, French, Spanish, Japanese or English**, and your own language can be one of about 25.

This guide is for anyone, not only technical people. If a step looks hard, ask a helper (a friend, a family member or an AI assistant) to do it with you. [AI-HELPER.md](AI-HELPER.md) explains how to get help from an AI assistant and gives you a message to copy into it.

---

## ⚠️ Read this first: 7 safety rules

1. **Download DunneLearn only from <https://dunnecorp.com/download>** (or the official GitHub page it links to). Copies from other websites may have been changed to steal your API keys.

2. **Your accounts are yours alone.** Use your own Anthropic or Google account. Don't share your passwords, and don't let other people use DunneLearn on your account.

3. **Treat an API key like a credit card number.** An *API key* is a long password from Anthropic (it starts with `sk-ant-`) or from Google. Anyone who has it can spend the money on that account.
   - Only enter it in DunneLearn's **⚙ Settings → Engines → API keys**. DunneLearn keeps it in your system's keychain (the password safe built into your computer or phone) and never shows it again.
   - **Never** paste it into an email, a chat message, a document or an AI assistant.
   - If you think it has leaked, delete it right away (at <https://platform.claude.com> or <https://aistudio.google.com>) and make a new one.

4. **Your library is your diary.** DunneLearn keeps your reading history, vocabulary, study cards, the pictures you've dropped in, the text you've pasted, and your spending in its data folder (see [Your library](#your-library)). Don't upload it, email it or put it on GitHub.

5. **What you read is sent to the engine you choose.** With **Claude** each paragraph or picture goes to Anthropic, and with **Gemini** to Google, to be translated and explained. That's fine for news, articles and books. Don't paste anything private or confidential, like someone else's letters, work documents, medical information or passwords. With **Ollama**, everything stays on your own computers.

6. **The notes can be wrong.** The models are very good, but they make mistakes. This is more likely with notes tagged **"double-check"**, which come from the cheaper or smaller models. If something looks odd, check it in a dictionary.

7. **Don't switch your computer's protection off.** Installing DunneLearn never needs `sudo`, your password in a Terminal, or turning off Gatekeeper, SmartScreen or your antivirus. If anyone tells you to, stop.

---

## What you need

- **A computer or tablet:**
  - **Mac** with macOS 13 (Ventura) or newer, Apple silicon or Intel.
  - **Windows** 10 or 11 (64-bit).
  - **Linux** (64-bit; Ubuntu 22.04 or newer, or a similar system).
  - **iPad or iPhone** with iOS/iPadOS 18 or newer: coming, through Apple's TestFlight app.
- **An internet connection.**
- **One "engine"** to do the translating. You can set up more than one and switch at any time:

| Engine | What you need | What it costs |
|---|---|---|
| **Claude** (by Anthropic) | An Anthropic API account with credits, and an API key | Pay as you go. About half a US cent or less per paragraph with the default model, so about 10 cents for a long article. |
| **Gemini** (by Google) | A Google AI Studio account and an API key | Pay as you go, about three times as much as Claude: about 1 US cent per paragraph with the default model. Google also offers a free tier, but then it may use what you read to improve its products. |
| **Ollama** (on your own computer) | The free Ollama app and a model downloaded into it | Free. Needs a powerful computer (16 GB of memory or more is a good start); notes are simpler than Claude's or Gemini's. An iPad or iPhone can use Ollama on a computer at home. |

DunneLearn stops using Claude and Gemini when it reaches a monthly spending cap: US$5 unless you change it. The costs above were measured in December 2026 with full paragraphs of about 35 words; short ones cost less. Reading the same page again costs nothing.

---

## Install

### On a Mac

1. On <https://dunnecorp.com/download>, download **DunneLearn for macOS** (a `.dmg` file).
2. Double-click it. In the window that opens, drag **DunneLearn** onto the **Applications** folder.
3. Open DunneLearn from **Applications** (or press **⌘ Space** and type *DunneLearn*). The first time, your Mac asks whether to open an app downloaded from the internet: click **Open**. DunneLearn is signed and checked by Apple, so there's no other warning.

### On Windows

1. On <https://dunnecorp.com/download>, download **DunneLearn for Windows** (a file ending in `-setup.exe`).
2. Double-click it. Windows may show a blue box, *"Windows protected your PC"*, because DunneLearn is new and not yet signed for Windows. Click **More info**, check that the app is **DunneLearn**, then click **Run anyway**. (Don't turn SmartScreen off.)
3. Follow the installer. DunneLearn is then in the Start menu.

If the installer says it needs **WebView2**, let it download it: it's the part of Windows that draws DunneLearn's window, and most Windows 10 and 11 computers already have it.

### On Linux

1. On <https://dunnecorp.com/download>, download either:
   - the **`.deb`** for Ubuntu, Debian and similar systems: open it with your software installer, or run `sudo apt install ./DunneLearn_*.deb` in a terminal (this is the one place where `sudo` is normal: it's your system's own installer);
   - or the **AppImage** for any other system: right-click it → **Properties** → allow it to run as a program, then double-click it.
2. DunneLearn keeps API keys in your desktop's keyring (GNOME Keyring or KWallet). If the keyring is locked, your desktop may ask you to unlock it when DunneLearn starts. That's expected.

### On an iPad or iPhone

DunneLearn for iPad and iPhone is coming through **TestFlight**, Apple's app for trying apps before they're in the App Store. The download page will say when it's there. Then:

1. Install **TestFlight** from the App Store.
2. Open the invitation link you received (or the public TestFlight link on the download page) and tap **Accept**, then **Install**.
3. Open DunneLearn from your home screen. TestFlight builds last 90 days; TestFlight tells you when a new one is ready.

Your iPad or iPhone has its own library: what you read on your computer doesn't appear there.

---

## Connect an engine

Open DunneLearn and click **⚙** (Settings) at the top right. Choose **A**, **B** or **C**, or more than one.

**A. Claude (Anthropic)**

1. Go to <https://platform.claude.com>, create an account, and add credits under **Billing**. While you're there, set a monthly spending limit as an extra safety net.
2. Open **API Keys** and create a key. Copy it. It starts with `sk-ant-`.
3. In DunneLearn, open **⚙ → Engines → API keys**. Under **Claude API key**, paste the key and click **Save**. It then says **key stored**, and the key is never shown again.

**B. Gemini (Google)**

1. Go to <https://aistudio.google.com>, sign in with your Google account, and choose **Get API key**. To pay as you go instead of using the free tier, set up billing there.
2. Create a key and copy it.
3. In DunneLearn, open **⚙ → Engines → API keys**. Under **Gemini API key**, paste it and click **Save**.

On a Mac, the first time DunneLearn uses a key, macOS may ask whether DunneLearn may use it from your Keychain. Click **Always Allow**.

**C. Ollama (free, on your own computer)**

1. Download Ollama from <https://ollama.com> and open it.
2. Download a model. Open Terminal (Mac, Linux) or PowerShell (Windows) and type, for example (several gigabytes, so it takes a while):

   ```
   ollama pull qwen3
   ```

   Bigger models write better notes but need more memory. If DunneLearn says Ollama is too slow, try a smaller one.
3. In DunneLearn, open **⚙ → Engines → Ollama**. If Ollama runs on this computer, leave the address empty, click **Look for models**, and choose the model.

**Ollama on another computer** (for example, a strong PC at home for your iPad or a small laptop)

1. On that computer, let Ollama accept connections from your home network: in the Ollama app's settings, switch on *Expose Ollama to the network*. Only do this on your own home network.
2. Find that computer's address in its network settings. It looks like `192.168.1.20`.
3. In DunneLearn, open **⚙ → Engines → Ollama**. Type the address into **Address**, at the top of the Ollama box, and click **Look for models**. (An iPad or iPhone asks once whether DunneLearn may find devices on your local network: tap **Allow**.)
4. Under **Model**, choose one. The list shows every model that computer has; you can switch at any time.
5. Under **Annotation engine**, choose **Ollama**. The box "Two steps before you start" on the start page is then gone.

**Sharing that computer** with other devices or programs (optional), so they don't all use its graphics card at once. Do the five steps above first.

1. On that computer, download DunneTurnstile (free, <https://github.com/aacloudguy/dunneturnstile/releases/latest>) and double-click its installer. It asks whether other devices on your home network may take turns: answer **Yes** if DunneLearn runs on another device. (On Windows it isn't signed yet: click **More info → Run anyway**.)
2. In DunneLearn, switch on **Take turns with other programs** in **⚙ → Engines → Ollama**. Leave the address under **Advanced** empty: DunneLearn looks beside Ollama by itself.
3. If it asks for a code, go to DunneTurnstile's page on that computer. Its installer opens it; later, use its icon beside the clock on Windows, or type `~/.local/bin/dunneturnstile open` in a terminal on a Mac or on Linux. Choose **An app** and click **Add a device**.
4. Type the 12 digits into DunneLearn and click **Connect**. It then says *"Connected. DunneLearn takes turns there."* A code works once, for 10 minutes.

The connection is encrypted, and DunneLearn checks that it is talking to the computer that made the code. Without DunneTurnstile, Ollama works as usual. It is made for your home network, not for the internet.

---

## Set it up for you

All of this is in **⚙ Settings**. The sections are listed at the top of the panel.

1. **⚙ → Reading → Your language.** Choose the language you speak best. Translations, word meanings, notes and study mode are then written in it.
2. **Pick the language you're learning** with the language buttons in the toolbar (**DE · FR · ES · JA · EN**).
3. **⚙ → Reading → Your level:** for each language you're learning, choose **Beginner**, **Intermediate**, **Returning (learned it long ago)** or **Advanced**. Notes are written for that level.
4. **⚙ → Engines → Annotation engine:** choose the engine you connected. An engine that isn't ready says why, and what to do.
5. Optionally, **If it hits a usage limit, switch to:** choose a second engine. DunneLearn uses it when the first one reaches a limit.

> **"Your language", "Your level" and "Interface language" are three different things.**
>
> - **Your language** is the language you *speak*. It decides which languages you can *learn*: your own language disappears from the language buttons and from the **Your level** list, and **EN** (English) appears there if your language isn't English. So when you change **Your language**, the **Your level** list changes too. That's on purpose.
> - **Your level** is how well you know each language you're learning.
> - **⚙ → Interface language** only changes the words of DunneLearn itself: its buttons, menus and messages. It can be English, German, French, Spanish or Japanese, or **Same as this computer**. It doesn't change what you learn, what the translations are written in, or the levels list.
>
> For example: a German speaker learning English and French chooses **Your language: German**. The language buttons then show **FR · ES · JA · EN**, and **Your level** lists those four. With **Interface language: Same as this computer**, a German computer shows DunneLearn's buttons in German too.

---

## Everyday use

- **Open a page:** type or paste an address into the bar at the top and press **Return** (or **Enter**), or click a bookmark on the start page. Links open inside DunneLearn, and **‹ ›** work like a browser's back and forward buttons.
- **Paste a text:** on the start page, **Paste text** takes an email, an article or a comic's text, in the language you're learning or in your own language.
- **Pages in the language you're learning** get a translation into your language. **Pages in your own language** get translated into the language you're learning.
- **Point at a word** (or tap it, on a touch screen) to see its card: dictionary form, gender or politeness, grammar, and meaning. **Click** a word to keep the card open.
- **Underline colours**
  - **German, French and Spanish** show gender: **blue** masculine, **red** feminine, **green** neuter (German only), **purple** plural.
  - **Japanese** shows politeness. Casual words have no line. **Blue** is polite, **purple** (double line) is honorific, **amber** is humble.
  - **English** has no colours: English nouns have no gender.
- **Japanese:** small readings (furigana) appear over the kanji. Turn them on or off in the **View** menu.
- **Margin notes:** numbered coloured dots link a word to the note of the same colour. The **View** menu sets how many notes you see, and whether the translation sits beside the text or folds into one line under it.
- **Listen:** point at a sentence and click **🔊** to hear it read aloud.
- **Vocabulary:** the vocabulary button lists every word you've looked at, one list per language. Words you've seen many times fade, so new ones stand out.
- **Pictures** (manga, comics, signs, menus, photos): on the start page, drop in a picture, paste one (**⌘V** on a Mac, **Ctrl+V** elsewhere), or click to choose one. Each speech bubble or piece of text becomes a row with a translation and notes. (With Ollama this needs a model that can read images.)
- **Paywalled article, or a site that blocks DunneLearn?** Copy the text in your normal browser and paste it on the start page. (Reddit stopped letting apps like DunneLearn read it in November 2026; its links open in your browser.)
- **Look and text size:** the **Look and text size** button in the toolbar (**Aa** on a phone), or **⚙ → Appearance**, has the colours (Day, Night, Sepia, Paper), contrast and text size.
- **Cost:** everything is saved, so reading the same page again is free. **⚙ → Engines** shows what Claude and Gemini have cost this month.

---

## Study mode (optional)

Study mode helps you remember what you read. It's off until you turn it on in **⚙ → Study mode → Turn on study mode**.

- **Keep words:** in a word's card, **Learn** makes a card where you'll type the word into its sentence; **Say it** shows the translation and you type the word. A ☆ on a margin note keeps the note's point. At the end of a page, **Words you looked up here** lets you tick several at once.
- **Close the book:** at the end of a page, **Close the book** hides the text. Write down what you remember, in either language; a few words are fine. DunneLearn compares it with the page, tells you what you remembered, what you missed and what you got wrong, and **Keep** turns the key points into cards. What you write is sent to your engine to compare; DunneLearn keeps only the score.
- **Review:** the **Review** button shows the cards that are due. DunneLearn spaces them out so each one comes back just before you'd forget it. Set the session length, new cards a day and how much to remember in **⚙ → Study mode**.

---

## Your library

DunneLearn keeps everything you've read, your vocabulary, study cards, pictures and spending in one folder on your device:

| System | Folder |
|---|---|
| Mac | `~/Library/Application Support/com.dunnecorp.dunnelearn` (in Finder: **Go → Go to Folder…** and paste it) |
| Windows | `%APPDATA%\com.dunnecorp.dunnelearn` (paste it into File Explorer's address bar) |
| Linux | `~/.local/share/com.dunnecorp.dunnelearn` |
| iPad, iPhone | inside the app (it's included in your device's backup) |

- **Back it up** with your normal backup (Time Machine, File History…). Quit DunneLearn first if you copy the folder by hand.
- **A new computer:** install DunneLearn there, quit it, and copy the folder into the same place before you start reading.
- **An earlier DunneLearn's data folder:** while the library is still empty, **⚙ → Reading history → Copy from a DunneLearn folder…** copies its history, vocabulary and pictures in. The old folder is only read, never changed.

## Changing more settings

Almost everything is in ⚙. A few settings live in a small text file, **`settings.toml`**, in the library folder above. Create it with a plain text editor (TextEdit in plain-text mode, Notepad…) if it isn't there, and restart DunneLearn after you change it. For example:

```toml
[annotation]
monthly_cap_usd = 10.00          # the most DunneLearn may spend on Claude and Gemini in a month

[claude]
model = "claude-sonnet-5-6"      # richer notes, at a higher price
```

You can also put your own start-page bookmarks there (`[[bookmarks]]`, as in DunneLearn's `config.toml`); they replace the built-in list. If you're unsure, ask your helper.

---

## When something goes wrong

| What you see | What to do |
|---|---|
| Windows says *"Windows protected your PC"* | Click **More info**, then **Run anyway** (see *On Windows*). |
| ⚙ says **"No Claude API key saved"** or **"No Gemini API key saved"** | Save a key in **⚙ → Engines → API keys** (see *Connect an engine*). |
| *"Anthropic rejected the API key"* or *"Google rejected the Gemini API key"* | Make a new key, paste it in **⚙ → Engines → API keys**, and click **Save**. |
| *"API credits exhausted"* or *"Gemini billing needs attention"* | Add credits at <https://platform.claude.com> (**Billing**), or check billing in Google AI Studio. |
| *"… hit a usage limit"* | Wait a little, or click the button to use another engine for now. To make this automatic, choose a second engine in **⚙ → Engines**. |
| A message about the **monthly spend cap** | You've reached your spending limit. Pages you've already read still work, and Ollama keeps working. Wait until next month, or raise `monthly_cap_usd` (see *Changing more settings*). |
| *"Can't reach Ollama at …"* or *"Ollama isn't running"* | Open the Ollama app on that computer. For another computer, check its address and that it accepts connections from your network. |
| *"DunneLearn takes turns on …, but looks for Ollama on …"*, or "Two steps before you start" doesn't go away | DunneLearn doesn't know yet where Ollama is, or which model to use. In **⚙ → Engines → Ollama**, type that computer's address into **Address** (not the one under **Advanced**), click **Look for models**, and choose one under **Model**. |
| *"The model … isn't installed"* | Run the `ollama pull …` command it shows, or choose another model in **⚙ → Engines → Ollama**. |
| *"Ollama took longer than … s"* | That computer may be too slow for that model. Try a smaller one, or use Claude or Gemini. |
| *"Too long for this model's context"* | The paragraph didn't fit the model's working space. Try another model, or ask your helper to raise `num_ctx` for Ollama. |
| *"can't read images"* | The Ollama model has no vision. Use a model that can read images, or Claude or Gemini, for pictures. |
| *"waiting for a turn on …"* | Another program is using that computer. DunneLearn starts by itself when its turn comes. To go ahead anyway, switch off **Take turns with other programs** in **⚙ → Engines → Ollama**. |
| *"DunneTurnstile on … asks for a code"* | On that computer, open DunneTurnstile's page and click **Add a device**. Click **Enter code** in DunneLearn and type the 12 digits. |
| *"… shows another certificate than before"* | If DunneTurnstile was set up anew on that computer, get a new code there with **Add a device**. If nobody did that, something else on your network may be answering in its place: switch **Take turns with other programs** off only if you're sure that computer is free. |
| *"The DunneTurnstile on … is too old"* | Install its current version on that computer, then get a new code there. |
| *"DunneLearn was stopped on …"* | Somebody needed that computer for something else. Nothing is lost: click **Continue** when it's free again. |
| **🔊 says nothing**, or uses the wrong voice | Install a voice for the language. **Mac:** System Settings → Accessibility → Spoken Content → System Voice → Manage Voices. **Windows:** Settings → Time & language → Speech → Add voices. **iPad, iPhone:** Settings → Accessibility → Spoken Content → Voices. **Linux:** install speech-dispatcher and a voice (for example espeak-ng). Then restart DunneLearn. |
| A paragraph shows an error and **retry** | Read the message next to it and look for it in this table. Then click **retry**. |
| The whole page says it **didn't work** | The website is blocking DunneLearn, or it has a paywall. Copy the text in your normal browser and paste it on the start page. |
| On Linux, a box asks to **unlock your keyring** | That's where DunneLearn keeps API keys. Unlock it with your login password. |

If you're stuck, ask your helper and show them [AGENTS.md](../../AGENTS.md). **Before you share a screenshot or copied text, check that it doesn't contain an API key.** When you report a problem, say which version you use: it's at the bottom of ⚙.

---

## Updating to a new version

Download the new version from <https://dunnecorp.com/download> and install it over the old one, the same way as the first time. Your library stays where it is. On an iPad or iPhone, TestFlight offers the update.

## Removing DunneLearn

1. **Mac:** drag DunneLearn from Applications to the Bin. **Windows:** Settings → Apps → DunneLearn → Uninstall. **Linux:** remove the package, or delete the AppImage. **iPad, iPhone:** press and hold the icon → Remove App.
2. If you also want your library gone, delete its folder (see *Your library*).
3. Delete your API keys at <https://platform.claude.com> and <https://aistudio.google.com>. To remove them from the computer too, use **⚙ → Engines → API keys → Remove** before you uninstall.
