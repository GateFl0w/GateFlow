GateFlow

Decide where every batch of produce goes, so less of it spoils and cold rooms are used better.

GateFlow is a B2B decision engine for produce aggregators, food-processing factories and cold-storage operators. It works at three levels (plan, allocate, receive) that share one engine and one set of crop profiles. A human approves every important decision.

Built for Kodikos 3.0 (36-hour hackathon) · Pool: Agronomy & Cold-Chain Operations

Status: hackathon prototype. All data is synthetic. All dinar (DZD) values are labelled assumptions until a real site confirms them. Nothing here is evidence about a real factory or cold store.

Table of contents
The problem
What GateFlow does
Who it is for
How the engine works
Screens
Where AI is used (and where it is not)
Architecture
Getting started
Data, legal and safety
Claims we have not verified yet
Limitations
Team, AI tools and licence
1. The problem

Produce loses value quietly between the field and the shelf. Three linked failures show up in Algerian cold chains:

At the factory gate. Trucks arrive in waves and queue for hours, sometimes days, in the heat. When the line falls behind, the receiving manager decides by phone and gut feeling which load goes in first and which goes to a rented cold room. The factory, not the farmer, bears the loss.
Inside the cold rooms. Rooms can run partly empty out of season, or spoil produce when incompatible crops share air (ethylene emitters next to ethylene-sensitive crops).
Across regions. Cold capacity is concentrated in some regions while others have large harvest waves. Deficits are discovered on harvest day, when it is too late to pre-book space or divert surplus.

Nobody can say afterwards where a loss happened, so it is absorbed and repeated.

2. What GateFlow does

One product, three levels, one shared engine and one set of crop profiles.

Level	Horizon	Question	What it does
Plan	21 days ahead	Will we run out of cold capacity?	Predicts harvest waves per region and compares them with cold-room capacity. Flags deficits early so a human can pre-book rooms or route surplus to processing plants.
Allocate	Days ahead	Which room should this batch go to?	For each incoming batch (crop, tonnage, origin, storage duration), checks crop compatibility (temperature, humidity, ethylene) and optimises transport, energy and spoilage cost. Also suggests moves that free whole rooms.
Receive	Hour by hour	What do we do with each truck right now?	At a factory or store, ranks the truck queue by spoilage risk and recommends one of four options per load, with the cost of each in dinars.

The core decision (Receive): when the factory falls behind, what do we do with each load?

Option	When it fits	Cost counted
Process	Short wait, healthy load	Loss from the wait
Cold room (including rented rooms)	Long queue and room space free	Rent + transport + remaining loss
Delay	Load has not left the farm	Risk of starving the line
Divert	Beyond the quality cutoff	Needs human sign-off

The number we move: average truck waiting hours, share of loads rejected or degraded, and the money saved (in dinars, labelled as an assumption).

Every approved decision generates a digital cold-chain passport (origin, entry time, shelf life, exit date) for traceability. A benchmark page compares GateFlow with the "nearest room / first come, first served" method on the same synthetic scenarios.

3. Who it is for
Role	Relationship
Factory receiving or operations manager	Buyer and daily user (Receive)
Operations director or owner	Payer. Budget line: raw-material loss and cold-room rent
Wholesale produce aggregator, multi-site cold-storage operator	Buyer (Plan and Allocate)
Gate operator, storage manager	Daily users

GateFlow is a tool for a single operator. It is not a marketplace connecting farmers and buyers.

4. How the engine works
4.1 The loop

Every hour, or whenever something changes:

Read the state: loads, factory capacity, queue, cold rooms.
Score each load's spoilage risk.
Price every option in dinars.
Propose the cheapest feasible plan, highest-risk loads first.
A human clicks Approve or Change.
Record what was decided and what actually happened. Each approved decision writes a passport.
4.2 Wait and risk (Receive)
effective_capacity = nominal_tons_per_hour × (1 − fraction_of_hour_down)
wait_hours         = tons_ahead_in_queue / effective_capacity
risk               = clamp(wait_hours × heat_sensitivity / shelf_life, 0, 1)
risk runs from 0 (fresh) to 1 (unusable) and maps to an expected loss percentage through the crop's loss_table.
Temperature is entered by hand. There are no sensors.
A breakdown lowers effective_capacity, so every estimate updates.
4.3 Planning rule

Loads are sorted by risk, highest first. For each load the planner picks the cheapest option that respects the constraints (room capacity, the line must stay fed, allowed material) and reserves that capacity.

This is a heuristic. The claim is "better than first-come-first-served", not "optimal".

