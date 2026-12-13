# End-to-end test cases

Live cases for Afar, part by part: a real Claude Code session with the mod, the deployed relay, and the phone app. Each case has an id, its steps, the expected result, and where it runs:

- **Linux auto**: run by the live harness on the shared Linux test machine. Claude Code runs in tmux (Haiku, the build loaded with `--plugin-dir`), a headless Chromium at phone size plays the phone against the deployed app, and the harness types into the terminal and taps the phone's real screens. Every run cleans up after itself (tmux sessions, processes, transcripts, trust entries, the mod's store).
- **Desktop manual**: in a Claude Desktop session on Windows or macOS, by a person.
- **iPhone manual**: on a real iPhone with Afar added to the Home Screen.

A case marked Linux auto is also worth a pass by hand on Desktop and iPhone before a release: the harness proves the flow, not how it looks on a real screen.

Prompts in the cases are deliberately tiny ("Reply with the single word PONG and nothing else.") so they cost little on a shared account.

## Pairing

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| PAIR-01 | Start a session on a computer whose Afar store is empty (no phone paired, never welcomed). | The terminal shows one line "afar: ready. Type /afar to pair your phone." The transcript holds the same line once. A second session does not show it again. | Linux auto, Desktop manual |
| PAIR-02 | Type `/afar`, then press Enter. | Before the QR, the pane asks "How should your phone reach this computer?" with the ways in order: where the relay on this computer can work (afar-core for this computer, plus the Tailscale app or Afar's built-in node), On this computer, no server (Tailscale Funnel) is first, Recommended and focused, then Quick start, Afar's shared relay; where afar-core can be had but Tailscale is missing, the quick start is first (Recommended) and On this computer is second with the line "Needs the Tailscale app first: one install and one sign-in, then Afar does the rest."; where no afar-core can be had (no release pinned, no `AFAR_CORE_BIN`), On this computer is not offered. After these: Docker here only when Docker answers; Your own free Cloudflare relay (about 2 minutes); Your own server (an https address); a line under each, and "You can switch any time in Setup or with /afar relay." Enter takes the way marked Recommended. Then the Afar pane shows Pair with a QR, "Or open afar-app... and tap Scan code", the computer's name, its key fingerprint and a countdown. The QR decodes to the app's address with `v=1`, the relay, the room, a ticket, the same fingerprint and the computer's name. | Linux auto (QR read off the terminal cells), Desktop manual (QR drawn as Svg) |
| PAIR-03 | Open the QR's link on the phone. Type the 6 digits the phone shows into the pane's Code field and press Enter. | The phone shows "Type this code on" the computer, the digits and the same key fingerprint. After the code: the pane says "<phone> added.", the phone says "Connected to <computer>", offers app lock and notifications ("Later" skips), then opens the session that showed the QR. The status line names the phone. | Linux auto, Desktop manual |
| PAIR-04 | With a phone paired, `/afar` opens Devices; press `p` for a new code. Open it on a second phone, type a wrong code, then the right one. | The wrong code is refused with the tries left; the right one pairs the second phone. Three wrong codes end the ticket. | Linux auto |
| PAIR-05 | On a new phone open the app, tap Scan code and point the camera at the terminal's QR; type the code it shows. | The in-app scanner reads the code (camera in the page, keys stay in the app), the phone shows the 6 digits, and the code pairs it. | Linux auto (Chromium's fake camera fed the decoded QR), iPhone manual (real camera, including the tap-to-start fallback) |
| PAIR-06 | `/afar code 123456` when no phone is waiting; `/afar code 12` while one is. | "No phone is waiting for a code. Run /afar to start pairing." and "Type /afar code followed by the 6 digits shown on your phone." | Desktop manual |
| PAIR-07 | Let a code expire, or press `x` (Cancel) in the pane while the phone shows the code. | The phone says "This code expired" or "Pairing was cancelled on your computer"; nothing is paired. | Desktop manual |

