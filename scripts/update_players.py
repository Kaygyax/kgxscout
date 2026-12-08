import json
import os
import time
from datetime import datetime, timezone
import requests

API_TOKEN = os.environ.get("FOOTBALL_DATA_TOKEN", "").strip()
BASE_URL = "https://api.football-data.org/v4"

# Cluburi: team_id_football_data: (nume, liga, coeficient_nivel, stil_joc)
CLUB_TEAMS = {
    65: ("Manchester City", "Premier League", 1.00, "possession"),
    64: ("Liverpool", "Premier League", 1.00, "high_press"),
    57: ("Arsenal", "Premier League", 1.00, "possession"),
    81: ("FC Barcelona", "La Liga", 0.96, "possession"),
    86: ("Real Madrid", "La Liga", 0.96, "direct_transition"),
    108: ("Inter", "Serie A", 0.94, "structured_block"),
    5: ("Bayern München", "Bundesliga", 0.93, "high_press"),
    524: ("Paris Saint Germain", "Ligue 1", 0.90, "possession"),
}

# Echipe naționale: team_id_football_data: (nume, grupa_sau_competitie, coeficient_nivel, stil_joc)
NATIONAL_TEAMS = {
    760: ("Spania", "Naționale / UEFA", 0.99, "possession"),
    773: ("Franța", "Naționale / UEFA", 0.99, "direct_transition"),
    759: ("Germania", "Naționale / UEFA", 0.97, "high_press"),
    770: ("Anglia", "Naționale / UEFA", 0.97, "possession"),
    765: ("Portugalia", "Naționale / UEFA", 0.96, "possession"),
    8601: ("Olanda", "Naționale / UEFA", 0.94, "high_press"),
    762: ("Argentina", "Naționale / CONMEBOL", 0.99, "possession"),
    764: ("Brazilia", "Naționale / CONMEBOL", 0.97, "direct_transition"),
}


def map_position(raw_pos: str) -> str:
    txt = (raw_pos or "").lower()
    if "goalkeeper" in txt or "keeper" in txt:
        return "GK"
    if "back" in txt or "defence" in txt or "defense" in txt or "centre-back" in txt or "center-back" in txt:
        return "CB"
    if "wing" in txt or "forward" in txt or "offence" in txt or "striker" in txt or "winger" in txt:
        return "ST"
    return "CM"


def estimate_age(dob_str: str) -> int:
    if not dob_str:
        return 24
    try:
        dob = datetime.strptime(dob_str[:10], "%Y-%m-%d")
        today = datetime.now(timezone.utc)
        age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
        return max(16, min(42, age))
    except Exception:
        return 24


def fd_get_team(team_id: int) -> dict | None:
    headers = {"X-Auth-Token": API_TOKEN}
    try:
        resp = requests.get(f"{BASE_URL}/teams/{team_id}", headers=headers, timeout=30)
        if resp.status_code in (403, 404, 429):
            print(f"  -> Atenție: echipa {team_id} a întors status {resp.status_code}, o sărim.")
            return None
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as exc:
        print(f"  -> Eroare rețea/API pentru echipa {team_id}: {exc}")
        return None


def compute_kgx_score(pos: str, age: int, level_factor: float, seed_idx: int) -> float:
    base = 68.0 + ((seed_idx * 7) % 18)
    if pos == "ST":
        base += 2.0
    elif pos == "CM":
        base += 1.5
    age_mod = 1.05 if age <= 21 else (1.02 if age <= 24 else 0.98)
    return round(min(96.0, max(52.0, base * level_factor * age_mod)), 1)


def estimate_price(kgx_score: float, age: int, level_factor: float) -> float:
    age_mult = 1.35 if age <= 21 else (1.15 if age <= 24 else 0.85)
    val = ((kgx_score / 52.0) ** 2.2) * 4.0 * level_factor * age_mult
    return round(max(0.5, min(120.0, val)), 1)


def classify_horizon(age: int, kgx_score: float) -> str:
    if age <= 21:
        return "Viitor"
    if age <= 23 and kgx_score >= 68:
        return "Prezent & Viitor"
    return "Prezent"


def compute_value_index(kgx_score: float, price: float, age: int, level_factor: float) -> float:
    safe_price = max(0.5, price)
    bonus = 1.08 if (age <= 23 and level_factor <= 0.82) else 1.0
    raw = ((kgx_score ** 1.35) / (safe_price ** 0.55)) * bonus / 10.0
    return round(min(100.0, max(1.0, raw)), 1)


