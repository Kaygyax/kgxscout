import json
import os
import time
from datetime import datetime, timezone
import requests

API_KEY = os.environ.get("FOOTBALL_API_KEY", "").strip()
BASE_URL = "https://v3.football.api-sports.io"
SEASON = 2024  # Schimbă în 2026 dacă ai sezonul 2026/2027 activ în planul tău API-Football

# Listă de cluburi (team_id: (nume_scurt, liga, coeficient_liga))
# Poți adăuga oricâte echipe dorești folosind ID-urile lor din API-Football
TEAMS_TO_FETCH = {
    50: ("Manchester City", "Premier League", 1.00),
    40: ("Liverpool", "Premier League", 1.00),
    42: ("Arsenal", "Premier League", 1.00),
    529: ("FC Barcelona", "La Liga", 0.96),
    541: ("Real Madrid", "La Liga", 0.96),
    505: ("Inter", "Serie A", 0.94),
    157: ("Bayern München", "Bundesliga", 0.93),
    85: ("Paris Saint Germain", "Ligue 1", 0.90),
    559: ("FCSB", "Liga 1 RO", 0.58),
    2582: ("Dinamo București", "Liga 1 RO", 0.55),
    2577: ("CFR Cluj", "Liga 1 RO", 0.56),
    2585: ("Universitatea Craiova", "Liga 1 RO", 0.56),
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


def compute_kgx_score(pos: str, age: int, mins: int, goals: int, assists: int, rating: float, league_factor: float) -> float:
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


def fetch_team_roster(team_id: int, team_name: str, league_name: str, league_factor: float) -> list:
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

            kgx_score = compute_kgx_score(pos, age, mins, goals, assists, rating, league_factor)
            price = estimate_price(kgx_score, age, league_factor)

            players_out.append({
                "id": p.get("id"),
                "name": p.get("name"),
                "teamId": team_id,
                "team": team_name,
                "league": league_name,
                "club": f"{team_name} ({league_name})",
                "pos": pos,
                "age": age,
                "leagueFactor": league_factor,
                "mins": mins,
                "xg": round((goals / max(mins, 90)) * 90, 2),
                "xa": round((assists / max(mins, 90)) * 90, 2),
                "progPass": prog_pass,
                "progCarry": round(prog_pass * 0.65, 2),
                "def": round(duels_pct / 35.0, 2),
                "duels": duels_pct,
                "kgxScore": kgx_score,
                "price": price,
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
    for team_id, (team_name, league_name, league_factor) in TEAMS_TO_FETCH.items():
        print(f"Extragem lotul pentru {team_name} ({league_name})...")
        roster = fetch_team_roster(team_id, team_name, league_name, league_factor)
        print(f"  -> {len(roster)} jucători extrași.")
        all_players.extend(roster)
        time.sleep(0.4)

    output = {
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "players": all_players,
    }

    with open("players.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(f"Salvat players.json cu {len(all_players)} jucători din {len(TEAMS_TO_FETCH)} cluburi.")


if __name__ == "__main__":
    main()
