# DunneLearn : installation et guide d'utilisation

**Langues :** [English](../en/GUIDE.md) · [Deutsch](../de/GUIDE.md) · **Français** · [Español](../es/GUIDE.md) · [日本語](../ja/GUIDE.md)

DunneLearn est une application de lecture gratuite et open source (à code source ouvert) pour les personnes qui apprennent une langue. Ouvrez une page web, collez un texte ou déposez une image : DunneLearn affiche le texte dans la langue que vous apprenez, à côté d'une traduction dans votre propre langue. Des notes dans la marge expliquent la grammaire et les mots. Vous pouvez apprendre **l'allemand, le français, l'espagnol, le japonais ou l'anglais**, et votre propre langue peut être l'une d'environ 25 langues.

Ce guide s'adresse à tout le monde, pas seulement aux personnes à l'aise avec l'informatique. Si une étape vous paraît difficile, demandez à quelqu'un de la faire avec vous (un ami, un membre de votre famille ou un assistant d'intelligence artificielle, IA). [AI-HELPER.md](AI-HELPER.md) explique comment vous faire aider par un assistant IA et vous donne un message à copier pour lui.

---

## ⚠️ À lire en premier : 7 règles de sécurité

1. **Téléchargez DunneLearn uniquement depuis <https://dunnecorp.com/download>** (ou depuis la page GitHub officielle vers laquelle elle renvoie). Les copies proposées sur d'autres sites web ont pu être modifiées pour voler vos clés API.

2. **Vos comptes n'appartiennent qu'à vous.** Utilisez votre propre compte Anthropic ou Google. Ne donnez vos mots de passe à personne, et ne laissez pas d'autres personnes utiliser DunneLearn avec votre compte.

3. **Traitez une clé API comme un numéro de carte bancaire.** Une *clé API* est un long mot de passe fourni par Anthropic (il commence par `sk-ant-`) ou par Google. Toute personne qui la possède peut dépenser l'argent de ce compte.
   - Saisissez-la uniquement dans **⚙ Réglages → Moteurs → Clés API** de DunneLearn. DunneLearn la range dans le trousseau de votre système (le coffre-fort à mots de passe intégré à votre ordinateur ou à votre téléphone) et ne l'affiche plus jamais.
   - Ne la collez **jamais** dans un courriel, un message de discussion, un document ou un assistant IA.
   - Si vous pensez qu'elle a pu fuiter, supprimez-la immédiatement (sur <https://platform.claude.com> ou <https://aistudio.google.com>) et créez-en une nouvelle.

4. **Votre bibliothèque, c'est votre journal intime.** DunneLearn garde votre historique de lecture, votre vocabulaire, vos cartes de révision, les images que vous avez déposées, les textes que vous avez collés et vos dépenses dans son dossier de données (voir [Votre bibliothèque](#votre-bibliothèque)). Ne l'envoyez pas sur Internet, ne l'envoyez pas par courriel et ne le mettez pas sur GitHub.

5. **Ce que vous lisez est envoyé au moteur que vous choisissez.** Avec **Claude**, chaque paragraphe ou chaque image est envoyé à Anthropic, et avec **Gemini** à Google, pour être traduit et expliqué. Pour des actualités, des articles ou des livres, cela ne pose pas de problème. Ne collez rien de privé ou de confidentiel, comme les lettres de quelqu'un d'autre, des documents de travail, des informations médicales ou des mots de passe. Avec **Ollama**, tout reste sur vos propres ordinateurs.

6. **Les notes peuvent être fausses.** Les modèles sont très bons, mais ils font des erreurs. C'est plus probable avec les notes marquées **« à vérifier »**, qui viennent des modèles les moins chers ou les plus petits. Si quelque chose vous semble bizarre, vérifiez dans un dictionnaire.

7. **Ne désactivez pas la protection de votre ordinateur.** L'installation de DunneLearn ne demande jamais `sudo`, ni votre mot de passe dans un Terminal, ni de désactiver Gatekeeper, SmartScreen ou votre antivirus. Si quelqu'un vous dit de le faire, arrêtez-vous.

---

## Ce qu'il vous faut

- **Un ordinateur ou une tablette :**
  - **Mac** avec macOS 13 (Ventura) ou plus récent, Apple silicon ou Intel.
  - **Windows** 10 ou 11 (64 bits).
  - **Linux** (64 bits ; Ubuntu 22.04 ou plus récent, ou un système semblable).
  - **iPad ou iPhone** avec iOS/iPadOS 18 ou plus récent : bientôt, grâce à l'app TestFlight d'Apple.
- **Une connexion Internet.**
- **Un « moteur »** qui fait la traduction. Vous pouvez en configurer plusieurs et passer de l'un à l'autre à tout moment :

| Moteur | Ce qu'il vous faut | Ce que cela coûte |
|---|---|---|
| **Claude** (d'Anthropic) | Un compte API Anthropic avec des crédits, et une clé API | Paiement à l'usage. Un demi-cent américain ou moins par paragraphe avec le modèle par défaut, soit environ 10 cents pour un long article. |
| **Gemini** (de Google) | Un compte Google AI Studio et une clé API | Paiement à l'usage, environ trois fois plus que Claude : à peu près 1 cent américain par paragraphe avec le modèle par défaut. Google propose aussi une offre gratuite, mais il peut alors utiliser ce que vous lisez pour améliorer ses produits. |
| **Ollama** (sur votre propre ordinateur) | L'app gratuite Ollama et un modèle téléchargé dedans | Gratuit. Demande un ordinateur puissant (16 Go de mémoire ou plus, c'est un bon début) ; les notes sont plus simples qu'avec Claude ou Gemini. Un iPad ou un iPhone peut utiliser Ollama sur un ordinateur à la maison. |

DunneLearn arrête d'utiliser Claude et Gemini quand il atteint un plafond de dépenses mensuel : 5 dollars américains, sauf si vous le modifiez. Les coûts ci-dessus ont été mesurés en décembre 2026 avec des paragraphes complets d'environ 35 mots ; les plus courts coûtent moins. Relire la même page ne coûte rien.

---

## Installation

### Sur un Mac

1. Sur <https://dunnecorp.com/download>, téléchargez **DunneLearn for macOS** (un fichier `.dmg`).
2. Double-cliquez dessus. Dans la fenêtre qui s'ouvre, faites glisser **DunneLearn** sur le dossier **Applications**.
3. Ouvrez DunneLearn depuis **Applications** (ou appuyez sur **⌘ Espace** et tapez *DunneLearn*). La première fois, votre Mac vous demande s'il faut ouvrir une app téléchargée sur Internet : cliquez sur **Ouvrir**. DunneLearn est signé et vérifié par Apple, il n'y a donc pas d'autre avertissement.

### Sur Windows

1. Sur <https://dunnecorp.com/download>, téléchargez **DunneLearn for Windows** (un fichier qui se termine par `-setup.exe`).
2. Double-cliquez dessus. Windows peut afficher un encadré bleu, *« Windows a protégé votre ordinateur »*, parce que DunneLearn est nouveau et pas encore signé pour Windows. Cliquez sur **Informations complémentaires**, vérifiez que l'app est bien **DunneLearn**, puis cliquez sur **Exécuter quand même**. (Ne désactivez pas SmartScreen.)
3. Suivez le programme d'installation. DunneLearn se trouve ensuite dans le menu Démarrer.

Si le programme d'installation dit qu'il a besoin de **WebView2**, laissez-le le télécharger : c'est la partie de Windows qui dessine la fenêtre de DunneLearn, et la plupart des ordinateurs sous Windows 10 et 11 l'ont déjà.

### Sur Linux

1. Sur <https://dunnecorp.com/download>, téléchargez au choix :
   - le **`.deb`** pour Ubuntu, Debian et les systèmes semblables : ouvrez-le avec votre logithèque, ou lancez `sudo apt install ./DunneLearn_*.deb` dans un terminal (c'est le seul endroit où `sudo` est normal : c'est le programme d'installation de votre propre système) ;
   - ou l'**AppImage** pour tout autre système : clic droit dessus → **Propriétés** → autorisez son exécution comme programme, puis double-cliquez dessus.
2. DunneLearn range les clés API dans le trousseau de votre bureau (GNOME Keyring ou KWallet). Si le trousseau est verrouillé, votre bureau peut vous demander de le déverrouiller au démarrage de DunneLearn. C'est normal.

### Sur un iPad ou un iPhone

DunneLearn pour iPad et iPhone arrive grâce à **TestFlight**, l'app d'Apple qui permet d'essayer des apps avant leur arrivée dans l'App Store. La page de téléchargement l'annoncera. Ensuite :

1. Installez **TestFlight** depuis l'App Store.
2. Ouvrez le lien d'invitation que vous avez reçu (ou le lien TestFlight public de la page de téléchargement) et touchez **Accepter**, puis **Installer**.
3. Ouvrez DunneLearn depuis votre écran d'accueil. Les versions TestFlight durent 90 jours ; TestFlight vous prévient quand une nouvelle version est prête.

Votre iPad ou votre iPhone a sa propre bibliothèque : ce que vous lisez sur votre ordinateur n'y apparaît pas.

---

## Connecter un moteur

Ouvrez DunneLearn et cliquez sur **⚙** (Réglages) en haut à droite. Choisissez **A**, **B** ou **C**, ou plusieurs.

**A. Claude (Anthropic)**

1. Allez sur <https://platform.claude.com>, créez un compte et ajoutez des crédits sous **Billing** (facturation). Profitez-en pour fixer une limite de dépenses mensuelle, comme filet de sécurité supplémentaire.
2. Ouvrez **API Keys** et créez une clé. Copiez-la. Elle commence par `sk-ant-`.
3. Dans DunneLearn, ouvrez **⚙ → Moteurs → Clés API**. Sous **Clé API Claude**, collez la clé et cliquez sur **Enregistrer**. Il est alors écrit **clé enregistrée**, et la clé ne s'affiche plus jamais.

**B. Gemini (Google)**

1. Allez sur <https://aistudio.google.com>, connectez-vous avec votre compte Google et choisissez **Get API key** (obtenir une clé API). Pour payer à l'usage plutôt que d'utiliser l'offre gratuite, configurez la facturation à cet endroit.
2. Créez une clé et copiez-la.
3. Dans DunneLearn, ouvrez **⚙ → Moteurs → Clés API**. Sous **Clé API Gemini**, collez-la et cliquez sur **Enregistrer**.

Sur un Mac, la première fois que DunneLearn utilise une clé, macOS peut vous demander si DunneLearn a le droit de l'utiliser depuis votre trousseau. Cliquez sur **Toujours autoriser**.

**C. Ollama (gratuit, sur votre propre ordinateur)**

1. Téléchargez Ollama sur <https://ollama.com> et ouvrez-le.
2. Téléchargez un modèle. Ouvrez le Terminal (Mac, Linux) ou PowerShell (Windows) et tapez par exemple (plusieurs gigaoctets, cela prend donc un moment) :

   ```
   ollama pull qwen3
   ```

   Les modèles plus gros écrivent de meilleures notes, mais demandent plus de mémoire. Si DunneLearn dit qu'Ollama est trop lent, essayez-en un plus petit.
3. Dans DunneLearn, ouvrez **⚙ → Moteurs → Ollama**. Si Ollama tourne sur cet ordinateur, laissez l'adresse vide, cliquez sur **Chercher les modèles** et choisissez le modèle.

**Ollama sur un autre ordinateur** (par exemple un PC puissant à la maison, pour votre iPad ou un petit ordinateur portable)

1. Sur cet ordinateur-là, autorisez Ollama à accepter les connexions de votre réseau domestique : dans les réglages de l'app Ollama, activez *Expose Ollama to the network*. Ne faites cela que sur votre propre réseau domestique.
2. Cherchez l'adresse de cet ordinateur dans ses réglages réseau. Elle ressemble à `192.168.1.20`.
3. Dans DunneLearn, ouvrez **⚙ → Moteurs → Ollama**. Tapez l'adresse dans **Adresse**, tout en haut du cadre Ollama, et cliquez sur **Chercher les modèles**. (Un iPad ou un iPhone demande une fois si DunneLearn peut trouver des appareils sur votre réseau local : touchez **Autoriser**.)
4. Sous **Modèle**, choisissez-en un. La liste montre tous les modèles de cet ordinateur ; vous pouvez en changer à tout moment.
5. Sous **Moteur d'annotation**, choisissez **Ollama**. Le cadre « Deux étapes avant de commencer » disparaît alors de la page d'accueil.

**Partager cet ordinateur** avec d'autres appareils ou programmes (facultatif), pour qu'ils n'utilisent pas tous sa carte graphique en même temps. Faites d'abord les cinq étapes ci-dessus.

1. Sur cet ordinateur, téléchargez DunneTurnstile (gratuit, <https://github.com/aacloudguy/dunneturnstile/releases/latest>) et double-cliquez sur son programme d'installation. Il demande, en anglais, si d'autres appareils de votre réseau domestique peuvent y attendre leur tour : répondez **Yes** si DunneLearn tourne sur un autre appareil. (Sous Windows, il n'est pas encore signé : cliquez sur **Informations complémentaires → Exécuter quand même**.)
2. Dans DunneLearn, activez **Passer chacun son tour avec d'autres programmes** dans **⚙ → Moteurs → Ollama**. Laissez vide l'adresse sous **Options avancées** : DunneLearn cherche de lui-même là où se trouve Ollama.
3. Si un code est demandé, allez sur la page de DunneTurnstile de cet ordinateur. Son programme d'installation l'ouvre ; plus tard, utilisez son icône près de l'horloge sous Windows, ou tapez `~/.local/bin/dunneturnstile open` dans un terminal sur Mac ou sous Linux. Choisissez **An app** et cliquez sur **Add a device**.
4. Tapez les 12 chiffres dans DunneLearn et cliquez sur **Connecter**. DunneLearn indique alors qu'il est connecté. Un code sert une seule fois, pendant 10 minutes.

La connexion est chiffrée, et DunneLearn vérifie qu'il parle bien à l'ordinateur qui a créé le code. Sans DunneTurnstile, Ollama fonctionne comme d'habitude. C'est prévu pour votre réseau domestique, pas pour Internet.

---

## Le régler pour vous

Tout cela se trouve dans **⚙ Réglages**. Les sections sont listées en haut du panneau.

1. **⚙ → Lecture → Votre langue.** Choisissez la langue que vous parlez le mieux. Les traductions, le sens des mots, les notes et le mode révision sont alors écrits dans cette langue.
2. **Choisissez la langue que vous apprenez** avec les boutons de langue de la barre d'outils (**DE · FR · ES · JA · EN**).
3. **⚙ → Lecture → Votre niveau :** pour chaque langue que vous apprenez, choisissez **Débutant**, **Intermédiaire**, **Reprise (appris il y a longtemps)** ou **Options avancées**. Les notes sont écrites pour ce niveau.
4. **⚙ → Moteurs → Moteur d'annotation :** choisissez le moteur que vous avez connecté. Un moteur qui n'est pas prêt dit pourquoi, et ce qu'il faut faire.
5. Si vous le souhaitez, **En cas de limite d'utilisation, passer à :** choisissez un deuxième moteur. DunneLearn l'utilise quand le premier atteint une limite.

> **« Votre langue », « Votre niveau » et « Langue de l'interface » sont trois choses différentes.**
>
> - **Votre langue** est la langue que vous *parlez*. Elle décide des langues que vous pouvez *apprendre* : votre propre langue disparaît des boutons de langue et de la liste **Votre niveau**, et **EN** (anglais) y apparaît si votre langue n'est pas l'anglais. Donc, quand vous changez **Votre langue**, la liste **Votre niveau** change aussi. C'est voulu.
> - **Votre niveau** indique à quel point vous connaissez chaque langue que vous apprenez.
> - **⚙ → Langue de l'interface** change seulement les mots de DunneLearn lui-même : ses boutons, ses menus et ses messages. Elle peut être l'anglais, l'allemand, le français, l'espagnol ou le japonais, ou **Comme cet ordinateur**. Elle ne change ni ce que vous apprenez, ni la langue des traductions, ni la liste des niveaux.
>
> Par exemple : une personne germanophone qui apprend l'anglais et le français choisit **Votre langue : allemand**. Les boutons de langue affichent alors **FR · ES · JA · EN**, et **Votre niveau** liste ces quatre langues. Avec **Langue de l'interface : Comme cet ordinateur**, un ordinateur réglé en allemand affiche aussi les boutons de DunneLearn en allemand.

---

## Au quotidien

- **Ouvrir une page :** tapez ou collez une adresse dans la barre en haut et appuyez sur **Retour** (ou **Entrée**), ou cliquez sur un favori de la page d'accueil. Les liens s'ouvrent dans DunneLearn, et **‹ ›** fonctionnent comme les boutons Précédent et Suivant d'un navigateur.
- **Coller un texte :** sur la page d'accueil, **Coller un texte** accepte un e-mail, un article ou le texte d'une BD, dans la langue que vous apprenez ou dans votre propre langue.
- **Les pages dans la langue que vous apprenez** reçoivent une traduction dans votre langue. **Les pages dans votre propre langue** sont traduites dans la langue que vous apprenez.
- **Pointez un mot** (ou touchez-le, sur un écran tactile) pour voir sa fiche : forme du dictionnaire, genre ou politesse, grammaire et sens. **Cliquez** sur un mot pour garder sa fiche ouverte.
- **Couleurs du soulignement**
  - **L'allemand, le français et l'espagnol** montrent le genre : **bleu** masculin, **rouge** féminin, **vert** neutre (allemand seulement), **violet** pluriel.
  - **Le japonais** montre la politesse. Les mots familiers n'ont pas de trait. **Bleu**, c'est poli ; **violet** (double trait), c'est honorifique ; **ambre**, c'est humble.
  - **L'anglais** n'a pas de couleurs : les noms anglais n'ont pas de genre.
- **Japonais :** de petites lectures (furigana) apparaissent au-dessus des kanji. Affichez-les ou masquez-les dans le menu **Vue**.
- **Notes dans la marge :** des pastilles colorées numérotées relient un mot à la note de la même couleur. Le menu **Vue** règle le nombre de notes que vous voyez, et si la traduction se place à côté du texte ou se replie en une ligne en dessous.
- **Écouter :** pointez une phrase et cliquez sur **🔊** pour l'entendre lue à voix haute.
- **Vocabulaire :** le bouton du vocabulaire liste tous les mots que vous avez regardés, une liste par langue. Les mots que vous avez vus souvent s'estompent, pour que les nouveaux ressortent.
- **Images** (mangas, BD, panneaux, menus, photos) : sur la page d'accueil, déposez une image, collez-en une (**⌘V** sur un Mac, **Ctrl+V** ailleurs) ou cliquez pour en choisir une. Chaque bulle ou chaque morceau de texte devient une ligne avec une traduction et des notes. (Avec Ollama, il faut un modèle qui sait lire les images.)
- **Article payant, ou site qui bloque DunneLearn ?** Copiez le texte dans votre navigateur habituel et collez-le sur la page d'accueil. (Depuis novembre 2026, Reddit ne laisse plus les applications comme DunneLearn le lire ; ses liens s'ouvrent dans votre navigateur.)
- **Apparence et taille du texte :** le bouton **Apparence et taille du texte** de la barre d'outils (**Aa** sur un téléphone), ou **⚙ → Affichage**, propose les couleurs (Jour, Nuit, Sépia, Papier), le contraste et la taille du texte.
- **Coût :** tout est enregistré, donc relire la même page est gratuit. **⚙ → Moteurs** montre ce que Claude et Gemini ont coûté ce mois-ci.

---

## Mode révision (facultatif)

Le mode révision vous aide à retenir ce que vous lisez. Il est désactivé tant que vous ne l'activez pas dans **⚙ → Mode révision → Activer le mode révision**.

- **Garder des mots :** dans la fiche d'un mot, **Apprendre** crée une carte où vous taperez le mot dans sa phrase ; **Le dire** montre la traduction et vous tapez le mot. Un ☆ sur une note de marge garde le point expliqué par la note. À la fin d'une page, **Les mots que vous avez consultés ici** vous permet d'en cocher plusieurs à la fois.
- **Fermer le livre :** à la fin d'une page, **Fermer le livre** cache le texte. Écrivez ce dont vous vous souvenez, dans l'une ou l'autre langue ; quelques mots suffisent. DunneLearn le compare avec la page, vous dit ce que vous avez retenu, ce que vous avez oublié et ce que vous avez mal compris, et **Garder** transforme les points clés en cartes. Ce que vous écrivez est envoyé à votre moteur pour la comparaison ; DunneLearn ne garde que le score.
- **Réviser :** le bouton **Réviser** montre les cartes à revoir. DunneLearn les espace pour que chacune revienne juste avant que vous ne l'oubliiez. Réglez la durée des séances, le nombre de nouvelles cartes par jour et le taux de mémorisation visé dans **⚙ → Mode révision**.

---

## Votre bibliothèque

DunneLearn garde tout ce que vous avez lu, votre vocabulaire, vos cartes de révision, vos images et vos dépenses dans un seul dossier sur votre appareil :

| Système | Dossier |
|---|---|
| Mac | `~/Library/Application Support/com.dunnecorp.dunnelearn` (dans le Finder : **Aller → Aller au dossier…** et collez-le) |
| Windows | `%APPDATA%\com.dunnecorp.dunnelearn` (collez-le dans la barre d'adresse de l'Explorateur de fichiers) |
| Linux | `~/.local/share/com.dunnecorp.dunnelearn` |
| iPad, iPhone | dans l'app (il est inclus dans la sauvegarde de votre appareil) |

- **Sauvegardez-le** avec votre sauvegarde habituelle (Time Machine, Historique des fichiers…). Quittez DunneLearn d'abord si vous copiez le dossier à la main.
- **Un nouvel ordinateur :** installez-y DunneLearn, quittez-le, et copiez le dossier au même endroit avant de commencer à lire.
- **Le dossier de données d'un ancien DunneLearn :** tant que la bibliothèque est encore vide, **⚙ → Historique de lecture → Copier depuis un dossier DunneLearn…** y copie son historique, son vocabulaire et ses images. L'ancien dossier est seulement lu, jamais modifié.

## Modifier d'autres réglages

Presque tout se trouve dans ⚙. Quelques réglages se trouvent dans un petit fichier texte, **`settings.toml`**, dans le dossier de la bibliothèque ci-dessus. Créez-le avec un éditeur de texte simple (TextEdit en mode texte brut, Bloc-notes…) s'il n'existe pas, et redémarrez DunneLearn après l'avoir modifié. Par exemple :

```toml
[annotation]
monthly_cap_usd = 10.00          # le maximum que DunneLearn peut dépenser en un mois pour Claude et Gemini

[claude]
model = "claude-sonnet-5-6"      # des notes plus riches, à un prix plus élevé
```

Vous pouvez aussi y mettre vos propres favoris pour la page d'accueil (`[[bookmarks]]`, comme dans le `config.toml` de DunneLearn) ; ils remplacent la liste intégrée. En cas de doute, demandez à la personne qui vous aide.

---

## En cas de problème

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| Windows affiche *« Windows a protégé votre ordinateur »* | Cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même** (voir *Sur Windows*). |
| ⚙ affiche **« Aucune clé API Claude enregistrée. »** ou **« Aucune clé API Gemini enregistrée. »** | Enregistrez une clé dans **⚙ → Moteurs → Clés API** (voir *Connecter un moteur*). |
| *« Anthropic a refusé la clé API »* ou *« Google a refusé la clé API Gemini. »* | Créez une nouvelle clé, collez-la dans **⚙ → Moteurs → Clés API** et cliquez sur **Enregistrer**. |
| *« Crédits de l'API Anthropic épuisés. »* ou *« La facturation Gemini demande votre attention dans Google AI Studio. »* | Ajoutez des crédits sur <https://platform.claude.com> (**Billing**), ou vérifiez la facturation dans Google AI Studio. |
| *« … a atteint une limite d'utilisation »* | Patientez un peu, ou cliquez sur le bouton pour utiliser un autre moteur pour l'instant. Pour que cela se fasse tout seul, choisissez un deuxième moteur dans **⚙ → Moteurs**. |
| Un message sur le **plafond mensuel** | Vous avez atteint votre limite de dépenses. Les pages déjà lues fonctionnent toujours, et Ollama continue de fonctionner. Attendez le mois prochain, ou augmentez `monthly_cap_usd` (voir *Modifier d'autres réglages*). |
| *« Impossible de joindre Ollama à … »* ou *« Ollama ne tourne pas à … »* | Ouvrez l'app Ollama sur cet ordinateur. Pour un autre ordinateur, vérifiez son adresse et qu'il accepte les connexions de votre réseau. |
| *« DunneLearn attend son tour sur …, mais cherche Ollama sur … »*, ou le cadre « Deux étapes avant de commencer » reste sur la page d'accueil | DunneLearn ne sait pas encore où se trouve Ollama, ou quel modèle utiliser. Dans **⚙ → Moteurs → Ollama**, tapez l'adresse de cet ordinateur dans **Adresse** (pas celle sous **Options avancées**), cliquez sur **Chercher les modèles** et choisissez-en un sous **Modèle**. |
| *« Le modèle … n'est pas installé »* | Lancez la commande `ollama pull …` qu'il affiche, ou choisissez un autre modèle dans **⚙ → Moteurs → Ollama**. |
| *« Ollama a mis plus de … s »* | Cet ordinateur est peut-être trop lent pour ce modèle. Essayez-en un plus petit, ou utilisez Claude ou Gemini. |
| *« Trop long pour le contexte de ce modèle »* | Le paragraphe ne tenait pas dans l'espace de travail du modèle. Essayez un autre modèle, ou demandez à la personne qui vous aide d'augmenter `num_ctx` pour Ollama. |
| *« ne sait pas lire les images »* | Le modèle Ollama n'a pas de vision. Pour les images, utilisez un modèle qui sait lire les images, ou Claude ou Gemini. |
| *« attend son tour sur … »* | Un autre programme utilise cet ordinateur. DunneLearn commence de lui-même quand vient son tour. Pour ne pas attendre, désactivez **Passer chacun son tour avec d'autres programmes** dans **⚙ → Moteurs → Ollama**. |
| *« DunneTurnstile sur … demande un code »* | Sur cet ordinateur, ouvrez la page de DunneTurnstile et cliquez sur **Add a device**. Dans DunneLearn, cliquez sur **Saisir le code** et tapez les 12 chiffres. |
| *« … présente un autre certificat qu'avant »* | Si DunneTurnstile a été réinstallé sur cet ordinateur, demandez-y un nouveau code avec **Add a device**. Si personne ne l'a fait, autre chose sur votre réseau répond peut-être à sa place : ne désactivez **Passer chacun son tour avec d'autres programmes** que si vous êtes sûr que l'ordinateur est libre. |
| *« Le DunneTurnstile sur … est trop ancien »* | Installez sa version actuelle sur cet ordinateur, puis demandez-y un nouveau code. |
| *« DunneLearn a été arrêté sur … »* | Quelqu'un avait besoin de cet ordinateur pour autre chose. Rien n'est perdu : cliquez sur **Continuer** quand il est de nouveau libre. |
| **🔊 reste muet**, ou utilise la mauvaise voix | Installez une voix pour la langue. **Mac :** Réglages Système → Accessibilité → Contenu énoncé → Voix du système → Gérer les voix. **Windows :** Paramètres → Heure et langue → Voix → Ajouter des voix. **iPad, iPhone :** Réglages → Accessibilité → Contenu énoncé → Voix. **Linux :** installez speech-dispatcher et une voix (par exemple espeak-ng). Puis redémarrez DunneLearn. |
| Un paragraphe affiche une erreur et **réessayer** | Lisez le message à côté et cherchez-le dans ce tableau. Puis cliquez sur **réessayer**. |
| Toute la page dit **« Ça n'a pas marché. »** | Le site web bloque DunneLearn, ou il est payant. Copiez le texte dans votre navigateur habituel et collez-le sur la page d'accueil. |
| Sous Linux, un encadré demande de **déverrouiller votre trousseau** | C'est là que DunneLearn range les clés API. Déverrouillez-le avec votre mot de passe de session. |

Si vous êtes bloqué, demandez à la personne qui vous aide et montrez-lui [AGENTS.md](../../AGENTS.md). **Avant de partager une capture d'écran ou un texte copié, vérifiez qu'il ne contient aucune clé API.** Quand vous signalez un problème, indiquez la version que vous utilisez : elle se trouve en bas de ⚙.

---

## Passer à une nouvelle version

Téléchargez la nouvelle version sur <https://dunnecorp.com/download> et installez-la par-dessus l'ancienne, de la même façon que la première fois. Votre bibliothèque reste où elle est. Sur un iPad ou un iPhone, TestFlight propose la mise à jour.

## Supprimer DunneLearn

1. **Mac :** faites glisser DunneLearn depuis Applications vers la Corbeille. **Windows :** Paramètres → Applications → DunneLearn → Désinstaller. **Linux :** supprimez le paquet, ou effacez l'AppImage. **iPad, iPhone :** maintenez le doigt sur l'icône → Supprimer l'app.
2. Si vous voulez aussi effacer votre bibliothèque, supprimez son dossier (voir *Votre bibliothèque*).
3. Supprimez vos clés API sur <https://platform.claude.com> et <https://aistudio.google.com>. Pour les retirer aussi de l'ordinateur, utilisez **⚙ → Moteurs → Clés API → Supprimer** avant la désinstallation.
