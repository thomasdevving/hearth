# Task G prompt tuning on Gemini Nano

Chrome 157 on this laptop (Windows 11, NVIDIA GPU), Gemini Nano via the Prompt API, `LanguageModel.availability()` = "available".
Local dev build (`npm --prefix apps/web run dev`), screen `#/eval_g`. Tuning set: `eval/task_g.json` (35 cases, read per case).
Holdout set: `eval/task_g_holdout.json` (30 cases, summary numbers only; never opened).

Columns: P = rule precision, R = rule recall, Q = check-in questions found / expected, QF = model rules rejected by
the quote check, ms = median latency per case (tuning: from the per-case table; holdout: from the last 30 G ledger
entries). "Kept" follows the rule: higher precision with recall at most 5 points lower, or same precision with higher recall.

## Rounds

| Round | Version | Change | Tuning P / R / Q / QF / ms | Holdout P / R / Q / QF / ms | Kept |
|---|---|---|---|---|---|
| 0 | v3 | Starting point (feature table) | 45 % / 48 % / 17 of 22 / 4 % / 6778 | 65 % / 72 % / 17 of 14 / 6 % / 5119 | baseline |
| 1 | v4 | One sign gives at most one rule (first line that fits, named place first); everyday wordings for staying in, named places, errands; steps only when walking is named; routine only when the weekly routine itself falls apart | 60 % / 73 % / 28 of 22 / 4 % / 6289 | 67 % / 76 % / 25 of 14 / 5 % / 5295 | yes |
| 2 | v5 | On v4: people are never places (a question instead); "things that help are only actions, never a question"; places_visited only "in general" | 55 % / 66 % / 26 of 22 / 2 % / 6906 | not run | no |
| – | v4 again | Noise check: same prompt, second tuning run | 54 % / 68 % / 27 of 22 / 2 % / 6318 | – | – |
| 3 | v6 | On v4: a named place or activity is always place_visits, never places_visited (invented examples); people are never places; "goes out less" is staying in; reworded two lines that matched tuning wordings | 61 % / 71 % / 27 of 22 / 5 % / 6170 and 58 % / 73 % / 24 of 22 / 3 % / 5973 (avg 59.5 % / 72 %) | not run (gain within noise; budget kept for bigger steps) | yes |
| 4 | v7 | Sleep split into when / how long / how regular, with everyday wordings for each; "in bed" moved out of staying in; "use no other feature"; helps and denied signs are never rules | 65 % / 77 % / 33 of 22 / 3 % / 6172 and 64 % / 71 % / 32 of 22 / 6 % / 5935 (avg 64.5 % / 74 %) | 71 % / 80 % / 22 of 14 / 2 % / 5996 | yes |
| 5 | v8 | Step 1 splits the text into warning signs and helps first; questions only for warning signs; invented counter-example "Knitting helps" → action, never "Did you knit today?" | 67 % / 65 % / 33 of 22 / 6 % / 4989 and 77 % / 79 % / 35 of 22 / 7 % / 5692 (avg 72 % / 72 %) | not run (code base changed next) | yes |

## Notes per round

**Round 0 (v3).** Most common mistakes on the tuning set:
- `routine_regularity:lower` invented for unrelated signs (6 cases), e.g. "I skip the gym" became a routine rule.
- `steps:lower` for staying in ("I don't leave the house much") instead of `home_stay:higher` (8 wrong `steps` rules).
- One quote turned into two rules (same phrase as `steps` and `routine_regularity`).
- Named places missed (10 `place_visits` misses): "skip X", "no X", "stop cycling to X" are not read as stopping going to a place; sometimes `places_visited` is used instead.
- Sleep wording mixed up: irregular sleep → `fragmentation` or `rest_midpoint`; "sleep in longer" → `rest_midpoint` instead of `rest_duration`.
Holdout precision is 20 points above tuning: the tuning set holds more of the hard wordings.

