# Second Brain and the context tray

Open **Brain** next to **Skills** in a project chat in T3 Code on desktop or web. Each project on each T3 server has its own notebook and context tray. Chats and worktrees in that project share them. Scratch chats do not have a project notebook.

Use the **tray** to choose what goes into a prompt. Use **notes** to keep information across chats. The **librarian** can turn selected material into proposed notes, and you decide which files to save.

## Try it with an existing project

1. Open a chat with useful project history. Select a decision in a prompt or reply and choose **Add to context**. Repeat in another chat in the same project. The number above the composer shows how many items are in the tray.
2. Open **Context tray**. Give each clip a useful name, switch off anything irrelevant, then choose **Save collection**. For a music project you might name it `Launch readiness`.
3. Open **Librarian** and turn on **Include enabled tray items**. Turn off **Include recent conversation** and **Include project notes** if the selected clips are all you want to share. Try this focus.

   > Summarize the confirmed playback and export decisions. Keep tentative ideas separate. Put release blockers and missing evidence in Tasks/Open questions.md.

4. Choose **Start review**. Open a suggestion, check the path and body, then **Approve and save** or **Skip**. For an update, use **Changes** to see the added and removed lines. You can edit the text before accepting it.
5. In a new chat in that project, open **Brain → Notes** and use **Add to context** on a note. Check the preview and choose **Insert into chat**. Add your question and send it when ready. The inserted text works with any chat provider.

You can also use **Save as note** on a clip or **New note** in the notebook. Neither action launches an AI review.

## What travels with a message

| Item             | Behavior                                                                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clip             | Keeps the captured text. **Source chat** returns to its conversation when available. Editing a clip leaves the original message alone.                                                 |
| Note in the tray | Refers to a Markdown path. It uses the latest loaded text. Use **Refresh from disk** to pick up external edits before inserting.                                                       |
| Collection       | Keeps an ordered set of clips and note references with their enabled states. Loading it replaces the current tray after confirmation. Clearing the tray keeps saved collections.       |
| Pin              | Adds the approved text to the first ordinary text message in a new project chat. Open the pin indicator to preview it or use **Skip pins for this chat**. Slash commands skip pins.    |
| Folder reference | Inserts a reading request and the folder path. The receiving agent needs permission to read that path on the host. Use the tray to send selected text to an agent without that access. |

Select text from a prompt, a reply or a supported code, Markdown or PDF preview. In T3’s built-in PDF reader, clips include the page number. If the browser opens its own PDF viewer, copy the passage into **New clip**. In the terminal, select text and open the context menu. You can also paste into **New clip** or import a UTF-8 text file. Disable or remove missing notes before inserting. The preview quotes source material and estimates tokens. **Insert into chat** appends editable text without sending it.

Only pin short, broadly useful notes. T3 compares the saved content fingerprint when it loads pins. Missing or externally edited pins are skipped. To approve new text, review the note, select **Pin for new chats** and save again.

## Notes and files

Use paths such as `Overview.md`, `Decisions/Architecture.md`, `Research/Methods.md` and `Tasks/Open questions.md`. Separate folders with `/`. T3 adds `.md` when omitted. Edit the path to move a note. Tray and collection links follow a move made in T3. **Archive** moves the file out of active notes. Select **Archive → Restore** to bring it back.

Open **Storage** for the exact folder path, **Copy path** and **Insert folder reference**. Saving the first note creates a notebook outside your Git checkout by default. The folder is plain UTF-8 Markdown. An agent or text editor with access can use it directly.

```text
README.md
Notes/
  Overview.md
  Decisions/
    Architecture.md
  Tasks/
    Open questions.md
Archive/
```

T3 creates folders as needed. It skips unsupported files and linked or oversized content. If an external edit conflicts with your save, copy your unsaved changes, refresh, and compare both versions.

## Storage and connections

- **This server** stores the notebook under the T3 server's state directory. On a remote connection this is the remote machine.
- **Local folder** accepts an existing folder on the host. Use **Browse** on a supported local desktop connection or paste an absolute host path.
- **Google Drive** and **OneDrive** use a folder already synced or mounted on the T3 host. Sign in and configure sync in the respective desktop application. Choose a folder available locally. T3 does not request cloud credentials or provide its own sync service.

For a new connection, T3 creates `T3 Brain/project-…` inside the folder you select. To use a notebook from another computer, wait for sync, select **Open an existing T3 notebook** and choose the folder containing its `README.md` and `Notes`. Different projects share the same notes only if you deliberately connect them to the same notebook.

**Copy active notes to this location** is optional. It preserves originals, excludes the archive and stops on conflicting content. A synced folder can upload files, including any source links in the Markdown. Switching without copying clears pins and pauses note links in the tray and saved collections. Clips, collections, recent folder paths and pin choices stay in the project settings on the T3 server. **Forget** removes a recent folder from the list and keeps the files.

## How the librarian works

The librarian runs a dedicated read-only Codex agent using the displayed model. A review uses your Codex allowance. T3 starts it in a temporary working folder to avoid loading repository instructions by default. Your configured Codex account and global instructions still apply. It can run from a chat with another provider when Codex is enabled for the project. Saving requires file write access and running the librarian also requires provider management permission.

- Choose the sources on each review. To provide only a subset of notes, disable **Include project notes**, add the desired notes to the tray and enable **Include enabled tray items**. Review the text for sensitive information before including it.
- **Start review** runs now. **After next reply** schedules one review within the open chat. Keep the chat open. Changing chats or cancelling stops the pending request. Open **Review ready** to see the result.
- The agent can propose up to five additions or updates, including moves when requested. It can also recommend no changes. It cannot approve a save. T3 checks the original revision before applying an update.
- The review includes up to 64,000 characters of complete selected project notes, prioritizing tray notes and pins. Other included files can be listed by path only. Conversation input is limited to 24 recent finished messages, up to 2,400 characters each. Use clips for older passages.

## Limits

A notebook displays up to 256 active notes and 1,000,000 characters. Each note can contain up to 48,000 characters with a path up to five folders deep. Pin up to eight notes totaling 16,000 characters. The tray supports 32 items, a 48,000-character formatted preview, and 24 named collections. The model's own context limit still applies.
