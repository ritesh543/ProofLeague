# ProofLeague | GenLayer Portal submission

## Identity
- Project name: ProofLeague
- Contribution type: Builder → Projects
- Suggested primary tag: Developer Tools, if available
- Suggested topics: Governance and Reputation, if available; choose the closest actual dropdown labels
- Logo: `dist/mark.svg` or the supplied 512×512 PNG (Dual Track)

## Project summary
ProofLeague runs evidence-based builder competitions where two assigned reviewers assess code and working demos, and GenLayer finalizes the ranked results.

## Overview
ProofLeague helps hackathon organizers and developer communities rank shipped projects without treating README polish or a green CI badge as proof of quality. A host opens an event, participants enter a public repository at a pinned commit and an optional live demo, and the host locks the entry list. Two assigned reviewers inspect the source and demo and score usefulness (30), working product (30), code quality (25), and usability (15). The StudioNet Intelligent Contract checks the pinned source evidence, enforces distinct reviewer wallets and conflict rules, and computes the average and final rankings only for fully reviewed entries. Review scores and reasons can be inspected alongside the evidence. The public pilot uses seeded QA reviewers, and the ranking is a test result, not an independent community vote. No entry fees, bets, or cash rewards.

## How to try
1. Open the public app. No wallet is needed to inspect the finalized demo.
2. Open the V3 leaderboard and expand **Why this score?** for ClearVisit and CardRoute.
3. Compare the rubric, review reasons, and commit-pinned source evidence.
4. Check the V3 contract and the finalized ranking transaction in the StudioNet explorer.

## Expected verification outcome (reviewers only)
The V3 leaderboard shows ClearVisit at 89/100 and CardRoute at 87/100. The ranking uses two distinct host-assigned QA reviewer wallets per entry and the published 30/30/25/15 rubric. The StudioNet explorer shows the finalized ranking transaction. These are pilot scores, not community voting results. Mobile wallet signing was not verified.

## Links and evidence
- Website: https://ritesh543.github.io/ProofLeague/
- GitHub repository: https://github.com/ritesh543/ProofLeague
- StudioNet V3 contract: https://explorer-studio.genlayer.com/address/0x7dd00e1E325d63a34f0f9b9636bE77b547268DfF
- Finalized ranking transaction: https://explorer-studio.genlayer.com/tx/0xb857976c3fb29382a6739fa9e27b93aad7e2999bf921bd770cd342993b582dae
- Demo video: optional; leave blank unless a direct YouTube video or X post is available.

