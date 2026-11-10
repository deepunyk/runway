# Startup sim — lessons from the genre's hits

Goal: a deep, thinking-heavy startup strategy game with a simple UI, for working adults. The main mode is a complete run in one 2–3 hour sitting, with pause and resume available. Runs in the browser, saves locally, free to host.

---

## 1. What the classics did well

### RollerCoaster Tycoon (1999)
- **Scenarios with a clear goal and a deadline** ("have 1,000 guests and a park rating of 600 by the end of Year 3"). Each one is a 1–4 hour challenge with a satisfying end, inside a game you could keep playing forever.
- **Guest thoughts as feedback.** Click any guest: "This ride is too intense for me", "I'm lost", "The path is disgusting". Thousands of small voices told you what was wrong without a single spreadsheet.
- **Indirect control.** You never controlled a guest. You built the park and they reacted. The fun was designing a system and watching people use it.
- **Pause and speed control**, so you could think, build, and resume.
- **Simple, readable art** that ran on modest PCs and still looks fine today. Clarity mattered more than fidelity.

### SimCity (1989, 2000, 4)
- **No win condition.** The city is the goal; players set their own targets.
- **Advisors** that explain problems in plain language ("Mayor, crime is up because police coverage is low in the east").
- **Data overlays** (pollution, land value, crime) let you *see* causes on the map.
- **Second-order effects**: the industry that raises revenue also lowers land value and drives residents away.

### Theme Hospital (1997) / Two Point Hospital (2018)
- **Humour** makes failure enjoyable instead of punishing.
- **Staff with traits** (lazy, rude, brilliant but expensive) create stories and hiring tradeoffs.
- **A campaign of levels** that each add one new mechanic, so complexity grows slowly.

### Age of Empires / Rise of Nations
- **Ages** (Dark → Feudal → Castle → Imperial) change what you can do, giving a match a clear arc.
- **Rival AI players** competing for the same resources create pressure.
- Rise of Nations added **territory** and a bigger **economic layer** (commerce, rare resources), so economic strategy mattered as much as combat.
- Limitation for our audience: a match lasts a few hours and has to be finished in one sitting.

### Civilization
- **"One more turn"**: every turn finishes something and starts something else, so there's always a reason to keep going.
- **Turn-based**, so you can stop at any moment. A single game spans several evenings.
- Victory can come in **several ways** (science, culture, domination), so different play styles all work.

### Football Manager
The closest model for our audience. It is played mostly by working adults, often for hundreds of hours on one save.
- **The inbox is the UI**: messages from staff, players, the board and the press. Easy to read, and full of story.
- **A big "Continue" button** that advances time until something needs your decision.
- **Natural stopping points**: end of the transfer window, end of the season. A season is one long session or several short ones.
- **Stories come from the numbers**: the youth player you signed for nothing becomes your captain.

### Crusader Kings / Paradox grand strategy
- **Pausable real time with speed control**, auto-pausing on important events.
- **Games last centuries in game time**, designed to be played across many sessions.
- **Character-driven drama**: people have ambitions, rivalries and loyalties.

### Frostpunk (2018)
- **Moral dilemmas with no right answer** (child labour or freezing to death?).
- **Two pressure meters** (Hope and Discontent) alongside the economy, so morale is a resource.

### Game Dev Tycoon (2012) and Kairosoft's Game Dev Story
The closest existing games in theme (running a game studio).
- **Discovery**: you learn which genre and topic combinations work by trying them. The game teaches through experiments, the way a real market does.
- **A small team you grow**, with an office that upgrades as you do.
- **Light parody of real industry history**, which players love to recognise.
- **Very simple UI**, playable in short sessions.
- Weakness: after a few runs the best strategy is solved, so replay value runs out.

### Startup Company / Software Inc. (existing startup sims)
- Show there is demand for this theme.
- Common criticism: **micromanagement** (assigning individual tasks to individual people) and repetitive mid-game play. Our opportunity is to make it about **strategic decisions** rather than clicking through tasks.

### Capitalism Lab (the hardcore business sim)
- Very deep, very respected, and **notoriously hard to learn**. Many screens of numbers. A warning about what happens when depth isn't matched by clarity.

### Minimalist strategy: Mini Metro, Islanders, Reigns, Into the Breach
- Proof that **flat shapes and a few colours** can carry very deep strategy.
- **Reigns**: a whole kingdom run through one card at a time with two choices. Shows how simple a decision UI can be.
- **Into the Breach**: shows the enemy's next move, so the challenge is pure reasoning, not guessing.

---

## 2. Lessons for our game

