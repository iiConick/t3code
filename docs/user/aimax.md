# AIMAX

[Install this fork](../operations/aimax.md) and open a project. The single-model composer has an AIMAX button, Watch and References. Finish any pending approval or question first. AIMAX runs in the desktop and web clients.

On desktop, finish active tasks and stop Watch, then click **Update** in the composer. AIMAX applies the new version and restarts. If you see **Updates**, click it to check for a new version. [Updating both PCs](../operations/aimax.md#pick-up-a-change-from-either-machine) covers older shortcuts and local edits.

## Get a result you liked a second time

Highlight the words you want to reuse in a message you already sent. Choose **Create skill** beside the highlight. AIMAX uses the selected words as instructions and the surrounding message to suggest a name and matching phrases. Review the draft and choose **Save skill**.

You can also highlight part of a reply and choose **Create skill**. AIMAX uses the example and the preceding request to suggest a reusable style. For an unsent draft, open **AIMAX → Skills → Save prompt as skill**.

For example, a game coach might give a useful answer in the middle of a match. Capture the short passage, then edit it so it still works in a different game.

| Field            | Example                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill name       | Quick game coach                                                                                                                                          |
| Matching phrases | game strategy, game coaching, gameplay, strategy, match                                                                                                   |
| Instructions     | Start with the next move in eight words or less. Explain the most important on-screen cue in one sentence. If the cue is unclear, ask one short question. |

The first suggestion works offline. **Refine with Ollama** sends the proposed instructions and nearby request to your configured local model for a rewrite. Check that you have removed one-off facts, names, secrets and commands you would not want repeated. Save the skill.

Type “What game strategy should I use here?” Select the suggestion to see the matching words and the instructions. Choose **Use once** to attach it. A check mark means the skill is active. Use the × to exclude it from the current draft. You can also apply a skill manually from the library.

**Auto-boost** is off for each new skill. Enable it to attach that skill when at least two different trigger words match or a multiword trigger matches. Up to three skills can accompany a request. Slash commands skip them. The provider receives the actual instructions as part of your message. To change an automatic skill, edit it or turn off **Auto-boost** under **Skills**.

### Teach a skill from a correction

Local project skills start in **Static** mode. In a saved Codex chat, highlight the part of a prompt or reply to keep and choose **Learn from this**. Choose a local skill, or open **Skill Studio** for a project or personal skill file.

1. Turn on **Assisted learning** for one skill. Set the focus and protect any paragraphs that should stay as written. Choose **Save and preview**.
2. Review the selection, nearby messages and optional project notes. **Review suggestion** sends the previewed material and the current instructions to a separate read-only Codex session using your model allowance.
3. Review the evidence and changes. You can edit the proposal, save it, dismiss it or hide it. **Version history** lets you compare and restore the last 20 instruction versions. Unlock a protected paragraph and save that setting before changing its text.

Your local skill, settings and history stay in this client profile. Learning leaves the matching phrases and Auto-boost setting alone. **Copy to Skill Studio** opens an editable draft of a skill file. Saving the file creates a separate copy. The original stays local.

### Learn across chats

Open **AIMAX → Learning** in a project and turn on **Learn from feedback**. Learning starts off in every project. AIMAX looks for short corrections or specific praise you send after a reply in at least two different chats. It starts with new messages. Opening old conversations, giving no feedback or saying “Be brief today” won’t create a default.

**Invoked skills only** considers feedback after you explicitly use an Assisted skill. You can exclude a skill in its **Learning settings**. Choose **Relevant conversations** to include feedback in other chats in this project. Turn on **Discover skill matches** separately to suggest where a repeated step belongs. You choose the skill when the match is unclear.

For example, ask for shorter answers in two chats. Open **Learning** to inspect the evidence, edit the proposed wording and choose **Save preference**. Turn on **Use approved preferences** to include matching defaults in your messages. Limit a preference to keywords, keep it in this project or make it available to other personalized projects in the same environment. A project preference takes priority over a general one. You can edit or forget either one.

- Ask for a detailed answer to override a brevity preference. You can also remove a preference from one message. Your request, conversation instructions and selected skills take priority.
- Review a reusable step before adding it to a skill. For a project or personal file, check the draft and save separately in **Skill Studio**. Send a project decision to the **Second Brain** tray for review before saving a note.
- **Pause learning** clears this chat’s pending examples and keeps approved defaults. **Disable personalization** skips defaults and automatic skill boosts. **Temporary chat** also skips learning and discovery. You can still choose skills manually. Chat history and sync settings stay as configured.
- **Clear examples** removes the project’s pending feedback. Turning off project learning also clears pending examples. Dismissing a suggestion twice hides that pattern until you reset dismissed suggestions.

**Review limits** starts with free on-device matching. It recognizes a limited set of phrases, mostly in English. Choosing a Codex reviewer switches to manual review. Each review sends up to four feedback excerpts to that model and can use your provider allowance. Choose **After a reply** or **Once a day** to allow automatic reviews while the project is open. The daily cap counts attempts in this project on this client, including interrupted attempts. A zero cap stops reviews while keeping chat available.

Preferences and pending examples stay in this client profile. Approved context travels with your messages and may remain in chat history. Keep sensitive feedback out of learning by pausing first.

### Use a shorter prompt

Under **Settings → Chat**, enable **Passive assistance** to inspect active AIMAX skills, explicit skill mentions and pinned notes. Hints use local rules. You can remove a source from the draft or dismiss a question and keep typing. **Enhance prompt** works independently. Review the included excerpts, then generate or edit a revision. Removing a source from the prompt editor leaves the original chat context intact.

For example, select a classification skill and write “Run my usual analysis, accuracy only today.” The current request takes priority over a saved reporting preference. Review the wording, apply it or keep the original. Nothing is sent to chat until you choose Send. See [composer settings and skill files](./composer.md#teach-a-skill-from-a-message).

## Ask about a game while playing

1. Start in an ordinary chat with a model that accepts images. Choose **Watch → Choose a window** and select just the game if possible. Check the preview. If an exclusive full-screen game appears black, try a windowed mode.
2. Type a question or use the T3 microphone. For example, ask “What changed just before the last hit, and what should I try next?” On send, AIMAX combines up to four timestamped frames from the previous 30 seconds into one image. One attachment slot must be free. A stale image blocks sending until a fresh sample arrives or you pause.
3. For running observations, turn on **Analyze every 8s with Ollama**. The most recent observation appears under the preview. When inference runs slowly, AIMAX waits before starting another job. Up to twelve observations travel with a question. Captured text and inferred events can be wrong.
4. Choose **Notes only** for a text model after the first observation arrives. **Private** keeps screen data out of your messages. Local analysis can continue in Private mode until you stop Ollama or pause.
5. On desktop, set up dictation first. With an empty draft, select **Enable talk key**. Press **Ctrl+Shift+F9** to start dictation and again to submit the transcript. Enable Read Aloud in T3 settings and **Read replies** in Watch for spoken answers. If a key is occupied, use the in-app controls. On macOS use Command instead of Ctrl.
6. **Pause** clears buffered frames and observations. **Stop** or **Ctrl+Shift+F10** releases capture. Switching away from the active composer can stop the session. Verify the preview before relying on a new session.

Game audio is excluded. The microphone and reply audio use your T3 speech settings. The local rolling buffer is held in memory. The chosen AI receives sampled context with your messages. Sent images, notes and applied instructions can remain in chat history after sharing stops. Treat visible content like any other information you send to your provider.

## Bring up references while you type

Choose **References → Add files** or **Add folder**. Try a PDF with a distinctive figure and a Markdown file containing the word “Attribution”. Type “attribuiton”. Choose the spelling suggestion to replace just the last word, or open a source card to preview the matching passage. Select **Insert quote**, **Insert text** or **Attach image** as appropriate. Text quotes include the filename and page or starting line. Images are resized JPEGs.

Keyword search, prefixes and small spelling corrections work without a model. **Index with Ollama** adds semantic vectors and can caption images and scanned pages. While enabled, semantic search sends the end of your draft to the local endpoint as you type. Select **Use keywords only** to stop those requests. A failed embedding request leaves keyword results available.

The index holds a working set of documents. Import a focused folder. Text files over 1 MiB, unsupported files and some hidden or sensitive paths are skipped. A project can hold up to 2,048 passages and 120 page or image previews. Reimport a path to replace its indexed copy after an edit. **Clear index** removes local indexed copies for this project. It leaves originals and existing chats intact.

## Build a dashboard

In **AIMAX → Dashboard**, add and arrange widgets with the pencil menu. **Refresh** loads the board on request. Open a headline at its source or use the message icon to insert a dated reading into the draft. Review external content before sending it. Use **Connect AI** when your environment permits adding providers, or choose the current model to switch among configured T3 providers.

| Widget          | What to supply                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Hacker News     | A search topic such as “robotics”                                                                                                           |
| RSS or Atom     | A browser-readable public HTTPS feed                                                                                                        |
| Stocks and ETFs | Up to eight Alpha Vantage symbols and a key for the open dashboard. Each symbol costs one API request. Quotes can be delayed or end-of-day. |
| Crypto          | Up to eight Coinbase symbols for USD spot readings                                                                                          |
| Web statistic   | An authorized HTTPS page, CSS selector and calculation                                                                                      |

For a quick statistic, use `https://example.org/` as a demonstration source, `.score` as the selector and **Average** as the calculation. Save it. Open **Paste HTML** and enter this sample.

```html
<span class="score">12</span><span class="score">18</span>
```

**Calculate** should show **15**. Change 18 to 24 and calculate again. The new result is **18** with a change of **+3**. The chart tracks the latest 60 measurements in sample order. Changing the source, calculation or selector starts a new history.

Count uses the number of matching elements. The other calculations use the first number in each matched element, with decimal points and optional comma thousands separators. Inspect the selector for hidden or duplicated values. The reader does not run page scripts, pass login cookies or follow redirects. Use permitted saved HTML when a site blocks browser access. Do not put credentials in source URLs.

## What follows you between computers

The [two-computer setup](../operations/aimax.md) keeps the application code aligned through the fork. Skills, widgets, sample history and reference indexes stay in the current client profile and project. Choosing a remote T3 environment does not move them. Keep copies of the original documents. The stock API key is kept in memory while the dashboard is open and sent to the quote service when requested.
