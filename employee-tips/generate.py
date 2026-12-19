"""
SunBuggy - Employee Tips: mock-data generator (pure Python 3 stdlib, no installs)
=================================================================================
Generates a star-schema dataset (1 fact + 9 dimensions) for the
"Employee Tips" Power BI topic, themed on a Las Vegas dune-buggy
tour/rental business. All data is 100% fictional.

Uses only the Python standard library (`random`, `csv`, `json`, `datetime`).
A fixed seed (42) makes the output deterministic: re-running produces the
identical dataset. Outputs CSV + JSON for every table into ./data.

Run:
    python generate.py
    # or on Windows with the launcher:
    py generate.py
"""

import csv
import json
import random
from datetime import date, timedelta
from pathlib import Path

# --------------------------------------------------------------------------
# Configuration
# --------------------------------------------------------------------------
SEED = 42
START_YEAR = 2023
END_YEAR = 2025
BASE_DAILY_PARTIES = 1.6        # avg parties/day before seasonal factors
POOLED_PROBABILITY = 0.18       # share of parties that also tip the pool

SCRIPT_DIR = Path(__file__).resolve().parent
OUT_CSV_DIR = SCRIPT_DIR / "data" / "csv"
OUT_JSON_DIR = SCRIPT_DIR / "data" / "json"

rng = random.Random(SEED)

randint = rng.randint
uniform = rng.uniform
choice = rng.choice
random_float = rng.random


def pick_weighted(items, weights):
    r = rng.random() * sum(weights)
    for item, w in zip(items, weights):
        r -= w
        if r <= 0:
            return item
    return items[-1]


def poisson(lam):
    # Knuth's algorithm; fine for the small lambdas used here (<= ~10).
    import math
    L = math.exp(-lam)
    k = 0
    p = 1.0
    while True:
        k += 1
        p *= rng.random()
        if p <= L:
            return k - 1


# --------------------------------------------------------------------------
# Date helpers
# --------------------------------------------------------------------------
MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
               "July", "August", "September", "October", "November", "December"]
WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday",
                 "Friday", "Saturday", "Sunday"]


def iso(d):
    return d.isoformat()


def date_id_of(iso_str):
    return int(iso_str.replace("-", ""))


def random_date_between(a_iso, b_iso):
    a = date.fromisoformat(a_iso)
    b = date.fromisoformat(b_iso)
    span = (b - a).days
    return iso(a + timedelta(days=int(rng.random() * (span + 1))))


def nth_weekday_of_month(year, month, weekday_mon0, n):
    """weekday_mon0: 0=Mon .. 6=Sun (Python's date.weekday())."""
    first = date(year, month, 1)
    offset = (weekday_mon0 - first.weekday()) % 7
    return date(year, month, 1 + offset + (n - 1) * 7)


def last_weekday_of_month(year, month, weekday_mon0):
    if month == 12:
        last = date(year, 12, 31)
    else:
        last = date(year, month + 1, 1) - timedelta(days=1)
    offset = (last.weekday() - weekday_mon0) % 7
    return last - timedelta(days=offset)


def build_holiday_map():
    m = {}
    for y in range(START_YEAR, END_YEAR + 1):
        m[iso(date(y, 1, 1))] = "New Year's Day"
        m[iso(nth_weekday_of_month(y, 1, 0, 3))] = "Martin Luther King Jr. Day"
        m[iso(nth_weekday_of_month(y, 2, 0, 3))] = "Presidents Day"
        m[iso(last_weekday_of_month(y, 5, 0))] = "Memorial Day"
        m[iso(date(y, 6, 19))] = "Juneteenth"
        m[iso(date(y, 7, 4))] = "Independence Day"
        m[iso(nth_weekday_of_month(y, 9, 0, 1))] = "Labor Day"
        m[iso(nth_weekday_of_month(y, 11, 3, 4))] = "Thanksgiving Day"
        sema_start = nth_weekday_of_month(y, 11, 1, 1)  # first Tuesday of Nov
        for i in range(4):
            m[iso(sema_start + timedelta(days=i))] = "SEMA Week — Las Vegas"
        m[iso(date(y, 12, 24))] = "Christmas Eve"
        m[iso(date(y, 12, 25))] = "Christmas Day"
    return m