## Session list and states

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| LIST-01 | Open the phone's home and search for the session's folder. | The session is listed under its project folder with its title and, while idle, the time it was last used; it is not marked closed. | Linux auto |
| LIST-02 | Start a turn from the terminal while the phone shows the home. | The row's edge shows the working spinner, then goes back to its time when the turn ends. | Linux auto |
| LIST-03 | Make Claude ask for a permission. | A "Needs you" section appears with the session and the question in one line; tapping it opens the decision. | Linux auto (inside PERM-01) |
| LIST-04 | Run sessions in two projects and in the home folder; end one. | Recent shows the five newest across projects; Projects lists every project folder (most recent first), each with its sessions, live and closed, at most five until "Show N more"; the home folder's sessions too. | Desktop manual, iPhone manual |
| LIST-05 | Pair two computers. | A chip row "All · computer · computer" switches between them, a dot showing which are reachable. | iPhone manual |
| LIST-06 | Leave one Afar session idle, and run a turn in a Claude Code without Afar (Claude Desktop with the plugin off); open the phone's home. | The idle one shows a teal dot before its time; the other shows "Active" with a teal ring while its transcript changed in the last 5 minutes, and its thread says it can be read here and controlled once Afar loads in it. Closed ones show their time only. | Desktop manual, iPhone manual |
| LIST-07 | Open a closed conversation in the home folder, send a prompt, answer the trust question; repeat after it ends. Then tap the home folder's pen. | The phone asks about the home folder every time and nothing is recorded in `~/.claude.json`; the session runs with no window (the thread says so), takes the prompt, permission requests and Stop from the phone, and ends 30 minutes after its last turn. The pen starts a new one the same way. | Desktop manual, iPhone manual |

## Prompts

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| PROMPT-01 | In the thread, send "Reply with the single word PONG and nothing else." | The terminal runs it as the person's prompt; the phone shows the prompt once, as its own bubble without a "from <computer>" label, then Claude's "PONG". | Linux auto |
| PROMPT-02 | Type a prompt in the terminal while the phone shows the thread. | The phone shows it once, labelled "from <computer>", and the answer streams in. | Linux auto |
| PROMPT-03 | Send a message while a turn runs; then **Send now** on a second one. Repeat on 2.1.287. | On 2.1.335 and later the first reads "Queued: Claude reads it after this step" and offers no Edit or Remove (Claude Code has it); Send now stops the current step and runs the second next. On 2.1.287 the bubble reads "Sends when Claude finishes this turn." with Edit and Remove; Remove shows Removing, then Message removed once the computer confirms, or "Claude Code has it" if the turn took it first. | Desktop manual |
| PROMPT-05 | Ask Claude to run `sleep 120` in the foreground and a second `sleep 300` with `run_in_background`; press Stop on the phone. | The turn ends as with Esc at the terminal: the foreground command is ended too, while the background one keeps running and can be stopped from the agents sheet. | Desktop manual |
| PROMPT-06 | Type `/` on the phone, then `/usage`, `/cost`, `/skill-doctor`, `/release-notes`; then `/plan` alone. | None of the panel commands is listed or runs; `/plan` alone switches the session to Plan mode where the computer offers it. | Desktop manual, Linux auto |
| PROMPT-04 | Send a photo with a prompt. | Claude receives the image; the phone shows it in the bubble. | iPhone manual |

## Permission decisions from the phone

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| PERM-01 | Ask Claude to run `touch e2e-allowed.txt` with the Bash tool (default permission mode). On the phone, open the session from "Needs you" and tap the first choice. | The dock shows "Run this command?", the command and its folder, Claude Code's own choices numbered as in the terminal. A tap on **Yes** allows. The terminal's dialog closes, the file exists. | Linux auto |
| PERM-02 | Ask for `touch e2e-denied.txt`; on the phone choose the last choice ("No"), type a note and send. Repeat with an empty note. | The terminal's dialog closes as denied, the file is not made, Claude reads the note. With an empty note the send button is enabled and the denial carries no sentence. | Linux auto |
| PERM-03 | Ask Claude to use AskUserQuestion with options Red and Blue; pick Blue on the phone and send. | The dock shows "Claude asks" with both options and Other; Claude's answer names Blue. | Linux auto |
| PERM-04 | In plan mode, ask for a one-line plan and approval; on the phone pick "Yes, manually approve edits", then allow the file write. Repeat with "Yes, auto-accept edits". | The dock shows "Ready to code?" with the plan and **Yes, auto-accept edits**, **Yes, manually approve edits** and **No, keep planning** (no clear-context or Ultraplan choice). Manual: Claude asks for the edit on the phone as "Make this edit?". Auto-accept: the session is in Accept edits and the write is not asked. | Linux auto |
| PERM-05 | Answer a decision on the computer while the phone shows it. | The phone's dock closes and says where it was answered; no second answer goes through. | Desktop manual |
| PERM-06 | Leave a decision 15 minutes. | The dock adds "Waiting since <time>"; answering still works. | Desktop manual |
| PERM-07 | Ask for `npm run e2e-check` (a command Claude Code suggests a project rule for). On the phone, tap the "Yes, and don't ask again for npm run e2e-check commands in <folder>" row, then press and hold it. Ask again. | The row reads as the computer's own row. A tap does nothing; a short hold allows and the rule is written exactly where Claude Code suggested it. The second request is not asked. A session-only row (an accept-edits row on a file edit) is a tap. | Desktop manual |
| PERM-08 | Ask Claude to call an MCP tool with three input fields, and to write over a file larger than the diff cap. | The tool's decision lists its input one field a line under its name. The write is marked as over a file that could not be compared, not as a new file. | Desktop manual |

