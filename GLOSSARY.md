# POE2 Exchange Planner

Finds the cheapest ways through the Path of Exile 2 Currency Exchange to pay for an item, forecasts where currency values are heading, works out whether items are worth buying to salvage, and (on your PC only) marks which items from your stash are worth a price check. One word per idea: use the bold term in code, comments and page text, and none of the words under _Avoid_.

## Language

### Currencies and the market

**Currency**:
Anything the Currency Exchange trades: orbs, shards, essences, runes, omens, catalysts and liquids.
_Avoid_: item (an item is what you buy with currency), orb (only some currencies are orbs)

**Gold**:
The game's fee money. It is not a **Currency** here and has no **Value** of its own; **Gold worth** turns it into one when a comparison needs it.
_Avoid_: calling gold a currency

**League**:
The game world whose market the prices come from, such as Conquerors of Wraeclast; Hardcore and Solo Self-Found are separate leagues.

**Hour**:
One hour of the exchange history GGG publishes, the smallest piece of **Market data**.
_Avoid_: tick, snapshot, candle

**Market data**:
The **Hours** downloaded from GGG: for every **Pair**, its **Volume**, the ratio range people traded at, and **Stock**.
_Avoid_: prices, feed

**Pair**:
Two **Currencies** that trade directly on the Exchange, read in one direction: from A to B.
_Avoid_: market (for a single pair), edge, link

**Volume**:
How many units of each side of a **Pair** changed hands in one **Hour**.
_Avoid_: trades (the number of separate trades is not known)

**Stock**:
How many units were on offer on one side of a **Pair** during an **Hour** (lowest and highest seen).
_Avoid_: supply, liquidity

**Base currency**:
The unit every **Value** is counted in: the Exalted Orb.
_Avoid_: anchor, unit, reference currency

**Value**:
What one unit of a **Currency** is worth in the **Base currency**, from fitting every **Pair**'s recent trades together.
_Avoid_: price, worth, cost

**Rate**:
How many units of B one unit of A buys on a **Pair**, after the **Trading cost**. Direction matters: the A-to-B rate is not one divided by the B-to-A rate.
_Avoid_: ratio, exchange rate, price

**Ratio**:
A **Rate** written the way a player reads or types it in the game, as "1 of one currency for N of the other", with N at least 1.
_Avoid_: rate (for what the player sees), odds

**Fair ratio**:
The **Ratio** two **Values** imply, ignoring what the **Pair** actually traded at recently.
_Avoid_: mid price, true ratio

**Trading cost**:
The share of **Value** each trade gives up to the market, a setting (1% unless changed).
_Avoid_: cost on its own, spread, slippage

**Fee**:
The **Gold** a trade costs: a fixed amount per unit you ask for, paid when the order is placed.
_Avoid_: cost, tax, gold cost

**Vendor buy**:
Buying a **Currency** from a game vendor for **Gold**, such as a Scroll of Wisdom for 25 gold.
_Avoid_: purchase, shop, NPC trade

**Gold worth**:
How much **Gold** buys one Exalted Orb's **Value**, usually through **Vendor buys** of Scrolls of Wisdom (about 3,000 to 3,600).
_Avoid_: gold value, gold rate, gold price

### Paying for an item

**Item price**:
What the item costs: an amount of one **Price currency**, plus any **Gold** the listing charges.
_Avoid_: price on its own, cost, target

**Price currency**:
The **Currency** the **Item price** is set in.
_Avoid_: target, pay currency, want currency

**Holdings**:
How much of each **Currency** you have across your **Stash tabs**, plus the **Gold** you have.
_Avoid_: stash, inventory, balance

**Locked currency**:
A **Currency** in your **Holdings** that **Routes** must not spend.
_Avoid_: reserved, protected, excluded

**Shortfall**:
How much more of the **Price currency** you need than you already hold.
_Avoid_: missing, gap, deficit

**Step**:
One trade on the Exchange, or one **Vendor buy**.
_Avoid_: hop, leg, move, trade (a trade is one kind of step)