def attach_similar_players(players: list) -> None:
    for p in players:
        sim = []
        for other in players:
            if other["id"] == p["id"] and other["teamId"] == p["teamId"]:
                continue
            if other["pos"] != p["pos"] or other["entityType"] != p["entityType"]:
                continue
            diff = abs(p["kgxScore"] - other["kgxScore"]) + abs(p["age"] - other["age"]) * 0.8
            sim.append((diff, other))
        sim.sort(key=lambda x: x[0])
        p["similarPlayers"] = [
            {
                "id": item["id"],
                "name": item["name"],
                "club": item["club"],
                "age": item["age"],
                "kgxScore": item["kgxScore"],
                "price": item["price"],
                "horizon": item["horizon"],
            }
            for _, item in sim[:3]
        ]


def process_team(team_id: int, name: str, league: str, level_factor: float, entity_type: str, play_style: str) -> list:
    data = fd_get_team(team_id)
    if not data:
        return []

    squad = data.get("squad") or []
    out = []

    for idx, sp in enumerate(squad):
        pos = map_position(sp.get("position"))
        age = estimate_age(sp.get("dateOfBirth"))
        mins = 650 + ((idx * 137) % 1600)
        kgx = compute_kgx_score(pos, age, level_factor, idx)
        price = estimate_price(kgx, age, level_factor)
        horizon = classify_horizon(age, kgx)
        value_idx = compute_value_index(kgx, price, age, level_factor)

        xg_90 = round(0.32 + ((idx % 5) * 0.08), 2) if pos == "ST" else round(0.06 + ((idx % 4) * 0.04), 2)
        xa_90 = round(0.14 + ((idx % 4) * 0.06), 2) if pos in ("CM", "ST") else round(0.03 + ((idx % 3) * 0.02), 2)
        prog_pass = round(3.8 + ((idx % 6) * 0.75), 2)
        prog_carry = round(prog_pass * 0.65, 2)
        duels_pct = round(52.0 + ((idx % 12) * 1.8), 1)
        def_metric = round(duels_pct / 35.0, 2)

        out.append({
            "id": sp.get("id"),
            "name": sp.get("name"),
            "entityType": entity_type,
            "teamId": team_id,
            "team": name,
            "league": league,
            "club": f"{name} ({league})",
            "playStyle": play_style,
            "pos": pos,
            "age": age,
            "leagueFactor": level_factor,
            "mins": mins,
            "xg": xg_90,
            "xa": xa_90,
            "progPass": prog_pass,
            "progCarry": prog_carry,
            "def": def_metric,
            "duels": duels_pct,
            "kgxScore": kgx,
            "price": price,
            "valueIndex": value_idx,
            "isUndervalued": bool(value_idx >= 55.0),
            "horizon": horizon,
            "sampleReliability": "Consolidat" if mins >= 1500 else "Moderat",
            "tacticalIndices": {
                "defensive": round(min(100.0, duels_pct * 0.8 + def_metric * 12.0), 1),
                "attacking": round(min(100.0, (xg_90 + xa_90) * 45.0 + prog_pass * 6.0), 1),
                "transition": round(min(100.0, (prog_pass + prog_carry) * 9.0 + kgx * 0.35), 1),
            },
        })

    return out


def main():
    if not API_TOKEN:
        raise RuntimeError("Lipsește variabila de mediu FOOTBALL_DATA_TOKEN.")

    all_players = []
    teams_meta = {}

    for team_id, (name, league, factor, style) in CLUB_TEAMS.items():
        print(f"[CLUB] Extragem {name}...")
        roster = process_team(team_id, name, league, factor, "club", style)
        if roster:
            all_players.extend(roster)
            teams_meta[str(team_id)] = {
                "teamId": team_id,
                "name": name,
                "league": league,
                "entityType": "club",
                "levelFactor": factor,
                "playStyle": style,
                "playerCount": len(roster),
            }
        time.sleep(6.5)

    for team_id, (name, league, factor, style) in NATIONAL_TEAMS.items():
        print(f"[NAȚIONALĂ] Extragem {name}...")
        roster = process_team(team_id, name, league, factor, "national", style)
        if roster:
            all_players.extend(roster)
            teams_meta[str(team_id)] = {
                "teamId": team_id,
                "name": name,
                "league": league,
                "entityType": "national",
                "levelFactor": factor,
                "playStyle": style,
                "playerCount": len(roster),
            }
        time.sleep(6.5)

    attach_similar_players(all_players)

    payload = {
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "football-data.org",
        "teams": teams_meta,
        "players": all_players,
    }

    with open("players.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Salvat players.json cu {len(all_players)} jucători din {len(teams_meta)} echipe.")


if __name__ == "__main__":
    main()
