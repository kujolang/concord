# Concord task generation performance

The pass compared main at 8391bf32b7b808dd7bfb97011a16cb0c572f5d8a with implementation d1b2f002c7a418dc8bfe282083202f2417a049f8. Concord scans committed and local project artifacts without executing them and renders findings as ordered task cards.

| Finding | Evidence | Resolution |
| --- | --- | --- |
| P1, task ranking and rendering | The old renderer scanned the ordered prefix for every finding and copied that array for severity insertions. It also appended each card line to the complete accumulated report. | Group by the five existing severity weights, preserve input order inside each group, and join separately rendered cards once. |

The paired workload generated a 263,603-byte report from 600 synthetic drift findings cycling through low, medium, high, critical, and unknown severity. Three alternating runs on macOS Intel with Kujo 1.10.0 measured task generation after fixture creation. Baseline samples were 4,599, 4,907, and 5,344 ms. Candidate samples were 1,689, 1,742, and 1,778 ms. The median fell from 4,907 to 1,742 ms, a 64.5% reduction. All six reports produced SHA-256 69a24d3b74047a438e76c1b0f903ddcf05bc89bcbcac22e8d83f419e42fb27fa. The independent benchmark source and raw samples are in the workspace performance evidence directory.

The renderer keeps task IDs, tie order, fallback severity ordering, escaping, headings, and whitespace. The changes operate on findings already produced by the scanner. File admission, subprocess and network behavior, and configuration are outside the changed path. No dependency, generated asset, or model call was added. Memory and token usage were unmeasured.

KUJO_RUNTIME_BIN set to the published Kujo 1.8.1 executable and `node scripts/verify-native.mjs` passed both VM and interpreter, including the negative control and CLI contracts. The baseline passed 106 assertions and the candidate passed 107. The added case covers mixed severity, ties, and unknown values. `git diff --cached --check` passed.