def build_dim_date(holidays):
    rows = []
    d = date(START_YEAR, 1, 1)
    end = date(END_YEAR, 12, 31)
    while d <= end:
        month = d.month
        dow_py = d.weekday()  # 0=Mon .. 6=Sun
        if 3 <= month <= 5:
            season = "Spring"
        elif 6 <= month <= 8:
            season = "Summer"
        elif 9 <= month <= 11:
            season = "Fall"
        else:
            season = "Winter"
        s = iso(d)
        rows.append({
            "DateID": date_id_of(s),
            "Date": s,
            "Year": d.year,
            "Quarter": (month - 1) // 3 + 1,
            "Month": month,
            "MonthName": MONTH_NAMES[month - 1],
            "YearMonth": f"{d.year:04d}-{month:02d}",
            "WeekdayName": WEEKDAY_NAMES[dow_py],
            "DayOfWeek": dow_py + 1,  # 1=Mon .. 7=Sun
            "IsWeekend": 1 if dow_py >= 5 else 0,
            "Season": season,
            "HolidayName": holidays.get(s, ""),
            "IsOperatingDay": 0 if (month == 12 and d.day == 25) else 1,
        })
        d += timedelta(days=1)
    return rows


# --------------------------------------------------------------------------
# Static dimensions
# --------------------------------------------------------------------------
ROLE = {"LEAD": 1, "GUIDE": 2, "FRONTDESK": 3, "SHUTTLE": 4, "TECH": 5, "MANAGER": 6}

DIM_ROLE = [
    {"RoleID": 1, "RoleCode": "LEAD",       "RoleName": "Lead Guide",            "RoleCategory": "Guest-Facing", "TipEligibleFlag": 1, "Notes": "Runs the tour, safety brief, group on-time start."},
    {"RoleID": 2, "RoleCode": "GUIDE",      "RoleName": "Tour Guide",            "RoleCategory": "Guest-Facing", "TipEligibleFlag": 1, "Notes": "Drives guests on guided tours; primary tip earner."},
    {"RoleID": 3, "RoleCode": "FRONTDESK",  "RoleName": "Front Desk Agent",      "RoleCategory": "Guest-Facing", "TipEligibleFlag": 1, "Notes": "Check-in and booking support; typically pooled tips."},
    {"RoleID": 4, "RoleCode": "SHUTTLE",    "RoleName": "Shuttle Driver",        "RoleCategory": "Guest-Facing", "TipEligibleFlag": 1, "Notes": "Hotel pickup/drop-off runs; typically pooled tips."},
    {"RoleID": 5, "RoleCode": "TECH",       "RoleName": "Technician / Mechanic", "RoleCategory": "Operations",   "TipEligibleFlag": 0, "Notes": "Vehicle maintenance and repairs; not tip-eligible."},
    {"RoleID": 6, "RoleCode": "MANAGER",    "RoleName": "Location Manager",      "RoleCategory": "Support",      "TipEligibleFlag": 0, "Notes": "Site operations; not tip-eligible."},
]

DIM_LOCATION = [
    {"LocationID": 1, "LocationCode": "LV-NELLIS", "LocationName": "Nellis Dunes", "City": "Las Vegas", "State": "NV", "LocationType": "Flagship",             "OperatingSeason": "Open year-round"},
    {"LocationID": 2, "LocationCode": "LV-JEAN",   "LocationName": "Jean Dry Lake", "City": "Jean",     "State": "NV", "LocationType": "Satellite",            "OperatingSeason": "Open year-round"},
    {"LocationID": 3, "LocationCode": "LV-APEX",   "LocationName": "Apex — Valley of Fire Corridor", "City": "Moapa", "State": "NV", "LocationType": "Seasonal Satellite", "OperatingSeason": "Mar–May & Sep–Oct (weather permitting)"},
]

# TourID -> popularity weight kept separate so it does not leak into the output table.
TOUR_POPULARITY = {1: 0.22, 2: 0.26, 3: 0.16, 4: 0.08, 5: 0.12, 6: 0.08, 7: 0.08}

