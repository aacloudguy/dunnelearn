# Getting help from an AI assistant

**Languages:** **English** · [Deutsch](../de/AI-HELPER.md) · [Français](../fr/AI-HELPER.md) · [Español](../es/AI-HELPER.md) · [日本語](../ja/AI-HELPER.md)

An AI assistant, such as ChatGPT, Claude, Gemini or Copilot, can walk you through installing and setting up DunneLearn one step at a time. This page explains how to do that safely and gives you a message to copy and paste.

DunneLearn has a file called **`AGENTS.md`**, written for AI assistants: it tells them how DunneLearn is installed and set up, and which safety rules to follow. **Make sure your assistant reads it.** You'll find it on DunneLearn's GitHub page (linked from <https://dunnecorp.com/download>): open `AGENTS.md` there and use **Download raw file** (the ⤓ button), or copy its text.

---

## Choose how you'll get help

### Option 1: A chat assistant in your web browser (easiest)

For example **ChatGPT** (chatgpt.com), **Claude** (claude.ai), **Gemini** (gemini.google.com) or **Microsoft Copilot** (copilot.microsoft.com).

1. Start a new chat.
2. **Attach `AGENTS.md`**: drag the downloaded file into the chat window, or use the 📎 / **+** button. If you can't attach files, paste its text into the chat.
3. Copy **the message below**, fill in the parts in [brackets], and send it.
4. Do one step at a time. When the assistant asks what you see, describe it, or copy the message from DunneLearn and paste it into the chat.

A chat assistant **can't see your screen or touch your computer**. You do each step yourself, so you stay in control.

### Option 2: An assistant that works on your computer (for people who are a bit more comfortable)

For example **Claude Code**, **OpenAI Codex**, **Gemini CLI**, **Cursor** or **GitHub Copilot** in VS Code. These can run commands for you, which you rarely need for DunneLearn: installing it is a normal download. They're most useful for Ollama, or if something goes wrong.

They'll ask before running each command. **Read what each command does before you approve it.** If it doesn't match the guide or the rules below, say no.

**Don't turn on any "auto-approve", "YOLO", "full auto" or "skip permissions" mode.** The assistant must ask you before every command.

### Option 3: A person

A friend or family member can help using [GUIDE.md](GUIDE.md) and `AGENTS.md`. The safety rules apply to them too.

---

## The message to copy

Copy everything in the box, change the parts in [brackets], and send it to your assistant along with `AGENTS.md`.

```text
Hello! Please help me install and set up DunneLearn, a reading app for
language learners. I'm not a technical person.

First, read the attached file AGENTS.md and follow its instructions and
safety rules.

How I'd like you to help:
- Reply in English, in plain everyday words, and explain any technical term.
- Give me ONE step at a time. Wait for me to say it worked (or tell you what
  I see) before you give me the next step.
- Before every command, tell me in one sentence what it does.
- If something goes wrong, help me understand it calmly. Don't rush ahead.

Safety rules you must follow:
- Never ask for my API key, my passwords or anything from DunneLearn's
  library, and never put them into a file or a command. I'll paste my API key
  myself into DunneLearn's Settings (Engines, API keys).
- Only send me to dunnecorp.com/download or DunneLearn's GitHub page for
  DunneLearn, to ollama.com for Ollama, and to
  github.com/aacloudguy/dunneturnstile for DunneTurnstile. No other downloads
  or scripts.
- Don't give me any command that uses "sudo" (except installing DunneLearn's
  own .deb file on Linux, as the guide says).
- Don't make DunneLearn reachable from other computers, and don't tell me to
  turn off Gatekeeper, SmartScreen or my antivirus.
- Don't upload, publish or share any of my DunneLearn files.
- If you ever see an API key in what I paste (Anthropic keys start with
  "sk-ant-"), stop and tell me to delete that key and make a new one.
- If you can't read AGENTS.md, tell me before giving me any command.

About me:
- My computer: [Mac / Windows / Linux / iPad / iPhone, and the model if you
  know it, or "I don't know"]
- The language I speak best: [for example English, German, Italian…]
- The language I want to learn: [German / French / Spanish / Japanese /
  English]
- The engine I'd like to use: [Claude / Gemini / Ollama on my own computer /
  I'm not sure, please help me choose]
```

---

## Warning signs: stop if your helper…

- **asks for your API key or a password.** It never needs them. You paste your key only into DunneLearn's **⚙ → Engines → API keys**.
- **gives you a command that starts with `sudo`**, or asks you to type your password into a terminal (installing DunneLearn's own `.deb` on Linux is the one exception).
- **wants to "open a port", "share on your network", set up a tunnel, or "make it public".**
- **wants to upload, "push" or publish** your files, or send DunneLearn's library anywhere.
- **wants to turn off your computer's security**: Gatekeeper, SmartScreen, your antivirus or your firewall.
- **sends you to download DunneLearn from anywhere other than dunnecorp.com or its GitHub page.**
- **gives you commands from somewhere other than the guide or `AGENTS.md`**, and can't explain why they're needed.

If any of these happens, say no, and get help from someone you trust.

**Before you paste text or a screenshot into a chat, check that it contains no API key** (a long code; Anthropic's start with `sk-ant-`). If a key does get pasted somewhere, delete it (at <https://platform.claude.com> or <https://aistudio.google.com>) and make a new one.