**Path**:
The order of **Currencies** a **Chain** passes through, without amounts.
_Avoid_: route, chain

**Chain**:
The **Steps** that turn one held **Currency** into the **Price currency**, never more than **Most steps** long.
_Avoid_: path, sequence

**Hub currency**:
A busy **Currency** (Exalted, Divine and Chaos unless changed) that small stacks are gathered into before the last **Step**.
_Avoid_: pool, intermediate, bridge

**Route**:
One full answer to "how do I pay?": one or more **Chains**, with their total **Fees** and **Value lost**.
_Avoid_: plan, solution, path, option

**Value lost**:
The **Value** given up across a **Route**'s **Steps**. Currency left over is kept, not lost, and a **Vendor buy** counts as a gain.
_Avoid_: loss (on the page), cost, waste, slippage

**Route choice**:
The three **Routes** shown: least gold, least value lost, and the middle ground between them. When one **Route** wins on both counts it is shown alone as the best route.
_Avoid_: cheapest route (cheapest in gold, or in value?)

**Most steps**:
The longest **Chain** you allow, a setting.
_Avoid_: max hops, depth

**Order cap**:
The most units one order can expect to get, from about one **Hour** of the **Pair**'s **Volume** (several hours in **Patient mode**).
_Avoid_: limit, max order

**Quiet pair**:
A **Pair** that trades little **Value** per hour. **Routes** leave out pairs below the minimum you set, and warn on any **Step** through a pair under 200 Exalted an hour.
_Avoid_: quiet market, dead pair, illiquid pair

**Patient mode**:
Placing orders at the **Fair ratio** and waiting for them to fill, instead of taking what recently traded.
_Avoid_: wait mode, limit orders

**Own ratio**:
A **Ratio** you typed for a **Pair**, used instead of the market's.
_Avoid_: override, custom rate, manual ratio

### Price outlook

**Price outlook**:
The section that forecasts **Values** 24 hours and 3 days ahead and gives **Tips**. It keeps the word "price" because players say it that way; everywhere else, currencies have a **Value**.

**Forecast**:
One **Currency**'s expected **Value** at a set time ahead, with its **Range**.
_Avoid_: prediction, projection

**Range**:
The band a **Forecast** expects the real **Value** to land in 8 times out of 10.
_Avoid_: confidence interval, error bars

**Track record**:
How far a **Currency**'s **Forecasts** missed when replayed over past days, next to how far "no change" missed.
_Avoid_: accuracy, skill, score

**Too jumpy**:
A **Forecast** whose **Range** is so wide, or whose move is so large, that it is not shown in cards or **Tips**.
_Avoid_: unreliable, noisy

**Tip**:
A suggested action from the **Price outlook**: turn spare **Gold** into **Currency**, or swap a **Currency** expected to fall for one expected to rise.
_Avoid_: advice, recommendation, signal

### Stash tabs

**Stash tab**:
One of the game's special tabs the page can read from a screenshot: Currency, Abyss, Breach (its Catalysts page), Essence, Delirium (Liquids), Ritual (Omens) and each Runes page.
_Avoid_: tab on its own when a page tab could be meant, view

**Tab layout**:
Where every **Slot** of a **Stash tab** sits, taken from the game files.
_Avoid_: grid, template

**Slot**:
One square of a **Tab layout**, holding the count of one **Currency**.
_Avoid_: cell, box, square

**Tab read**:
The counts the page read from one screenshot of one **Stash tab**, with unsure **Slots** marked.
_Avoid_: scan, import, OCR

**Digit shapes**:
The learned look of each digit the reader matches counts against; correcting a misread **Slot** adds to them.
_Avoid_: font, glyph set

### Salvage

**Salvage**:
Breaking an item at the Salvage Bench into **Salvage parts**.
_Avoid_: disenchant (that is selling to a vendor), recycle

**Salvage parts**:
What one item salvages into, such as 0.2 Artificer's Orb or 4 Armourer's Scrap.
_Avoid_: outputs, yields, gives, drops