DIM_TOUR = [
    {"TourID": 1, "TourCode": "MINI-BAJA",   "TourName": "Mini Baja Chase",                  "TourCategory": "Adventure",   "DurationMinutes": 60,  "BasePriceUSD": 119, "DefaultVehicleClass": "2-Seat Dune Buggy",   "AvailableLocations": "Nellis Dunes; Jean Dry Lake"},
    {"TourID": 2, "TourCode": "EXPLORER",    "TourName": "Nellis Dunes Explorer",            "TourCategory": "Guided Tour", "DurationMinutes": 120, "BasePriceUSD": 189, "DefaultVehicleClass": "2-Seat Dune Buggy",   "AvailableLocations": "Nellis Dunes; Jean Dry Lake; Apex"},
    {"TourID": 3, "TourCode": "SUNSET",      "TourName": "Sunset Dune Tour",                 "TourCategory": "Scenic",    "DurationMinutes": 90,  "BasePriceUSD": 159, "DefaultVehicleClass": "4-Seat Buggy",        "AvailableLocations": "Nellis Dunes; Jean Dry Lake"},
    {"TourID": 4, "TourCode": "PRIVATE",     "TourName": "Private Buggy Rental (Unguided)",  "TourCategory": "Rental",    "DurationMinutes": 180, "BasePriceUSD": 249, "DefaultVehicleClass": "2-Seat Dune Buggy",   "AvailableLocations": "Nellis Dunes; Jean Dry Lake"},
    {"TourID": 5, "TourCode": "FAMILY",      "TourName": "Family Mini Buggy Combo",          "TourCategory": "Family",    "DurationMinutes": 60,  "BasePriceUSD": 89,  "DefaultVehicleClass": "Mini Buggy (1-Seat)", "AvailableLocations": "Nellis Dunes; Apex"},
    {"TourID": 6, "TourCode": "CORPORATE",   "TourName": "Corporate Group Adventure",        "TourCategory": "Group",     "DurationMinutes": 120, "BasePriceUSD": 199, "DefaultVehicleClass": "UTV / Side-by-Side",  "AvailableLocations": "Nellis Dunes"},
    {"TourID": 7, "TourCode": "EXTREME",     "TourName": "Extreme Ride-Along with Pro Driver", "TourCategory": "Thrill",  "DurationMinutes": 30,  "BasePriceUSD": 129, "DefaultVehicleClass": "4-Seat Buggy",        "AvailableLocations": "Nellis Dunes; Apex"},
]

VEHICLE_CLASSES = [
    ("Mini Buggy (1-Seat)", 1, 6),
    ("2-Seat Dune Buggy", 2, 14),
    ("4-Seat Buggy", 4, 6),
    ("UTV / Side-by-Side", 4, 4),
]
NICKNAMES = ["Desert Fox", "Sand Viper", "Lucky Seven", "Dune Dawg", "Roadrunner",
             "Heatwave", "Wildcat", "Cactus Jack", "Mojave", "Tumbleweed", "Scorpion", "Coyote",
             "Sunset Chaser", "Big Air", "Sahara", "Rattler", "Drifter", "Houdini", "Blaze", "Javelina",
             "Dust Devil", "Outlaw", "Pioneer", "Bandit", "Comet", "Vegas Heat", "Nomad", "Sasquatch", "Tiny", "Maverick"]


def build_dim_vehicle():
    rows = []
    vid = 0
    nick_idx = 0
    for vclass, seats, count in VEHICLE_CLASSES:
        for _ in range(count):
            vid += 1
            nickname = NICKNAMES[nick_idx] if nick_idx < len(NICKNAMES) else f"Unit {vid}"
            nick_idx += 1
            rows.append({
                "VehicleID": vid,
                "VehicleCode": f"SB-{vid:03d}",
                "VehicleClass": vclass,
                "CapacitySeats": seats,
                "LocationID": pick_weighted([1, 2, 3], [0.6, 0.25, 0.15]),
                "ModelYear": randint(2019, 2025),
                "Nickname": nickname,
                "OperationalStatus": "Active",
            })
    return rows