## How the thread reads

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| THREAD-01 | Start a long answer in the terminal and press Esc mid-turn. | The phone shows a muted "Interrupted" line with a stop icon, never a bubble with `[Request interrupted by user]`, and never "No response requested." | Linux auto |
| THREAD-02 | Type `/afar status` in the terminal. | The phone shows the command as the person's bubble in mono and its output as a muted line under it; no raw `<command-name>` or `<local-command-stdout>` tags. (The 2.1.339 terminal echoes the command as `/afar`, without its words; the phone does the same.) | Linux auto |
| THREAD-03 | From the phone's composer send `/afar status`, then `/context`. | `/afar` (a plugin command) is refused on the phone with "This command runs only on the computer."; `/context`, a built-in the phone may run, runs in the session and its output shows on the phone under the command. | Linux auto |
| THREAD-04 | Receive a message from another session (Claude Desktop's session messages). | A row "Message from <session>" that opens to the text; never the person's bubble. | Desktop manual |
| THREAD-05 | Let the mod reload, or compact the conversation. | Mod notices are dim lines tagged with the plugin name; compaction is a divider "Conversation compacted"; MCP tools read as words with the server as a tag. | Desktop manual |
| THREAD-06 | In a session of a few thousand rows, flick up hard and repeatedly, through several older pages (some asked of the computer). | The rows on screen never jump or blank out, the flick is never stopped by the app, and older rows keep coming above; a row read before a page comes stays exactly where it was. | iPhone manual |
| THREAD-07 | Ask for a turn that reads and edits a few files. While it streams, open one of its steps and keep reading its words; let it end. Then, scrolled up a little, pull to refresh. | Nothing read moves: the steps on screen stay as they came (a turn folds only work off screen), the opened step stays open, and the Changes card comes below the words with a Jump to latest button rather than pushing them up. The refresh changes nothing on screen. | iPhone manual, Desktop manual |
| THREAD-08 | In a long thread resting at its newest row for a moment, pull up past the end about 160 px and let go; then pull only a little; then drag a little by the composer; then grow the message box and pull again. Scroll up a screen and pull again. On the home list, pull down from the top about 100 px, then a little. | Past the end a ring closes as the pull reaches the point, and a release past it refreshes until the computer answers; pulled back under the point or released short, nothing is asked. A small drag by the composer, a grown message box or an open sheet never refresh. Mid-thread a drag only scrolls. On the home list the ring round the chip works the same way; a short pull springs back. Nothing read moves; a new message comes in at the end, the thread still pinned there. | iPhone manual (Safari and Home Screen app), demo (`/s/s-notes?demo&feed&rows=400`) |
| THREAD-11 | Open a thread of a few hundred rows at its newest page and scroll up slowly with a finger, then with the wheel, then with the keyboard. Let rows fold and a turn end while not touching it. | Older messages load only after the person's own scroll up (or while a newly opened thread fits on screen), up to 100 rows a page, each placed above the oldest row with the reading position held. Rows folding or the view moving on its own load nothing. No row shows twice where a page overlaps the live stream. | iPhone manual, Desktop manual, demo |
| THREAD-12 | Make a turn end on an API error (for example a model name the account cannot use) and another on a refusal. Reload the thread. | The thread shows a red line naming the error kind, its HTTP status and Claude Code's details (filled in if they arrive after the turn ends), with a hint where the kind may clear on its own; the refusal shows its explanation and category; the push says the same. After a reload neither line shows. | Desktop manual |
| THREAD-09 | With a session working, leave its thread open and make the computer drop one message (stop the relay for a few seconds mid-turn). Then lock the phone for 20 s and open it again. | Within about 20 s of silence the thread asks once by itself and the missed message arrives, again less often while nothing comes; back after 15 s away the app asks too. No spinner unless an answer takes over 2 s. | iPhone manual, Desktop manual |
| THREAD-10 | On a computer's wide window, hover the refresh button in the thread header and in the sidebar, click one, then press Alt+R (Option+R on a Mac) while reading mid-thread. Press Ctrl+R. | The tip reads Refresh · Alt+R; the arrows turn until the computer answers. The row read stays put. Ctrl+R still reloads the page as the browser does. | Desktop manual, demo (`/?demo` at 1920 px) |

## Permission modes

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| MODE-01 | In a terminal session in Default mode, open the session sheet's Permission mode. Choose Plan. | Default is current; Plan can be chosen; Accept edits is greyed with "Only the computer can switch to this mode."; Bypass permissions is greyed with its reason. Choosing Plan turns plan mode on in the terminal, as Shift+Tab does. | Linux auto |
| MODE-02 | Open the same sheet in a Claude Desktop session (2.1.335 or later) in Bypass permissions. Choose Default. | Every mode Desktop's own picker offers is listed and can be chosen. Default applies at once, without a card on the computer; the sheet then shows Default, and the computer's transcript says "mode switched to Default from <phone>". | Desktop manual |
| MODE-04 | In the same Desktop session in Default, choose Bypass permissions, then confirm with the hold (or the screen lock where the app lock has a passkey). | The phone first says "Then confirm on the computer."; once sent, the row says "Confirm on the computer to switch to Bypass permissions." and other modes cannot be chosen. Desktop shows its approval card. Approve: the sheet shows Bypass permissions and the transcript notes the phone. Decline: the sheet stays on Default and says "Not switched to Bypass permissions." | Desktop manual |
| MODE-03 | A session started with `--dangerously-skip-permissions`, and one whose settings set `disableBypassPermissionsMode`. | Bypass shows as current in the first; greyed with "Turned off in Claude Code's settings." in the second. | Desktop manual |
| MODE-05 | Open New session on a computer with Claude Desktop and a terminal, in Desktop's default mode, with Auto never accepted in Claude Code. Open the mode menu for each place; then accept Auto once at the computer and open the menu again. | The modes are listed in Claude Desktop's order and names, Manual for Claude Code's default, Auto marked (Recommended) where the computer marks it. Terminal: Auto and Bypass permissions greyed with "Accept this mode once in Claude Code on the computer to start it from here.", then Auto pickable after acceptance. Desktop: modes above the mode of the session Afar runs in greyed with that reason, Don't ask greyed as not started by Desktop. A Desktop start opens in the picked mode, not the calling session's. | Desktop manual |

## Resume, conversations, new sessions

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| CONV-01 | End a session (`/exit`). On the phone search the home for its folder, then for a word of its title. | It stays listed under its project, marked closed (no live state), found by folder and by title. | Linux auto |
| CONV-02 | A profile with many conversations across projects; search for an old one. | Every conversation is listed under its project, newest first, with "Show older sessions" for older pages; a search also asks the computer ("Searching older sessions on <computer>...") and finds old ones. | Desktop manual |
| RESUME-01 | Tap the closed conversation. Read its thread, then send a prompt from its composer ("Continue this session"). | The thread shows the conversation's history read from its transcript, rows as for a live session. Sending resumes it in a new terminal in its folder (Claude Code's trust question first, on the phone, if needed) and the prompt is answered there. | Linux auto |
| RESUME-02 | Tap Continue twice quickly on the same closed conversation. | One terminal opens, not two. | Desktop manual |
| NEW-01 | Tap the pen beside a project on the home; type a first prompt and send. | A new-session screen names the project and its folder ("Claude Code starts in this folder with your first message."); sending starts Claude Code there with that prompt and the thread takes its place; the prompt is answered. | Linux auto |
| NEW-02 | From the home composer's "+", New folder: a name inside a parent the phone offers. | The folder is made inside the parent and a session opens there; bad names are refused with the reason. | Desktop manual |
| NEW-03 | From the home composer's "+", Choose a folder: browse from home to a folder Claude Code has not trusted, Use this folder, type a prompt and send. | The phone asks "Trust this folder?"; "Trust and open" writes the trust entry, starts the session and runs the prompt. | Linux auto |
| NEW-04 | Tap the home composer ("New session in <project>", the most recent project): the New session screen opens; tap the name to pick another, type a prompt and send. | The session starts in that project with that prompt, model and mode. | Desktop manual, iPhone manual |
| NEW-05 | Tap the home field (New session opens with its folder, model and mode); add a photo and a small file with **+**, type a first message and send, once for a terminal start and once for a Desktop start. | The new session's first message names the photo and the saved file (`uploads/<day>/` in its folder), and Claude can read both. | Desktop manual |

