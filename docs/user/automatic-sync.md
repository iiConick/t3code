# Automatic sync between two computers

Install iiConick Code 2.1.1 or newer on both computers for Google Drive streaming on Windows. In a Windows or AppImage installation of 2.0.0 or 2.1.0, choose **Help → Check for Updates**. Download the update if prompted, then confirm installation. For 1.0.0 and Debian packages, use the [latest release](https://github.com/iiConick/t3code/releases/latest).

Open **Settings → Sharing & access → Automatic sync** on each computer. Updating leaves sync off until you pair. On an empty profile you can choose **Start without an agent** and set up a provider later.

If you use a development checkout, update and restart your development shortcut. Pair from the profile that already shows your projects and dashboards. The packaged app and development build use separate profiles.

## Pair once

1. Use a private folder in Google Drive for desktop, OneDrive or another desktop sync app. For Google Drive, sign in to the same account on both computers and select a folder under **My Drive**. Drive letters can differ. Make the folder available offline on both computers. Keep the folder outside your Git repositories, shared team drives and app profile. The cloud app needs to run on each computer.
2. On the first computer choose **Set up this computer**. Select the folder. Projects and chat history are included. Leave **Personal and project skills** and **Dashboards and add-ons** checked to include them. Review the trust confirmation, then choose **Enable automatic sync**.
3. Save the **sync key** in a password manager outside the shared folder. You can reveal it again with **Show sync key**. Let the cloud app finish copying the new `iiConick Sync` subfolder. A successful local check alone does not confirm delivery.
4. On the second computer choose **Join with a sync key**. Select the same folder or its `iiConick Sync` subfolder. Paste your key, choose the same categories, confirm trust and select **Join workspace**. Both computers contribute their existing items.
5. Wait for **Devices seen · 2** on each computer, then check a familiar chat on the other computer. As a two-way check, rename a test dashboard there and wait for the new name to appear on the first computer.

The desktop checks automatically at startup and about every 20 seconds while open. Dashboard edits, focus and reconnecting also trigger checks. Timers can slow down in the background. Offline work is picked up on later checks. You can close one computer after its cloud app finishes transferring. **Sync now** is optional.

## What travels

| Item       | Behavior                                                                                                                                                                                                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projects   | Names, pin and archive state. Existing projects can match by the same location relative to the home directory. Different locations can produce separate entries. A new entry gets a fresh local folder. Use Git or a separate private file sync for the working files.                                |
| Chats      | Saved, top-level project conversations, including archived ones. User and assistant text travels. Active runs wait until idle. A remote reply can appear as a separate continuation to preserve an existing native agent session. Divergent histories can appear as separate chats.                   |
| Skills     | Simple personal and project `SKILL.md` files. Trusted devices can install or update these instructions automatically. A conflict keeps the current skill and saves both versions as text under `skill-conflicts` in local app data. Review them before editing and saving the skill you want to keep. |
| Dashboards | Board names, themes, card layout and compatible add-ons. Concurrent edits can produce a labeled conflict copy. Scratch notes, checklist progress, pinned project references and the selected board stay on each device.                                                                               |

Provider logins and sessions, approvals, background agents, subagent threads, attachments, tool output, bundled skill scripts and custom skill packages stay local. Large or unsupported items can be skipped. Review warnings in **Automatic sync**. For notebooks and saved workflow templates, see [Second Brain storage and manual snapshots](./project-brain.md#manual-snapshots).

## Privacy and recovery

- The app encrypts records before writing them to the folder. Each paired device keeps the key in its local profile. Protect that profile and your cloud account. Anyone with the key and folder access can read the data and supply changes, including skill instructions. Do not use a shared folder or paste your key in chat.
- Messages can contain private material. Some common credential patterns are filtered. Treat every included conversation as potentially sensitive. The sync folder is separate from the public Community gallery.
- **Pause** stops automatic checks on this device. **Disconnect** removes its local connection. Neither operation erases imported items, old encrypted versions or another device’s key. A deleted local chat, project or skill may remain on a paired computer. For a lost key or device, remove its cloud access and pair the trusted devices in a new private folder.
- Older encrypted revisions can consume storage as chats grow. Keep independent backups. Avoid deleting individual files inside `iiConick Sync` or pointing a sync app at the live app database. If delivery is interrupted, check that the folder is available locally on both computers and allow the next automatic retry.
