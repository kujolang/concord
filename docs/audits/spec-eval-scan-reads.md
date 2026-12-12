# Spec and Eval scan reads

The Spec and Eval checker now reads and searches each Eval candidate once when deciding whether it has named checks. It retains the indices of suites missing names and emits the existing per-Spec findings in their original order. The scan keeps the established discovery budgets, artifact validation, heuristic matching rules, finding IDs, and output schema.

The CLI benchmark used 24 Spec files and 48 Eval suites, including two empty suites. Seven runs before and after produced the same 48 findings and identical output bytes. Median runtime fell from 4,054 ms to 703 ms on the local Kujo 1.10.0 runtime. The check returned its expected findings exit code of 3. The full self-scan found zero findings.

The native verification script passed 107 assertions in both the VM and interpreter, including its negative control and CLI fixtures.