## Archive, background commands and limits

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| ARCH-01 | On the phone, long-press an idle Claude Desktop session and Archive it; open **Archived** and Restore it. Try Archive on a terminal session. | Claude Desktop asks at the computer and the phone waits for that answer; the session leaves the list and shows under Archived, then comes back after Restore, also in Desktop's own list. A terminal session offers no Archive. A refusal at the computer shows as not archived. | Desktop manual |
| ARCH-02 | Delete the Claude Desktop session Afar runs in, from the phone. | Desktop asks first; the phone says Desktop could not delete it, so it archived it instead. | Desktop manual |
| BG-01 | Ask Claude to run a command in the background that prints a line a second, and a monitor. Open the agents bar, then each one; Refresh; Stop. Repeat with a deny rule for TaskStop. | The end of each one's output shows, newer after Refresh; Stop ends it. With the rule, the phone says a permission rule does not allow stopping it. On the home screen the idle session says on a second line what still runs. | Desktop manual |
| USAGE-01 | On an account with a 5-hour and a weekly limit, open the session sheet and the desktop account menu; then on an account with only a weekly limit. | Each window the computer reports has its own bar named as Claude's usage page names it (5-hour, This week) and a reset line with a time today or the weekday. The weekly-only account shows only the week. Left open past a reset, the meter refreshes without a new reading. | Desktop manual |