4.4 Cold rooms, including rented rooms

Rooms add three priced decisions:

Whether a load goes to a room: only if rent plus transport is below the expected loss from waiting.
Which room: lowest total cost among rooms with free space and a compatible crop mix.
When it comes back out: the first hour the line has room, before the load's remaining life runs low.

GateFlow records room temperature and humidity. It never sets or controls them. Fresh tomatoes can suffer chilling damage, so the allowed range is a value entered per crop profile and confirmed by the site.

4.5 Allocation (Allocate)
Filter rooms by the crop's temperature and humidity window.
Reject rooms with an ethylene conflict (emitter next to a sensitive crop).
Run a MILP (PuLP / OR-Tools) that minimises transport + energy + expected decay loss.
Place stock FIFO/FEFO.
Output ranked rooms with cost in DZD and shelf-life impact, plus consolidation moves that free a room.

MILP is mathematical optimisation, not machine learning. We do not claim "optimal" for the heuristics.

4.6 Planning (Plan)

For each region, predict weekly tonnage 21 days ahead and compare it with cold capacity. A scikit-learn model is always shown next to a naive baseline, with both errors visible. A deficit triggers a recommendation: pre-book rooms or route to a processing plant.

In the demo, planting dates, weather and the NDVI index are synthetic, and the UI says so.

4.7 Crop profiles

There is no crop-specific code. Every crop is a JSON profile:

json
{
  "name": "tomato",
  "shelf_life_by_ripeness": { "green": 0, "turning": 0, "red": 0 },
  "heat_sensitivity": 0.0,
  "loss_table": [[0.0, 0.0], [0.3, 0.0], [0.6, 0.0], [0.8, 0.0], [1.0, 0.0]],
  "temp_min": 0, "temp_max": 0,
  "humidity_min": 0, "humidity_max": 0,
  "ethylene_class": "emitter | sensitive | neutral",
  "price_per_ton": 0
}

The values above are placeholders showing the shape. The real seed values live in data/crops/ and are labelled assumptions. Seeded crops: tomato, potato, apple.

4.8 Passport and benchmark
Passport: a PDF per approved allocation with origin, entry timestamp, shelf-life ceiling and exit schedule. It is a traceability record. It is not a legal certificate (see section 9).
Benchmark: replays 30 synthetic batches and a synthetic season, comparing "nearest room / first come, first served" with GateFlow on spoilage cost, energy, wait hours and contamination incidents. It also lists the cases where GateFlow does not help (for example when the line is permanently over capacity).
5. Screens

No login page. A role switcher in the top bar (receiving manager, gate operator, storage manager) shows the pages each role needs. This is a demo convenience, not access control. A permanent badge reads "Synthetic data · DZD values are assumptions".

#	Screen	Question	Main actions
1	Home	What needs my attention now?	Approve top-risk decisions, add a load, open alerts
2	Harvest Wave & Capacity Radar	Will we run out of space in 21 days?	Pre-book rooms, route to a processing plant
3	Allocator	Where should this batch go?	Compute ranked rooms, approve or pick another
4	Receiving Board	What do I do with each truck now?	Report a line breakdown, Approve / Change each decision
5	Cold Rooms	What is in each room?	Add a room, edit capacity, log temperature
6	Passports	Do I have proof for each batch?	Download PDF
7	Benchmark	Is it actually better?	Run the simulation

A settings drawer edits crop profiles, the loss table and the DZD assumptions.

Design rules:

A human clicks Approve or Change on every important decision. Nothing executes automatically.
Risk is always shown with a label and icon, never colour alone.
Mobile-first for the gate operator. Arabic (right-to-left), French and English are planned.
Colour palette: #22333b (dark), #eae0d5 (light), plus one accent for actions and risk.
6. Where AI is used (and where it is not)
Task	Method	Why
Wait, risk, option costs, planning	Plain rules and formulas	A rule suffices, so adding AI would add nothing
Allocation across rooms	MILP (PuLP / OR-Tools)	Optimisation with coupled constraints
21-day regional tonnage forecast	scikit-learn, shown against a naive baseline	Only counts if it beats the baseline
Reading messy WhatsApp messages (Arabic, French, Darija)	LLM extraction, output is a draft for a human to confirm	Free-text input varies too much for keywords
Reading photos of weighbridge tickets	OCR + LLM, optional	Handwriting and layouts vary

AI proof: the forecast is evaluated against a naive baseline, and message extraction against a keyword baseline on 20 to 30 synthetic samples. If a baseline wins, we say so and keep manual entry. Results are in docs/evidence/.

