# Agent Studio

Open **Dashboard → Studio** or search for **Open Agent Studio** in the command palette. Check the selected project at the top. A chat, its files and any agent permissions belong to that project’s host. A plan and its reviewed handoffs stay in this browser or desktop profile. Switching hosts, projects, profiles or devices can change what you see.

## Plan a launch review

1. In **Missions**, describe the result and what counts as finished. Try “Check playback, export and keyboard controls before release. Report the three highest-impact issues with reproduction steps.”
2. Expand each assignment to change its instructions, prerequisites and checkout. Start with independent roles and make the final review wait for their results. Alternatively choose **Review planner request**. Launching the planner uses a model and creates one chat. Read the reply and choose **Replace draft with plan** to import the proposed roles. Studio rejects circular or forward references.
3. Choose **Create plan**. You can do this without connecting a provider. No model runs at this point.
4. Select an available model for a ready role. **Review launch** shows the project, checkout, model and prompt. **Append tray** adds the enabled [Context Tray](./project-brain.md) items. Check the final prompt, especially when it contains third-party material. Keep it within 64,000 characters.
5. **Launch agent** starts one new chat using your provider allowance. T3 requests approval-required mode. Actual tool permissions depend on the provider. Independent roles may run concurrently. Use different worktrees for competing edits. A shared-folder assignment can see the same files as another assignment.
6. Open a chat to follow progress, steer the agent or answer permission requests. **Stop run** requests interruption and keeps the chat. If a launch is unconfirmed, check existing chats before trying again. **Link an existing project chat** can associate the correct chat without a second launch.
7. When a task finishes, choose **Load answer** or write a shorter handoff. Review it, then choose **Approve handoff**. A dependent assignment receives only the reviewed text from its selected prerequisites. Its launch remains a separate decision. Save a useful handoff with **Add to tray**.

Use the dependency diagram to jump between roles. **Reuse** makes a new draft with the same assignments. **Export plan** includes reviewed text, thread references and possibly local paths. Check it before sharing. Deleting a saved plan leaves its chats and files intact. Withdraw any private host brief separately.

## Compare alternatives

**Parallel** prepares two to four independent approaches. Each new run requires its own Git worktree. Choose a committed base branch on the host. Uncommitted files in the original checkout are excluded, and a branch can move between runs. Check its revision before comparing results. T3 leaves setup scripts off for Studio launches.

Review each chat and its working changes. If the agent includes before and after HTML illustrations, Studio renders restricted, script-free previews. These illustrate the design. Test the actual changes in the worktree before integrating. Review a summary and select **Choose this version**. **Prepare integration** creates an editable assignment for the original project folder. Inspect its prompt before launching. An integration agent may edit that folder. No button merges a branch, deploys a build or deletes a checkout automatically. Cancel a pending integration to choose again.

## Record repeatable work

Open **Workflows** and select a project chat. **Use existing prompts** lets you select earlier text. To capture only future prompts, choose **Start recording**, open the chat, send the prompts and return to **Review recording**. This records a position and fingerprint until you review. It excludes replies, attachments and tool calls. It requires a secure browser context such as localhost or HTTPS.

Select up to twelve prompts, each up to 16,000 characters. Replace private details with input names such as `{{paper}}`. **Save workflow** keeps the template for later. Enter the values and **Create plan** to run this instance with a review between steps. **Cancel recording** clears the position without affecting the chat.

## Check a mission with Pup

**Pup** shows active chats and requests waiting for your input. **Copy status request** copies text to the clipboard. **Open Dot** opens ChatGPT. Neither sends a message.

To let a local companion check a plan, choose **Review private brief**. Review the objective, role names, thread IDs, status and optional task. **Save on host** writes a private snapshot on the selected T3 server, separate from synced notes. It is visible to people with the corresponding host permissions. Save again when assignments or links change. **Check briefs → Withdraw** removes the snapshot.

Pup needs a separately configured helper on that computer, the matching desktop profile and an exact project registration. Ask Pup for the project’s mission status. The helper can refresh linked chat states when the desktop server is running. To prepare an assignment, explicitly include one ready shared-folder task up to 8,000 characters. A pending task is never an approval. Review the full assignment and project permission settings. Reply to Pup with the exact one-time phrase in the same chat for that one launch. Link the resulting chat to the assignment in Studio. Cancel any pending ticket separately before replacing it. The helper does not send background notifications.

## Change the fork itself

In a desktop or web session, use **Alt + right-click** on a feature or open **Improve T3**. Select the project containing the fork’s source checkout, verify the suggested source area and confirm the folder. Describe your change and how to test it. The first task works in a separate Git checkout. Inspect its actual diff and test results. Continue in the agent chat for revisions, or choose the version and prepare integration. Rebuild the development client to use integrated changes.

## Other tools

- [Playground and Research](./labs.md) support blind comparisons, experiment records, metrics and LaTeX tables.
- [Apps](./interactive-apps.md) turns chat selections into editable tables, trackers and charts.
- [Brain and History](./project-brain.md) recover earlier Codex messages and turn selected material into notes.

Studio runs in the desktop and web dashboard. The native mobile clients can follow ordinary agent chats. Clearing site or profile data removes local plans, workflows, trials and apps. It leaves host chats and saved briefs in place.
