# Independent synthetic seed benchmark

Two new seeds use the existing template generator. Each contains 1,000 reports from 100 simulated agents and 90 planted incidents. Recent history and ticket BM25 use a 4,096-token transcript budget. Full context sees every report. Each model runs once per seed. Snap keeps full-context claims with support of at least 50%.

| Seed | Method | Correct | False positives | Recall | Seconds |
| --- | --- | ---: | ---: | ---: | ---: |
| 2027 | recent | 5 | 0 | 5.6% | 52.160 |
| 2027 | rag | 32 | 13 | 35.6% | 92.960 |
| 2027 | full | 89 | 0 | 98.9% | 214.940 |
| 2027 | snap | 85 | 0 | 94.4% | 1.358 |
| 4099 | recent | 6 | 1 | 6.7% | 95.990 |
| 4099 | rag | 30 | 0 | 33.3% | 116.320 |
| 4099 | full | 89 | 0 | 98.9% | 197.340 |
| 4099 | snap | 78 | 0 | 86.7% | 1.419 |

Full-context Savant found 178 of 180 incidents across the two seeds. Snap retained 163 of those 178 findings and flagged 15 correct claims. The full-context answers contained no false positives, so these runs provide no measurement of Snap rejecting false full-context claims. The earlier development sample included false positives.

The new seeds share the original language templates. This tests new randomized instances within that distribution. The smaller archive and budget differ from the original 6,000-event demonstration. The fixed prompt and 50% cutoff were retained. A single response per method gives no estimate of sampling variance.

The local answer key was used only after inference. Raw responses, usage, request hashes and scores are in the adjacent JSON files. Snap probabilities are model scores. The threshold was fixed before these holdout calls.