7. Architecture
┌────────────────────┐      ┌──────────────────────┐      ┌─────────────────┐
│  React + Tailwind  │ ───▶ │  FastAPI (thin API)  │ ───▶ │  Engine (pure   │
│  7 screens         │ ◀─── │                      │ ◀─── │  Python funcs)  │
└────────────────────┘      └──────────┬───────────┘      └────────┬────────┘
                                       │                           │
                                 SQLite / Supabase          Crop profiles (JSON)
Engine: pure Python functions with unit tests (risk, option pricing, planner, allocator, forecast). No UI or database code inside.
API: FastAPI exposes the engine.
Frontend: React + Tailwind.
Storage: SQLite or Supabase, seeded with synthetic data.
Auth: none custom. A role switcher in the demo, and a ready-made auth service if ever deployed.

Planned repository layout (update to match the repo):

gateflow/
├── engine/          # pure functions + tests
├── api/             # FastAPI app
├── web/             # React + Tailwind
├── data/
│   ├── crops/       # JSON crop profiles (tomato, potato, apple)
│   └── seed/        # synthetic rooms, loads, regions
├── scripts/         # seed + simulation scripts
├── docs/            # evidence, legal map, design, demo backup
└── README.md
8. Getting started

These commands are a template. Replace them with the exact commands that work for this repository before the deadline.

bash
# 1. Backend
cd api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python ../scripts/seed.py          # load synthetic data
uvicorn main:app --reload

# 2. Engine tests
cd ../engine
pytest

# 3. Frontend
cd ../web
npm install
npm run dev

Open the app, pick a role in the top bar, and follow the demo path:

Home shows a forecast deficit and at-risk loads.
Radar confirms a region will exceed capacity.
Allocator ranks rooms for a new batch and avoids ethylene conflicts.
Receiving Board: report a line breakdown, watch recommendations change, click Approve.
Passports: a passport was generated.
Benchmark: compare with first-come-first-served.

A recorded demo backup is stored in docs/demo/ in case the network fails.

9. Data, legal and safety
Synthetic data only. No real patient, company or personal data is used or stored. Synthetic and assumed values are labelled in the UI.
No sensors, no refrigeration control, no food-safety certification claims. GateFlow records values entered by people and recommends. It does not command equipment.
Human in control. Every consequential step needs Approve or Change.
Personal data (Law 18-07, ANPDP). The prototype holds none. A real deployment would need data minimisation, secure local hosting and a check against the law.
Passports are not certificates. They are traceability records. Before claiming compliance with any storage or anti-speculation regulation (for example Law 21-15), verify the actual text in the official gazette (JORADP) and what it requires. We have not done that yet. Electronic signature of documents would fall under Law 15-04.
10. Claims we have not verified yet

The following came from early team notes. Do not repeat them as facts in the pitch until a source is checked or our own simulation produces the number.

Claim	Status
Fragile crops lose up to 50% after harvest in high-production regions (Haddad & Mahtar, ASJP)	Source not yet opened and checked
Fits about 25% more produce into existing rooms	Hypothesis. Only our simulation can support it
25–30% less electricity waste from consolidating lots	Hypothesis. Only our simulation can support it
Compliance with Law 21-15	Not verified against the official text
Truck waits of 2 to 3 days, and intake capacity figures	From press and a sector study. Not confirmed by a factory
Rented cold rooms are used by tomato factories, and what they store	Stated by the team. Needs a factory to confirm
The queue is a coordination problem and not only a capacity problem	Unknown until a factory answers
11. Limitations
Scope is wide for 36 hours. The Receiving Board and Benchmark are the core. The Radar and Allocator may be simpler versions.
If the factory line is already at maximum capacity, scheduling cannot reduce total volume. The value is then in prioritisation and storage decisions, and the benchmark shows those cases.
The simulation proves the logic, not the real world. Real evidence comes from conversations and records from real operators.
The market may be small. The number of factories and cold-store operators is limited, and enterprise sales are slow. The market size must be computed bottom-up with sources.
Parameters are assumptions. Shelf life by ripeness, the loss table, heat factors, room rent and prices must be calibrated with a real site.
12. Team, AI tools and licence

Team: add names and roles.

AI tools used (required disclosure): list each tool and what it was used for, for example code assistants, image generation for the logo, language models for message extraction.

Open-source libraries: React, Tailwind, FastAPI, PuLP, OR-Tools, scikit-learn, SQLite or Supabase. Add exact versions.

Pre-existing code: declare any boilerplate. The core workflow was built during the sprint.

Licence: choose one (for example MIT) and add a LICENSE file.