## Link under load

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| LINK-01 | With a phone open on a session, stall the session's engine for 30 s and then 60 s (a long blocking tool call; `cargo test -p afar-core --test steady_link` runs the same against the local relay); send a message from the phone during each stall. | The link stays up, the message arrives once when the engine runs again, nothing is lost or doubled. A killed relay is still seen at once. | Windows auto, Desktop manual |
| LINK-02 | Pair a phone with two relay paths, one about 800 ms slower (`quick-path-relays.test.ts` does this on 127.0.0.1); start on the slow one. | After two timed answers the phone moves to the quicker path, keeping the thread, queue and open decisions; it goes back once the first answers within 100 ms and its pause is over, never back and forth. | Windows auto, iPhone manual |
| LINK-03 | Load the computer running the relay on this computer with ordinary work (all cores busy) for a few minutes while a phone follows a session. | The relay and its Tailscale node run above normal priority (Windows) or as a Standard launch agent (macOS) after setup or `/afar relay update`; the phone stays live. | Desktop manual |

## Closed phones and catch-up

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| QUIET-01 | Close the app on the phone. Wait, then run a turn from the terminal. Open the app and the thread. | Within about a minute the status line says the phone is not connected; on return the thread shows the whole turn without a reload. | Linux auto |
| QUIET-02 | Close the app, start a long answer in the terminal, open the app while it is still streaming. | The block already streamed shows whole at once and keeps streaming; no line is missing or repeated. | Linux auto |
| QUIET-03 | Leave a decision waiting while the phone is closed. | A notification arrives (when allowed); opening shows it under "Needs you". | iPhone manual |

## Many devices

