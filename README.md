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

## First five minutes

1. Open the [latest release](https://github.com/iiConick/t3code/releases/latest) and download the file for your computer from **Assets**. GitHub's source archives are for developers.
2. Open the app. Choose **Start without an agent** to explore, or connect an [agent you already use](./docs/user/install.md#providers). You supply your own accounts and usage allowances.
3. Open **Dashboard → Community**. Try **Evidence map** or **Prompt tune-up**. Review the full text and choose **Add to dashboard**.
4. Edit your copy or select **Use in chat**. The app prepares a draft for you to review and send.

| Computer              | Download                                    | Open                                                               |
| --------------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| Windows, Intel or AMD | `windows-x64.exe`                           | Run the installer.                                                 |
| Mac, Apple silicon    | `macos-arm64.dmg`                           | Open the disk image and drag the app into Applications.            |
| Mac, Intel            | `macos-x64.dmg`                             | Open the disk image and drag the app into Applications.            |
| Linux, Intel or AMD   | `linux-x64.AppImage` or `linux-x64.deb`     | Mark the AppImage executable, or use the Debian package installer. |
| Linux, ARM64          | `linux-arm64.AppImage` or `linux-arm64.deb` | Use the matching ARM64 package.                                    |

These are community builds without publisher certificates or Apple notarization. Your operating system may warn or block them. Compare your file with `SHA256SUMS.txt` from the same release using `Get-FileHash` on Windows, `shasum -a 256` on macOS or `sha256sum` on Linux. The checksum verifies the download against the release. It does not establish publisher identity.

## What you can customize

- **[Dashboards](./docs/user/dashboard.md)** · Build separate layouts for research, engineering and other projects. Move, resize, import and export cards.
- **[Skill Studio](./docs/user/composer.md)** · Turn a highlighted prompt or response into a reusable skill. Review and edit the result before saving.
- **[Project Brain and Context Tray](./docs/user/project-brain.md)** · Keep notes in ordinary files. Choose a local or synced folder and preview which context to include in a request.
- **[Community gallery](./docs/user/community-gallery.md)** · Share skills and checklists across installations. Anyone can preview a listing on the web. Saving an add-on copies text and does not start an agent.
- **[Project and thread organization](./docs/user/thread-sidebar.md)** · Group projects, bring in [existing agent sessions](./docs/user/welcome-page.md) and use the optional ChatGPT Dot shortcut with your own account.

Try the [starter dashboard](https://t3-community-gallery.vercel.app/api/gallery?starter=1). Choose **Dashboard → Add-ons → Import** and keep the cards you want.

## Your data and updates

The packaged desktop app starts with a separate `~/.iiconick-code` data folder. Set `IICONICK_HOME` before opening it to use another dedicated folder. The app leaves existing terminal commands alone and turns off upstream usage analytics. Get future versions from [this fork's releases](https://github.com/iiConick/t3code/releases).

Opening Community contacts the public gallery. Publishing makes the fields you approve visible to everyone. Remove private details before publishing. Review instructions from other people before giving an agent access to a project or tools. [Learn about reporting, withdrawal and ownership](./docs/user/community-gallery.md).

## For developers

- [Development setup](./docs/operations/00_development.md#first-checkout) and [architecture](./docs/internals/01_architecture.md)
- [Packaging this fork](./docs/operations/community-release.md) and [gallery service](./services/community-gallery/README.md)
- [Permissions](./docs/user/permission-modes.md) and [project documentation](./docs/README.md)

Some inherited documentation describes upstream hosted services, mobile clients and the official npm installer. Those are separate distributions. Use the desktop downloads above for this fork.

The source is available under the [MIT License](./LICENSE). Upstream names and brand assets are governed by the [trademark policy](./TRADEMARK.md).
