# WheelFindAWay: hazard report removal study (v1 vs v2)

This repository holds the two user interfaces we compared in our usability study,
as participants saw them. WheelFindAWay is a cycling app for Singapore; the study
looked at one feature: **taking back a hazard report you made by mistake**.

The study was between-subjects: 30 participants used the old UI (v1), then 30
different participants used the new UI (v2).

## The task participants were given

1. Tap **Report** on the map and report the hazard at your current location.
2. Right after, you notice you put it in the wrong place. **Remove your report.**

## The two versions

|                                | v1 (old UI)                           | v2 (new UI)                                    |
| ------------------------------ | ------------------------------------- | ---------------------------------------------- |
| Undo on the "Reported" message | Shown for 5 seconds                   | Shown for 8 seconds                            |
| If Undo is missed              | Profile → Reported hazards → bin → OK | Tap your pin on the map → **Remove my report** |
| Taps after missing Undo        | 4, away from the map                  | 2, on the map                                  |

Everything else (map, report sheet, task card, completion screen) is identical in
both versions.

## Walkthrough videos

- [videos/v1-old-ui-walkthrough.mp4](videos/v1-old-ui-walkthrough.mp4): v1, removing the report under Profile
- [videos/v2-new-ui-walkthrough.mp4](videos/v2-new-ui-walkthrough.mp4): v2, removing the report from its pin

## Screenshots

`screenshots/` has the click flow of each version, one image per step (a red ring
marks what is tapped next), plus one overview strip per flow:

- `overview_v1-old_profile-reported-hazards.png`
- `overview_v2-current_undo.png`
- `overview_v2-current_remove-from-pin.png`

The screenshots were taken before the study task card was added, so they do not
show the "Your task" card at the top of the map. The videos do.

## Where the difference is in the code

Both versions are one codebase. A single value, `STUDY_UI` in
[src/lib/usability.ts](src/lib/usability.ts), decides which UI is shown:

| File                                                                               | What changes with `STUDY_UI`                                                     |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [src/lib/usability.ts](src/lib/usability.ts)                                       | The version, how long Undo stays (5 s or 8 s), and the task timing that is saved |
| [src/lib/map/HazardCard.svelte](src/lib/map/HazardCard.svelte)                     | **Remove my report** on your own pin (v2 only)                                   |
| [src/routes/profile/+page.svelte](src/routes/profile/+page.svelte)                 | Guest profile with Reported hazards (v1 only)                                    |
| [src/routes/profile/hazards/+page.svelte](src/routes/profile/hazards/+page.svelte) | Removing a report with the bin (the v1 path)                                     |
| [src/lib/components/StudyCard.svelte](src/lib/components/StudyCard.svelte)         | The task card and the completion screen (both versions)                          |
| [src/lib/stores/study.svelte.ts](src/lib/stores/study.svelte.ts)                   | Reads the participant ID from the study link                                     |

In the study itself `STUDY_UI` was a constant (1 for the first round, 2 for the
second). Here it is set by how the app is started, so both can be run side by side.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env    # then fill in the values (see docs/app-readme.md)
npm run dev:v1          # old UI on http://localhost:5173
npm run dev:v2          # new UI on http://localhost:5174
```

Then open the study link, which is what shows the task card:

- v1: http://localhost:5173/map?participantId=DEMO
- v2: http://localhost:5174/map?participantId=DEMO

On a laptop the app shows inside a phone frame.

## What was measured

Each completed task saves one row to the `task_timings` table
([supabase/19_guest_reports.sql](supabase/19_guest_reports.sql),
[supabase/22_study_v1.sql](supabase/22_study_v1.sql)), in milliseconds:

- `report_ms`: tapped Report → report saved
- `undo_ms`: report saved → report removed
- `total_ms`: tapped Report → report removed (the task time)
- `undo_via`: how it was removed (`toast`, `pin card` or `profile page`)
- `ui_version`: 1 or 2
- `participant_id`: the ID from the study link

## Study-only settings in this build

These were set for the study so that every participant had the same conditions:

- The map is fixed at SUTD and does not ask for the phone's location.
- A photo is optional when reporting.
- Participants see only the pins they reported themselves.

The full app's own documentation is in [docs/app-readme.md](docs/app-readme.md).
