---
name: blobby-quiz-curator
description: Research, write, verify, and package English Blobby Field Notes reading cards and optional quiz questions about AI concepts and agent development. Use to create or refresh a Blobby pack, check its claims, or retire outdated cards.
---

# Blobby Quiz Curator

Read `main/field-notes.json` as the working pack and format example.

1. Prefer primary sources, such as a specification, documentation, release
   notes, or an engineering write-up. Look for useful developments from the
   past six months, but prefer a durable technique over a fleeting trend.
2. Read the actual source before writing. Teach one concept, a practical example,
   and a tip. Name the product and preview status when a claim depends on them.
3. If a question helps, add three distinct plausible answers and one correct
   answer. Give the same plain-language takeaway to readers who answer
   correctly, answer incorrectly, or skip. No timer or accuracy-based reward.
4. Record the source title, HTTPS URL, and exact date checked. Summarize in your
   own words. Do not copy prompts, titles, or content from the user's work.
5. Keep existing card IDs stable. Never reuse a retired ID. Increment the pack
   version and set the generation date. The device uses card positions for
   offline progress, so append cards in the bundled pack without reordering or
   removing existing entries until the firmware stores progress by ID.
6. Run `python3 skills/blobby-quiz-curator/validate_pack.py main/field-notes.json`.
   Review the title, longest choices, and takeaways at 240 x 320 before release.
   Hand the reviewed pack and a source summary to the maintainer. Do not publish
   or flash from this workflow.

Write in plain English. Use printable ASCII only. Schema 1 allows 1-16 cards
in the bundled 32 KiB pack. Title: 22 characters. Body including the example:
360. Tip: 80. Question: 90. Each choice: 32. Takeaway: 170. The current firmware
requires a quiz and takeaway for each bundled card; omit neither until it can
display reading-only cards.
