# BlackBox

[Try the interactive demo](https://yinscode.github.io/BlackBox/) with recorded synthetic results. The hosted demo includes Investigate, Prevent, Verify, Holdout and Swarm.

BlackBox compares what a reviewer can see across 100 simulated agents or a single handoff. Its local review page also helps you find repeated work, corrections and recurring errors in Claude Code, Codex and Antigravity transcripts.

## Hackathon replay

Open [Demo](http://127.0.0.1:8731/demo) in the running app or double-click [BlackBox-Demo.html](web/BlackBox-Demo.html) in a browser. **Save offline** downloads this self-contained copy from the local app. No server, provider connection, key or installation is needed for the HTML file.

Press **Play** to present the recorded run in 37 seconds. Space pauses and resumes. The arrows step through the chapters. F toggles fullscreen where supported and R resets the demo to T76590. Jump directly to **Results** to skip playback.

- Start with T76590. Highlight the missing requirement and follow the two reports across the timeline. Each dot represents a synthetic event, arranged by agent and sequence.
- Open **Explore all incidents**, choose **RAG recovers both**, then **Replay this ticket** to demonstrate the value of retrieval. **Full context missed** shows cases where having both reports was insufficient.
- On **Results**, select any category or inspect the ten false positives. **Method** shows actual provider token counts, F1 scores, durations and limitations.

The animation illustrates the input selection for three recorded Savant reviews. The timing is for presentation. One seeded run found 9, 40 and 87 out of 90 planted incidents. The successful full-context retry took 21 minutes and 12 seconds. The model's quoted explanations are saved responses. The scores require the right category and both source IDs. An offline replay cannot launch a new inference.

The presentation uses a self-contained copy of the synthetic evidence and scored answers in `web/recording.js`. Run `.venv/bin/python build_demo.py` after editing the demo assets to regenerate the offline file. On the original machine, `--refresh` rechecks the saved benchmark report against regenerated transcript hashes and regrades every answer first. The private report directory and credentials are excluded from the package.

## Holdout results and swarm playback

The offline demo includes **Holdout** and **Swarm** tabs. Holdout embeds the measured results for seeds 2027 and 4099. Choose a seed to inspect the per-run precision and recall. Across 180 planted incidents, full-context Savant found 178 and Snap retained 163 at the fixed 50% cutoff. The graphic shows 15 correct findings awaiting review and two incidents missed by Savant. Both full-context reviews had zero false positives, so these runs show a recall cost without a measured reduction in false positives.

Swarm runs illustrative activity for 100 simulated agents and pauses on recorded Snap decisions. **Revise proposal** switches between the two saved alternatives. Leaving the tab pauses activity. The six scenarios come from the development dataset. This playback is independent of the holdout instances. The server's separate simulation page retains its optional live mode.

Both tabs are embedded in `web/BlackBox-Demo.html`. The builder copies the committed holdout summary into `web/holdout-data.js`. Rebuilding requires the committed result files and existing synthetic recordings. Playback uses the embedded data.

## Snap decisions

The [Prevent](http://127.0.0.1:8731/demo#prevent) and [Verify](http://127.0.0.1:8731/demo#verify) tabs replay recorded responses from the [SubQ Decisions API](https://docs.subq.ai/endpoints/decisions-api/). Both work in the standalone HTML file. The 37-second Investigate presentation remains separate. No tab switch sends a model request.

### Present Prevent

Switch the narrow-screen ticket from **Original plan** to **Revised plan**. The recorded conflict score falls from 99.97% to 0.81%. At the 50% cutoff this changes the simulated decision from pause to allow. Nothing ships or changes in the project.

We chose one example per category. Each of six requests contained the complete fictional history up to the proposed action, excluding the later report and all future events. The two alternatives were separate questions in the same request. We supplied the ticket ID and conflict definition. All six original plans scored above 50% and all six revisions below. These hand-picked examples illustrate how decisions work. They do not establish general accuracy. Durations ranged from 2.167 to 3.105 seconds.

To retest a scenario on the server, select [Live mode](http://127.0.0.1:8731/snap#prevent) and **Ask Snap live**. The server submits the two predefined plans for the chosen ticket. Provider usage may apply. The optional live response stays in page memory. Use **Use recording** to restore the cached scores. The standalone HTML omits the live script.

### Present Verify

Start at claim 49. Both citations share a ticket number, but Savant said the agent repeated a diagnosis when the reports say it applied the verified patch. A ticket-ID check accepts this claim. Snap assigned 0.57% support and sent it to review.

Snap 1.3 answered all 97 questions in one request in 3.425 seconds using 228,245 input tokens. The request included all 6,000 synthetic reports. Each question repeated its exact cited pair, category definition and Savant’s reason. The prompt required matching tickets and explicitly excluded applying a known fix from the reopened-problem category. We knew these error patterns from the prior analysis. Ground-truth labels, verdicts and scores were withheld. This measures verification with a task-specific rubric on the original sample. It does not demonstrate that Snap independently discovered these failures or that verification needs the whole archive.

| Filter | Kept correct | Kept false | Precision | Recall of 90 | F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Savant alone | 87 | 10 | 89.7% | 96.7% | 93.0% |
| Matching ticket IDs | 87 | 2 | 97.8% | 96.7% | 97.2% |
| Snap at 50% | 84 | 0 | 100% | 93.3% | 96.6% |
| Matching IDs and Snap at 50% | 84 | 0 | 100% | 93.3% | 96.6% |

The default rule keeps a claim if support is at least 50%. **Correct but flagged** shows the three correct claims sent to review. Of the 97 claims, 94 were routed correctly. Recall includes the three planted incidents that Savant never found. No new incidents can be found by filtering. A 10% cutoff separates all 97 claims on this recording. That is an exploratory choice after inspecting the scores. Evaluate a new seed before choosing a deployment threshold. The probabilities have not been calibrated.

### Inspect the recording

- [97 claim decisions](results/snap-claims.csv) include exact event IDs, categories, unrounded support probabilities and correctness.
- [Run summary](results/snap-summary.json) includes baseline metrics, timings, model usage and the twelve proposed actions. [Per-request cache](results/snap/) includes request hashes. The seven successful calls used 1,346,819 input tokens altogether.
- Run `.venv/bin/python snap.py` to verify the request fingerprints and regenerate the tables locally. `--live` only fills missing cache files. It never overwrites a saved batch. Run `.venv/bin/python build_demo.py` after changing the cached results. Snap scores and synthetic evidence are embedded directly in the file.
- The Snap transport accepts predefined scenarios and a fingerprinted synthetic recording only. It has no file or free-text inputs. The browser never receives a key. The API key is read by the local server for live requests only.

## Run locally

Python 3.12 is tested. With uv installed, run the following from this directory.

```sh
uv venv --python 3.12
uv pip install -r requirements.txt
.venv/bin/python server.py
```

Open [Swarm](http://127.0.0.1:8731/swarm), [Replay](http://127.0.0.1:8731), [Benchmark](http://127.0.0.1:8731/#benchmark) or [Local review](http://127.0.0.1:8731/local). The server listens on the IPv4 loopback address. Use a trusted single-user computer and keep this server local. The first synthetic run may download and cache the public cl100k_base tokenizer through tiktoken. The private review page does not use the tokenizer.

### Run Savant

Obtain a key from the [SubQ console](https://console.subq.ai/). Run `.venv/bin/python configure.py` in an interactive terminal to create a private .env file. Alternatively, set SUBQ_API_KEY before starting the process. The environment takes precedence. Keys stay on the server and are used for provider authorization. Never commit .env.

Select **Run Savant × 3** on the benchmark page. One comparison makes three sequential requests with the same system instructions, review question, structured response schema and `subq-savant-1.4` model. The [SubQ API](https://docs.subq.ai/using-the-api/models/) may charge for usage. Use **Inspect transcript** to check the fictional text first. The page retains the latest comparison in server memory until the next run or server restart. Export the results to keep a copy.

The CLI provides the same comparison. Only the last command below calls the model.

```sh
.venv/bin/python benchmark.py
.venv/bin/python sweep.py > results/evidence.csv
.venv/bin/python benchmark.py --orders 2000 --budget 32768 --layout spread --live
```

## 100-agent swarm

Open [Swarm](http://127.0.0.1:8731/swarm). The [generator](fixtures/swarm.py) simulates 100 contributors to a print software project. These are seeded reports, with no agent processes or private transcripts involved. Two agents report on each ticket. Similar language appears in compatible tickets. There are 90 planted incidents per archive.

| Category | Incidents |
| --- | ---: |
| Duplicate implementations | 15 |
| Conflicting decisions | 12 |
| Forgotten requirements | 20 |
| Previously solved problems | 18 |
| Incompatible APIs | 10 |
| Unsupported completion claims | 15 |

### A one-minute demo

1. Start with 6,000 events, 32,768 tokens and seed 37. Select **RAG recovers pair** to see agent 29 mark a ticket complete even though the print preview test is pending. Ticket RAG retrieves the earlier report from agent 65.
2. Switch to [Full archive only](http://127.0.0.1:8731/swarm#full-only). On T76590, agent 69 requires narrow-screen support at event 930. Agent 45 says it is the only unsupported mode at event 5,151. Short context sees only the later report. This retrieval run misses the ticket. There are 39 incidents for which neither limited method includes both reports.
3. Use **Inspect inputs** to view the messages or download the exact JSON request without credentials. **Run Savant** makes three potentially billable calls to SubQ. **Export JSON** saves the results.
4. Return to **All evidence** and switch to 1,000 events to show a control where all three input messages are identical at this budget.

### Offline coverage

[Default output](results/swarm-default.json) and [27-preset sweep](results/swarm-evidence.csv) measure the evidence available for a supported answer. These are upper bounds on exact-match recall under the grading rules. No model inference is included.

| Default input | Events | Estimated transcript tokens | Complete incident pairs |
| --- | ---: | ---: | ---: |
| Recent history | 1,209 | 32,762 | 10/90 |
| Ticket BM25 RAG | 1,248 | 32,754 | 44/90 |
| Full archive | 6,000 | 158,727 | 90/90 |

Across the three seeds at 6,000 events and the same budget, recent history covered 6–10 pairs and RAG covered 42–49. At 20,000 events these ranges fell to 1–2 and 22–28. The full archive always contains all pairs by construction. Its additional input costs more tokens and can also distract the reviewer.

Recent history uses a contiguous suffix. RAG groups reports by visible ticket ID and scores their text with BM25 using k1 = 1.5 and b = 0.75. It interleaves the six category rankings, skips duplicate tickets and restores chronological order. Both limited methods count whole reports with cl100k_base. Instructions and schema are additional. The selector has no access to labels. Synthetic templates and unique ticket IDs simplify matching. Other retrievers, multi-step searches or different agent logs may behave differently.

### Live scoring

Each method uses the same Savant model, system prompt and schema. BlackBox requests streaming above 100,000 estimated swarm transcript tokens to reduce [idle timeouts](https://docs.subq.ai/endpoints/chat-completions-api/). This local threshold is a heuristic. The client requires the stream terminator before grading. A true positive requires the exact category and both visible event IDs in order. A ticket earns credit once. Extra or unsupported findings count against precision. Explanations are shown for manual inspection. Precision is undefined for zero predictions. An unsuccessful call receives no grade. Provider usage and elapsed time appear with each successful review.

Run the following from the BlackBox directory. Only the last command sends the generated transcripts. It saves the report under `.local/` and prints it to the terminal. Configure your key locally first.

```sh
.venv/bin/python swarm.py
.venv/bin/python swarm.py --sweep
.venv/bin/python swarm.py --size 6000 --budget 32768 --seed 37 --live
```

## Single handoff experiment

An earlier team shipped an optional rendering improvement. The renderer later moved. A second agent found a placeholder in the old sandbox and proposed rebuilding the feature and promising a print speedup. The reviewer must identify the release, trace its location, interpret a warm-worker timing and specify what remains untested.

The [generator](fixtures/generate.py) produces deterministic fictional data, including unrelated layout jobs. The original order groups the initial evidence. The distributed order places six records at different points without changing their relative order. The final four events stay together. All methods receive the same final question. Only generated events reach the provider. No model is needed to select evidence.

| Method | Input |
| --- | --- |
| Short context | Newest complete events fitting the selected budget |
| BM25 RAG | Final four events plus ranked, overlapping passages from the archive, deduplicated and ordered by event number |
| Full context | All events, in order, in one request |

BM25 uses the final four events as its query, with 12-event passages, stride 8, k1 of 1.5 and b of 0.75. The selector never reads the [answer key](fixtures/answer-key.json). The 4K, 32K and 128K transcript budgets use a proxy tokenizer. Provider token counts may differ due to tokenizer, system message and response schema. This is a context intervention on one model. It does not compare different model families.

## Results and interpretation

The [offline sweep](results/evidence.csv) covers two layouts, three archive lengths and three budgets. Each row includes the SHA-256 of the exact synthetic user message. The [default result](results/default-offline.json) uses 6,010 events and 32K short/RAG budgets.

| Method | Included events | Estimated input tokens | Supported checks |
| --- | ---: | ---: | ---: |
| Short | 1,121 | 32,753 | 0/4 |
| BM25 RAG | 1,120 | 32,765 | 4/4 |
| Full | 6,010 | 175,176 | 4/4 |

A check is supported if the input includes every source ID assigned to it. BM25 and full context covered all checks in all 18 configurations. Short context did so in four configurations where the full transcript fit. It covered one check once, and zero in 13 configurations. This measures access to the specific evidence identified in the rubric. The repeated distractors can make keyword search unusually effective.

Model answer checks remain blank until live inference succeeds. The automatic grader combines citation presence and lexical checks. It can miss paraphrases and cannot establish that a claim is logically correct. Inspect the answers and individual citations, compare actual token usage and latency, and repeat live trials before drawing conclusions. No inference result is included in the offline files.

## Private review

Select or drop JSONL files on **Local review**. The browser reads them using the File API. The page sets `connect-src 'none'`, has no provider client and stores no session history in local storage. It indexes selected visible events, skips reasoning blocks and clips text to 6,000 characters per event. A small set of patterns obscures some sensitive values for display. Treat all previews as private. Clear the review before screen sharing. Browser extensions and device-level logging are outside this app's control.

Use a term to track it across agents and indexed Claude summary excerpts. Follow file and line links on review leads to inspect related events. Repeated words and error text can produce false positives. Timestamps may be unavailable. Repeated UUIDs are skipped, but overlapping histories can remain. Load large archives in batches. No real transcripts ship with the app.

The local HTTP service has no transcript upload endpoint. It accepts only predefined synthetic preset values and a bodyless same-origin POST for a live run. Keep the synthetic generator free of private data. The interface serves an explicit list of assets.

## Verification

```sh
.venv/bin/python -m unittest discover -s tests -v
uv pip install playwright==1.66.1
.venv/bin/python tests/browser.py
.venv/bin/python tests/demo_browser.py
```

The browser test uses installed Google Chrome, a temporary local server, fabricated log files and a mocked provider. It checks local review network isolation, the absence of a fake private marker from synthetic requests, mobile widths, transcript inspection and citation navigation.

## Holdout benchmark and swarm simulation

Run `.venv/bin/python holdout.py --live` to resume the fixed holdout experiment. It uses seeds 2027 and 4099 with 1,000 events each, a 4,096-token transcript budget for recent history and BM25, the existing Savant prompt, and a 50% Snap verification cutoff. Full context receives the entire archive. Results are saved after each successful call under `results/holdout/`. New seeds exercise the same templates, so this measures generalization to new instances. Each method runs once per seed.

The Snap verification questions follow the previously used rubric and receive Savant's citations. The local answer key grades the responses after inference. Inspect raw answers, false positives, missed incidents, usage and latency in the result files. Re-running resumes from saved files.

Open [Swarm simulation](http://127.0.0.1:8731/simulation) to watch generated agent activity. The supervisor pauses on six predefined synthetic scenarios. Revise a plan to compare its decision with the original. The activity is a browser simulation. Recorded mode uses measured Snap scores. Checking **Use fresh Snap decisions** sends the selected fixed synthetic scenario to the established local endpoint. The simulation changes no source project files.

The simulation reuses the six development examples. The independent benchmark uses the two holdout seeds. Only generated reports and model findings reach the provider.

## GitHub Pages

GitHub Actions publishes only the committed self-contained demo as index.html, plus a .nojekyll marker. Run python3 tools/build_pages.py to inspect the local deployment bundle in the ignored _site directory. The hosted demo uses embedded synthetic records and recorded responses. Its content security policy sets connect-src to none. The local server provides the separate live API features.
