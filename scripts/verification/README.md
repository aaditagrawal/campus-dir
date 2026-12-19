# Bounded checks for the campus directory

TLA-ts 0.0.22 found **22 failing states across six invariants** on the original implementation. The same nine models found none after the fixes. This is a safety check of selected behavior, not a proof of the entire directory.

## Reproduce both runs

Run from the root of a checkout of the PR with Bun and Node on `PATH` (tested with Bun 1.4.4 and Node 26.15.1). The first commit, `1e5a518`, adds the checker and regression tests to `f501356` without changing the code under test. Use a second worktree so the original implementation runs with the exact same contracts as the fix.

```sh
git worktree add --detach ../campus-before 1e5a518
(cd ../campus-before && bun install --frozen-lockfile)
(cd ../campus-before && bun run verify)                         # exit 12
(cd ../campus-before && bun test scripts/verification)         # 7 failures
(cd ../campus-before && TZ=UTC bun scripts/perf/restaurant-hours.ts) # exit 1

bun install --frozen-lockfile
bun run verify                                                 # exit 0
bun test                                                       # 14 pass
TZ=UTC bun scripts/perf/restaurant-hours.ts                     # exit 0
TZ=Asia/Kolkata bun scripts/perf/restaurant-hours.ts            # exit 0
```

`bun run verify` runs `tla <file> -noTE -deadlock -continue` for each model. `-continue` enumerates further violating states after the first. `-deadlock` disables deadlock checks because bounded scenarios end intentionally. No fairness or liveness claim follows. Each search exhausted its queue on both runs, with 1,528 generated and 505 distinct states summed across independent models. Counts include path history in the order models.

| Model         | Inputs and property                                                                                              | Generated / distinct / depth | Failures before → after |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------: | ----------------------: |
| `theme`       | `parseTheme`: null, light, dark, system and other                                                                |                   26 / 5 / 2 |                   0 → 0 |
| `random`      | `makeRandom`: nine seeds, first four draws stay strictly between 0 and 1                                         |                 352 / 36 / 5 |                   4 → 0 |
| `order-empty` | Saved and published order, initially empty                                                                       |                202 / 202 / 6 |                   4 → 0 |
| `order-ab`    | Same, initially A then B                                                                                         |                202 / 202 / 6 |                  10 → 0 |
| `notify`      | One local save, remote rename before flush, storage event before or after flush                                  |                   12 / 9 / 5 |                   1 → 0 |
| `denied`      | Storage blocked at flush, restored before the next edit                                                          |                    4 / 4 / 4 |                   1 → 0 |
| `reflect`     | Global or shadowed × get/apply/set × dot, string, static or dynamic template                                     |                 577 / 24 / 2 |                   2 → 0 |
| `search`      | Eight queries before and after fuzzy load: directory links only, ≤10 hits, none for blanks                       |                 145 / 16 / 3 |                   0 → 0 |
| `hours`       | Seven daily extrema over 10,080 IST minute starts: positive delay, no sleep past the next status or label change |                    8 / 7 / 7 |                   0 → 0 |

## Every failing trace

Source lines below refer to `1e5a518`. These map TLA-ts `ProgramCode` actions to the original TypeScript, not to the generated TLA+ line numbers.

For `retainsSaveOrder`, read each path left to right. `a` and `b` toggle that item (`src/lib/favorites-store.ts:145–153`), and `!` flushes (`352–376`). The models permit four actions and a final flush. A repeated flush with no pending write is a no-op. Removing then saving should put that item last. The old log retained the position of the first edit, and replaying `Map.set` reused positions already on disk (`315–327`).

| Initial order | All failing paths                                                                    | Expected → observed |
| ------------- | ------------------------------------------------------------------------------------ | ------------------- |
| Empty         | `aaba!`, `abaa!`                                                                     | BA → AB             |
| Empty         | `babb!`, `bbab!`                                                                     | AB → BA             |
| AB            | `aa!`, `aa!!`, `!aa!`, `aaaa!`, `aa!!!`, `abba!`, `baba!`, `bbaa!`, `!aa!!`, `!!aa!` | BA → AB             |

The remaining eight failures are:

1. `collectionSeesMergedNames`: hydrate A, save B, another tab renames A without changing its ID, then flush before receiving the storage event. Disk and the store contain the updated name, but the collection subscriber still sees the old one. The ID-only signature misses the change (`src/lib/favorites-store.ts:309–312, 362–375`).
2. `keepsKnownItems`: hydrate A, save B, then block storage during flush. The read exception becomes `[]`, the store drops A and publishes B alone, and the write fails. Disk still contains A (`src/lib/favorites-store.ts:247–263, 315–327, 352–376`). The model also checks recovery after saving C.
3. `nonzeroXorshiftState`: `choose(5)` selects `0xfc001fff`. The first mix sets all 32 bits. The signed shift copies the sign bit, so the XOR clears the state. Draws 1, 2, 3 and 4 all return zero: `choose(5)` followed by zero, one, two or three `advance` actions (`scripts/perf/harness.ts:9–18`).
4. `exactlyGet`: `call("get", "template", true)` resolves a global `Reflect` call with a static template key. The computed branch recognizes only a string literal and misses the diagnostic (`tools/oxlint/anti-slop/shared/reflect-method.ts:29–34`, `rules/no-reflect-get.ts` under the same plugin).
5. `exactlyApply`: `call("apply", "template", true)` takes the same branch and misses `rules/no-reflect-apply.ts`. Dynamic templates and locally defined `Reflect` must stay unreported.

Separately, the UTC benchmark reported **5,670 false misses**. At Sunday 00:00 it passed midnight UTC (05:30 IST) to the scheduler while comparing against the midnight IST schedule. The first discrepancy was 30 minutes later. `scripts/perf/restaurant-hours.ts:160–174` now anchors the week to IST. The app scheduler did not have this defect.

## What the models execute

The theme, random and Reflect models call the TypeScript functions. Reflect uses minimal ESTree and scope fixtures; the regression test also runs the actual Oxlint plugin. The store models embed the checked-out module with its `export` modifiers removed, supplying a one-key memory store, a timer handle and inert event registration and logging. They call the real subscription, mutation, merge and flush functions. Runtime tests drive the registered `pagehide` and `storage` handlers on fresh module instances.

Search and hours are **observation models**: Bun executes the real JSON-backed modules, and the checker explores finite tables of their results. This checks neither search ranking nor the correctness of the published hours themselves. The weekly scan uses fixed IST, whole minutes and the checked-in data.

Each store operation runs in one turn. A remote write can precede a flush, but two writers interleaving inside read/modify/write, browser scheduling and crashes are outside the models. So are arbitrary payloads, other input sizes, the React and Next.js lifecycle, service workers, the other lint rules and the remaining scripts. The models do not guarantee persistence while storage remains blocked.
