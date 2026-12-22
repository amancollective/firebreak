<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/firebreak-logo-on-light.svg">
    <img src="assets/brand/firebreak-logo.svg" alt="Firebreak" width="300">
  </picture>
</p>

<p align="center"><b>Fire safety records for Canadian fire protection contractors.</b><br>Firebreak keeps every building's extinguishers, alarms, emergency lights and sprinkler parts on file, runs inspections on a phone, tracks deficiencies and what's due, and makes the client's report the moment an inspection is finished. You host it.</p>

<p align="center">
  <a href="https://amancollective.github.io/firebreak/app/"><b>Try the demo</b></a> ·
  <a href="#install-it">Install it</a> ·
  <a href="#inspections-and-checklists">Inspections and checklists</a> ·
  <a href="#reports">Reports</a>
</p>

![Firebreak on a phone and in the office: an annual extinguisher inspection at Harbourview Towers with a checklist of pass, fail and not applicable buttons, and the What's due page listing an overdue hydrostatic test, an overdue fire alarm inspection at 220 King St W and an extinguisher inspection due soon.](docs/example.png)

## What it does

Technicians fill in paper forms on site, the office retypes them, and when a client or a fire inspector asks for last year's record, someone digs through a binder. Firebreak puts it all in one place:

1. **Clients and buildings**, with the inspections you do at each one.
2. **Equipment**: extinguishers, alarm devices, alarm panels, emergency lights, sprinkler and standpipe parts, and kitchen suppression systems. Each has a tag (such as `EX-0012`), its location, make, model and year made, and its whole history. Add it by hand or import a CSV.
3. **Inspections on a phone.** Start one for a building, and each piece of equipment gets its checklist with **Pass**, **Fail** and **N/A** buttons, or **All pass** in one tap. A failed item needs a note, and you can mark it an impairment. The office sees each result as it's saved.
4. **Deficiencies.** Everything that failed is listed until someone marks it fixed and says what was done, which goes into the equipment's history.
5. **What's due.** Each building's annual (or monthly, quarterly or six-monthly) inspections, and each extinguisher's six-year maintenance and hydrostatic test, worked out from the last time they were done or the year it was made. Overdue work comes first.
6. **Reports.** Finishing an inspection makes a report with your company's details, the technician and their certification number, every result, the deficiencies and what was checked. Send the client its link, or print it to PDF. Turn on a records page for a building to give its owner one link to every report.

**Records stay records.** A finished inspection can't be changed. Fixes, services and new inspections are added to the history; nothing is overwritten. A building with finished inspections can't be deleted.

**What it doesn't do.** Firebreak doesn't fill in your province's or your authority's own forms, send emails, or book visits. It has no French reports yet. Equipment that isn't on file can't be inspected, so the first visit to a building takes a little longer while you add it.

**Tested how.** Inspections, deficiencies, what's due, imports and the reports are tested in [test/](test/). **It hasn't been used on a real job yet.** Try it on one building alongside your paper forms first, and please [open an issue](https://github.com/amancollective/firebreak/issues) with what you find.

[Try the demo](https://amancollective.github.io/firebreak/app/). It runs the real code in your browser, with a made-up Toronto contractor and two buildings. Carry on the extinguisher inspection that's under way, fail an item, finish it and read the report, then mark the deficiency fixed.

## Inspections and checklists

| Inspection | Equipment | Every | Checklist based on |
| --- | --- | --- | --- |
| Annual extinguisher inspection | Extinguishers | 12 months | NFPA 10, as the National Fire Code of Canada calls for |
| Annual fire alarm inspection and test | Alarm devices and panels | 12 months | CAN/ULC-S536 |
| Monthly emergency lighting test | Emergency lights and exit signs | 1 month | National Fire Code of Canada |
| Annual emergency lighting test | Emergency lights and exit signs | 12 months | National Fire Code of Canada |
| Quarterly sprinkler and standpipe inspection | Valves, risers, connections, hose cabinets | 3 months | NFPA 25 |
| Annual sprinkler and standpipe inspection and test | The same | 12 months | NFPA 25 |
| Kitchen suppression service | Wet chemical systems | 6 months | NFPA 17A and NFPA 96 |

Extinguishers also have **six-year maintenance** (dry chemical and clean agent units) and a **hydrostatic test** (every 12 years for dry chemical and clean agent, every 5 for CO2, water and wet chemical), counted from the year made or the last time it was done.

**These are a starting point, not the standards.** The checklists hold the items that are common to the standards named, in plain words, to save typing. They aren't a copy of the standards, and your firm's own forms may check more. The edition of the code in force differs by province (Ontario, Quebec, BC and Alberta have their own), and the authority having jurisdiction can ask for more. Change each interval under **Settings**, and choose per building which inspections you do there.

## Reports

A report shows your company name, address, phone and licence number, the building and client, the date, the technician and their certification, which standard the checklist is based on, how many passed and failed, each deficiency and whether it's fixed, every piece of equipment with its result, and what was checked. Equipment you didn't get to is listed as not inspected.

Each report has a long random link. Anyone with the link can open it, so send it only to the client. The same goes for a building's records page, which you can turn off at any time (its old link then stops working). The pages ask search engines not to list them.

## Install it

You need [Node.js](https://nodejs.org) 22 or newer. Firebreak has no other dependencies.

**To try it on your own computer:**

```bash
git clone https://github.com/amancollective/firebreak.git
cd firebreak
npm start
```

Open [http://localhost:8080](http://localhost:8080). Without a password, the dashboard only answers on that computer. Add your company under **Settings**, then your technicians, then a client and a building.

**On Render:** fork this repository, then in [Render](https://render.com) choose **New**, then **Blueprint**, and pick your fork. Set `FIREBREAK_PUBLIC_URL` to the address Render gives you (or your own domain). Your records are kept on a disk, which needs one of Render's paid plans. Sign in with the `FIREBREAK_PASSWORD` that Render made for you, under **Environment**.

**With Docker:**

```bash
docker build -t firebreak .
docker run -d -p 8080:8080 -v firebreak-data:/data \
  -e FIREBREAK_PASSWORD='choose-a-long-password' \
  -e FIREBREAK_PUBLIC_URL='https://records.yourcompany.ca' \
  firebreak
```

Put it on `https` behind your usual proxy (set `FIREBREAK_TRUST_PROXY=1` if the proxy is on another machine). Technicians sign in on their phones with the same password; each picks their name when they start an inspection.

## Settings

| Setting | What it does |
| --- | --- |
| `FIREBREAK_PASSWORD` | The dashboard password. Needed on any server. Without it, the dashboard only answers on the computer Firebreak runs on. |
| `FIREBREAK_PUBLIC_URL` | The `https` address of Firebreak, for the report links. |
| `FIREBREAK_SECRET` | Optional. Signs sign-ins. Set a long random value; without it Firebreak makes one and keeps it in the data folder. |
| `FIREBREAK_DATA_DIR` | Where your records are kept. Default `./data`. |
| `FIREBREAK_TRUST_PROXY` | Set to `1` behind a proxy such as Render's. |
| `PORT`, `HOST` | Where to listen. Default `127.0.0.1:8080`; use `HOST=0.0.0.0` on a server. |

**What's kept.** In the data folder, `firebreak.json` holds your clients, buildings, equipment, inspections, deficiencies and logs. Fire codes ask you to keep records for years, so back the folder up.

## Making changes

```bash
npm test        # inspections, deficiencies, what's due and the reports
npm run build   # copy src/ into the demo after you change it
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Checklists and intervals are in [src/standards.js](src/standards.js).

## Want help?

Firebreak is made by **Aman Dudeja**. If you'd like it set up for your company, with your own forms and equipment lists, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Firebreak is released under the [GNU Affero General Public Licence, version 3](LICENSE). If you offer a changed version to others as a service, you must share your changes under the same licence.

The fonts are under the SIL Open Font Licence (see [site/fonts](site/fonts/README.md)). The demo's company, buildings and records are made up. NFPA and CAN/ULC standards belong to their publishers; Firebreak isn't made by them or connected with them. The Firebreak name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them.

## Contributing

Bug reports, ideas and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
