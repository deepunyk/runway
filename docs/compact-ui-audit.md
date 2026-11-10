# Compact UI audit

Implemented in the React UI and global CSS. No commits. The game simulation, leaderboard source/styles, Vite configuration, TypeScript configuration and ignore rules were left untouched.

## Height verification status

**Pixel heights and scrolling are unverified.** This sandbox rejects the Vite listening socket (`listen EPERM`) and agent-browser cannot start its daemon. A rendered before/after content-height comparison at 390×844 could not be collected. The table below records source-level changes, not measured content heights, and does not claim that every tab passes the 1.3-screen requirement.

At 390×844, the previous shared phone panel/modal limit was **88dvh = 742.7px**; it is now **60dvh = 506.4px**, including the panel header, handle and footer. This is a CSS viewport bound, **not** a bound on scrollable content. The requested 1.3-screen content threshold is **1,097.2px**. Desktop information panels are capped at 380px wide and permit office interaction. Decisions retain a blocking backdrop and keyboard focus containment.

| Panel/modal | Before: source structure | After: source structure | Before / after rendered content height |
| --- | --- | --- | --- |
| Team / organization | Whole roster; desktop stacked management sections | People, Heads, Policies, Offices, Week tabs; five people per page | Unverified / unverified |
| Employee | Profile, growth, appointments, dismissal stacked | Separate profile, growth, appointments, employment pages; growth history paged | Unverified / unverified |
| Hiring / candidate | Every candidate on desktop; phone horizontal strip; context below | One candidate per page; separate Seats & brand tab; five brand reasons per page | Unverified / unverified |
| Market / pricing | All markets on desktop; phone one market plus context | One market at a time on all sizes; explanations on info taps | Unverified / unverified |
| Competition / marketing | Stacked with markets | Separate marketing, rival and competition tabs | Unverified / unverified |
| Leaderboard host | Shared large market modal | Hosted in the dock/sheet, under Market → Leaderboard; leaderboard internals untouched | Unverified / unverified |
| Dashboard / company stats | Metrics, advice, monthly report stacked | Stats, Advisor, Last month tabs; three advice/highlight entries per page; five metric reasons per page | Unverified / unverified |
| Inbox | Entire message history; expanded messages in the same list | Five subjects per page; opening a message replaces the list; Back preserves the list page | Unverified / unverified |
| Room | Occupants, effects, roadmap, controls, metrics, operations stacked | Separate pages for cards/controls; five occupants per page; upgrade explanations on info taps | Unverified / unverified |
| Founder focus / time | Focus, skills, roadmap, engineering and funding together | Focus, Skills & items, Roadmap, Engineering, Funding, Week tabs | Unverified / unverified |
| Founder skills | Six complete skill descriptions | One selected skill; effect details on info tap | Unverified / unverified |
| Founder items | Whole shop | Two items per page; descriptions on info tap | Unverified / unverified |
| Policies | All policies with full explanations | Three policies per page; explanation on info tap | Unverified / unverified |
| Roadmap | Three full offer cards plus owned features | Draft / Owned tabs; one offer card at a time; five owned features per page | Unverified / unverified |
| Fundraising / board | Funding stats below the founder sections | Dedicated funding tab; explanatory copy on info tap; offers use the decision dialog | Unverified / unverified |
| Office expansion | Upgrade plus every city | Separate upgrade / expansion pages; one expansion city per page | Unverified / unverified |
| Product | Idea, progress, quality, engineering, causes, audience, revenue stacked | Separate pages for each section | Unverified / unverified |
| Month story | All story lines plus five stats | Story / Numbers tabs; three story lines per page | Unverified / unverified |
| How to play | Eight long list entries | Month / Office / Career tabs with brief copy | Unverified / unverified |
| Initial company intro | Already paged story | Retained story pages; capped at 60dvh; sticky actions | Unverified / unverified |
| Return recap | All recap lines | Three lines per page; sticky return action | Unverified / unverified |
| Quarterly report | All report lines | Three lines per page; verdict and continue action retained | Unverified / unverified |
| Company ending | Score cards, full stats and history stacked | Score / Company pages; five history entries per page | Unverified / unverified |
| More menu | Expanded command list with secondary folds | Commands split into section pages | Unverified / unverified |
| Office picker | Office buttons | Shared compact shell and pinned Done button | Unverified / unverified |
| Event / policy / funding decisions | Wide typed dialog; choice explanations inline | Blocking compact dialog; effects on info taps; native choice buttons; reduced motion skips typing | Unverified / unverified |
| Delete / sell / wind down / retire / reset confirmations | Shared large modal | Blocking compact modal; sticky action row and focus containment | Unverified / unverified |