| # | Lesson | Taken from | How it applies |
|---|--------|------------|----------------|
| 1 | Time advances in weeks, with pause and speed control, and auto-pause when a decision is needed | RCT, Crusader Kings, Football Manager | Players can stop at any moment; nothing happens while they're away. |
| 2 | Natural stopping points | Football Manager, Civilization | **End of quarter = board meeting**: a summary screen, an auto-save, and a good place to stop. |
| 3 | The inbox is the main UI | Football Manager | Messages from the team, customers, investors and the press. As a Slack-style feed, it will feel familiar to the audience. |
| 4 | Many small voices give feedback | RCT guest thoughts | Engineers complaining about tech debt, customers in support tickets, comments on a Hacker News–style forum, Glassdoor-style reviews. |
| 5 | Indirect control | SimCity, RCT | You set priorities, budgets and hires; the team executes. No assigning individual tickets. |
| 6 | Ages that change the rules | Age of Empires | Garage → Seed → Series A → Growth → IPO or acquisition. Each stage unlocks new systems and raises expectations. |
| 7 | AI rivals | Rise of Nations | Competitor startups raise money, copy features, poach staff and cut prices. |
| 8 | Dilemmas without a correct answer | Frostpunk, Reigns | Lay off 20% or risk the runway? Take money from a predatory VC? Build the enterprise customer's custom feature? |
| 9 | Learning through discovery | Game Dev Tycoon | Product-market fit is hidden. You find it through experiments: interviews, pricing tests, pivots. |
| 10 | Advisors and "why" explanations | SimCity | Every change in a metric can be clicked to see its causes. |
| 11 | Scenarios plus sandbox | RCT, SimCity | Short scenarios with goals ("$1M ARR in 18 months", "Rescue a dying startup", "Survive a funding crash") for one or two evenings, plus an open-ended career mode. |
| 12 | Characters with traits | Theme Hospital, Crusader Kings | The 10x engineer who hates meetings; the co-founder who wants to be CEO. |
| 13 | Humour | Theme Hospital, Game Dev Tycoon | Light satire of startup culture keeps failure fun. |
| 14 | Avoid | Capitalism Lab, Software Inc. | Walls of numbers, micromanagement, and failing hours in without warning. |

---

## 3. Main mode: one complete run in a sitting (decided)

A full company, from garage to exit, is played in **one sitting of about 2–3 hours**, like an Age of Empires match. Players can still pause and resume, but the game is designed to be finished in one evening or weekend afternoon, and then played again differently.

Games that work this way: Age of Empires and Rise of Nations matches, RollerCoaster Tycoon scenarios, Frostpunk scenarios, FTL, Slay the Spire, Into the Breach, Mini Metro, and a full Game Dev Tycoon playthrough.

### Pacing
- **One turn = one month.** A run covers about 6 game years, roughly 70 turns at 2–3 minutes each.
- Stages give the run an arc, each about 30–40 minutes: **Garage → Seed → Series A → Growth → Exit**.
- Pressure rises in every stage: bigger rounds, higher expectations, stronger rivals.
- A **quick mode** (shorter timeline, starts at Seed) gives a 45-minute run for weeknights.

### A run must end
- **Possible endings:** IPO, acquisition (good or bad terms), acqui-hire, a lifestyle business, or running out of cash.
- Running out of cash ends the run but isn't simply a loss screen. It shows what went wrong and the turn where things turned.
- **End screen:** final valuation, your stake, a score, a short written epilogue ("Your CTO went on to found…"), a timeline of key decisions, and a summary card you can share.

### What brings players back ("one more run")
Taken from roguelikes like FTL and Slay the Spire, and from Age of Empires picking a civilization:
- **Different starts:** founder backgrounds (ex-big-tech engineer, second-time founder, MBA, college dropout), each with strengths and weaknesses, like civilizations in Age of Empires.
- **Different markets each run:** product type, competitors, and the economy (boom, normal, downturn).
- **Random events** from a large deck, so no two runs play the same.
- **Unlocks between runs:** new founders, markets and scenarios. These add variety, not power.
- **A local leaderboard** of best runs, plus difficulty levels.

### Pausing still works
- Auto-save every turn, so closing the tab is always safe.
- A "Previously on…" recap if you come back after a gap.
- Longer career or sandbox modes can come later; they aren't the first goal.

---

## 4. Proposed design pillars

1. **Every decision is a tradeoff.** Nothing is free; effects are often delayed.
2. **The company is people.** Employees, customers and investors are characters with opinions, not just numbers.
3. **Always explain why.** Any number can be traced back to its causes.
4. **A complete story in one sitting.** A run has a beginning, rising stakes and a real ending in about 2–3 hours.
5. **Simple surface, deep system.** A clean dashboard and inbox on top of a rich simulation underneath.

---

## 5. First playable version (proposal)

Scope: a **complete short run**, Garage → Seed → a simple exit, about 45–60 minutes. The ending is in from the start, so we can tell whether a run hooks people.

- Monthly turns, an inbox with event cards and dilemmas.
- Resources: cash, runway, team, product quality, tech debt, users, revenue.
- Hiring with simple traits; one AI competitor.
- A board meeting summary each quarter; a seed-round negotiation.
- Two or three founder types and ten to fifteen events to start, so a second run already feels different.
- An end screen with score, epilogue and decision timeline.
- Auto-save every turn in IndexedDB.

If that run is fun, we stretch it to the full 2–3 hours by adding Series A, Growth and more rivals.

---

## 6. Open questions

1. **Startup type**: fixed (B2B SaaS), or several to choose from?
2. **Tone**: realistic, satirical, or realistic with a satirical edge?
3. **Visual layer**: dashboard and inbox only, or also a small office view (as in Game Dev Tycoon) to show the team growing?
4. **Name**: a working title.
