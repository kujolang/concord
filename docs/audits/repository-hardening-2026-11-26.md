# Concord hardening, 2026-11-26

Reviewed baseline `f8812e7` across the CLI, artifact discovery and parsing,
all drift categories, private snapshot preflight, report output, and both
verification workflows.

- Project artifact reads now use the runtime's bounded rooted file API.
  Manifest entry selection admits regular project files. Directory discovery
  applies the native entry limit before collecting candidates and visits
  each canonical directory once. Spec discovery uses the same entry ceiling.
  The CLI reports incomplete discovery for an external discovery root or a
  directory that exceeds the limit.
- CLI reports use an atomic write with overwrite enabled. The wrapper runs
  the released runtime from the caller's directory, so relative targets and
  reports stay in that checkout. Across seven paired self-scans, removing
  the wrapper copy reduced median wall time from 866.08 to 710.25 ms with
  identical findings and severity.
- Continuous loop options parse as decimal and reject overflow. A malformed
  report or category crash records an explicit failure for that repository
  while the remaining matrix continues. Concurrent cycles serialize shared
  publication. The upstream draft index now refers to the current high and
  critical findings instead of repeating historical diagnoses.

Published Kujo 1.8.1 and local 1.10.0 passed 106 assertions in each execution
mode, the deliberate negative control, and CLI checks for relative outputs,
atomic replacement, external discovery roots, directory pagination, and
entry ceilings. The loop tests cover concurrent publication, decimal limits,
malformed JSON, category failures, and a final matrix line without a newline.
The self-scan returned exit 0 in Markdown and JSON with zero findings.
