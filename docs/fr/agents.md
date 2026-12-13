# Configurer Afar avec un agent IA

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · [Deutsch](../de/agents.md) · **Français**</sub>

Vous pouvez demander à un agent de vous accompagner à chaque étape, dans vos propres mots. Claude Code installe Afar puis, une fois le plugin chargé, utilise les outils d’Afar pour le configurer. Codex, Cursor ou tout autre agent capable d’exécuter des commandes shell peut aussi se charger de l’installation. L’agent vous prévient lorsque vous devez intervenir : redémarrer Claude Code, scanner le QR code avec le téléphone, répondre sur l’ordinateur, vous connecter à Cloudflare ou charger l’extension dans Chrome en mode développeur.

Il vous faut Claude Code 2.1.287 ou une version ultérieure. Les outils de configuration d’Afar (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect`, `afar_dashboard`) sont disponibles à partir de Claude Code 2.1.328, dans un terminal ou dans Claude Desktop. Avec une version plus ancienne, vous pouvez effectuer les mêmes opérations en tapant les commandes `/afar`.

## 1. Installer Afar

Collez ces instructions dans Claude Code, Codex, Cursor ou un autre agent capable d’exécuter des commandes sur cet ordinateur :

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

Pour exécuter vous-même les mêmes commandes :

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Si PowerShell ne reconnaît pas `claude`, Claude Code n’est pas installé pour le terminal ou son dossier ne figure pas dans PATH. Certaines installations de Claude Desktop n’incluent pas la commande `claude`. Dans ce cas, tapez `/plugin install afar --marketplace nk-batman21/afar` dans une session Claude Code.

**macOS et Linux (terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Sur un serveur accessible en SSH, lancez ensuite Claude Code dans `tmux` ou `screen` pour que la session reste ouverte quand vous fermez la fenêtre SSH.

## 2. Après l’installation

Redémarrez Claude Code dans un terminal ou dans l’onglet **Code** de Claude Desktop. Afar se charge au démarrage de la session. Vous pouvez ensuite faire votre demande à Claude ou taper la commande vous-même.

| Action | Demande à Claude | Commande équivalente | Votre intervention |
| --- | --- | --- | --- |
| Associer votre téléphone | « Associe mon téléphone. » Claude appelle `afar_pair_phone`, qui ouvre le panneau Afar avec un QR code. Si aucun téléphone n’a encore été associé, le panneau vous laisse d’abord choisir comment joindre cet ordinateur. | `/afar` | La première fois, choisissez comment établir la connexion (**Entrée** accepte le choix recommandé). Scannez le QR code avec l’appareil photo ou touchez **Scanner le code** dans Afar. Saisissez dans le panneau le code à six chiffres affiché par le téléphone. Claude ne le voit jamais. |
| Vérifier le fonctionnement | « Est-ce qu’Afar fonctionne ? » Claude appelle `afar_status` pour afficher les téléphones, le maintien de la connexion, le relais, Chrome et ce qu’il reste à configurer. | `/afar status` | Aucune. |
| Identifier un problème | « Mon téléphone ne reçoit pas de notifications. » Avec `afar_doctor`, Claude affiche une ligne par composant : OK ou le problème et sa solution précise. Le diagnostic couvre aussi Remote Control et les sessions SSH ouvertes hors de tmux. Il ne contient aucun secret et peut être joint à un ticket. | `/afar doctor` | Aucune. |
| Garder l’ordinateur joignable même après la fermeture de toutes les sessions | « Garde mon ordinateur joignable pendant mon absence. » Claude appelle `afar_keep_on`. | `/afar keep-on` | Confirmez sur l’ordinateur, laissez-le branché et empêchez-le de se mettre en veille. Afar ne bloque pas la veille. Pour désactiver cette fonction, dites « Désactive ça » (`afar_keep_off`, `/afar keep-off`). |
| Gérer Afar depuis un navigateur | « Ouvre le tableau de bord Afar. » Claude appelle `afar_dashboard`. | `/afar dashboard` | Une page locale s’ouvre dans votre navigateur par défaut, sur 127.0.0.1 uniquement. Son lien à usage unique est valable une minute. Vous confirmez chaque modification dans la page, y compris l’association d’un téléphone. Vous pouvez y configurer le relais comme dans le panneau (lien et QR code pour la connexion à Tailscale), transférer une session depuis un autre compte, voir le réglage DevTools de chaque profil Chrome et les derniers messages d’Afar pour cette session. Le tableau de bord s’arrête avec `/afar dashboard stop`, à la fermeture de la page ou après 15 minutes d’inactivité. Claude ne reçoit que l’indication **opened** et ses outils de navigation refusent d’accéder à cette page. |
| Autoriser Claude à utiliser Chrome | « Connecte mon Chrome. » Claude appelle `browser_connect`. | `/afar chrome connect` | Votre demande vaut accord. Dans le profil que Claude doit utiliser, ouvrez `chrome://extensions`, activez le **Mode développeur**, choisissez **Charger l’extension non empaquetée** et sélectionnez le dossier qu’Afar indique pour Afar Browser Link. |
| Utiliser votre propre relais | « Configure mon propre relais Afar. » | `/afar relay` | Pour un relais Cloudflare, connectez-vous à Cloudflare dans votre navigateur. Pour un relais sur votre serveur, lancez-y la commande indiquée. Voir les [choix de relais](relays.md) et leur [déploiement](deploy.md#votre-propre-relais). |
| Se passer de serveur | Suivez le [guide sans serveur](no-server.md). Le relais tourne sur cet ordinateur et Tailscale Funnel le rend accessible. | | |
| Se passer de serveur et de l’app Tailscale | « Configure Afar sans serveur. » Claude appelle `net_setup`. Le relais tourne sur cet ordinateur et le nœud Tailscale intégré à Afar le publie. L’outil `net_status` permet de suivre la configuration. | `/afar relay`, puis **On this computer, no server** | Confirmez sur l’ordinateur et connectez-vous une fois à Tailscale dans votre navigateur. Le panneau indique la page avec un lien et un QR code. Si Tailscale vous le demande, autorisez HTTPS et Funnel. Voir les [détails techniques](../dev/no-server-embedded.md). |

Exemples de demandes à coller dans Claude Code après le redémarrage :

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## Quand les outils demandent votre accord

- Avant d’ajouter ou de supprimer quoi que ce soit, `afar_keep_on` et `afar_keep_off` vous demandent confirmation dans la boîte de dialogue de Claude Code sur l’ordinateur. Le téléphone ne peut pas répondre. Claude appelle `browser_connect` sans confirmation lorsque votre demande nécessite Chrome. Avant de lancer son utilitaire local, l’outil en vérifie l’empreinte SHA-256 attendue. Les outils `afar_status` et `afar_doctor` consultent uniquement l’état de l’installation.
- Une fois Chrome connecté, Claude utilise `browser_act` pour une action et `browser_fill` pour remplir plusieurs champs sans envoyer le formulaire. Claude a pour consigne de ne jamais remplir les champs de mot de passe, de code à usage unique ou de numéro de carte. En mode prudent, Afar bloque aussi ces champs. L’outil `browser_upload` joint un fichier local au champ prévu sur la page. Il n’envoie jamais de fichiers secrets, tels que les fichiers `.env` ou les clés. Avec `browser_batch`, Claude peut enchaîner jusqu’à dix actions `browser_act`. La séquence s’arrête au premier échec ou après toute étape qui exige votre accord. Par défaut, Afar laisse Claude décider. Avant une action irréversible que vous n’avez pas demandée (envoi, paiement ou suppression, par exemple), Claude demande confirmation dans la conversation. Si le [mode prudent du profil Chrome](chrome.md) est activé, Afar demande lui-même votre accord, sur l’ordinateur ou sur un téléphone associé, avant d’ouvrir un nouveau site ou de cliquer sur un élément qui semble déclencher un achat, un paiement, un envoi, une publication, une suppression, l’envoi d’un formulaire ou une modification de compte. Avant de joindre un fichier, il en indique le nom et vous demande également confirmation. Si la page tente ensuite d’envoyer un formulaire, de déclencher un paiement, de téléverser ou de télécharger un fichier, Afar vous consulte à nouveau. Pour cette étape, Claude ne redemande pas confirmation dans la conversation. En cas de refus, il ne tente pas de procéder autrement.
- L’association nécessite toujours votre téléphone. Claude sait si le QR code est affiché, mais ne reçoit ni le lien qu’il contient ni le code à saisir.
- Les autorisations de Claude Code continuent de s’appliquer. Par exemple, une règle de refus pour `mcp__afar__afar_keep_on` bloque cet outil.
- Si personne ne peut répondre (avec `claude -p`, par exemple, ou depuis une app qui pilote Claude Code via le SDK), les outils qui nécessitent votre présence refusent l’opération et indiquent la commande à taper. Les outils `afar_status` et `afar_doctor` restent disponibles.

## Agents qui ne chargent pas Afar

Codex, Cursor et les autres agents qui ont accès au shell peuvent installer Afar et vérifier le résultat avec `claude plugin list`. Les outils d’Afar s’exécutent dans les sessions Claude Code. Pour continuer, ouvrez Claude Code sur l’ordinateur, dans un terminal ou dans Claude Desktop, puis adressez-vous à Claude ou tapez les commandes du tableau. La commande `claude -p "pair my phone"` n’associe aucun appareil : il faut une personne pour scanner le code.
