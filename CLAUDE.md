# MR IQ project rules

Read this file at the start of every task. These rules come from real mistakes found while testing MR IQ at the scanner. Do not repeat them.

## About the person you are working for
- Otis is an MRI technologist, not a programmer. He is not tech savvy with Mac, Terminal, or GitHub.
- Explain every step in plain, simple, step-by-step language. One action per step. No jargon.
- He tests changes in the browser preview. Test only at http://127.0.0.1:4173
- Never put a GitHub token, password, or key into any file.

## Before you start any task
1. Write one sentence that starts with "Done when:" and say what will be true when the task is finished.
2. Write the check first. If it is a bug fix, the check must fail on the current code, then pass after the fix.
3. Do not say "fixed" or "should work." Show what the check expected and what it actually saw.
4. If the same check fails twice in a row, stop. Tell Otis in plain words what is happening. Do not keep trying.

## MRI rules (set by Otis, do not change without asking him)

### TR ranges (milliseconds)
- T1: 400 to 800
- PD (no inversion pulse): 1600 to 2800
- T2: 3000 to 6500
- STIR: 3000 to 5500
- T1 FLAIR: 1800 to 3000 (added 2026-11-25)
- T2 FLAIR: 6000 to 11000 (added 2026-11-25)
- T1 GRE (2D gradient echo T1: T1 FFE, SPGR, in/out phase): 400 to 800 (Otis, 2026-12-02: "I usually use a T1 range of 400-800ms on GRE")
- Other gradient echo (T2*, SWI, any 3D GRE such as THRIVE/TFE): no TR range check. Never hold a gradient echo to a spin echo range.
- Any sequence with an inversion pulse (PD IR, IR, STIR) uses the STIR range, 3000 to 5500, not the PD range. FLAIR uses its own FLAIR range instead.
- A PD IR sequence must never show an out-of-range warning for a TR between 3000 and 5500.

### NSA / NEX
- Accept any positive number. Fractional values are real (Philips allows 0.1 steps, GE allows 0.5 and 0.75).
- Show only a soft warning below 1.0. Never block the entry.

### The scanner console is the authority
- The console decides what is valid, not the app.
- If the app cannot model something honestly, show "Verify at console." Do not guess a number.

### Non-standard protocols
- A protocol with metal (for example "COR PD IR MARS (metal knee)") is not a routine protocol.
- Put it in the MSK/Extremity region.
- Name it clearly and mark it "metal, non-standard" in the notes.
- Do not mix it with normal knee protocols.

### Regions
- Every protocol belongs to one of: Spine, MSK/Extremity, Other.

## Bugs that already happened (never bring them back)
- Scan time ignored the TSE (turbo) factor and was off by about 9.5 times.
- Scan time with CS-SENSE was off by about 4 times.
- Slice count and packages were ignored in scan time.
- Quality-first mode moved TR in the wrong direction.
- NSA accepted invalid values and also wrongly blocked valid fractional ones.

