import json
import os
import time
from datetime import datetime, timezone
import requests

API_KEY = os.environ.get("FOOTBALL_API_KEY", "").strip()
BASE_URL = "https://v3.football.api-sports.io"
SEASON = 2024  # Planul Free API-Football suportă sezoanele 2022–2024

# Cluburi: team_id: (nume_scurt, liga, coeficient_liga, stil_joc)
# stil_joc: "possession" | "structured_block" | "high_press" | "direct_transition"
CLUB_TEAMS_TO_FETCH = {
    50: ("Manchester City", "Premier League", 1.00, "possession"),
    40: ("Liverpool", "Premier League", 1.00, "high_press"),
    42: ("Arsenal", "Premier League", 1.00, "possession"),
    529: ("FC Barcelona", "La Liga", 0.96, "possession"),
    541: ("Real Madrid", "La Liga", 0.96, "direct_transition"),
    505: ("Inter", "Serie A", 0.94, "structured_block"),
    157: ("Bayern München", "Bundesliga", 0.93, "high_press"),
    85: ("Paris Saint Germain", "Ligue 1", 0.90, "possession"),
    559: ("FCSB", "Liga 1 RO", 0.58, "possession"),
    2582: ("Dinamo București", "Liga 1 RO", 0.55, "structured_block"),
    2577: ("CFR Cluj", "Liga 1 RO", 0.56, "structured_block"),
    2585: ("Universitatea Craiova", "Liga 1 RO", 0.56, "direct_transition"),
}

# Echipe naționale: team_id: (nume_nationala, confederatie_sau_grupa, coeficient_nivel, stil_joc)
NATIONAL_TEAMS_TO_FETCH = {
    1529: ("România", "UEFA / Naționale", 0.78, "structured_block"),
    768: ("Italia", "UEFA / Naționale", 0.96, "possession"),
    2: ("Franța", "UEFA / Naționale", 0.99, "direct_transition"),
    9: ("Spania", "UEFA / Naționale", 0.99, "possession"),
    25: ("Germania", "UEFA / Naționale", 0.97, "high_press"),
    10: ("Anglia", "UEFA / Naționale", 0.97, "possession"),
    27: ("Portugalia", "UEFA / Naționale", 0.96, "possession"),
    1118: ("Belgia", "UEFA / Naționale", 0.92, "direct_transition"),
    1114: ("Olanda", "UEFA / Naționale", 0.94, "high_press"),
    26: ("Argentina", "CONMEBOL / Naționale", 0.99, "possession"),
    6: ("Brazilia", "CONMEBOL / Naționale", 0.97, "direct_transition"),
    767: ("Croația", "UEFA / Naționale", 0.90, "possession"),
}

POS_MAP = {
    "Goalkeeper": "GK",
    "Defender": "CB",
    "Midfielder": "CM",
    "Attacker": "ST",
}


