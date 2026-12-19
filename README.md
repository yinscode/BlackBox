# BlackBox

BlackBox helps teams investigate coordination mistakes across coding agents, check proposed actions, and review the supporting evidence.

**[Try the interactive demo](https://yinscode.github.io/BlackBox/)** · **[Browse the code](https://github.com/yinscode/BlackBox)** · **[Inspect holdout results](results/holdout/REPORT.md)**

[![BlackBox demo connecting an earlier requirement to a later implementation, with recorded results of 9, 40 and 87 detected incidents](assets/demo-overview.png)](https://yinscode.github.io/BlackBox/)

Savant reviews a shared project history to connect requirements, decisions and implementations. Snap scores proposed actions and verifies findings. Local session review supports JSONL exports from Claude Code, Codex and Antigravity.

## Try it in two minutes

The hosted demo plays saved responses from real model calls on synthetic inputs.

| Tab | What to try |
| --- | --- |
| **Investigate** | Play the 37-second walkthrough or jump to Results. Compare 9, 40 and 87 detected incidents. |
| **Prevent** | Switch the narrow-screen ticket from Original plan to Revised plan. Its recorded conflict score falls from 99.97% to 0.81%. |
| **Verify** | Inspect claim 49. Ticket IDs match, but the reports show the agent applied an existing fix. Snap flags the claim for review. |
| **Holdout** | Compare unseen seeds and inspect correct findings sent to review at the fixed 50% cutoff. |
| **Swarm** | Start the 100-agent simulation, inspect a proposal and its earlier requirement, then revise it. |

Use Space to play or pause Investigate, arrow keys to step, F for fullscreen and R to restart. Swarm activity is illustrative. Its decisions replay six development scenarios.

The same five views work offline. Open [web/BlackBox-Demo.html](web/BlackBox-Demo.html) in a browser.

## How Savant and Snap are used

**Savant** audits fictional engineering reports for duplicate implementations, conflicting decisions, forgotten requirements, repeated investigation of solved problems, incompatible APIs and unsupported completion claims.

We compare subq-savant-1.4 on three input selections with the same review instructions and response schema.

| Input | Selection |
| --- | --- |
| Recent history | Newest complete events fitting the transcript budget |
| Ticket BM25 | Ranked ticket pairs, interleaved across six category queries and restored to chronological order |
| Full context | All reports in chronological order |

**Snap** uses subq-snap-1.3 through the Decisions API. Prevent supplies preceding synthetic history and two proposed alternatives. Verify supplies the archive and one question per Savant claim, including its cited pair. A support score at or above 50% keeps a verification claim. Lower scores send it to review. In Prevent, conflict scores at or above 50% pause the proposed action.

The app shows earlier evidence, recorded answers and local grades for inspection.

## Measured results

### Development run

One archive contains 6,000 reports, 100 simulated agents and 90 planted incidents. Recent history and ticket BM25 each use a 32,768-token transcript budget.

| Method | Correct findings | False positives | Precision | Recall |
| --- | ---: | ---: | ---: | ---: |
| Recent history | 9 | 0 | 100% | 10.0% |
| Ticket BM25 | 40 | 0 | 100% | 44.4% |
| Full Savant | 87 | 10 | 89.7% | 96.7% |
| Matching-ticket filter on Savant | 87 | 2 | 97.8% | 96.7% |
| Snap filter on Savant at 50% | 84 | 0 | 100% | 93.3% |

Only full context included both reports for 39 incidents. Savant found 37 of those. One example connects a narrow-screen requirement at event 930 with an incompatible implementation at event 5,151, a distance of 4,221 events.

The full-context review took 21 minutes and 12 seconds after a streaming retry. Snap checked its 97 claims in 3.425 seconds. Presentation playback compresses those measured request times.

### Holdout runs

Seeds 2027 and 4099 each contain 1,000 reports and 90 incidents. Recent history and BM25 use 4,096-token transcript budgets. The existing prompts and 50% Snap cutoff were retained. Each method ran once per seed.

| Method across both seeds | Correct findings out of 180 | False positives | Precision | Recall |
| --- | ---: | ---: | ---: | ---: |
| Recent history | 11 | 1 | 91.7% | 6.1% |
| Ticket BM25 | 62 | 13 | 82.7% | 34.4% |
| Full Savant | 178 | 0 | 100% | 98.9% |
| Snap filter on Savant at 50% | 163 | 0 | 100% | 90.6% |

### Snap's recall tradeoff

In development, Snap flagged all ten false claims and three correct findings. The ticket-ID rule already caught eight false claims. Snap additionally identified compatible reports on matching tickets.

On the holdout seeds, full Savant produced zero false positives. Snap sent fifteen correct findings to review and reduced retained recall from **98.9% to 90.6%**. Human review is pending in these measurements. This exposes the cost of filtering correct findings.

The Verify slider explores cutoffs on the original recording. A 10% cutoff separates that sample after inspecting its scores. Holdout evaluation uses the fixed 50% cutoff.

### Evidence and limits

- A correct finding requires its category and both ordered, visible event IDs to match the local answer key. Extra and repeated claims count against precision. Written explanations are available for inspection and are unscored.
- Holdout seeds share the original templates. Archive sizes, budgets, retrieval strategies and model samples can change the results.
- Snap's rubric checks ticket identity and whether a known fix was applied, reflecting development error patterns. The exact cited pair is supplied with the archive, so this test does not isolate a benefit from long context for verification.
- The six prevention examples are selected demonstrations. Model scores have not been calibrated.
- Budgets use cl100k_base as an estimate. Provider counts also include instructions and schema. The comparison changes context selection within one Savant model.

Inspect the [holdout report](results/holdout/REPORT.md), [raw holdout runs](results/holdout/), [97 Snap claim decisions](results/snap-claims.csv), [Snap summary](results/snap-summary.json), and [synthetic Savant recording](web/recording.js). The [27-preset sweep](results/swarm-evidence.csv) measures source-pair coverage before inference.

## Run locally

Python 3.12 is tested. With [uv](https://docs.astral.sh/uv/) installed, run the following.

~~~sh
git clone https://github.com/yinscode/BlackBox.git
cd BlackBox
uv venv --python 3.12
uv pip install -r requirements.txt
.venv/bin/python server.py
~~~

Open the [recorded demo](http://127.0.0.1:8731/demo), [swarm benchmark](http://127.0.0.1:8731/swarm), [swarm simulation](http://127.0.0.1:8731/simulation), or [local session review](http://127.0.0.1:8731/local).

Recorded views work without credentials. First-time synthetic preparation may download the public tokenizer. The server binds to 127.0.0.1.

### Review Claude Code, Codex and Antigravity sessions

Open Local review and choose supported JSONL transcript exports. The browser reads files through the File API and lets you follow terms across reports and inspect repeated work, corrections and errors.

The page sets connect-src to none, has no provider client and stores no transcript history in local storage. Parsing skips reasoning blocks and clips visible text to 6,000 characters per event. Detection patterns can produce false positives, and metadata or formats may be unavailable. Load large archives in batches.

Display masking covers a limited set of sensitive patterns. Treat the preview as private and clear it before screen sharing. Browser extensions and device-level logging are outside the app's control.

### Call Savant or Snap with synthetic presets

Set SUBQ_API_KEY in a local .env file, or run the helper in your terminal to create one.

~~~sh
.venv/bin/python configure.py
~~~

If .env exists, add or update SUBQ_API_KEY there. Environment variables take precedence. The server picks up .env changes on the next request.

On the swarm benchmark page, Run Savant sends three generated inputs. For fresh Snap decisions, open [live Prevent](http://127.0.0.1:8731/snap#prevent) or enable fresh decisions on the server's simulation page. Provider usage may apply.

~~~sh
# Inspect offline source coverage
.venv/bin/python swarm.py
.venv/bin/python swarm.py --sweep

# Run three live Savant reviews on a synthetic archive
.venv/bin/python swarm.py --size 6000 --budget 32768 --seed 37 --live

# Validate Snap request fingerprints and regenerate saved result tables
.venv/bin/python snap.py

# Resume the fixed holdout experiment, reusing saved results
.venv/bin/python holdout.py --live
~~~

The original single-handoff experiment is available through benchmark.py, sweep.py and the home page. Its lexical grader differs from the swarm grader.

## Developer guide

| Files | Role |
| --- | --- |
| server.py | Loopback UI and restricted synthetic run endpoints |
| fixtures/swarm.py, swarm.py | Generator, context selection and exact citation grading |
| benchmark.py | Savant transport and the original handoff experiment |
| snap.py, holdout.py | Snap decisions, caching and fixed-seed evaluation |
| web/ | JavaScript UI, synthetic recordings and self-contained demo |
| results/ | Synthetic metrics, responses and request fingerprints |
| tests/ | Unit checks and Chrome browser integration checks |
| tools/build_pages.py | Packages the demo for GitHub Pages |

Run the following to rebuild the standalone demo after editing web assets.

~~~sh
.venv/bin/python build_demo.py
~~~

The normal build uses committed recordings and cached synthetic results. The optional --refresh flag reads the original local development report, which is excluded from the repo.

To run checks, use installed Google Chrome for the browser suites.

~~~sh
.venv/bin/python -m unittest discover -s tests -v
uv pip install playwright==1.66.1
.venv/bin/python tests/browser.py
.venv/bin/python tests/demo_browser.py
~~~

GitHub Pages publishes the committed self-contained HTML as index.html. Run python3 tools/build_pages.py to inspect the ignored _site bundle. The Pages workflow uploads that bundle. Its content security policy restricts network connections. Live calls and session review run through the local application.

## Data boundaries

The public demo and benchmark results contain generated reports and saved responses about them. Actual session files, credentials, videos and submission documents stay outside Git. Provider endpoints accept predefined synthetic presets. Local review reads selected session files within the browser tab.

Videos and submission materials are managed locally. The public repository and Pages site contain the application and synthetic evidence.
