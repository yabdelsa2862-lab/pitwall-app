# Pitwall

Scouting for FIRST Tech Challenge teams, set up for BIOBUZZ (2026-27). It works without Wi-Fi, syncs when it can, and checks what your scouts wrote down against the official scores.

**Use it at [pitwall-olive.vercel.app](https://pitwall-olive.vercel.app).** Press **Try the demo** to look around without an account.

This repository is the website. The server that syncs teams is not in it, so a copy you build yourself opens the demo in full, but cannot sign in or sync without a server of its own.

## What it does

- **Match scouting** with big buttons, saved on the phone at every tap.
- **Pit scouting** with a form your leads can edit, robot photos and a drawing of the auto path.
- **A live 3D field** that can read the official scoreboard from the event's stream.
- **Team rankings and match predictions** from your own scouting and the official results.
- **A shared pick list, a scouting plan and a data check** that finds entries the referees disagree with.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev     # http://localhost:5173/#/demo
npm run check   # types and build
```

| Folder | |
|---|---|
| `web/` | The React app and its offline store |
| `shared/` | Season rules, record types and statistics. The website cannot be built without it |

For a new season, copy `shared/seasons/2026-biobuzz.ts`, change the fields, points and checks, and add it to `shared/seasons/index.ts`.

## Credits

Based on ideas from [Scoutmaster](https://github.com/16423-Storm/Scoutmaster-React) (GPL-3.0) by FTC team 16423 Storm, which was studied before Pitwall was built. Pitwall's code was written separately.

Written with Claude. Event data comes from [FTCScout](https://ftcscout.org). The typefaces are Barlow and Roboto, under the SIL Open Font License. Not affiliated with FIRST.

## License

[GNU General Public License v3.0](LICENSE). You can use, change and share Pitwall. If you share a changed version, share its source under the same license.
