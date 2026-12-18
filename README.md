<p align="center">
  <img src="./assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="" />
</p>

<h1 align="center">iiConick Code</h1>

<p align="center">A desktop workspace for coding agents, reusable skills and project knowledge.</p>

<p align="center">
  <a href="https://github.com/iiConick/t3code/releases/latest"><strong>Download the desktop app</strong></a> ·
  <a href="https://t3-community-gallery.vercel.app">Browse the community gallery</a> ·
  <a href="./docs/user/community-gallery.md">Share an add-on</a>
</p>

**Independent, unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code).** This project is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

## Download iiConick Code 2.0.0

| Computer                     | Download                                                                                                                                                                                                                                               | How to open                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Windows · Intel or AMD (x64) | [Windows installer](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/iiConick-Code-2.0.0-windows-x64.exe)                                                                                                                          | Run the installer.                                       |
| Linux · Intel or AMD (x64)   | [AppImage](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/iiConick-Code-2.0.0-linux-x64.AppImage) · [Debian package](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/iiConick-Code-2.0.0-linux-x64.deb)     | Mark the AppImage executable or install the `.deb` file. |
| Linux · ARM64                | [AppImage](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/iiConick-Code-2.0.0-linux-arm64.AppImage) · [Debian package](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/iiConick-Code-2.0.0-linux-arm64.deb) | Choose the ARM64 package that fits your distribution.    |

These builds are unsigned. Windows may warn or block installation. To verify a download, compare its SHA-256 hash with [SHA256SUMS.txt](https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.0/SHA256SUMS.txt) using `Get-FileHash` on Windows or `sha256sum` on Linux.

There is no macOS installer for this version. The [release page](https://github.com/iiConick/t3code/releases/tag/iiconick-v2.0.0) includes source archives for developers.

## Try the community gallery

1. Open the app. Choose **Start without an agent** to explore, or connect an [agent you already use](./docs/user/install.md#providers). You supply your own accounts and usage allowances.
2. Open **Dashboard → Community**. Try **Evidence map** or **Prompt tune-up**. Review the full text and choose **Add to dashboard**.
3. Edit your copy or select **Use in chat**. The app prepares a draft for you to review and send.

## Agent Studio in the development build

Open **Dashboard → Studio** to [plan agent teams and compare worktrees](./docs/user/agent-studio.md), [run model trials and record experiments](./docs/user/labs.md) or [turn chat selections into interactive apps](./docs/user/interactive-apps.md). To recover older messages from imported Codex chats, open [Brain → History](./docs/user/project-brain.md). These features were added after the 2.0.0 release.

## What you can customize

- **[Dashboards](./docs/user/dashboard.md)** · Build separate layouts for research, engineering and other projects. Move, resize, import and export cards.
- **[Skill Studio](./docs/user/composer.md)** · Turn a highlighted prompt or response into a reusable skill. Review and edit the result before saving.
- **[Second Brain and Context Tray](./docs/user/project-brain.md)** · Keep notes in ordinary files. Choose a local or synced folder and preview which context to include in a request.
- **[Community gallery](./docs/user/community-gallery.md)** · Share skills and checklists across installations. Anyone can preview a listing on the web. Saving an add-on copies text and does not start an agent.
- **[Project and thread organization](./docs/user/thread-sidebar.md)** · Group projects, bring in [existing agent sessions](./docs/user/welcome-page.md) and use the optional ChatGPT Dot shortcut with your own account.

Try the [starter dashboard](https://t3-community-gallery.vercel.app/api/gallery?starter=1). Choose **Dashboard → Add-ons → Import** and keep the cards you want.

## Set up a second computer

Install the desktop app on each device. Connect the same private OneDrive or Google Drive notebook through **Dashboard → Studio → Brain → Storage**. Notes travel with the folder. Use **Brain → Sync** to send selected layouts, add-ons, skills and workflow templates between profiles. [Follow the setup walkthrough](./docs/user/project-brain.md#sync-a-private-setup-between-desktops).

## Your data and updates

The packaged desktop app starts with a separate `~/.iiconick-code` data folder. Set `IICONICK_HOME` before opening it to use another dedicated folder. The app leaves existing terminal commands alone and turns off upstream usage analytics. Install 2.0.0 manually if you are on 1.0.0. Windows and AppImage builds then check this fork for stable releases, download new packages and wait for your confirmation to install. For Debian packages and manual updates, use [this fork's releases](https://github.com/iiConick/t3code/releases).

Opening Community contacts the public gallery. Publishing makes the fields you approve visible to everyone. Remove private details before publishing. Review instructions from other people before giving an agent access to a project or tools. [Learn about reporting, withdrawal and ownership](./docs/user/community-gallery.md).

## For developers

- [Development setup](./docs/operations/00_development.md#first-checkout) and [architecture](./docs/internals/01_architecture.md)
- [Packaging this fork](./docs/operations/community-release.md) and [gallery service](./services/community-gallery/README.md)
- [Permissions](./docs/user/permission-modes.md) and [project documentation](./docs/README.md)

Some inherited documentation describes upstream hosted services, mobile clients and the official npm installer. Those are separate distributions. Use the desktop downloads above for this fork.

The source is available under the [MIT License](./LICENSE). Upstream names and brand assets are governed by the [trademark policy](./TRADEMARK.md).