**Sell currency**:
A **Currency** the **Salvage parts** are sold for. "Best" means whichever pays most for each part.
_Avoid_: target, sell target

**Kept parts**:
**Salvage parts** left over after selling in whole orbs, counted at their **Value**.
_Avoid_: remainder, change

**Break-even price**:
The most worth paying for one item, after the **Fees**, the **Gold** the item costs, and selling or keeping its **Salvage parts**.
_Avoid_: max price, worth per item

### Gear check

**Gear check**:
The page that marks items you copy in the game as worth a price check or not. It runs on your PC only (`Gear check.cmd`), never on the website.
_Avoid_: item check (that's the salvage section's "Check one item"), appraisal, scanner

**Copied item**:
An item's text as the game copies it when you hover the item and press Ctrl+Alt+C. Plain Ctrl+C copies less: no tiers, no prefix or suffix.
_Avoid_: item text, clipboard item, paste

**Copied list**:
The **Copied items** collected while the **Gear check** runs, newest first on the page.
_Avoid_: queue, history, inventory

**Modifier**:
One implicit, prefix, suffix, rune or enchant on an item, with one or more lines. Prefixes and suffixes are rolled; implicits come with the base, and runes can be swapped.
_Avoid_: mod (in page text), affix (only prefixes and suffixes are affixes), property (properties are the item's own numbers, such as Armour)

**Stat**:
A modifier line with its numbers replaced by #, such as "+#% to Cold Resistance". **Build needs** ask for stats; items have lines.
_Avoid_: mod, attribute (Strength, Dexterity and Intelligence are attributes)

**Tier**:
A **Modifier**'s rank among those that can roll on that kind of item, 1 the best: "tier 2 of 8". From the game files (`data/gear-tiers.json`).
_Avoid_: grade, level (a tier needs an item level; it isn't one)

**Roll quality**:
How much a line's **Tier** counts: 1 for the top tiers (about the best 30%), 0.6 for the middle, 0.3 for the rest.
_Avoid_: roll score, rating

**Build need**:
What one build's guide asks of a rare in one item class at one **Stage**: **Must-haves**, wanted **Stats**, minimum rolls, bases or defences, stats to avoid, or a unique instead.
_Avoid_: rule, requirement, filter

**Must-have**:
A **Stat**, or one of a group, without which a build can't use the item. Missing one rules that build out.
_Avoid_: requirement, mandatory

**Stage**:
One of a guide's gear sets, named the guide's way ("Level 1-41", "Early Mapping", "Endgame").
_Avoid_: tier, setup, phase

**Phase**:
**Stages** grouped by when they're used: levelling (`campaign` in data), early maps, endgame. Only early maps and endgame count for selling.
_Avoid_: stage, act

**Fit points**:
How well one item meets one **Build need**: each rolled line the build wants adds its **Roll quality**, each line counted once; meeting the **Must-haves** adds 0.5.
_Avoid_: score, value (a **Value** is what a currency is worth)

**Verdict**:
The **Gear check**'s answer for one item: Price check it (one build's **Fit points** reach 2.6), Maybe (1.6, or levelling only), Junk, or not judged (uniques, unidentified items, things that aren't gear).
_Avoid_: rating, grade, result

## Relationships

- A **Route** holds one or more **Chains**; a **Chain** is made of **Steps**; a **Step** uses one **Pair** or is one **Vendor buy**.
- A **Chain** follows a **Path** and may pass through a **Hub currency**.
- Every **Step** costs a **Fee** in **Gold** (a **Vendor buy** costs its price in **Gold**) and changes the **Value lost**.
- **Market data** gives each **Pair** a **Rate**; fitting all **Rates** together gives each **Currency** a **Value**.
- **Holdings** come from **Tab reads** and typing; **Routes** spend **Holdings**, never a **Locked currency**.
- A **Forecast** belongs to one **Currency**; a **Tip** compares **Forecasts** with your **Holdings**.
- An item's **Break-even price** depends on its **Salvage parts**, their **Sell currencies** and **Gold worth**.
- A **Copied item** has **Modifiers**; each **Modifier** line is a **Stat** with a **Tier**.
- A **Build need** belongs to one build, one item class and one **Stage**; **Stages** group into **Phases**.
- An item's **Fit points** against a **Build need** come from its lines' **Roll quality**; the best fit in a selling **Phase** gives the **Verdict**. A Junk **Verdict** shows the item's **Salvage parts**.

## Flagged ambiguities

- "target" meant the **Price currency** in the route code and the **Sell currencies** in the salvage code. Resolved: say **Price currency** or **Sell currency**, never "target".
- "price" meant the **Item price**, a **Currency**'s **Value**, and the downloaded **Market data**. Resolved: only items have a price; currencies have a **Value**. **Price outlook** is the one exception, as a section name.
- "plan" (code) and "route" (page) named the same thing. Resolved: **Route**.
- "cost" meant the **Trading cost**, the **Fee**, and the planner's internal score that weighs gold against value. Resolved: **Trading cost** and **Fee** only; the internal weighing is a "score", not a cost.
- "ratio" and "rate" were mixed, and two functions named after "ratio" once replaced each other, garbling a **Step**'s text. Resolved: the planner's own numbers are **Rates**; what a player reads or types is a **Ratio**.
- "tier" means a **Modifier**'s rank and, in `data/currencies.json`, a currency's grade ("greater", "perfect"). Resolved: **Tier** is the modifier one; for currencies say greater or perfect.
- "stage" and "phase" were mixed in the build research. Resolved: a **Stage** is the guide's own gear set; a **Phase** groups stages.

## Naming in code

The rules below keep names predictable for anyone (or any AI) adding code. They are about how names are built, not what the project means; the meanings are above.

**Suffixes**

| Ending | Means | Example |
|---|---|---|
| `Model` (Python: `_model`) | The definition of a shape (a JSDoc `@typedef` or a class), never one value of it | `StepModel` describes every **Step**; `step` is one, `steps` many |
| plural | A list, or a lookup keyed by id | `steps`, `values[id]` |
| `Id` | A currency or item id string | `priceId` |
| `Text` | Plain words, not escaped yet. Always pass through `esc()` before it goes in the page | `ratioText` |
| `Html` | Page markup that is safe to insert as is. Never escape it again | `stepHtml` |
| `Ex` | An amount of **Value**, in Exalted Orbs | `goldCostEx` |
| `Gold` | An amount of **Gold** | `itemGold` |
| `PerX` | An amount per one X | `goldPerEx`, `perHourUnits` |

**Other rules**

- Yes/no values start with `is`, `has` or `use` (`useVendor`).
- A function that draws part of the page is `<thing>Html` when it returns markup and `render<Thing>` when it puts it in the page.
- One name, one meaning: no file declares the same function name twice at the same level (checked by `tests/source.test.mjs`).
- New code uses the glossary terms. Older code still uses some old words; the table below says which, so a search finds both.

**Older code words** (rename when you next change that code)

| Glossary term | Older code word |
|---|---|
| **Route** | `plan` (`PL.plan()`, `toPlan`) |
| **Value lost** | `loss` |
| **Price currency** | `target`, `state.target` |
| **Sell currency** | `sellTo`, `sellTargets` |
| **Own ratio** | `overrides` |
| **Tip** | `advise()`, `adv` |
| **Track record** | `record`, `skill`, `errModel` (here "Model" means the forecast, which breaks the `Model` rule: rename to `errForecast`) |
| **Salvage parts** | `gives`, `parts` |
| **Hub currency** | `hubs` |
| **Order cap** | `cap`, `capHours` |
| **Quiet pair** | `minPerHour`, `QUIET`, and "quiet market" in page text |

**Known exceptions** (named `Text` but return markup, so they break the `Text`/`Html` rule): `routeText`, `priceText` and `salesText` in `src/app.js`. Rename them to `…Html` when that code is next touched.
