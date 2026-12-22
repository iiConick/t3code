# Dashboards and add-ons

Desktop and web open the dashboard on Home by default. To return to it, select **New chat** in the sidebar, press **Ctrl+Alt+D** on Windows or Linux or **⌘+Option+D** on macOS, or search for **New chat** in the command palette.

## See what people are struggling with

Home and New Thread show a web briefing above the message box. The first visit starts with dated public findings. Subsequent visits use the most recent saved results. The briefing updates as you read. If a check fails, the card keeps the last findings and shows when they were checked.

Select a problem to see an example and a small change to test. **View reports** shows the original links for that group. **All reports** shows the full seven-day sample. Counts describe those reports, and each group counts an author once. When a check finds reports published since the previous successful check, choose **Posted since** to read those reports first. An open list stays in place through the next refresh.

If the usual sources have no reports, AIMAX looks for bugs that name the topic in their title across public GitHub repositories. You can read individual reports even when there is too little evidence to identify a recurring problem.

**Ask about this** prepares a question you can edit before sending. On a fix with a related report, **Ask** includes both sources so you can check whether the change addresses the problem.

Open the topic menu above the cards and search for a subject like Blender or React Native. Select a match to switch the briefing, or choose **Automatic** to follow your interests again. AIMAX recognizes broad topics from the project name, recent chat titles and dashboard layout on your device. Automatic web requests use predefined public search terms. Filter text, chat text, project names and local paths stay on your device.

The briefing uses GitHub, Hacker News, Stack Overflow and specialist Stack Exchange sites. Research comes from Crossref and OpenAlex. When the index provides an abstract, choose **Details** to read selected excerpts, the publication date and the full title without leaving the dashboard. If a service limits requests, AIMAX remembers when it can check again, even after you restart. An **Accepted answer** is a response the person who asked the question selected. Follow its link to check which conditions apply. A **Merged fix** can still be waiting for a release.

## Make a widget

Choose **Add widget** and try “Every morning, show me where people get stuck using coding agents.” You can also select a suggestion, then edit the request. Review the source and check time before saving.

- **Add free widget** follows a supported topic using public sources without a model. The pin marks a saved watch. Saving the same watch again updates it. Checks run on this device while AIMAX is open. You can specify a local time, such as “Every Friday at 4 p.m., show me where people get stuck using Blender.” The card menu lets you change the interval, pause, resume, refresh or hide a watch. Choose **Restore widgets** to bring hidden cards back.
- **Use my agent** lets you specify other sources or ask for a custom analysis. Choose a provider with web access. **Create and run** starts the first check and uses your provider allowance. **Manual only** checks once. Other schedules keep running on the host while it’s online, even after you close AIMAX. **Open thread** shows the full answer or any request for permission. Deleting an agent widget stops the schedule and keeps its thread.

People with access to scheduled tasks on the host can see agent prompts and results. Dashboard exports leave those tasks on the host and free watches on your device.

For a working example, save the [AI engineering dashboard](./examples/ai-engineering.t3dashboard.json) or the [Workflow review skill](./examples/workflow-review.t3addon.json) and choose **Add-ons → Import**. The dashboard includes the skill, a retrieval diagnosis prompt and a model release checklist. Try describing a task you already do every week and ask which parts would benefit from a second agent.

## Set up a workspace

1. Select the project you want to work on. The project controls which chats, tools and server gallery you see. Each dashboard can use a different project.
2. Choose **Dashboard options → Manage dashboards**, then **New dashboard**. Name it and choose a starting layout. For a thesis project, try **Research** for a paper digest, experiment audit and reproducibility checklist. **Blank** starts with no cards.
3. Choose **Add-ons**. Search the gallery, open an item to see what it does and choose **Add to dashboard**. Use the **Dashboard** tab to return.
4. Choose **Dashboard options → Customize** to drag cards, move them with arrows, switch between compact and wide cards, or remove one. On narrow screens the cards stack. Changes save as you go.
5. Use the arrow next to the dashboard name to switch layouts. **Copy layout** starts another board with a fresh note and unchecked steps. To start in a new chat, turn off **Open the dashboard on the home page** in **Manage dashboards** and save.

Dashboards, library copies, scratchpad notes and checklist progress are local to the browser or desktop profile and T3 host. Signed-in accounts have separate layouts. Clearing the app's local storage can remove them. People using the same local profile and account share that storage.

## Use a skill

**Use in chat** opens a draft containing the instructions. Add the inputs for this task, review the whole prompt and send it when ready. Adding a card or opening a draft never runs an agent.

For an existing project or personal skill, open **Skill Manager**, open the saved skill and choose **Add to dashboard**. To go the other way, open a skill card and choose **Save to Skills**. Review its name, text and destination in Skill Manager before saving. Project tools use an accessible chat in the project's main checkout for skill files. If you have only worktree chats, start a regular project chat first.

Use **New add-on** to write a skill or a checklist. Put one step on each line. **Customize a copy** keeps the original available. **Edit add-on** changes your library copy on every board that uses it. Editing the step list resets its progress. Skill files and gallery listings are separate snapshots.

## Share something useful

Open a skill or checklist and choose **Share**. Check the full text for private details, credentials and paths before sharing.

- **Share with the community** lets anyone on the [public gallery](./community-gallery.md) review and install the add-on across servers. Check the text and confirm before publishing. You can withdraw a listing from **Community → Mine** in the publishing profile.
- **Publish to this server** makes a snapshot available under **Add-ons → Shared** to people with access to that host's gallery. The publishing session or a server administrator with write access can unlist it. Anyone who saved it keeps their copy. To share a revision, give it a new name or unlist the old snapshot first.
- **Download file** creates a `.t3addon.json` file for another installation with this feature. Send the file through a channel you trust. The recipient chooses **Add-ons → Import**, reviews the text and adds it locally.
- **Manage dashboards → Export layout** creates a `.t3dashboard.json` file. Expand a card to inspect its text and deselect anything you want to leave out. The file carries the name, icon, card order, widths and selected add-on definitions. Project links, chat history, scratchpad notes and checkmarks stay on your device. The recipient opens **Add-ons → Import** and chooses **New dashboard** or **Current dashboard**. To pick just one skill, choose **Select none**, tick that skill and choose **Add cards**. On the current dashboard, T3 skips matching cards and appends the new ones. Existing widths, order, project, notes and progress stay in place.

The gallery is free. Skills and checklists contain text. Widgets come with the app. Files cannot install executable extensions. Always check instructions from other people before sending them to an agent or saving them as a skill.

**Remove from dashboard** hides a card on one layout and keeps its progress. **Remove from library** deletes a personal copy and its progress on all your dashboards. **Reset layout** restores the starter cards and keeps your note, progress and library.

For project notes and reusable context, see [Second Brain and the context tray](./project-brain.md).