DIM_PAYMENT_METHOD = [
    {"PaymentMethodID": 1, "PaymentMethodName": "Cash",              "ProcessingNote": "Collected on site; no processing fee."},
    {"PaymentMethodID": 2, "PaymentMethodName": "Card",              "ProcessingNote": "Added to card after tour; processing fee applies."},
    {"PaymentMethodID": 3, "PaymentMethodName": "Mobile Pay",        "ProcessingNote": "Phone wallet (Apple Pay / Google Pay)."},
    {"PaymentMethodID": 4, "PaymentMethodName": "Corporate Account", "ProcessingNote": "Billed to corporate group account."},
]

DIM_TIP_SOURCE = [
    {"TipSourceID": 1, "TipSourceName": "On-Tour Cash",            "IsPooledFlag": 0, "Description": "Handed to the guide during/at end of tour."},
    {"TipSourceID": 2, "TipSourceName": "Post-Tour Card Gratuity", "IsPooledFlag": 0, "Description": "Added to the guest card after the tour."},
    {"TipSourceID": 3, "TipSourceName": "Group / Charter Gratuity", "IsPooledFlag": 0, "Description": "Larger parties and corporate groups (usually card)."},
    {"TipSourceID": 4, "TipSourceName": "Pooled Tips",             "IsPooledFlag": 1, "Description": "Pool share credited to front-desk / shuttle staff."},
    {"TipSourceID": 5, "TipSourceName": "Post-Rental Tip",         "IsPooledFlag": 0, "Description": "Tip left after an unguided private rental."},
]


def build_dim_tip_policy():
    rows = []
    pid = 0
    for loc in DIM_LOCATION:
        for y in range(START_YEAR, END_YEAR + 1):
            pid += 1
            rows.append({
                "PolicyID": pid,
                "LocationID": loc["LocationID"],
                "EffectiveYear": y,
                "PoolContributionPct": 0.15,
                "Notes": f"{loc['LocationName']} ({y}): 15% of direct guide tips notionally contributed to front-desk/shuttle pools.",
            })
    return rows


# --------------------------------------------------------------------------
# Employees (38 ever employed across 2023-2025)
# --------------------------------------------------------------------------
WAGE_RANGE = {1: (24, 30), 2: (19, 25), 3: (17, 21), 4: (18, 22), 5: (24, 32), 6: (32, 42)}

# Built-in mock name pools (no external faker library needed).
FIRST_NAMES_FEMALE = ["Emma", "Olivia", "Ava", "Sophia", "Mia", "Isabella", "Amelia", "Harper",
                      "Evelyn", "Abigail", "Ella", "Scarlett", "Grace", "Chloe", "Lily", "Zoe",
                      "Nora", "Riley", "Aria", "Luna", "Maya", "Willow", "Stella", "Natalie",
                      "Leah", "Savannah", "Brooklyn", "Bella", "Claire", "Skylar", "Lucy", "Paisley",
                      "Everly", "Anna", "Caroline", "Nova", "Emilia", "Kennedy", "Samantha", "Madelyn",
                      "Adeline", "Aubree", "Hailey", "Violet", "Aurora", "Natalia", "Emery", "Aaliyah"]
FIRST_NAMES_MALE = ["Liam", "Noah", "Oliver", "Elijah", "William", "James", "Benjamin", "Lucas",
                    "Henry", "Alexander", "Mason", "Michael", "Ethan", "Daniel", "Jacob", "Logan",
                    "Jackson", "Levi", "Sebastian", "Mateo", "Jack", "Owen", "Theodore", "Aiden",
                    "Samuel", "Joseph", "John", "David", "Wyatt", "Matthew", "Luke", "Asher",
                    "Carter", "Julian", "Grayson", "Leo", "Jayden", "Gabriel", "Isaac", "Ryan",
                    "Luke", "Nathan", "Caleb", "Hunter", "Christian", "Jonathan", "Levi", "Aaron"]
