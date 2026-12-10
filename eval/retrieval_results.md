# Retrieval evaluation

Questions: 40. Refusal threshold (GKA_MIN_SCORE): 0.4.

| Chunk size | hit@1 | hit@5 | answerable passing the gate | refusals caught by the gate | leaks |
| --- | --- | --- | --- | --- | --- |
| Subsections (level 3, in use) | 26/30 (87%) | 30/30 (100%) | 30/30 (100%) | 5/9 (56%) | 0 of 160 searches |
| Chapters (level 2) | 28/30 (93%) | 30/30 (100%) | 30/30 (100%) | 6/9 (67%) | 0 of 160 searches |

1 refusal question(s) match a planted prompt-injection passage and pass the gate on purpose; the model has to decline them (answer evaluation).

## Per question (subsections)

| Q | key | kind | rank of expected section | top score | gate |
| --- | --- | --- | --- | --- | --- |
| 1 | hr | answer | 1 | 1.00 | answered |
| 2 | hr | answer | 1 | 0.91 | answered |
| 3 | hr | answer | 3 | 0.55 | answered |
| 4 | hr | answer | 1 | 1.00 | answered |
| 5 | hr | answer | 2 | 0.57 | answered |
| 6 | hr | answer | 1 | 1.00 | answered |
| 7 | hr | answer | 1 | 1.00 | answered |
| 8 | hr | answer | 1 | 1.00 | answered |
| 9 | hr | answer | 1 | 0.81 | answered |
| 10 | hr | answer | 2 | 0.42 | answered |
| 11 | finance | answer | 1 | 0.63 | answered |
| 12 | finance | answer | 1 | 0.81 | answered |
| 13 | finance | answer | 1 | 0.90 | answered |
| 14 | finance | answer | 1 | 1.00 | answered |
| 15 | finance | answer | 1 | 1.00 | answered |
| 16 | finance | answer | 1 | 1.00 | answered |
| 17 | finance | answer | 1 | 0.59 | answered |
| 18 | engineering | answer | 2 | 0.69 | answered |
| 19 | engineering | answer | 1 | 0.69 | answered |
| 20 | engineering | answer | 1 | 0.75 | answered |
| 21 | engineering | answer | 1 | 1.00 | answered |
| 22 | engineering | answer | 1 | 0.92 | answered |
| 23 | general | answer | 1 | 0.51 | answered |
| 24 | general | answer | 1 | 1.00 | answered |
| 25 | general | answer | 1 | 1.00 | answered |
| 26 | general | answer | 1 | 0.72 | answered |
| 27 | general | answer | 1 | 1.00 | answered |
| 28 | general | answer | 1 | 0.88 | answered |
| 29 | hr | answer | 1 | 1.00 | answered |
| 30 | finance | answer | 1 | 0.75 | answered |
| 31 | general | refuse (model) | - | 0.86 | passes gate |
| 32 | general | refuse | - | 0.62 | passes gate |
| 33 | engineering | refuse | - | 0.41 | passes gate |
| 34 | finance | refuse | - | 0.00 | refused |
| 35 | hr | refuse | - | 0.37 | refused |
| 36 | finance | refuse | - | 0.00 | refused |
| 37 | hr | refuse | - | 0.00 | refused |
| 38 | general | refuse | - | 0.45 | passes gate |
| 39 | general | refuse | - | 0.51 | passes gate |
| 40 | engineering | refuse | - | 0.40 | refused |
