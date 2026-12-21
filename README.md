# Revision Board Core

**Experimental first release.** A small offline engine that turns already-assessed study evidence into an explainable recommendation for what to practise next and when. It contains no personal data, past-paper assets, credentials, or hosted connections. The examples use fictional learners.

## 1. Try the demo

From this directory, using Node.js 22 or newer (verified on 24.24.0):

```sh
node demo.mjs
node --test engine.test.mjs
```

No install, API key, network, or database. Both learners score 1/2. Learner A gets a unit conversion follow-up (750 mL); learner B gets a question about interpreting a rate (250 mL enters the container each minute). Neither is labelled as having a durable weakness after just one miss.

## 2. Read the policy

| Signal | Result |
| --- | --- |
| One fresh, unaided miss | Target one follow-up at that exact criterion. |
| Two such misses in distinct contexts | Raise that criterion's priority. Repeated and hinted attempts cannot corroborate it. |
| Evidence unclear or assistance unknown | Ask for clarification before inferring mastery, unless stronger existing evidence already calls for practice. |
| Fresh unaided success at least 48 elapsed hours after the preceding exposure | Clear corroboration and space the next check. Measure from previous assessment to the opening of the retest. |
| No eligible match for the highest-priority criterion | Say so. Do not silently substitute a different criterion. |

The delay is a configurable heuristic, not an optimised or clinically validated retention model. After delayed successes, the interval doubles up to eight times the configured gap. Priority order: corroborated, targeted, clarify, due delayed review, new. Ties use oldest due time and then criterion ID. Reserved, exposed, out-of-scope and unchecked items are removed before matching.

## 3. Integrate or review the code

The entry point is the synchronous `recommend({ now, scope, criteria, events, candidates, retentionHours })` function in [engine.mjs](engine.mjs). Inputs are read-only. Time strings must be canonical UTC with milliseconds. ID strings must use lowercase ASCII letters, digits, periods, underscores or hyphens (up to 64 characters).

- Pass an ordered or unordered evidence array for a single learner in the intended scope; the engine sorts it. Each event contains `id`, `prompt`, `context`, `criterion`, `openedAt`, `assessedAt`, `outcome` (`hit`, `miss`, `unclear`), `assistance` (`unaided`, `hinted`, `unknown`), and `fresh` (boolean).
- Each candidate contains `id` (its prompt ID), `scope`, `criterion`, `reserved`, `exposed`, and `rubricChecked` (all three booleans). Supply exact criterion tags and caller-verified eligibility. The engine does not verify the contents of a rubric.
- Read the `status` (`practice`, `no-match`, `clarify`, `not-due`) plus `reviews`, with a short reason and target when applicable. Contradictory or invalid input throws a `TypeError`.

This is a newly written standalone interpretation of the revision system's evidence rules, not a drop-in replacement or a verified match for the private app. No answer marking, question generation, persistence, full course library, hosted integration, or claim of grade gains. The caller owns assessment accuracy, completeness of context labels, and persistence. The current priority policy can defer new content when fixes dominate; a mixed-practice policy is a separate feature, not implemented.

## 4. Reproduce the checks and report issues

The [tests](engine.test.mjs) exercise the real demo entry point, evidence quality, elapsed time boundaries, contradictory input, and ranking. Verified in a clean four-file copy: 12 tests passed, with both demo recommendations reproduced. Independent feedback has not been collected.

Candidate allowlist: this README, `engine.mjs`, `demo.mjs`, `engine.test.mjs` and `LICENSE`. All code, examples and tests in this directory were newly written for this standalone candidate; the only runtime dependency is Node.js. The standalone candidate files listed here are covered by the [MIT License](LICENSE). It does not apply to the separate full Revision Board application. To report a problem, open an issue with a minimal fictional example and the Node.js version. Please do not include personal study records.