**Round 1 (v4), kept.** Fixes the v3 pattern (staying in → steps, skip X → routine). Remaining on tuning:
- `places_visited:lower` as an extra rule in 8 cases, often for people ("I don't see anyone", "stop seeing friends") or next to a named-place rule.
- `routine_regularity:lower` still in 5 cases.
- Sleep wordings: duration vs timing vs regularity mixed up (oversleeping → also `rest_midpoint`; waking many times → `rest_duration`).
- Things that help turned into questions ("Did you see your therapist today?"). Holdout questions 25 of 14.

**Round 2 (v5), not kept.** 55 / 66 on one run, below v4's 60 / 73.

**Noise check.** Gemini Nano runs with Chrome's default sampling (the app sets no on-device temperature), so the
same prompt scores differently from run to run: v4 gave 60 / 73 and then 54 / 68. A difference of about 5 points
is noise. From round 3 on every version gets two tuning runs and is compared on the average (v4: 57 % / 70.5 %).
The second v4 run shows the biggest error clearly: 11 wrong `places_visited:lower`, from named places written
without "going to" ("skip the gym", "no gym", "Less gym", "skip my swimming"), from people ("I don't see anyone",
"stop seeing friends", "stop answering my phone") and from staying in ("go out less").

**Round 3 (v6), kept.** Wrong `places_visited` fell from 11 to 4. New top errors: `home_stay` for things that
help ("Being outside helps") and for staying in bed late (the v4 home line said "in bed"); a denied sleep sign kept;
features outside the table (`location_entropy`, `active_hours`); irregular sleep (random hours, waking many times,
long one night and short the next) missed in 4 cases.

**Round 4 (v7), kept; holdout look 3 of 6.** Precision up on both sets (tuning +5, holdout 67 → 71) and
recall too, so no sign of overfitting. Questions rose to 1.5× expected on both sets. Almost every extra question is
about something that helps ("Did you take a warm bath before bed today?", "Did you garden today?") or a feeling
("Did you feel off today?"). Still wrong: people as a place label (brother, friends, mum), `routine_regularity`.

**Round 5 (v8), kept on precision (+7.5, recall −2).** The counter-example did not stop questions about helps
(still 1.5×); one case even copied the prompt example's own question. Nano writes a question for almost every help.

## Code change after round 5: `g-structure` (commit c5f4f51)

Rounds 0–5 ran on the guardrails in `main` (7068488). From round 6 on, `tune-g-nano` sits on top of
`origin/g-structure`, which moves part of task G into code: on the device Nano chooses one legal "feature,
direction" pair per rule from a short list (no research-only features), illegal directions are dropped, and a rule
or question quoted from a "helps" clause, or a question whose quote overlaps a rule, is dropped. These numbers are
not comparable with rounds 0–5, so the best version is measured again first.

