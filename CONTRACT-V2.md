# ProofLeague V2 evidence rules

This is a no-prize competition on GenLayer StudioNet. Test GEN is used for network fees only. The contract never executes repository code, accepts a deposit or issues a payout.

| Signal | Points | What validators check |
| --- | ---: | --- |
| Pinned README | 20 | GitHub Raw serves the repository's exact 40-character commit at /README.md. The UTF-8 file is nonempty and its exact bytes are hashed. Entries without a valid pinned README are unranked. |
| Test declaration | 30 | The same commit's root package.json parses as JSON and declares a nonempty scripts.test. The default npm scaffold placeholder does not count. Missing or unsupported manifests get zero. This is not a test run or a claim about test quality. |
| GitHub Actions result | 50 | The official GitHub REST response is for the exact submitted run ID, repository, head repository and commit and reports a completed successful push run. A pasted URL, arbitrary documentation claim, different SHA or fork does not pass. Does not certify what the workflow did. |

A scored verdict records its per-signal results and evidence references. SHA-256 for file artifacts covers exact file bytes. The CI digest covers a canonical JSON record of run ID, repository, head SHA, event, status, conclusion and run attempt; it is not a hash of the full GitHub API body. Evidence source is GitHub, not an independent code audit. A pinned file can be unavailable later. A GitHub rerun is one reason the source may have changed after the on-chain record was made. A matching run that is still in progress and transient HTTP errors are retriable, not permanent zeros. Invalid/unsupported/missing evidence is distinct from an outage.

The host may lock after two submissions, or any wallet can close after the 24-hour submission deadline. Submissions cannot be edited or overwritten; the host cannot enter; one wallet and one repository per challenge, up to eight entries. Once judging starts, any wallet may verify. The absolute review deadline is 48 hours from creation. Once all entries are verified, or the review deadline passes, anyone may finalize. Unverified entries at the deadline are explicitly excluded, and the outcome is marked partial. The challenge is cancelled instead of publishing a winner if fewer than two submissions are rankable. Ties share rank.

A submission is a public-repository reference, not verified ownership. Distinct wallets are not verified distinct people. One ledger record shows the GitHub response validators agreed on; score is evidence completeness and run status, not app quality, secure code, CI coverage, an exploit-free product, adoption, or a mainnet deployment. Root package.json is the currently supported npm-style manifest. A successful GitHub workflow can do very little; a high score is not an endorsement.

## Commands

- Run offline state and evidence tests: python -m unittest discover -s tests -v
- Run the reproducible no-prize StudioNet demo: node scripts/studionet-v2.mjs /absolute/private/output
- Run deployment only: append --deploy-only
- The demo uses intentionally selected public repository references and independently generated test wallets. Its users are fixtures, not outside participants.
- Never distribute the disposable signer files generated in the private output path. The public report, studionet.json, is separate and includes only addresses, source digest, transaction hashes and finalized state.
