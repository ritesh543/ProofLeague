# ProofLeague V3

A builder competition app on GenLayer StudioNet. Projects are judged for usefulness, working features, code quality, and usability. Documentation and green CI are supporting evidence, not automatic points. No entry fees or prizes; wallets use test GEN for network fees only.

[Open ProofLeague on GitHub Pages](https://ritesh543.github.io/ProofLeague/). No sign-in or wallet needed to browse.

## Review process

1. The host publishes the challenge goal and picks **two distinct reviewer wallets**. The goal, reviewers and rubric are fixed. Hosts and assigned reviewers cannot enter their challenge.
2. Entrants paste a GitHub source-file permalink at a full commit ID and add an optional public HTTPS demo. Source must be readable text and at most 128 KiB. A wallet or repo can enter only once.
3. Entries close, and a StudioNet transaction fetches and hashes the exact source file. GenLayer validators independently retrieve the same GitHub evidence through strict equality. This does not run the repository or prove all of it is correct.
4. Each assigned reviewer inspects the exact version and the main demo flow, rates the four categories, records the reason for each, and references a line in the verified file. Without a checked demo, working product is capped at 12/30 and usability at 8/15.
5. The contract averages the two scorecards, retains ties, and records the leaderboard. Missing source or either review means no ranking for that entry. A challenge with fewer than two rankable entries has no winner. Submission closes after 24 hours; all reviews must arrive by 48 hours after creation.

| Category | Max | What to look for |
| --- | ---: | --- |
| Usefulness | 30 | A real user problem and a concrete fit to the challenge |
| Working product | 30 | The main user task is demonstrably finished, with clear limits |
| Code quality | 25 | Readable implementation, reasonable error paths and meaningful tests |
| Usability | 15 | A first-time user can complete the main task without help |

The UI does not show the first scorecard while a second review is still pending; reviews are not secret on chain. Separate wallets do not prove separate people. The challenge trusts the host’s reviewer selection; scores are judgments, not an audit. The live demo is a separate reviewer observation; the contract does not prove the demo was built from the pinned commit. The shipped sample uses two disposable QA reviewer wallets controlled for test, not outside participants.

## Develop and verify

```sh
npm ci
npm run build
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
node scripts/check-v3.mjs verification/studionet-v3.json --live-source
```

Serve `dist` with a static server. Wallets use Reown AppKit and a compatible StudioNet provider; browsing is possible without a wallet. The browser-wallet fallback handles a connector initialization error.

- `contracts/proof_league_v3.py` is the active contract; `contracts/proof_league.py` is V2 archival source.
- `node scripts/studionet-v3.mjs /absolute/private/output verification/project-review-fixture.json` reproduces the no-prize demo with disposable test wallets. Never share the private output directory. Only its public `studionet.json` report may be published.
- `verification/studionet-v3.json` records the exact deployed code digest, fixture board and transactions.
- V2 remains a read-only view via **Old scoring archive**. V2 documentation scores are not comparable with V3 project-review scores. `PORTAL.md` contains submission copy.
