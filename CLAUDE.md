# Working on the POE2 Exchange Planner

- Read `GLOSSARY.md` before naming anything or writing page text. Use its bold terms, never the words under _Avoid_, and follow its "Naming in code" rules (`Model`, `Text`/`Html`, `Ex`, `Gold`, `PerX` endings).
- When a new idea needs a name, or a word turns out to mean two things, add or fix the entry in `GLOSSARY.md` in the same change.
- When you change code that still uses an older word from the glossary's "Older code words" table, rename it to the glossary term and drop the row.
- Run the tests before handing back: `node --test tests/*.test.mjs` (from this folder), then `python -I build.py`.
- The Gear check's build research and Build needs (`tools/cache/build-research-*`, `tools/cache/gear-needs.json`) are made from guide text: keep them in `tools/cache/` (ignored by git) and never copy them anywhere that gets uploaded.