| Round | Version | Change | Tuning P / R / Q / QF / ms | Holdout P / R / Q / QF / ms | Kept |
|---|---|---|---|---|---|
| 6a | v8 on g-structure | Baseline on the new code, no prompt change | 60 % / 60 % / 11 of 22 / 3 % / 4468 and 63 % / 65 % / 7 of 22 / 3 % / 4873 (avg 61.5 % / 62.5 %) | not run | baseline |
| 6 | v9 | Step 2 as an explicit branch: a line fits → rule, no line fits → question; names the kinds of signs that fit no line (eating, washing, household tasks, messages, people, hobbies, drinking, money); shorter place lines | 63 % / 66 % / 12 of 22 / 1 % / 5450 and 65 % / 63 % / 11 of 22 / 4 % / 5595 (avg 64 % / 64.5 %) | not run | yes |
| 7 | v10 | On v9: a new invented example with two rules, two questions for unmeasurable signs and one help (instead of three rules and one question) | 61 % / 61 % / 12 of 22 / 1 % / 5742 and 56 % / 50 % / 15 of 22 / 2 % / 6230 (avg 58.5 % / 55.5 %) | not run | no |
| 8 | v11 | On v9: Step 2 as a topic gate ("a phone and watch only see five things: sleep, walking or moving, time at home, going to places, heart rate") | 47 % / 55 % / 11 of 22 / 1 % / 6372 (second run stopped: clearly worse) | not run | no |
| 9 | v12 | On v9: a self-check that each rule's quote names what its line is about (sleep or bed, walking, home, the place's name, heart), else a question; shorter list of unmeasurable kinds | 53 % / 55 % / 12 of 22 / 4 % / 4712 (second run stopped: clearly worse) | not run | no |
| 10 | v13 | On v9: names the two look-alike signals side by side ("place_visits, lower" = one named place, always with place_label; "places_visited, lower" = fewer places overall, no place named); "whenever you write a place_label the signal is place_visits" | 63 % / 60 % / 21 of 22 / 3 % / 5455 and 58 % / 60 % / 16 of 22 / 3 % / 5322 (avg 60.5 % / 60 %) | not run | no (questions recovered, rules did not) |
| 11 | v14 | Compact rewrite of v9 (491 words): one line per signal, no long sleep paragraph, same decisions | 53 % / 68 % / 8 of 22 / 6 % / 6831 (second run stopped: clearly worse) | not run | no |
| – | v7 on g-structure | Re-measured for the final choice | 55 % / 58 % / 7 of 22 / 3 % / 4760 and 62 % / 66 % / 10 of 22 / 4 % / 5088 (avg 58.5 % / 62 %) | 68 % / 78 % / 8 of 14 / 3 % / 4882 (look 4) | – |
| – | v9 on g-structure | Holdout for the final choice | (see round 6) | 72 % / 76 % / 10 of 14 / 3 % / 5622 (look 5) | final |
| final | v9 on g-structure | Final run on both sets | 66 % / 65 % / 15 of 22 / 1 % / 5649 (actions 38 of 43) | 67 % / 74 % / 5 of 14 / 3 % / 5945 (actions 31 of 32, look 6) | – |

## Result

**The targets were not reached.** Early stop after round 11 (five rounds without a kept version). The final
version is **v9**: the best holdout precision measured on the code it ships with (72 % at look 5, 67 % at the final
look; run-to-run noise on Gemini Nano is about ±5 points), and it meets the 10-point gap rule because holdout
precision is above tuning precision.

| Check | Target | v9 final run | Met |
|---|---|---|---|
| Tuning precision / recall | ≥ 80 % / ≥ 70 % | 66 % / 65 % | no |
| Holdout precision / recall | ≥ 75 % / ≥ 65 % | 67 % / 74 % | precision no, recall yes |
| Holdout precision gap | ≤ 10 points below tuning | +1 (above tuning) | yes |
| Questions | ≤ 1.3× expected | tuning 15 of 22, holdout 5 of 14 (below, not above) | yes |
| Quote fails | ≤ 10 % | 1 % / 3 % | yes |

Most common remaining mistakes on the tuning set (final run):
1. `places_visited:lower` for things that are not "fewer places": people, phone, walks, staying in (7 cases);
   e.g. `second_person`, "You stop seeing friends". Often Nano means one named place (it writes a place_label) but
   picks the look-alike signal "places_visited, lower".
2. `rest_midpoint:later` for the other kinds of sleep or for feelings (6 cases); e.g. `irregular`, "sleep at random
   hours" (expected `rest_regularity`).
3. `home_stay:higher` for signs that are not about being at home (4 cases); e.g. `hygiene`, "don't open my post".

Suggestions outside this task (code, not prompt): read "places_visited" with a non-empty place_label as
place_visits (or give the two signals names that do not look alike); put `quote` before `signal` in the on-device
rule schema so Nano finds the words before it picks a signal; let the help guard also cover a list that follows
"Things that help me:" on the same line.

**Round 6a.** The new code lowers v8 from 72 / 72 to 61.5 / 62.5 and questions fall to 9 of 22. The raw output
shows why: with one combined signal per rule, Nano puts every warning sign into `rules`, picking the closest
signal even for signs no sensor can see ("I stop replying to messages" → `places_visited`, "stop cooking" →
`places_visited`, "don't open my post" → `home_stay`), and writes its questions about the helps, which the new
guardrail then drops.