def api_get(endpoint: str, params: dict) -> dict:
    headers = {"x-apisports-key": API_KEY}
    resp = requests.get(f"{BASE_URL}/{endpoint}", headers=headers, params=params, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    if data.get("errors"):
        print("API errors:", data.get("errors"))
    return data


def compute_kgx_score(
    pos: str,
    age: int,
    mins: int,
    goals: int,
    assists: int,
    rating: float,
    league_factor: float,
) -> float:
    per90_contrib = ((goals + assists) / max(mins, 90)) * 90.0
    base_rating = rating if rating > 0 else 6.5
    raw_perf = (base_rating * 10.5) + (per90_contrib * 18.0)

    if pos == "GK":
        raw_perf = base_rating * 11.2
    elif pos == "CB":
        raw_perf = (base_rating * 10.8) + (per90_contrib * 12.0)

    age_boost = 1.08 if age <= 21 else (1.04 if age <= 24 else 1.0)
    minutes_reliability = min(1.0, 0.75 + (mins / 2500.0) * 0.25)

    score = raw_perf * league_factor * age_boost * minutes_reliability
    return round(min(99.0, max(45.0, score)), 1)


def estimate_price(kgx_score: float, age: int, league_factor: float) -> float:
    age_mult = 1.45 if age <= 21 else (1.20 if age <= 25 else 0.85)
    base = ((kgx_score / 50.0) ** 2.4) * 4.5 * league_factor * age_mult
    return round(max(0.3, min(140.0, base)), 1)


def classify_horizon(age: int, mins: int, kgx_score: float) -> str:
    if age <= 21:
        return "Viitor"
    if age <= 23 and (mins >= 600 or kgx_score >= 70):
        return "Prezent & Viitor"
    return "Prezent"


def classify_sample_reliability(mins: int) -> str:
    if mins >= 1500:
        return "Consolidat"
    if mins >= 540:
        return "Moderat"
    return "Eșantion mic"


def compute_value_index(kgx_score: float, price: float, age: int, league_factor: float) -> float:
    safe_price = max(price, 0.3)
    under_the_radar_bonus = 1.08 if (age <= 23 and league_factor <= 0.78) else 1.0
    raw_index = ((kgx_score ** 1.35) / (safe_price ** 0.55)) * under_the_radar_bonus / 10.0
    return round(min(100.0, max(1.0, raw_index)), 1)


def attach_similar_players(players: list) -> None:
    for p in players:
        candidates = []
        for other in players:
            if other.get("id") == p.get("id") and other.get("teamId") == p.get("teamId"):
                continue
            if other.get("pos") != p.get("pos"):
                continue
            if other.get("entityType") != p.get("entityType"):
                continue

            score_diff = abs((p.get("kgxScore") or 0) - (other.get("kgxScore") or 0))
            contrib_diff = abs(
                ((p.get("xg") or 0) + (p.get("xa") or 0))
                - ((other.get("xg") or 0) + (other.get("xa") or 0))
            ) * 15.0
            prog_diff = abs((p.get("progPass") or 0) - (other.get("progPass") or 0)) * 2.0
            similarity_distance = score_diff + contrib_diff + prog_diff
            candidates.append((similarity_distance, other))

        candidates.sort(key=lambda x: x[0])
        p["similarPlayers"] = [
            {
                "id": item.get("id"),
                "name": item.get("name"),
                "club": item.get("club"),
                "age": item.get("age"),
                "kgxScore": item.get("kgxScore"),
                "price": item.get("price"),
                "horizon": item.get("horizon"),
            }
            for _, item in candidates[:3]
        ]


def fetch_roster(
    team_id: int,
    team_name: str,
    group_or_league: str,
    level_factor: float,
    entity_type: str = "club",
    play_style: str = "possession",
) -> list:
    players_out = []
    page = 1

    while True:
        if page > 3:
            break

        time.sleep(7)
        data = api_get("players", {"team": team_id, "season": SEASON, "page": page})
        response_items = data.get("response", [])
        if not response_items:
            break

        for item in response_items:
            p = item.get("player", {})
            stats_list = item.get("statistics", [])
            if not stats_list:
                continue

            st = stats_list[0]
            games = st.get("games", {})
            goals_data = st.get("goals", {})
            passes_data = st.get("passes", {})
            duels_data = st.get("duels", {})

            mins = games.get("minutes") or 0
            raw_pos = games.get("position") or "Midfielder"
            pos = POS_MAP.get(raw_pos, "CM")
            age = p.get("age") or 24
            goals = goals_data.get("total") or 0
            assists = goals_data.get("assists") or 0
            rating = float(games.get("rating") or 6.6)

            duels_total = duels_data.get("total") or 0
            duels_won = duels_data.get("won") or 0
            duels_pct = round((duels_won / duels_total) * 100, 1) if duels_total > 0 else 50.0
            key_passes = passes_data.get("key") or 0
            prog_pass = round((key_passes / max(mins, 90)) * 90, 2)
            xg_90 = round((goals / max(mins, 90)) * 90, 2)
            xa_90 = round((assists / max(mins, 90)) * 90, 2)
            prog_carry = round(prog_pass * 0.65, 2)
            def_metric = round(duels_pct / 35.0, 2)

            kgx_score = compute_kgx_score(pos, age, mins, goals, assists, rating, level_factor)
            price = estimate_price(kgx_score, age, level_factor)
            horizon = classify_horizon(age, mins, kgx_score)
            sample_reliability = classify_sample_reliability(mins)
            value_index = compute_value_index(kgx_score, price, age, level_factor)

            defensive_index = round(min(100.0, duels_pct * 0.8 + def_metric * 12.0), 1)
            attacking_index = round(min(100.0, (xg_90 + xa_90) * 45.0 + prog_pass * 6.0), 1)
            transition_index = round(min(100.0, (prog_pass + prog_carry) * 9.0 + kgx_score * 0.35), 1)

            players_out.append({
                "id": p.get("id"),
                "name": p.get("name"),
                "entityType": entity_type,
                "teamId": team_id,
                "team": team_name,
                "league": group_or_league,
                "club": f"{team_name} ({group_or_league})",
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
                "kgxScore": kgx_score,
                "price": price,
                "valueIndex": value_index,
                "isUndervalued": bool(value_index >= 55.0 and mins >= 360),
                "horizon": horizon,
                "sampleReliability": sample_reliability,
                "tacticalIndices": {
                    "defensive": defensive_index,
                    "attacking": attacking_index,
                    "transition": transition_index,
                },
            })

        paging = data.get("paging", {})
        total_pages = paging.get("total", 1) or 1
        if page >= min(total_pages, 3):
            break

        page += 1

    return players_out


def main():
    if not API_KEY:
        raise RuntimeError("Lipsește variabila de mediu FOOTBALL_API_KEY.")

    all_players = []
    teams_meta = {}

    for team_id, (team_name, league_name, league_factor, play_style) in CLUB_TEAMS_TO_FETCH.items():
        print(f"[CLUB] Extragem lotul pentru {team_name} ({league_name})...")
        roster = fetch_roster(
            team_id,
            team_name,
            league_name,
            league_factor,
            entity_type="club",
            play_style=play_style,
        )
        print(f"  -> {len(roster)} jucători extrași.")
        all_players.extend(roster)
        teams_meta[str(team_id)] = {
            "teamId": team_id,
            "name": team_name,
            "league": league_name,
            "entityType": "club",
            "levelFactor": league_factor,
            "playStyle": play_style,
            "playerCount": len(roster),
        }
        time.sleep(0.4)

    for team_id, (nat_name, group_name, level_factor, play_style) in NATIONAL_TEAMS_TO_FETCH.items():
        print(f"[NAȚIONALĂ] Extragem lotul pentru {nat_name}...")
        roster = fetch_roster(
            team_id,
            nat_name,
            group_name,
            level_factor,
            entity_type="national",
            play_style=play_style,
        )
        print(f"  -> {len(roster)} jucători extrași.")
        all_players.extend(roster)
        teams_meta[str(team_id)] = {
            "teamId": team_id,
            "name": nat_name,
            "league": group_name,
            "entityType": "national",
            "levelFactor": level_factor,
            "playStyle": play_style,
            "playerCount": len(roster),
        }
        time.sleep(0.4)

    attach_similar_players(all_players)

    output = {
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "teams": teams_meta,
        "players": all_players,
    }

    with open("players.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(f"Salvat players.json cu {len(all_players)} jucători din {len(teams_meta)} echipe (cluburi + naționale).")


if __name__ == "__main__":
    main()