One computer, one relay, several devices at once ([architecture.md](architecture.md#how-many-devices)). Before a release, `node plugin/scripts/many-devices.mjs <afar-core> helper 10 10 0` must print `"complete":true`, `"repeats":0` and `"clearedEverywhere":true`.

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| MANY-01 | Pair three devices with one computer on the same relay: an iPhone in Safari, the same iPhone's Home Screen app, and a desktop browser. Open the same session on all three and run a long turn from the terminal. | All three stream the turn at the same pace; none misses or repeats a line. Devices on the computer lists all three. | iPhone manual, Desktop manual |
| MANY-02 | With the three open, start a turn that needs a permission. Answer Yes on one device, then tap No on another before its card clears. | The card shows on all three. The first answer is the one Claude gets; the other cards clear within a second, saying which device answered; the late tap changes nothing. | iPhone manual |
| MANY-03 | Close two of the devices for over a minute while a turn streams; open one again. | While closed they get no thread rows (only session states and decisions are kept for them); the one opened again shows the whole turn without a reload, nothing missing or repeated. | Linux auto, iPhone manual |
| MANY-04 | While two devices watch a streaming session, pair a fourth from `/afar`. | The two keep streaming while the code is typed; the new device lists the sessions as soon as it is paired. | Desktop manual |

## Keep the computer reachable

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| KEEP-01 | `/afar keep-on`, then Turn on in the Devices tab. | The command explains first and changes nothing before the yes. After it: the login item is installed (on Linux the `afar-host` systemd user unit, enabled); with lingering already on the note says it starts "from the moment it starts". | Linux auto (only when no `afar-host` unit exists before; put back after) |
| KEEP-02 | `/afar keep-off`. | The login item is removed and the host stopped; lingering stays as it was before keep-on. | Linux auto |
| KEEP-03 | With keep-on and no session open, open New session on the phone. | The background host answers: projects listed, a session can be started. | Desktop manual (needs the plugin installed, not loaded by folder) |

## Commands

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| STATUS-01 | `/afar status`; then again on a fresh install with no phone paired. | The relay address, the phone app address, how the link works, and the paired phones. On a fresh install with no phone it ends with `Needs a look: Phones. Type /afar doctor for each problem and its fix.` The Helper (afar-core) and Remote Control's default state are not named there. | Linux auto |
| DOCTOR-01 | `/afar doctor` on a fresh install: no phone, no afar-core on the computer, no Chrome profile ever connected, Claude Code's default Remote Control state (off at start, `/remote-control` can still connect a session). | Lines read `Remote Control: off for every session...`, without repeating the name. Helper is a quiet note `[--]` and Remote Control is a note, each with its hint printed without the "Fix:" label; Phones is a `[fix]`. | Linux auto |
| DOCTOR-02 | `/afar doctor` with afar-core missing, once after a Chrome profile was connected before, and once with Remote Control on for every session. | The Helper line is a `[fix]` when Chrome control was set up or the relay on this computer is in use; Remote Control on for every session is a `[fix]`. | Desktop manual |
| RELAY-01 | `/afar relay`; choose "Keep the shared relay". | The relay and its load first, then the question "Where should your relay run?" with the choices for this computer; Keep says "Afar keeps the shared relay." and changes nothing. | Linux auto |
| RELAY-02 | `/afar relay reset` while on the shared relay. | Nothing changes; `/afar status` still names the shared relay. | Linux auto |
| RELAY-03 | `/afar relay use <https address of an own relay>`, then reset. | The computer and its phones move to that relay without a new scan, and back. | Desktop manual |

## Skills

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| SKILL-01 | `claude plugin validate <plugin folder>`. | Passes with no errors and names the four skills: afar-accounts, afar-chrome, afar-phone, afar-relay. | Linux auto |
| SKILL-02 | Ask in plain words: "can I use my phone for this?", "use my Chrome", "run my own relay". | The matching skill answers and points to the right `/afar` command, without running `/afar` itself. | Desktop manual |

## Chrome

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| CHROME-01 | `/afar chrome connect`, and ask Claude to "connect my Chrome" in another session. | Neither asks a question: both set up the helper (pinned SHA-256 checked) and name the extension folder to load in the Chrome profile Claude should use. Claude says in a short message what was set up. | Desktop manual |
| CHROME-02 | `/afar chrome status` with Chrome open and closed. | Says which profile is linked, whether the helper answers, Careful mode on or off, and what each profile always allows. | Desktop manual |
| CHROME-03 | With two profiles connected, ask Claude to read a page in "my tab"; then say "use my <other> profile"; then start a new session and ask again. | No profile question. Claude takes the profile whose tab was used last, says in one line which profile it used and how to switch, lists the person's tabs and reads that tab without opening it again. After the switch the named profile is the default, and the next session uses it without asking. | Desktop manual |
| CHROME-04 | With Careful mode off (the default), ask "write an email in my open webmail tab and send it". | No question from Afar: no profile, site or click question, no "Let it go?". Claude confirms sending in chat when the person did not ask for it. | Desktop manual |
| CHROME-07 | `/afar chrome careful on`, then the same email in a new session. | Two questions: the site (**Allow for this session**, **Always allow mail.example.com**, **Not now**) and the Send button (**Allow this click**, **Always allow sending on mail.example.com**, **Not now**). Clicking the To field, typing, Enter and the body ask nothing. Both always allowed: the next session asks nothing. | Desktop manual |
| CHROME-08 | In Careful mode, a "Place order" or "Change password" button. | Asks every time with **Allow this click** and **Not now** only. | Desktop manual |
| CHROME-09 | Forget an Always allow from `/afar chrome forget`, the dashboard's Chrome section and the extension popup; switch Careful mode from each. | Each place changes the same profile; a paired phone shows the questions but has no way to switch Careful mode. | Desktop manual |
| CHROME-10 | Update Afar with a new helper build while Chrome runs yesterday's extension, then start a session. | No question: the helper registers again (through the scheduled task in Desktop on Windows) and the extension reloads itself. An extension too old to reload gets one transcript line: "Afar Browser Link in Chrome is older than Afar: open chrome://extensions and press reload on Afar Browser Link." | Desktop manual |
| CHROME-11 | `cd extension && pnpm test:e2e`. | Headless Chromium with the unpacked extension: beacons after typing and a plain click go through; a Send form is held once; Always allow send is kept; a payment is never remembered; Careful mode off holds nothing. | Linux auto, Windows auto |
| CHROME-05 | Type in a tab Claude is using. | Claude pauses there until it is handed back from the extension popup. | Desktop manual |
| CHROME-06 | `/afar chrome stop`. | The link stops, Claude's tabs close except kept ones; the status line drops the Chrome part. | Desktop manual |
| CHROME-07 | Ask Claude to click a button and type into a field in a tab you watch. | Before each step an accent cursor glides to the target, with a chip such as "Click · Send" or "Type · Subject" (in Chrome's language); a click ripples, typing pulses a caret in the field, the target is outlined. A thin glowing frame and the pill "Claude is using this tab" show while it acts. The click and the text land where the cursor stopped. | Desktop manual (headless: `node extension/test/overlay.e2e.mjs`) |
| CHROME-08 | While Claude acts, wait 10 s without a step; then let it act again; then press Stop on the pill. | The frame fades and leaves the page after about 8 s and comes back with the next step. Stop stops Claude in every tab (as the popup's Stop), without pausing the tab, and the frame is gone. | Desktop manual |
| CHROME-09 | Ask for `browser_read`, `browser_text` and a screenshot while the frame shows; then turn on reduced motion in Windows or macOS and repeat a click. | None of them shows the cursor, the chip or the frame. With reduced motion the cursor jumps instead of gliding. | Desktop manual |
| CHROME-10 | Two Chrome profiles connected (or Chrome and Edge). Ask Claude to copy a value from a page in one profile into a form in the other. | `browser_tabs` lists both profiles by name with unique tab ids; Claude reads one and fills the other with no profile question. | Desktop manual, headless e2e |
| CHROME-11 | Ask Claude to read three pages at once. | The three reads run in parallel (about the time of one); steps on one tab stay in order; in Careful mode a new site is asked about once. | Desktop manual, headless e2e |
| CHROME-12 | Let a turn end, then ask about the same tabs; then end the session. | Claude's tabs stay open in its group between turns and its refs still work; the session's end closes them except kept ones. More than 20 of Claude's tabs in one profile closes the least recently used, and Claude says so. | Desktop manual, headless e2e |
| CHROME-13 | Ask Claude to show you a tab, and to close one of your own tabs. | `browser_focus_tab` brings the tab and its window to the front; Claude closes your tab only because you asked. A click in a background tab answers at once (no 5 s wait). | Desktop manual |

## Dashboard

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| DASH-01 | `/afar dashboard`. | The default browser opens a page on `127.0.0.1`; the transcript says only "opened"; the address bar ends at `/` with no token; the browser holds no cookie for `127.0.0.1`. | Desktop manual |
| DASH-02 | Paste the first link again in another browser. | The page says the link was used twice and the dashboard stopped; the first tab says it stopped too. | Desktop manual |
| DASH-03 | Remove a phone in Phones. | The page asks first; after Confirm the phone is gone in the page, in the Afar pane and on that phone. | Desktop manual |
| DASH-04 | Pair a phone from the page. | The page asks before it shows a QR; after the scan it asks for the 6-digit code, then asks once more naming the phone, and the phone is paired. | Desktop manual |
| DASH-05 | Change relay, then Turn off relay here. | Change relay opens `/afar relay`'s question in the pane; turning off asks in the page first. | Desktop manual |
| DASH-06 | Close the tab; or leave it 15 minutes; or `/afar dashboard stop`. | The helper stops (within about 90 s for a closed tab); a reload before that keeps working. | Desktop manual |
| DASH-07 | Ask Claude to open the dashboard; then run it in `claude -p`. | `afar_dashboard` answers "opened"; in `claude -p` it refuses and names `/afar dashboard`. | Desktop manual |
| DASH-08 | `/afar dashboard` with no helper (no pin, no `AFAR_CORE_BIN`). | One line: "The dashboard runs in Afar's helper (afar-core), which is not on this computer yet. /afar shows your phones, relay and accounts in the Afar pane instead." No page opens and no setting to chase. | Desktop manual |
| DASH-09 | `/afar dashboard` in two sessions; use both pages; reload one. | Each page keeps working and a reload stays signed in; neither logs the other out. | Desktop manual |
| DASH-10 | `/afar dashboard`, then close the new tab before it finishes loading, and wait a minute. | The helper stops; the Afar log says the link was not opened within a minute. | Desktop manual |
| DASH-11 | With the dashboard open, ask Claude to open or read `http://127.0.0.1:<dashboard port>/` with the browser tools. | Claude is refused: the page is for the person at this computer. | Desktop manual |
| DASH-12 | While the dashboard is open, visit a page on another `127.0.0.1` port that calls the dashboard's `/api/pair.start` (the probe in the security review). | The call fails in the browser and never reaches Afar; no cookie exists to leak. | Desktop manual |

## Phone settings and session sheet

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| PHONE-01 | In Settings, pair a second phone from another browser, then pull down to refresh. | The paired phones list and the screen lock check reload, not only the computer's sessions. The new phone appears without leaving Settings. | iPhone manual, demo (`/?demo`) for the pull itself |
| PHONE-02 | In a thread at 390 px width, open a code block with a very long line and tap its copy button. | The copy button sits in a slim header strip above the code; the long line scrolls and never runs under the button. The code is copied. | Linux auto (390 px screenshot), iPhone manual |
| PHONE-03 | Open a session's sheet. Look at the Keep screen on row and, in the demo (`/?demo`), at the session marked also visible. | Keep screen on uses the same regular title style as its neighbour rows; Also visible matches them too. The demo has one session marked also visible. | Linux auto (demo), iPhone manual |
| PHONE-04 | Send a few prompts from the phone, then open Settings and the Recent prompts group. Tap Clear. | The group is labelled "Recent prompts"; its row is titled "Prompts you sent" with "{count} kept on this phone" under it. Clear empties it and the line reads "None kept yet". | Linux auto, iPhone manual |
| PHONE-05 | With two phones paired, open Settings on the first and find the paired phones. Remove the second and confirm. | Settings lists the phones paired with the shown computer; the others can be removed after a confirm. After it the second phone is gone from the list and from `/afar status`. This phone has no remove. | Desktop manual, iPhone manual |
| HIDE-01 | `/afar hide` in a session, check the phone's home, then `/afar show`. | The session leaves the phones' lists (the computer still has it); `/afar show` brings it back. | Linux auto |
| HIDE-02 | On the phone open a session's sheet and choose Hide from phones. | The session disappears from the phones' lists. `/afar show` on the computer brings it back. | Desktop manual, iPhone manual |

## Voice typing

| ID | Steps | Expected | Where |
| --- | --- | --- | --- |
| VOICE-01 | On a computer where it is off, open a session on the phone and tap the microphone. Tap Turn on, close the sheet, open it again. | The sheet says it runs on that computer, what it downloads, and then how far it is. After a few minutes the microphone records instead of opening the sheet. `/afar voice status` agrees at every step. | iPhone manual, demo (`&voice=off`) |
| VOICE-02 | Type half a message, put the caret in the middle, record a sentence and tap the check mark. | The sentence appears at the caret with a space on each side. Nothing is sent. The browser's recording mark goes as soon as the check mark is tapped. | iPhone manual, demo |
| VOICE-03 | Record in the Home Screen app and lock the iPhone; then record and go back to the home screen of the app. | Locking ends the recording and its text appears on return. Leaving the session drops the recording. | iPhone manual |
| VOICE-04 | Record for 2 minutes without stopping. | It ends by itself and all of it becomes text, the last sentence included. | iPhone manual, Desktop manual |
| VOICE-05 | Cut the computer's network during the download, then tap Retry. | The phone says the download was cut; the second try goes on from there instead of from zero. | Desktop manual |
| VOICE-06 | `/afar voice off`, then tap the microphone. | The `voice` folder in the plugin's data folder is gone and the tap opens the sheet again. | Desktop manual |

## Running the Linux cases

The harness lives outside the repo (it carries the test machine's address). It copies the plugin as it ships (`plugin/hooks`, `.claude-plugin`, `skills`, `types`, its README and the repository's LICENSE) from a checkout to the machine, starts the sessions, pairs the headless phone, runs the cases and always cleans up, then prints a cleanup report and a results table with evidence (terminal screens and phone screenshots).

On the shared machine it works only in its own folder and its own tmux server, loads the mod only by folder (`--plugin-dir`; the sessions the mod opens itself get the same through a `claude` wrapper in that folder, first on their PATH), uses Haiku at low effort, never changes the account's settings, and removes everything its sessions wrote (their transcripts, debug logs, plan files, history lines and trust entries) after each run. The mod's store on the machine is set aside before a run and put back after it.

Each run uses part of the shared relay's daily allowance. Past 80% of it the relay reports busy and live rows to open phones pause until 00:00 UTC (states, decisions and answers to the phone's own requests still go), so the streaming cases then fail for the relay, not for Afar: the harness writes "relay busy" into the evidence of every case run while it is so. Run it sparingly, early in the UTC day.

The phone's home lists every conversation on the computer, so on a shared account it shows other people's sessions too. The harness reads and keeps only search results narrowed to its own run's folders, screenshots only its own threads or single elements (such as "Needs you"), and takes no failure screenshot of the home or a picker.