**Round 6 (v9), kept by a small margin.** Still a rule for almost every sign ("I cancel plans" → `home_stay`,
"I just feel flat" → `rest_midpoint`), and one case copied the prompt example's own sign ("I stop watering my
plants") as a question. The example had three rules and one question, and Nano copies that shape.

**Round 7 (v10), not kept.** The balanced example made it worse: unmeasurable signs turned into named places
instead (`place_visits` "letters", "showering", "cooking"). Back to v9.

**Round 8 (v11), not kept.** Naming "going to places" as one of five topics pushed Nano to `places_visited` for
almost anything (13 wrong). Back to v9.

**Observation on the new code.** In the on-device schema the rule's `signal` comes before its `quote`, so Nano
chooses a signal first and then looks for words to quote. It walks through the text and gives nearly every sign a
rule. v8 dropped from 72 / 72 (old schema) to 61.5 / 62.5 (combined signal) with no prompt change, so the combined
choice list seems to cost precision with Nano; the help guardrail itself works as intended (no question about a
help survives).

**Round 9 (v12), not kept.** The self-check did not stop the place errors. The raw output shows what is really
going on: Nano writes a `place_label` (work, yoga, supermarket, friends, market) but picks the look-alike signal
"places_visited, lower" instead of "place_visits, lower"; the guardrail then empties the label, so the rule counts as
a wrong `places_visited` and a missed `place_visits`. This one confusion explains most place errors since 6a.
A one-line code fix would remove it (read "places_visited" with a non-empty place_label as place_visits, or rename
one of the two signals); that is outside this task, so v13 tries to fix it in the prompt.

**Round 10 (v13), not kept.** Naming the look-alikes brought questions back (18.5 of 22 on average) but not the
rules: "skipping yoga" still came out as "places_visited, lower" with place_label "yoga". Four rounds in a row
without a kept version; the strategy not yet tried is a shorter prompt, so round 11 is a compact rewrite of v9.

**Round 11 (v14), not kept.** Shorter was worse (precision 53 %, 14 wrong `places_visited`, questions 8 of 22).

## Early stop after round 11

Five rounds in a row (v10–v14) brought no kept version, after every strategy in the brief was tried: stricter
rules (v11, v12), more everyday wordings (v7), fewer and better questions (v8, v10, v13), a shorter prompt (v14);
quote fails never went above 10 %. The targets were not reached. On the new code the remaining errors are
dominated by one confusion the prompt cannot fix reliably: the look-alike signals "place_visits, lower" and
"places_visited, lower".

Choosing the final version: the brief says to take the best holdout precision among versions that meet the
10-point gap rule. The only holdout numbers so far (v3, v4, v7) were measured on the old code, so v7 (best so far)
and v9 (best on the new code) are each measured once more on the code they will ship with, and the better one
is run a final time on both sets (holdout looks 4, 5 and 6).

## After the tuning: three code fixes, v9 measured again (outside the original budget)

After round 11 three small code fixes went onto `tune-g-nano` (not part of the tuning brief, which allowed no code
changes; see docs/DECISIONS.md): on the device the rule schema asks for `quote` before the signal (0f0fe3a, order
corrected in ef62139), a `places_visited` rule with a place_label is read as `place_visits` (3bf90e0), and the
help filter also covers "Things that help me: …" on one line (942600a). The prompt stayed v9.

The first order, `quote, signal, place_label`, made Gemini Nano hang: after the signal it wanted to close the rule,
`place_label` was still required, and it wrote whitespace without end, so the eval stalled on the first case. With
`quote, place_label, signal` every case returned (35 of 35 on the device in both runs).

**Holdout looks 7 and 8 fall outside the original budget of 6 looks.** They were added afterwards on purpose to
measure the code fixes, not to choose or change a prompt; no prompt was changed after seeing them.