LAST_NAMES = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis",
              "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson",
              "Thomas", "Taylor", "Moore", "Jackson", "Martin", "Lee", "Perez", "Thompson",
              "White", "Harris", "Sanchez", "Clark", "Ramirez", "Lewis", "Robinson", "Walker",
              "Young", "Allen", "King", "Wright", "Scott", "Torres", "Nguyen", "Hill", "Flores",
              "Green", "Adams", "Nelson", "Baker", "Hall", "Rivera", "Campbell", "Mitchell",
              "Carter", "Roberts", "Gomez", "Phillips", "Evans", "Turner", "Diaz", "Parker",
              "Cruz", "Edwards", "Collins", "Reyes", "Stewart", "Morris", "Morales", "Murphy",
              "Cook", "Rogers", "Morgan", "Peterson", "Cooper", "Reed", "Bailey", "Bell",
              "Kelly", "Howard", "Ward", "Cox", "Diaz", "Richardson", "Wood", "Watson",
              "Brooks", "Bennett", "Gray", "James", "Reyes", "Cruz", "Hughes", "Price",
              "Myers", "Long", "Foster", "Sanders", "Ross", "Powell", "Sullivan", "Russell",
              "Ortiz", "Jenkins", "Gutierrez", "Barnes", "Fisher", "Henderson", "Coleman",
              "Simmons", "Patterson", "Jordan", "Reynolds", "Hamilton", "Graham", "Kim",
              "Gonzales", "Alexander", "Ramos", "Wallace", "Griffin", "West", "Cole", "Hayes",
              "Bryant", "Herrera", "Gibson", "Ellis", "Tran", "Medina", "Aguilar", "Stevens",
              "Murray", "Ford", "Marshall", "Owens", "Mcdonald", "Harrison", "Ruiz", "Kennedy",
              "Wells", "Alvarez", "Woods", "Mendoza", "Castillo", "Olson", "Webb", "Washington",
              "Tucker", "Freeman", "Burns", "Henry", "Vasquez", "Snyder", "Crawford", "Jimenez"]

