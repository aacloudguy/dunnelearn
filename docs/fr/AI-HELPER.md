# Se faire aider par un assistant IA

**Langues :** [English](../en/AI-HELPER.md) · [Deutsch](../de/AI-HELPER.md) · **Français** · [Español](../es/AI-HELPER.md) · [日本語](../ja/AI-HELPER.md)

Un assistant d'intelligence artificielle (IA), comme ChatGPT, Claude, Gemini ou Copilot, peut vous guider pour installer et régler DunneLearn, une étape à la fois. Cette page explique comment le faire en toute sécurité et vous donne un message à copier-coller.

DunneLearn a un fichier nommé **`AGENTS.md`**, écrit pour les assistants IA : il leur explique comment DunneLearn s'installe et se règle, et quelles règles de sécurité respecter. **Assurez-vous que votre assistant le lit.** Vous le trouverez sur la page GitHub de DunneLearn (lien depuis <https://dunnecorp.com/download>) : ouvrez-y `AGENTS.md` et utilisez **Download raw file** (le bouton ⤓), ou copiez son texte.

---

## Choisissez comment vous serez aidé

### Option 1 : un assistant de discussion dans votre navigateur web (le plus simple)

Par exemple **ChatGPT** (chatgpt.com), **Claude** (claude.ai), **Gemini** (gemini.google.com) ou **Microsoft Copilot** (copilot.microsoft.com).

1. Commencez une nouvelle discussion.
2. **Joignez `AGENTS.md`** : faites glisser le fichier téléchargé dans la fenêtre de discussion, ou utilisez le bouton 📎 / **+**. Si vous ne pouvez pas joindre de fichier, collez son texte dans la discussion.
3. Copiez **le message ci-dessous**, complétez les parties entre [crochets], et envoyez-le.
4. Faites une étape à la fois. Quand l'assistant vous demande ce que vous voyez, décrivez-le, ou copiez le message de DunneLearn et collez-le dans la discussion.

Un assistant de discussion **ne peut ni voir votre écran ni toucher à votre ordinateur**. C'est vous qui faites chaque étape, donc vous gardez le contrôle.

### Option 2 : un assistant qui travaille sur votre ordinateur (pour les personnes un peu plus à l'aise)

Par exemple **Claude Code**, **OpenAI Codex**, **Gemini CLI**, **Cursor** ou **GitHub Copilot** dans VS Code. Ceux-là peuvent exécuter des commandes à votre place, ce dont vous avez rarement besoin pour DunneLearn : l'installer, c'est un téléchargement normal. Ils sont surtout utiles pour Ollama, ou si quelque chose ne va pas.

Ils vous demanderont avant d'exécuter chaque commande. **Lisez ce que fait chaque commande avant de l'accepter.** Si elle ne correspond pas au guide ou aux règles ci-dessous, refusez.

**N'activez aucun mode « auto-approve », « YOLO », « full auto » ou « skip permissions »** (accepter tout automatiquement). L'assistant doit vous demander avant chaque commande.

### Option 3 : une personne

Un ami ou un membre de votre famille peut vous aider avec [GUIDE.md](GUIDE.md) et `AGENTS.md`. Les règles de sécurité s'appliquent à lui aussi.

---

## Le message à copier

Copiez tout le contenu de l'encadré, modifiez les parties entre [crochets], et envoyez-le à votre assistant avec `AGENTS.md`.