| Run | Version | Tuning P / R / Q / QF / ms | Holdout P / R / Q / QF / ms |
|---|---|---|---|
| 1 | v9 + fixes | 63 % / 74 % / 10 of 22 / 2 % / 6709 | 76 % / 88 % / 3 of 14 / 2 % / 6834 (look 7, outside budget) |
| 2 | v9 + fixes | 61 % / 69 % / 9 of 22 / 2 % / 5445 | 72 % / 78 % / 8 of 14 / 2 % / 7101 (look 8, outside budget) |
| avg | v9 + fixes | 62 % / 71.5 % / 9.5 of 22 / 2 % | 74 % / 83 % / 5.5 of 14 / 2 % |
| before | v9 (round 6 and looks 5–6) | 64 % / 64.5 % / 11.5 of 22 | 69.5 % / 75 % / 7.5 of 14 |

Effect of the fixes: recall up by about 7 points on tuning and 8 on holdout, holdout precision up by about 4.5,
tuning precision unchanged within noise. Against the stop rule: tuning recall (71.5 %) and holdout recall (83 %)
now pass, the gap rule passes, quote fails pass; tuning precision (62 %) and holdout precision (74 %, one point
short) do not. Questions are now too few rather than too many (9.5 of 22, 5.5 of 14).

What is left, from the raw output: with the quote first, Nano writes a quote for every warning sign and then picks a
catch-all signal for the ones no sensor can see, `places_visited, lower` ("stop replying to messages", "I cancel
plans", "don't open my post") or `routine_regularity, lower` ("stop cooking", "I forget to eat"). That is now the
main cause of wrong rules and of missing questions, and a prompt question for a next round.

## Prompt rounds on the fixed code (tuning set only)

The holdout budget is used up (6 looks, plus looks 7 and 8 for the code fixes), so these rounds use the tuning set
only, two runs per version, compared with v9 on the fixed code (62 % / 71.5 % / 9.5 of 22 questions).

| Round | Version | Change | Tuning P / R / Q / QF / ms | Kept |
|---|---|---|---|---|
| 12 | v15 | On v9: a rule's quote must be about sleep, walking, home, going out or a place, or heart rate, else a question; "places_visited and routine_regularity are not for signs that fit nowhere else"; three lines shortened | 58 % / 71 % / 4 of 22 / 2 % / 5113 (second run stopped: clearly worse) | no |
| 13 | v16 | On v9: the example lists each rule in the order Nano now writes it (quote, place, then signal); the routine_regularity line is removed from the table | 67 % / 76 % / 7 of 22 / 2 % / 5492 and 66 % / 71 % / 4 of 22 / 4 % / 5693 (avg 66.5 % / 73.5 %) | yes |
| 14 | v17 | On v16: "rules: only signs that fit a line of the table; most texts have one to three. Every other warning sign waits for personal_checkin_items, which come right after" | 64 % / 71 % / 4 of 22 / 9 % / 4763 and 64 % / 71 % / 5 of 22 / 6 % / 5303 (avg 64 % / 71 %) | no |

**Round 12 (v15), not kept.** Naming the two catch-all signals made Nano use them more (`routine_regularity` wrong
10 times, `places_visited` 10), and questions fell to 4 of 22.

**Round 13 (v16), kept.** Precision +4.5 and recall +2 over v9 on the fixed code. `routine_regularity` is still
the catch-all for signs no sensor can see (wrong 8 and 11 times: "I eat badly", "stop cooking", "I cancel plans",
"I forget to eat"), even without its table line: it is one of the choices in the on-device schema itself, so the
prompt cannot take it away. Questions fell to 5.5 of 22.

**Round 14 (v17), not kept.** The count hint changed nothing (64 / 71, questions 4.5 of 22). In the first attempt one
case (`typos`) hung again: Nano wrote whitespace without end, as with the first field order. Six direct calls on
the same text all returned in 4–7 s, so it is rare (about 1 in 200 calls so far), but an on-device call has no
time-out, so in the app it would leave plan setup waiting for ever.

### Result of the prompt rounds on the fixed code

**v16 is the new prompt** (608 words): tuning 66.5 % precision / 73.5 % recall on average, against 62 % / 71.5 % for
v9 on the same code. Holdout was not measured for v16 (budget used up), so it is not known whether the gain holds.
The targets are still not reached. Questions are now too few (5.5 of 22).

The main remaining error is structural: the on-device schema offers `routine_regularity, lower` (and
`places_visited, lower`) as choices, and because `rules` comes before `personal_checkin_items` in the schema, Nano
writes a rule for every warning sign first and gives the ones no sensor can see the nearest catch-all. Taking the
routine line out of the prompt did not stop that, and naming the catch-alls made it worse (v15). Options in code:
leave `routine_regularity` out of the on-device signal list (one expected rule in 35 tuning cases), or put
`personal_checkin_items` before `rules` in the on-device schema (the guardrail already drops a question whose quote
overlaps a rule); and give on-device calls a time-out.

## Schema order experiment: questions before rules on the device (2026-11-29)

Code on `tune-g-nano` after 5a2bb16 (on-device time-out). Prompt v16 unchanged. The only change: in the on-device
G schema `personal_checkin_items` comes before `rules` (inside a rule still quote, place_label, signal). Tuning set
only, two runs; the holdout was not looked at.

| Order | Run | Tuning P / R / Q / QF / ms | Outcomes |
|---|---|---|---|
| rules first (current) | avg of round 13 | 66.5 % / 73.5 % / 5.5 of 22 / 3 % | – |
| questions first | 1 | 67 % / 69 % / 21 of 22 / 4 % / 6500 | 35 ok |
| questions first | 2 | 70 % / 63 % / 24 of 22 / 12 % / 6428 | 35 ok |
| questions first | avg | 68.5 % / 66 % / 22.5 of 22 / 8 % | – |

**Not kept** under the agreed rule: precision is 2 points higher, but recall is 7.5 points lower (the rule allows
at most 5). The schema change was reverted; no further prompt rounds were run on it.

What it did: questions went from 5.5 to 22.5 of 22, so Nano now writes the signs no sensor can see as questions
first and gives far fewer of them a catch-all rule (`routine_regularity` wrong 7 and 4 times instead of 8 and 11).
The cost: some measurable signs also end up only as a question, so their rule is missed (recall −7.5), and in the
second run more rule quotes failed the quote check (12 %).

**Decision after the experiment (2026-11-29):** shipped anyway, by the project owner's choice, overriding the
keep rule: questions first gives the questions people need for signs no sensor can see (22.5 of 22 instead of
5.5), with precision 2 points higher; the recall cost (−7.5) is to be checked on the fresh holdout set, measured
once at the end. No extra prompt rounds were run on this order.

## Two prompt rounds on the questions-first schema (2026-11-29, tuning set only)

Baseline: v16 with questions first (edd80e5), 68.5 % / 66 % / 22.5 of 22 / 8 %.

| Round | Version | Change | Tuning P / R / Q / QF / ms | Kept |
|---|---|---|---|---|
| 15 | v18 | On v16: "personal_checkin_items come first in your answer"; before a question, check the table (a sign about sleep, walking, being at home, a named place or heart rate is a rule, never a question); example written in output order (questions, rules, actions) | 63 % / 65 % / 23 of 22 / 6 % / 7090 and 64 % / 71 % / 22 of 22 / 3 % / 6721 (avg 63.5 % / 68 %) | no |
| 16 | v19 | On v16: only the example rewritten in output order (questions, rules, actions) | 67 % / 66 % / 28 of 22 / 4 % / 6677 and 66 % / 66 % / 24 of 22 / 4 % / 7135 (avg 66.5 % / 66 %) | no |

**Round 15 (v18), not kept.** Precision 5 points lower. "A named place" in the check pulled people in as places
(`place_visits` "friends", "mum").

**Round 16 (v19), not kept.** Same recall, precision 2 points lower; quote fails fell from 8 % to 4 % and questions
rose to 26 of 22, but the keep rule is on precision.

**Result of the two rounds:** neither beat v16 on the questions-first schema, so **v16 stays the prompt**
(68.5 % precision, 66 % recall, 22.5 of 22 questions on two tuning runs). Both allowed rounds are used. The fresh
holdout set will show whether these numbers hold.
