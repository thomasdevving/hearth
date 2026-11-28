Follow-up to the task G tuning. First finish the run you are doing now: commit and push `tune-g-nano` as instructed. Then continue here, on your own, until the stop rule is met.

## What changed in code (branch `g-structure`)
The code now does part of the work the prompt was struggling with:
1. **One combined choice per rule on the device.** Nano's response constraint no longer has separate `feature` and `direction` fields. It has a single `signal` field with 14 allowed values, such as `"steps, lower"`, `"home_stay, higher"`, `"rest_midpoint, later"`, `"place_visits, lower"`. The code turns that back into feature and direction.
2. **Legal directions per feature.** Rules in a direction that does not signal a harder time are dropped, for example "steps, higher". Any direction on a regularity feature is read as "less_regular".
3. **What helps is never a sign.** A rule quoted from a clause about what helps is dropped, as is one that repeats an action's quote. A check-in question whose quote overlaps a rule is dropped too.

## Steps
1. Run `git fetch`, then `git switch -c tune-g-structure origin/g-structure`.
2. Bring over your best prompt and log: `git checkout origin/tune-g-nano -- shared/prompts/G.md eval/results/task_g_nano.md eval/results/task_g_nano_probe.md`.
3. Make the prompt match the new output field. Every table line must end in exactly one allowed value, written as `feature, direction` (e.g. `→ steps, lower`). Say "Copy the signal from the line" instead of feature and direction. The allowed values come from `ruleSignals()` in `packages/engine/src/guardrails/verify.ts`. Remove instructions the code now enforces, such as which direction fits which feature, or "never a rule for what helps", if it makes the prompt shorter. Raise the version.
4. Restart the dev server (`npm --prefix apps/web run dev -- --port 5173`), reload `#/eval_g`, and check the subtitle shows the new version.
5. Run the **Tuning set** and the **Holdout set** once each. Log this as round "S0 (code structure)" with the same columns as before.
6. If the stop rule is not met, continue the same loop as before:
   - one or two general changes per round;
   - tuning set only;
   - keep a version only if it is better;
   - same rules against overfitting;
   - at most 4 more holdout looks.
7. Run `npm --prefix apps/web test` and `npm --prefix packages/engine test`. Both must pass.
8. Commit on `tune-g-structure`:
   - command: `git -c user.name="Thomas Nguyen" -c user.email="242667605+thomasdevving@users.noreply.github.com" commit -m "feat(prompts): tune task G on the code structure (vN)"`;
   - no Co-Authored-By line, no body;
   - push only that branch, no merge, no deploy.

## Stop rule (unchanged)
**Optimised when, for one version:**
- tuning precision ≥ 80 % and recall ≥ 70 %;
- holdout precision ≥ 75 % and recall ≥ 65 %;
- holdout precision is at most 10 points below tuning;
- questions are at most 1.3× expected on both sets;
- quote fails are ≤ 10 %.

Stop early only after 12 more rounds, or after 4 rounds in a row without a kept improvement. Then pick the version with the best holdout precision that meets the 10-point gap.

## Report back
1. Both branch names and their final commit hashes.
2. A table with three rows: v3, your best prompt-only version, and the best version on the code structure. For each: tuning and holdout precision, recall, questions found, actions found, quote fails and median ms.
3. Whether the stop rule was met.
4. The three most common remaining mistakes on the tuning set, with one case id each.
5. Anything in the code that still looks like it blocks the model, with an example.
