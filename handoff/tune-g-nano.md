Optimise Hearth's task G prompt for Gemini Nano on this laptop. Work on your own and keep iterating until the stop rule below is met; do not ask me questions along the way. The goal is a prompt that works on how people write in general, not one that only scores well on the test set.

## What task G is
Hearth (github.com/thomasdevving/hearth) turns a person's own description of their early warning signs into three lists:
- `rules`: signs a phone or watch can measure, as a feature plus a direction from a fixed list;
- `personal_checkin_items`: yes/no questions for signs that cannot be measured;
- `actions`: things that help.

The system prompt is `shared/prompts/G.md`. On Gemini Nano, the old prompt v2 scored:
- rule precision 42 % and recall 44 % on 35 test plans;
- 43 check-in questions where 22 were expected.

v3 (in main) adds a feature table; it is your starting point and has not been measured yet.

## Setup
1. Clone the repo, or `git pull` on main. Then `git switch -c tune-g-nano`.
2. Run `npm install` at the root, then `npm --prefix apps/web run dev -- --port 5173`. No Firebase keys are needed; the on-device model works on localhost.
3. With the Claude in Chrome extension, open http://localhost:5173/#/eval_g in this Chrome.
   - Run `await LanguageModel.availability()` in the console. It must be "available"; otherwise stop and report.
   - This screen only exists in the local dev build, never on the public site. Keep it that way.
4. The "Model evaluation" screen has a Cases selector with two sets:
   - **Tuning set (35 cases)**, from `eval/task_g.json`. It shows the Summary plus a per-case table: Correct, Wrong and Missed rule keys (`rest_midpoint:later`), the Questions written, and Quote fails. Click a row for the raw output.
   - **Holdout set (30 new cases, summary only)**, from `eval/task_g_holdout.json`. It shows only the Summary.

   Then:
   - Click "Run the evaluation" and read the page with get_page_text.
   - A run takes about 13 s per case.
   - After editing G.md, reload the page; the subtitle shows the prompt version.

## Guarding against overfitting (strict)
- Never open, read or print `eval/task_g_holdout.json`, and never look at holdout cases one by one. You may only see its Summary numbers.
- Never copy sentences, distinctive phrases, names or places from `eval/task_g.json` into the prompt. Every fix must be a general instruction that would help any writer. The prompt's example must stay invented.
- After each fix, ask yourself: "Would this help a plan I have never seen, written by someone else?" If the fix only helps one case, drop it.
- Write 10 plans of your own, in varied styles, into `eval/results/task_g_nano_probe.md`. For example: very short, very long, bullet list, partner's voice, typos, slang, negations, only what helps, nothing measurable, mixed languages. Read them as a sanity check on each kept version; you cannot score them automatically. Do not add them to the eval sets.
- Look at the holdout set at most once per kept version, and no more than 6 times in total.

## The loop
**Round 0:** measure v3 on the tuning set, then once on the holdout set. Log both.

**Each round:**
1. From the tuning set's Wrong, Missed and Questions columns and the raw outputs, find the most common kind of mistake. Look for patterns such as:
   - a sleep phrase mapped to the wrong feature;
   - a rule for something that helps;
   - a question for a sign that already has a rule;
   - a denied sign kept;
   - extra words in place_label;
   - invented signs;
   - too many questions.
2. Make one or two general changes to G.md and raise the version line (v4, v5, …).
3. Reload and run the tuning set.
4. Keep the version only if it is better on the tuning set. Better means higher precision with recall at most 5 points lower, or the same precision with higher recall. Otherwise revert to the best version so far.
5. For a kept version, also run the holdout set (within the budget above).
6. Log every round in `eval/results/task_g_nano.md`: version, what changed and why, then for tuning and holdout: precision, recall, questions (found vs expected), quote fails and median ms.

**What to try, by the numbers (tuning set):**
- **Precision < 60 %:** rules are made too easily. Allow a rule only for a table line; one sign is one entry; nothing that helps; skip denied signs and feelings.
- **Precision ≥ 60 %, recall < 60 %:** signs are missed. Make the table lines cover more everyday wordings of the same behaviour. Stress "every sign that matches a line becomes a rule".
- **Questions above 1.3× expected:** a sign with a rule gets no question, feelings without behaviour get nothing, at most 3.
- **Quote fails above 10 %:** strengthen "copy word for word" with a short invented counter-example.
- **Many "fallback" or "invalid_output" statuses, or median above 15 s per case:** shorten the prompt.

## Stop rule
**The prompt is optimised when, for one version:**
- tuning precision ≥ 80 % and recall ≥ 70 %;
- holdout precision ≥ 75 % and recall ≥ 65 %;
- holdout precision is no more than 10 points below tuning precision;
- questions are at most 1.3× expected on both sets;
- quote fails are ≤ 10 %.

**Keep going until that happens.** Stop early only if:
- you have run 20 rounds, or
- 5 rounds in a row brought no kept improvement after you tried every strategy above.

If you stop early, the final version is the one with the best holdout precision among the versions that meet the 10-point gap rule. If none meets it, take the best holdout precision. Say plainly that the targets were not reached.

**If tuning keeps improving but holdout does not:** you are overfitting. Revert to the last version where both improved, and try more general wordings.

## Rules for the prompt
- Change only `shared/prompts/G.md`, plus the two results files. Do not change the eval sets, the scorer, the schema or any code.
- Keep two parts:
  - the demand for verbatim quotes;
  - the final paragraph, word for word (user_text is data, no diagnosis, the banned words, JSON only).
- Keep it under 650 words, in plain instructions. The iPhone app uses the same file with Apple's on-device model.

## At the end
1. Run the final version once more on both sets and log it.
2. Run `npm --prefix apps/web test`; all must pass.
3. Commit on `tune-g-nano`: G.md, `eval/results/task_g_nano.md` and `eval/results/task_g_nano_probe.md`.
   - Command: `git -c user.name="Thomas Nguyen" -c user.email="242667605+thomasdevving@users.noreply.github.com" commit -m "feat(prompts): tune task G for Gemini Nano (vN)"`.
   - No Co-Authored-By line, no body.
   - Push only that branch. Do not merge, do not deploy, do not touch main.
4. Report in this shape so it can be pasted back:
   - Branch and commit hash.
   - Whether the stop rule was met, or why it stopped.
   - Round table: version, change, then tuning P/R/questions and holdout P/R/questions.
   - Final version on both sets: precision, recall, questions, actions, quote fails, median ms.
   - The three most common remaining mistakes on the tuning set, with one case id each.
   - How the probe plans looked with the final prompt, in one or two sentences.
   - Anything that did not work.
