# siloflow
SiloFlow is platform that helps produce aggregators, factories and cold-store operators decide where each batch of crops should go, so less spoils and cold rooms are used better. It works at three levels, all sharing the same engine and the same crop data:

Plan (21 days ahead): predicts harvest waves per region (from planting dates, weather and an NDVI index) and compares them with cold-room capacity, so we can flag deficits early and either pre-book rooms or send surplus to processing plants.
Allocate (days ahead): for each incoming batch (crop, tonnage, origin, storage duration), picks the best room. It checks crop compatibility (ethylene, temperature, humidity) and uses MILP optimization to minimize transport, energy and spoilage cost. It also suggests moves that free up whole rooms.
Receive (hour by hour): at a factory or store, ranks the trucks in the queue by spoilage risk and recommends one of four options per load (process now, rented cold room, delay, divert), with the cost of each in dinars. A human approves every decision.

Every approved decision generates a digital cold-chain passport (origin, entry time, shelf life, exit date) for traceability. A benchmark page compares SiloFlow against the "nearest room / first come, first served" method.

Key design rules:

It works with any crop: each crop is a profile in a config file (shelf life, heat sensitivity, temperature and humidity window, ethylene class, price). We seed tomato, potato and apple.
Synthetic data only, and dinar values are labelled assumptions until a real site confirms them.
No custom login, and a human approves every important decision.
NDVI and harvest data are synthetic for the demo, and we say so.

Stack: React + Tailwind, FastAPI, PuLP/OR-Tools, scikit-learn, SQLite or Supabase.

Suggested split: (1) engine and MILP, (2) harvest predictor and radar screen, (3) frontend and Figma, (4) evidence (calls with real operators), pricing and pitch.

// good prompte for ai 
Build a 36-hour hackathon prototype called SiloFlow: a web app for produce
cold-chain decisions. One product, four screens, one shared engine, one set
of crop profiles.

RULES
- Synthetic data only. No custom login. No sensors.
- Engine = pure Python functions with unit tests, exposed via FastAPI.
- No crop-specific code: all crop behavior comes from JSON crop profiles.
- A human must click Approve/Change on every important decision.
- Label synthetic data and assumed DZD values clearly in the UI.
- Do not claim "optimal" for heuristics. MILP is optimization, not ML.

DATA
CropProfile: name, shelf_life_by_ripeness, heat_sensitivity,
  loss_table (risk -> loss %), temp_min/max, humidity_min/max,
  ethylene_class (emitter|sensitive|neutral), price_per_ton
Room: id, region, capacity_tons, free_tons, temp, humidity,
  energy_cost_per_day, contents[] (crop, tons, entry_date, planned_exit)
Load: id, crop, tons, origin_wilaya, harvest_time, arrival_time, ripeness,
  planned_storage_days
Region: name, predicted_tons_by_week, cold_capacity_tons
Seed: crops tomato/potato/apple; regions Batna, El Oued, Ain Defla, Oran.

SCREENS
1. Harvest Wave & Capacity Radar: predict weekly tonnage per region 21 days
   ahead (scikit-learn vs naive baseline, show both errors); compare with
   capacity; flag deficits; recommend pre-booking or routing to a conserverie.
2. Allocator: input crop, tonnage, origin, storage duration. Filter rooms by
   temp/humidity window and ethylene conflicts. Run MILP (PuLP) minimizing
   transport + energy + decay loss. FIFO/FEFO placement. Output ranked rooms
   with DZD cost and shelf-life impact, plus consolidation moves to free a room.
3. Receiving Board: truck queue + factory capacity (tph, breakdown flag).
   wait_hours = tons_ahead / effective_capacity;
   risk = clamp(wait_hours * heat_sensitivity / shelf_life, 0, 1).
   Per load, price PROCESS, COLD_ROOM, DELAY, DIVERT in DZD and plan highest
   risk first. Decision cards with reason + alternatives + Approve/Change.
4. Passport + Benchmark: PDF passport per approved allocation (origin, entry
   timestamp, shelf-life ceiling, exit schedule). Benchmark page replaying 30
   synthetic batches and a synthetic season: nearest-room / first-come-first-served
   vs SiloFlow on spoilage cost, energy, wait hours, contamination incidents,
   and cases where it does not help.

LOOP
Forecast reserves space -> Allocator -> compatible rooms feed the Receiving
Board -> actual arrivals update the forecast -> each decision writes a passport.

DELIVERABLES
Modular repo, README (setup + list of AI tools used), engine tests, seed
script, recorded demo backup.

BUILD ORDER
Crop profiles + engine + tests, Screen 2, Screen 3, Screen 4, Screen 1.
Ask me before adding anything not listed.