```text
Bonjour ! Aidez-moi, s'il vous plaît, à installer et à régler DunneLearn,
une application de lecture pour les personnes qui apprennent une langue.
Je ne suis pas très à l'aise avec l'informatique.

D'abord, lisez le fichier joint AGENTS.md et suivez ses instructions et ses
règles de sécurité.

Comment j'aimerais que vous m'aidiez :
- Répondez-moi en français, avec des mots simples de tous les jours, et
  expliquez chaque terme technique.
- Donnez-moi UNE SEULE étape à la fois. Attendez que je vous dise que ça a
  marché (ou que je vous dise ce que je vois) avant de me donner l'étape
  suivante.
- Avant chaque commande, dites-moi en une phrase ce qu'elle fait.
- Si quelque chose ne va pas, aidez-moi à comprendre calmement. Ne vous
  précipitez pas.

Règles de sécurité que vous devez respecter :
- Ne me demandez jamais ma clé API, mes mots de passe ni quoi que ce soit
  venant de la bibliothèque de DunneLearn, et ne les mettez jamais dans un
  fichier ou dans une commande. Je collerai ma clé API moi-même dans les
  Réglages de DunneLearn (Moteurs, Clés API).
- Pour DunneLearn, ne m'envoyez que vers dunnecorp.com/download ou la page
  GitHub de DunneLearn, pour Ollama vers ollama.com, et pour
  DunneTurnstile vers github.com/aacloudguy/dunneturnstile. Aucun autre
  téléchargement ni script.
- Ne me donnez aucune commande qui utilise « sudo » (sauf pour installer le
  fichier .deb de DunneLearn lui-même sous Linux, comme le dit le guide).
- Ne rendez pas DunneLearn accessible depuis d'autres ordinateurs, et ne me
  dites pas de désactiver Gatekeeper, SmartScreen ou mon antivirus.
- N'envoyez, ne publiez et ne partagez aucun de mes fichiers DunneLearn.
- Si vous voyez un jour une clé API dans ce que je colle (les clés
  d'Anthropic commencent par « sk-ant- »), arrêtez-vous et dites-moi de
  supprimer cette clé et d'en créer une nouvelle.
- Si vous n'arrivez pas à lire AGENTS.md, dites-le-moi avant de me donner
  la moindre commande.

À propos de moi :
- Mon appareil : [Mac / Windows / Linux / iPad / iPhone, et le modèle si
  vous le connaissez, ou « je ne sais pas »]
- La langue que je parle le mieux : [par exemple français, allemand,
  italien…]
- La langue que je veux apprendre : [allemand / français / espagnol /
  japonais / anglais]
- Le moteur que j'aimerais utiliser : [Claude / Gemini / Ollama sur mon
  propre ordinateur / je ne suis pas sûr, aidez-moi à choisir]
```

---

## Signaux d'alerte : arrêtez-vous si la personne ou l'assistant qui vous aide…

- **vous demande votre clé API ou un mot de passe.** Il n'en a jamais besoin. Vous collez votre clé uniquement dans **⚙ → Moteurs → Clés API** de DunneLearn.
- **vous donne une commande qui commence par `sudo`**, ou vous demande de taper votre mot de passe dans un terminal (l'installation du `.deb` de DunneLearn lui-même sous Linux est la seule exception).
- **veut « ouvrir un port », « partager sur votre réseau », mettre en place un tunnel ou « le rendre public ».**
- **veut envoyer sur Internet, « pousser » (push) ou publier** vos fichiers, ou envoyer la bibliothèque de DunneLearn où que ce soit.
- **veut désactiver la sécurité de votre ordinateur** : Gatekeeper, SmartScreen, votre antivirus ou votre pare-feu.
- **vous dit de télécharger DunneLearn ailleurs que sur dunnecorp.com ou sa page GitHub.**
- **vous donne des commandes qui ne viennent ni du guide ni de `AGENTS.md`**, et ne sait pas expliquer pourquoi elles sont nécessaires.

Si l'un de ces cas se produit, refusez, et faites-vous aider par une personne de confiance.

**Avant de coller du texte ou une capture d'écran dans une discussion, vérifiez qu'il n'y a aucune clé API dedans** (un long code ; celles d'Anthropic commencent par `sk-ant-`). Si une clé a été collée quelque part, supprimez-la (sur <https://platform.claude.com> ou <https://aistudio.google.com>) et créez-en une nouvelle.
