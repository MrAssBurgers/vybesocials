# VYBE MOVE acceptance checks

**Status.** The first signed-in manual flow ran against local Firebase at `http://127.0.0.1:8082/workout`. A phone-width browser saved workout A with 8 squat reps, 7 wall push-ups and 6 dead bugs per side, then restored all three after a reload. A desktop browser saved a partial B session after one set. Timer, plan, local retry, account-switch, conflicting-edit and import behavior have automated coverage. The sections below also include pending acceptance cases. Server rewards, profile visibility, rankings and real exercise counting on physical phones still await end-to-end validation.

## Local setup

Use the repository's isolated Firebase demo configuration. The Auth and Firestore connections in `src/lib/firebase/emulators.ts`, the second client in `src/lib/firebase/authPersistence.emulator.test.ts`, and the setup in `scripts/test-reward-authority-rules.mjs` are starting points. These existing files cover other VYBE features. Create MOVE-specific test data inside the emulator.

Use two isolated clients for the same adult test account, a different adult account, and a youth test account. Seed friendship and blocking for visibility cases. Use a controllable clock for week boundaries. Check ledger, score, and public projections after each reward or privacy case. Keep real account data out of test evidence.

| Area | Action | Expected result |
| --- | --- | --- |
| First workout | Open MOVE from VYBE, choose A or B, complete readiness and warmup, substitute a movement, log a set, rest and finish. Repeat with a partial session. | Existing account is recognized. Both histories show the actual sets, units, and tracking method. The completion summary agrees with the server award. |
| Saving offline | Disconnect after a checkpoint, log a set, reload, reconnect, then open the account on client two. | The first client marks the change pending until acknowledged. Both clients converge on one saved set. |
| Switching accounts | With a save queued offline, switch accounts and reconnect. Attempt to open the first account's workout. | The second account shows only its own history. The pending operation cannot write into it. |
| Two editors | Resume one checkpoint on two clients, edit separately, then sync in reverse order. | A stale save cannot silently replace a newer revision. The user can see and resolve the conflict. |
| Timers | Pause, background, reload, and reopen after a timed segment would have ended. | Paused time stays paused. Elapsed work stays bounded by the intended segment. |
| Recommendations | Use a new exercise, change lb/kg, and compare successful sets with a painful, hard or incomplete session. Check a youth account and a shorter plan. | Conversions preserve the logged load. Suggestions reflect comparable sets and readiness. Short plans retain recovery time. |
| Rewards | Complete a planned set and session. Retry completion concurrently and after losing the response. Add unplanned sets and cross the configured daily and weekly boundaries. | Each eligible award appears once. The ledger and totals reconcile to the documented formula and server time. Partial progress is preserved. |
| Import | Import the same standalone export twice, then try malformed data. | Imported history is counted once. Invalid input leaves existing history intact. Competitive score and XP stay unchanged. |
| Badge and rankings | Toggle visibility, opt in and out, block a participant and paginate a tied weekly leaderboard. Repeat with the youth account. | Badge visibility, rank and the current user's position match the eligible data. No duplicates across pages. Hidden scores, sensitive fields and blocked profiles stay private. |
| Motion and access | Run the workout at 320px and unfolded widths, using keyboard, reduced motion and muted audio. | Actions stay reachable. Each exercise, countdown, completed set and confirmed reward has a readable state even with animation and sound disabled. |
| Camera | Deny permission or interrupt capture. With consent on supported hardware, count a known set, pause or leave frame, change subjects, correct the count, confirm, then leave. | Manual logging remains available. Counting stops on uncertainty. Only confirmed results persist. Camera capture stops on exit. |

Check the final camera flow on actual iOS and Android devices and report observed versus expected counts by exercise. Track synthetic tests, browser checks and physical-device results separately. Record optional depth as verified only on hardware and a native bridge that supply genuine depth data.
