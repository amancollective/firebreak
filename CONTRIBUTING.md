# Contributing to Firebreak

Thanks for helping. Firebreak is for fire protection contractors who still fill in paper forms and retype them in the office. Its records are what a contractor shows a client or a fire inspector, so changes that keep them accurate and hard to lose are the easiest to accept.

## Before you start

- **Bugs:** open an issue with the "Something's broken" form. Say what you did, what you expected and what you saw.
- **Ideas:** open an issue with the "Idea" form before writing code, so we can agree on the shape first.
- **Small fixes** (typos, docs, a clear bug) can go straight to a pull request.

## Working on the code

You need [Node.js](https://nodejs.org) 22 or newer. There's nothing to install from npm: Firebreak uses only what comes with Node.

```bash
npm run dev     # the dashboard at http://localhost:8080
npm test        # inspections, deficiencies, what's due and the reports
npm run build   # after changing src/, copy it into the demo
```

How it fits together:

| Path | What it does |
| --- | --- |
| `server.mjs` | The HTTP routes: the dashboard, the report links and the client records pages. |
| `src/standards.js` | The kinds of equipment, the inspections and their checklists, and how often each comes round. |
| `src/core.js` | Clients, buildings, equipment, inspections, deficiencies, what's due and the dashboard's routes. |
| `src/report.js` | The inspection report and the client records page. Plain HTML that prints well. |
| `src/sim.js` | A made-up contractor and buildings, for the demo and the tests. |
| `site/app/` | The dashboard, which works on a phone. Also the demo. |
| `test/` | Tests using Node's built-in test runner. |

## Guidelines

- **Records are records.** A finished inspection can't be changed, only added to.
- **Built for the site.** Every step works on a phone, with big buttons and nothing to retype.
- **Honest about the standards.** The checklists are a starting point, and say which standard they come from.
- **No dependencies.** Firebreak uses only Node.
- **Plain language.** Messages and docs are read by people who aren't developers. Say what to do, not what went wrong inside.
- Add or update tests with your change, and run `npm test` before opening a pull request.

## Pull requests

Keep each one to a single change, describe what someone would see before and after, and add a screenshot for anything visual.

By contributing, you agree that your contribution is licensed under the [GNU Affero General Public Licence, version 3](LICENSE).

## Be kind

Assume good intent, keep feedback about the work, and help newcomers. Harassment of any kind isn't welcome here.