# [roleId, hireFrom, hireTo, terminationDate or None, employmentType]
ROSTER_SPEC = [
    # Location Managers (3, all pre-2023)
    (6, "2021-01-01", "2022-06-30", None, "Full-Time"),
    (6, "2021-01-01", "2022-06-30", None, "Full-Time"),
    (6, "2021-01-01", "2022-06-30", None, "Full-Time"),
    # Lead Guides (4)
    (1, "2021-06-01", "2022-12-31", None, "Full-Time"),
    (1, "2021-06-01", "2022-12-31", None, "Full-Time"),
    (1, "2023-02-01", "2023-09-30", None, "Full-Time"),
    (1, "2024-01-01", "2024-08-31", None, "Full-Time"),
    # Tour Guides (15)
    (2, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (2, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (2, "2021-01-01", "2022-12-31", "2024-05-31", "Full-Time"),
    (2, "2021-01-01", "2022-12-31", "2025-02-28", "Full-Time"),
    (2, "2023-01-15", "2023-06-30", None, "Full-Time"),
    (2, "2023-01-15", "2023-06-30", "2024-11-30", "Part-Time"),
    (2, "2023-03-01", "2023-12-31", None, "Seasonal"),
    (2, "2023-03-01", "2023-12-31", None, "Seasonal"),
    (2, "2024-01-15", "2024-09-30", None, "Full-Time"),
    (2, "2024-01-15", "2024-09-30", None, "Part-Time"),
    (2, "2024-03-01", "2024-12-31", "2025-06-30", "Seasonal"),
    (2, "2025-01-15", "2025-06-30", None, "Full-Time"),
    (2, "2025-01-15", "2025-09-30", None, "Seasonal"),
    (2, "2023-05-01", "2023-10-31", "2023-12-31", "Seasonal"),
    (2, "2024-05-01", "2024-10-31", None, "Seasonal"),
    # Front Desk Agents (6)
    (3, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (3, "2021-01-01", "2022-12-31", "2024-03-31", "Full-Time"),
    (3, "2023-02-01", "2023-10-31", None, "Full-Time"),
    (3, "2024-01-01", "2024-12-31", None, "Part-Time"),
    (3, "2025-01-01", "2025-08-31", None, "Part-Time"),
    (3, "2023-06-01", "2024-02-29", "2024-12-31", "Seasonal"),
    # Shuttle Drivers (5)
    (4, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (4, "2022-01-01", "2023-06-30", None, "Full-Time"),
    (4, "2023-04-01", "2023-12-31", None, "Part-Time"),
    (4, "2024-03-01", "2024-12-31", None, "Full-Time"),
    (4, "2025-02-01", "2025-09-30", "2025-10-31", "Seasonal"),
    # Technicians / Mechanics (5, not tip-eligible)
    (5, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (5, "2021-01-01", "2022-12-31", None, "Full-Time"),
    (5, "2023-01-01", "2023-12-31", None, "Full-Time"),
    (5, "2024-02-01", "2024-11-30", "2025-04-30", "Full-Time"),
    (5, "2025-01-01", "2025-06-30", None, "Full-Time"),
]

ROLE_BY_ID = {r["RoleID"]: r for r in DIM_ROLE}


def build_employees():
    used = set()
    rows = []
    for idx, (role_id, hire_from, hire_to, term, etype) in enumerate(ROSTER_SPEC, start=1):
        gender = rng.choice(["female", "male"])
        first = rng.choice(FIRST_NAMES_FEMALE if gender == "female" else FIRST_NAMES_MALE)
        while True:
            last = rng.choice(LAST_NAMES)
            full = f"{first} {last}"
            if full not in used:
                used.add(full)
                break
        w_min, w_max = WAGE_RANGE[role_id]
        rows.append({
            "EmployeeID": idx,
            "EmployeeCode": f"EMP-{idx:03d}",
            "FullName": full,
            "Gender": gender,
            "RoleID": role_id,
            "HomeLocationID": pick_weighted([1, 2, 3], [0.6, 0.25, 0.15]),
            "HireDate": random_date_between(hire_from, hire_to),
            "TerminationDate": term or "",
            "EmploymentType": etype,
            "TipEligibleFlag": ROLE_BY_ID[role_id]["TipEligibleFlag"],
            "HourlyWageUSD": round(uniform(w_min, w_max), 2),
        })
    return rows


def is_active_on(emp, date_iso):
    return emp["HireDate"] <= date_iso and (not emp["TerminationDate"] or emp["TerminationDate"] >= date_iso)


def pick_employee(employees, date_iso, role_ids, location_id):
    at_loc = [e for e in employees
              if e["RoleID"] in role_ids and e["HomeLocationID"] == location_id and is_active_on(e, date_iso)]
    if at_loc:
        return choice(at_loc)
    anywhere = [e for e in employees
                if e["RoleID"] in role_ids and is_active_on(e, date_iso)]
    return choice(anywhere) if anywhere else None


# --------------------------------------------------------------------------
# Fact generation
# --------------------------------------------------------------------------
SEASON_FACTOR = {1: 0.75, 2: 0.85, 3: 1.25, 4: 1.3, 5: 1.2, 6: 0.7,
                 7: 0.6, 8: 0.65, 9: 1.15, 10: 1.35, 11: 1.15, 12: 0.8}
YEAR_GROWTH = {2023: 0.85, 2024: 1.0, 2025: 1.12}
TOUR_LOCATIONS = {1: [1, 2], 2: [1, 2, 3], 3: [1, 2], 4: [1, 2], 5: [1, 3], 6: [1], 7: [1, 3]}


def generate_facts(dim_date, employees, dim_vehicle):
    facts = []
    tip_seq = 0
    booking_seq = 0

    vehicles_by_class = {}
    for v in dim_vehicle:
        vehicles_by_class.setdefault(v["VehicleClass"], []).append(v)

    location_name = {l["LocationID"]: l["LocationName"] for l in DIM_LOCATION}

    for day in dim_date:
        if not day["IsOperatingDay"]:
            continue
        apex_open = day["Month"] in (3, 4, 5, 9, 10)

        lam = BASE_DAILY_PARTIES * SEASON_FACTOR[day["Month"]] * YEAR_GROWTH[day["Year"]]
        if day["IsWeekend"]:
            lam *= 2.1
        if day["HolidayName"]:
            lam *= 1.6
        parties = poisson(lam)

        for _ in range(parties):
            # --- Location ---
            location_id = pick_weighted([1, 2, 3], [0.6, 0.25, 0.15 if apex_open else 0])
            if location_id == 3 and not apex_open:
                location_id = 1

            # --- Tour (filtered to this location) ---
            tours_here = [t for t in DIM_TOUR if location_id in TOUR_LOCATIONS[t["TourID"]]]
            tour = pick_weighted(tours_here, [TOUR_POPULARITY[t["TourID"]] for t in tours_here])

            # --- Party size & ticket revenue ---
            if tour["TourID"] == 6:
                party_size = randint(6, 16)
            elif tour["TourID"] == 7:
                party_size = randint(1, 2)
            elif tour["TourID"] == 5:
                party_size = randint(2, 6)
            else:
                party_size = pick_weighted([1, 2, 3, 4], [0.2, 0.4, 0.25, 0.15])

            discount = 0.85 if party_size >= 10 else 0.9 if party_size >= 6 else 1.0
            ticket_revenue = round(tour["BasePriceUSD"] * party_size * discount, 2)

            # --- Rating ---
            rating = pick_weighted([1, 2, 3, 4, 5], [2, 3, 10, 30, 55])

            # --- Lead vehicle ---
            fleet_for_class = vehicles_by_class.get(tour["DefaultVehicleClass"], dim_vehicle)
            at_loc_fleet = [v for v in fleet_for_class if v["LocationID"] == location_id]
            vehicle = choice(at_loc_fleet if at_loc_fleet else fleet_for_class)

            # --- Direct tip recipient ---
            if tour["TourID"] == 6:
                role_ids = [ROLE["LEAD"]] if rng.random() < 0.6 else [ROLE["GUIDE"]]
            else:
                role_ids = [ROLE["LEAD"]] if rng.random() < 0.25 else [ROLE["GUIDE"]]
            employee = pick_employee(employees, day["Date"], role_ids, location_id)
            if employee is None:
                continue

            # --- Tip source / payment / percentage ---
            if tour["TourID"] == 6:                     # Corporate group
                tip_source_id = 3
                payment_method_id = 2 if rng.random() < 0.7 else 4
                pct = uniform(0.18, 0.25)
            elif tour["TourID"] == 4:                   # Private rental
                tip_source_id = 5
                payment_method_id = 1 if rng.random() < 0.4 else 2
                pct = uniform(0.08, 0.16)
            elif rng.random() < 0.45:                   # On-tour cash
                tip_source_id = 1
                payment_method_id = 1
                pct = uniform(0.14, 0.30)
            else:                                       # Post-tour card/mobile
                tip_source_id = 2
                payment_method_id = 2 if rng.random() < 0.75 else 3
                pct = uniform(0.16, 0.24)

            if rating == 5:
                pct += 0.03
            elif rating == 4:
                pct += 0.01
            elif rating == 2:
                pct -= 0.04
            elif rating == 1:
                pct -= 0.06
            if employee["RoleID"] == ROLE["LEAD"]:
                pct += 0.02
            pct += (day["Year"] - 2023) * 0.005
            pct = max(0.02, pct)

            tip_amount = ticket_revenue * pct
            if payment_method_id == 1:
                tip_amount = max(5, round(tip_amount / 5) * 5)  # cash snaps to $5
            tip_amount = round(tip_amount, 2)

            # --- Tour start slot ---
            if tour["TourID"] == 3:
                hour = choice([17, 18, 19])
            elif tour["TourID"] == 7:
                hour = choice([9, 10, 14, 15])
            else:
                hour = choice([9, 10, 11, 13, 14, 15])
            minute = choice([0, 15, 30, 45])

            booking_seq += 1
            booking_ref = f"SB-{day['Year']}-{booking_seq:06d}"
            tip_datetime = f"{day['Date']} {hour:02d}:{minute:02d}:00"

            tip_seq += 1
            main_tip_amount = tip_amount
            facts.append({
                "TipID": tip_seq,
                "TipDateTime": tip_datetime,
                "DateID": day["DateID"],
                "BookingRef": booking_ref,
                "PartySize": party_size,
                "LocationID": location_id,
                "TourID": tour["TourID"],
                "VehicleID": vehicle["VehicleID"],
                "EmployeeID": employee["EmployeeID"],
                "RoleID": employee["RoleID"],
                "PaymentMethodID": payment_method_id,
                "TipSourceID": tip_source_id,
                "TicketRevenueUSD": ticket_revenue,
                "TipAmountUSD": tip_amount,
                "TipPercentage": round(tip_amount / ticket_revenue, 4) if ticket_revenue else 0,
                "IsPooledTip": 0,
                "PoolName": "",
                "CustomerRating": rating,
            })

            # --- Optional pooled-tip share (front desk / shuttle) ---
            if rng.random() < POOLED_PROBABILITY:
                pool_role = ROLE["FRONTDESK"] if rng.random() < 0.5 else ROLE["SHUTTLE"]
                pool_emp = pick_employee(employees, day["Date"], [pool_role], location_id)
                if pool_emp is not None:
                    pool_amount = max(3.0, round(main_tip_amount * uniform(0.05, 0.12), 2))
                    tip_seq += 1
                    facts.append({
                        "TipID": tip_seq,
                        "TipDateTime": tip_datetime,
                        "DateID": day["DateID"],
                        "BookingRef": booking_ref,
                        "PartySize": party_size,
                        "LocationID": location_id,
                        "TourID": tour["TourID"],
                        "VehicleID": vehicle["VehicleID"],
                        "EmployeeID": pool_emp["EmployeeID"],
                        "RoleID": pool_emp["RoleID"],
                        "PaymentMethodID": 2 if payment_method_id == 4 else payment_method_id,
                        "TipSourceID": 4,
                        "TicketRevenueUSD": ticket_revenue,
                        "TipAmountUSD": pool_amount,
                        "TipPercentage": round(pool_amount / ticket_revenue, 4) if ticket_revenue else 0,
                        "IsPooledTip": 1,
                        "PoolName": (f"{location_name[location_id]} Front Desk Pool"
                                     if pool_role == ROLE["FRONTDESK"]
                                     else f"{location_name[location_id]} Shuttle Pool"),
                        "CustomerRating": rating,
                    })
    return facts


# --------------------------------------------------------------------------
# Output writers
# --------------------------------------------------------------------------
def write_table(name, rows):
    OUT_CSV_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON_DIR.mkdir(parents=True, exist_ok=True)
    cols = list(rows[0].keys())
    csv_path = OUT_CSV_DIR / f"{name}.csv"
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    json_path = OUT_JSON_DIR / f"{name}.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(rows, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"  {name}: {len(rows)} rows")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def main():
    print("SunBuggy Employee Tips - mock data generator")
    print(f"Seed: {SEED} | Window: {START_YEAR}-{END_YEAR} | All data fictional.\n")

    dim_date = build_dim_date(build_holiday_map())
    employees = build_employees()
    dim_vehicle = build_dim_vehicle()
    dim_tip_policy = build_dim_tip_policy()
    fact_tips = generate_facts(dim_date, employees, dim_vehicle)

    print("Writing tables (CSV + JSON):")
    write_table("dim_date", dim_date)
    write_table("dim_role", DIM_ROLE)
    write_table("dim_location", DIM_LOCATION)
    write_table("dim_tour", DIM_TOUR)
    write_table("dim_vehicle", dim_vehicle)
    write_table("dim_employee", employees)
    write_table("dim_payment_method", DIM_PAYMENT_METHOD)
    write_table("dim_tip_source", DIM_TIP_SOURCE)
    write_table("dim_tip_policy", dim_tip_policy)
    write_table("fact_tips", fact_tips)

    total = sum(r["TipAmountUSD"] for r in fact_tips)
    direct = [r for r in fact_tips if not r["IsPooledTip"]]
    avg_pct = (sum(r["TipPercentage"] for r in direct) / len(direct) * 100) if direct else 0
    print("\nSummary:")
    print(f"  fact_tips rows:     {len(fact_tips)}")
    print(f"  total tips:         ${total:,.2f}")
    print(f"  avg direct tip %:   {avg_pct:.1f}% of ticket revenue")
    print(f"  date range:         {dim_date[0]['Date']} -> {dim_date[-1]['Date']}")
    print(f"\nOutput: {OUT_CSV_DIR}")
    print(f"        {OUT_JSON_DIR}")


if __name__ == "__main__":
    main()