## Checks to keep running
Keep a small set of automatic checks for the rules above. Run them after every change. They must cover:
1. PD IR with TR 3000 to 5500 gives no range warning.
2. Plain PD with TR 3000 gives a range warning.
3. NSA 0.5, 0.75, 1.0, 1.5 are all accepted. NSA 0 or negative is rejected.
4. Scan time changes when the TSE factor changes.
5. Scan time changes when the slice count changes.
6. Quality-first mode does not lower SNR on any protocol it changes.
7. FLAIRs use their own TR range: T1 FLAIR 2625 and T2 FLAIR 8000 give no warning; T2 FLAIR 4000 gives a warning.
8. Gradient echo T1s use the T1 GRE range; T2*/3D gradient echo gets no spin echo TR warning.
9. Seizure brain and MS brain find all their brain protocols (exam names match inside the exam's own region).
10. GE Signa Excite HDx (Gila): the optimizer never suggests ASSET, only suggests matrix values the console offers (every 32 from 128 to 512), and uses ETL and bandwidth as levers.
11. DWI: every DWI gets options from its own rough model (time = TR x (b0 + each b-value x directions x NEX)); Fastest is faster, Quality-first raises SNR, no ASSET suggested on the Excite HDx, GE matrix only on console steps, CS-SENSE never suggested on DWI.
12. Pre/post contrast: a post-contrast sequence that is a different kind than the pre in the same plane (e.g. pre T1 FLAIR, post T1 FSE) shows a big red warning in the Quick run sheet and the Exams view. Fat sat on the post alone is not a mismatch; a plane with no pre T1 is not flagged.

## DWI model (added 2026-12-03, Otis approved)
- DWI (single-shot EPI) has its own simple model, separate from the TSE model. Every DWI number is marked "Rough estimate: check at console".
- Time = TR x (b0 NEX + each other b-value x directions x NEX). With a console time, scale it by that image count. The matrix does not change DWI time.
- SNR is judged on the top-b trace image: voxel area x sqrt(top-b NEX x directions).
- Levers: trim b0 / low-b NEX first, 3 directions for trace, extra NEX goes on the top b-value. Dropping a b-value is only mentioned (changes the ADC, radiologist's call). DWI is the exception to the NSA 2 preference.
- Parallel imaging on DWI is suggested only where the scanner has it (never on the Excite HDx, never switched on for GE with ASSET off). CS-SENSE is never suggested on DWI.

## Scanner rules (set by Otis, 2026-12-03)
- GE Signa Excite HDx has NO ASSET. Never suggest it there. On any GE protocol with ASSET off, never switch it on.
- GE matrix (frequency and phase) only in these steps: every 32 from 128 to 512 (128, 160, 192 ... 448, 480, 512).
- GE levers: ETL may be raised (never past +50% or the type's top: T1 4, T1 FLAIR 10, PD 12, T2 28, STIR 16, T2 FLAIR 24). Bandwidth may only be lowered, one GE menu step at a time (250/n kHz), never below 15.63, never on gradient echo, DWI, 3D or metal protocols.

When you finish a task, tell Otis in plain words: what you changed, which checks passed, and which failed.

## How to run the checks
The checks live in the `checks` folder next to index.html.
- In the browser: start the preview (`python3 -m http.server 4173` in the MR IQ folder), then open http://127.0.0.1:4173/checks/checks.html. Green = pass, red = fail.
- From Claude Code (if Playwright is installed): with the preview running, `node checks/run-checks.cjs`.
- The checks load index.html with a private, in-memory browser storage, so Otis's saved protocols are never touched.
- Check 6 uses `checks/protocols.json` (the full St. Anne's import file) as its test set.
- When a check fails, say which one in plain words, show what it expected and what it saw.

## MR IQ Daily (the quiz game, in the `daily` folder, added 2026-12-22)
- Live at https://otishenderson0722.github.io/MR-IQ/daily/ . It uses the same colors as MR IQ.
- Questions live in `daily/questions.json`. (They were in a Google Sheet for the first hours. Otis did not want to install the Sheets app, so the sheet is no longer used.)
- Otis checks questions inside the game, taps Copy my choices, and pastes the message in the MR IQ Daily project. Save that message to a file and run `node checks/daily-review.cjs file.txt`, then again with `--save`. If the check code does not match, nothing is saved. Reword the "needs a change" ones and leave them as "Needs Otis review" so Otis sees them again.
- Players only see questions Otis marked "Yes" in Checked?. Only Otis marks a question Yes. Also never show unchecked questions to players.
- Tapping the MR IQ Daily name five times opens Otis's tools (check questions, Instagram post, add a picture).
- Instagram slides are 1080 x 1350 (4:5), the shape Instagram opens with, so Otis never has to resize. Keep words at least 84 from the sides (the profile grid trims them). Share sends the answer picture first on purpose: Instagram on Otis's iPhone showed them in reverse (2026-12-22).
- Pictures must be free to use or added by Otis, with all patient information removed. List the source in `daily/img/CREDITS.txt`.
- It opens the Practice Console with links like `index.html#practice&preset=T2%20FSE&TE=120`. Keep the preset names, or update `daily/logic.js` too.
- When a file in `daily` changes, raise the number in `daily/sw.js` (`mriq-daily-4`). Not needed for `questions.json`.
- Checks: with the preview running, `node checks/daily-checks.cjs`. Then `node checks/daily-update-check.cjs` (phones move to a new version by themselves).