## Setup

| Step | Before | After | Height and word-budget status |
| --- | --- | --- | --- |
| Founder | 18-avatar grid, six expanded skill explanations | Single avatar row with arrows/swipe; Hacker, Hustler, Visionary, Bootstrapper cards; Customize swaps presets for six compact rows and one selected effect | Browser verification pending |
| Startup | Wrapped choice buttons, three explanations, scenario and financing details | Three horizontal icon-chip rows; one combination summary; scenario/financing details on info tap | Browser verification pending |
| City | Grid of full city descriptions and tradeoffs | Swipe/arrow carousel, skyline motif, four meters, brief identity and living cost; tradeoffs and meter definitions on info tap | Browser verification pending |

Hacker, Hustler and Visionary each allocate all 12 extra skill points ($3,000 savings). Bootstrapper spends six and saves the other six ($21,000 savings). Customize uses the existing 12-point and level-1–5 rules. Primary setup actions remain in sticky footers. The recent title and numbered progress-header styling is retained in a smaller layout.

## Changed files

- `src/index.css`: compact dock/sheet geometry, stat chips, carousels, setup spacing and readable panel typography.
- `src/ui/Career.tsx`: three compact setup decisions and founder presets.
- `src/ui/bits.tsx`: shared docked/blocking dialogs, tabs, info disclosures and list paging.
- `src/ui/World.tsx`, `src/ui/panels.tsx`: panel composition, office interaction, compact help and modal sections.
- `src/ui/Team.tsx`, `src/ui/EmployeeStory.tsx`: candidate comparison and paged team history.
- `src/ui/Market.tsx`, `src/ui/Dashboard.tsx`, `src/ui/Inbox.tsx`: section tabs, compact metrics and paged content.
- `src/ui/FounderSkills.tsx`, `src/ui/Policies.tsx`, `src/ui/RoadmapDraft.tsx`, `src/ui/RoomInfo.tsx`: progressively disclosed details and smaller pages.
- `src/ui/Onboarding.tsx`, `src/ui/DialogBox.tsx`: compact story/product sections and accessible blocking choices.

## Verification

- `npx tsc -b`: source compilation reached the cache write, which failed because `node_modules/.tmp` is read-only. The same app and node configurations passed through temporary extending configs using `/tmp` build-info paths: `npx tsc -b /tmp/runway-tsconfig.json --pretty false`.
- `npx eslint .`: zero errors; three Fast Refresh warnings in Dashboard, Team and panels.
- `npx vite build --configLoader runner`: passed. The runner avoids writing a bundled config cache inside read-only node_modules. Vite reports a bundle-size warning.
- Temporary server-side render smoke checks passed for founder/startup setup, founder, skills, team, candidates, market, stats, inbox, policies, roadmap, funding, product, month story, office expansion, CEO/engineering rooms and employee. A larger fixture checked 13 employees, nine candidates and 14 messages: the initial pages contain five employees, one candidate and five messages. Shared paging also checked that later records are absent from the initial markup.
- Browser interactions, city/customization transitions, focus behavior, touch gestures, actual overflow, visible word counts and screenshots remain unverified. Opening info disclosures and long generated event text can increase content height; the CSS cap alone does not prove the short-scroll target.
