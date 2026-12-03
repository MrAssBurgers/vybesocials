# VYBE MOVE

## Owner preview

During the owner-only rollout, the founder can use workouts, coaching and private score history. Home and onboarding show Fitness only to that Firebase Auth account. GymBro invitations, outbound workout cards and shared scores are disabled until participation opens to other accounts. The full social flows described below remain covered by tests.

## Where to find it

Choose Fitness on Home or during onboarding. Today opens the next workout or resumes the active one. My plan previews, adapts, saves and shares a plan. Progress shows personal history, milestones and optional rankings. GymBro holds invitations and live sessions. Coach holds the AI conversation, gym profiles and meal prep. You controls score visibility, coaching style, sounds and celebrations.

## Training and motion

The two routines draw on 21 illustrated exercises. The setup preview shows the actual movements, sets, targets and rest selected from the person's time, readiness, restrictions and available equipment. The journal stores individual set effort, load, unit, timer deadlines and substitutions. Offline entries queue locally and conflicting edits can be reviewed on reconnect. Skipping a movement leaves an explicit checkpoint. A partial finish keeps the sets already logged.

The weekly ring, six-week history, dashboard entrance, selected tabs, timer, exercise demonstrations and completion medal animate from actual state. Rest screens show what comes next and allow adding 15 seconds, up to 10 minutes. Reduced-motion settings override decorative animation. Timer audio and celebrations have individual controls; turning celebrations off also hides confetti and the set-logged burst.

## How a shared workout works

1. From Fitness, a friend profile, a conversation or a plan, choose a friend and send an invitation. Choose a local start time and an optional weekly goal. Only this action creates the invitation notification.
2. The recipient sees the proposed routine, shared information and local start time. They can accept or decline. The sender can cancel. A pending invitation expires one day after the proposed start.
3. Both mark themselves ready. The host starts the room. Each person opens their own workout and chooses a suitable adaptation. Follow-together mode shows the partner's current activity. Individual pace permits either person to move ahead.
4. After a journal save the app sends the current exercise, set count and status. The visible lobby polls every seven seconds and an active workout sends a presence heartbeat every thirty seconds. After ninety seconds without an update, the UI flags uncertain connectivity. The server stores each participant's private journal binding for returning through the lobby.
5. Both can chat, high-five, use their existing DM call controls, finish early or leave. Only two full completions count toward the optional shared goal. Either participant can continue a personal workout after leaving. Buddy activity carries zero XP.

Room access requires current friendship and checks blocks in both directions. Training loads, health notes, meal choices and gym location stay outside room payloads. Workout cards have a versioned template link. Senders preview optional completion details, and recipients can save a private editable copy.

## Scoring

The server allocates a workout budget of `min(24, 8 × planned sets)`. It divides that budget evenly in whole points, giving the remainder to the first planned sets. Each accepted point adds one fitness XP and one Move Score point. Up to two points of the final qualifying set represent completion and are included in the workout budget. Skipping a movement forfeits its remaining points and the completion portion is shown only for a fully followed plan. A person can earn up to 24 XP per UTC day and 72 per Monday-to-Sunday UTC week. Level equals `1 + floor(lifetime fitness XP / 72)`. MOVE contributes zero global VYBE XP. Values and eligibility windows live in `functions/src/moveRewards.ts`.

Eligibility requires a live allocation, allowed exercise, set order and server timing. Stable activity IDs bind to one account. A transaction creates one receipt for each eligible set. Replaying the same set returns its existing receipt. Self-reported repetitions, imported history, gym invitations and chat messages alone never grant competitive points. The app can confirm a reward separately from saving a private journal entry.

Scores start private. Friends and eligible adult public profiles can opt into the available ranking audiences. The server filters every page using current permissions. A viewer sees a fitness badge only when authorized.

## AI, equipment and meals

Coach calls use the existing backend Gemini integration and quota. The server validates routine and time against the two supported training templates. The local planner applies the person’s gear, readiness and exclusions. A user explicitly previews, saves or starts a suggestion. The AI can receive a small progress summary when the user selects that option.

Branch lookup sends the entered gym and city or branch to a grounded search. The interface shows returned sources and lookup date. Users confirm the equipment checklist themselves. An optional equipment photo is resized and sent only when the user chooses to send it. Primary gym, travel gym and home preferences are stored separately.

The meal planner builds from four recipes. It supports multiple servings, bean substitutions, exclusion checks, a pantry, favorites, a consolidated grocery list and a prep sequence. With a declared allergy it requires positive ingredient review before offering recipes. A batch can contain one to four recipes. The quickest and fewest-new-ingredients options use prep times and pantry inventory. Cheapest priced meals and the estimated list cost use user-entered prices per 100 g. A missing price leaves the estimate unavailable.

## Verification and release

The automated tests use synthetic accounts, a transaction adapter and a stubbed AI provider. Coverage includes invite transitions, separate sessions, privacy changes, replays, double completion, partial finishes, shared-card parsing, recipe substitutions and grocery quantities. The camera counter is a default-off bodyweight squat experiment behind `VITE_MOVE_AUTO_COUNT`. Native depth is unavailable in this integration.

Before a public rollout, use two test accounts on separate devices to exercise invitations, reconnection and opt-outs against Firebase. Check AI grounding on an ambiguous branch and a branch without published inventory using the configured provider. Check the workout on narrow and expanded displays, including camera permission, audio and video-call camera handoff. The local Emulator Hub could not bind in this work session, and these live checks remain open.

For an authorized release, build the Functions package, deploy the Firestore indexes and wait for them to become ready. Deploy `moveWorkoutReward`, `moveFitness`, `gymBroSession` and `gymBroCoach` to the configured Firebase project with App Check and the existing `GEMINI_API_KEY` secret. Publish the matched web commit through the existing GitHub Actions Firebase Hosting workflow. Verify the signed-in Social/Fitness switch, onboarding, a real test-account session and a single reward receipt on the served version.
