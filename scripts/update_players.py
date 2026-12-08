import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone

OUTPUT_PATH = "players.json"
API_KEY = os.environ.get("FOOTBALL_API_KEY", "").strip()
SOURCE_URL = os.environ.get("PLAYERS_SOURCE_URL", "").strip()

DEFAULT_PLAYERS = [
    {
        "id": 1,
        "name": "Kendry Páez-M",
        "club": "Independiente del Valle (Ecuador)",
        "pos": "AM/W",
        "age": 18,
        "leagueFactor": 0.72,
        "mins": 1640,
        "xg": 0.28,
        "xa": 0.34,
        "progPass": 6.4,
        "progCarry": 4.5,
        "def": 2.9,
        "duels": 54,
        "price": 3.5,
    },
    {
        "id": 5,
        "name": "Andrei Borza-R",
        "club": "Rapid București (Liga 1 RO)",
        "pos": "FB",
        "age": 19,
        "leagueFactor": 0.72,
        "mins": 1950,
        "xg": 0.08,
        "xa": 0.19,
        "progPass": 6.5,
        "progCarry": 3.4,
        "def": 5.1,
        "duels": 58,
        "price": 1.8,
    },
    {
        "id": 26,
        "name": "Abdukodir Khusanov",
        "club": "Energetik-BGU (Belarus)",
        "pos": "CB",
        "age": 19,
        "leagueFactor": 0.64,
        "mins": 1680,
        "xg": 0.06,
        "xa": 0.04,
        "progPass": 6.7,
        "progCarry": 2.8,
        "def": 7.3,
        "duels": 72,
        "price": 0.9,
    },
]


def map_pos(api_pos: str) -> str:
    pos = (api_pos or "").strip().lower()
    if pos.startswith("g"):
        return "GK"
    if pos.startswith("d"):
        return "CB"
    if pos.startswith("m"):
        return "DM/CM"
    if pos.startswith("a") or pos.startswith("f"):
        return "ST"
    return "DM/CM"


def fetch_from_api_football(api_key: str):
    params = urllib.parse.urlencode({"league": "39", "season": "2024", "page": "1"})
    url = f"https://v3.football.api-sports.io/players?{params}"
    req = urllib.request.Request(
        url,
        headers={
            "x-apisports-key": api_key,
            "User-Agent": "KGXScoutBot/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    errors = payload.get("errors")
    if errors:
        raise RuntimeError(f"Eroare API-Football: {errors}")

    items = payload.get("response") or []
    mapped = []

    for entry in items:
        p = entry.get("player") or {}
        stats_list = entry.get("statistics") or []
        st = stats_list[0] if stats_list else {}

        age = p.get("age")
        if isinstance(age, int) and age > 26:
            continue

        mins = ((st.get("games") or {}).get("minutes")) or 0
        if mins < 90:
            continue

        per90 = mins / 90.0
        goals = ((st.get("goals") or {}).get("total")) or 0
        assists = ((st.get("goals") or {}).get("assists")) or 0
        key_passes = ((st.get("passes") or {}).get("key")) or 0
        tackles = ((st.get("tackles") or {}).get("total")) or 0
        interceptions = ((st.get("tackles") or {}).get("interceptions")) or 0
        dribbles_succ = ((st.get("dribbles") or {}).get("success")) or 0
        duels_won = ((st.get("duels") or {}).get("won")) or 0
        duels_total = ((st.get("duels") or {}).get("total")) or 0

        duels_pct = round((duels_won / duels_total) * 100, 1) if duels_total > 0 else 55.0
        team_name = ((st.get("team") or {}).get("name")) or "Club Necunoscut"
        league_name = ((st.get("league") or {}).get("name")) or "Ligă"
        api_pos = ((st.get("games") or {}).get("position")) or ""

        mapped.append(
            {
                "id": p.get("id") or (len(mapped) + 1),
                "name": p.get("name") or "Jucător",
                "club": f"{team_name} ({league_name})",
                "pos": map_pos(api_pos),
                "age": age if isinstance(age, int) else 21,
                "leagueFactor": 0.95,
                "mins": int(mins),
                "xg": round((goals * 0.85) / per90, 2),
                "xa": round((assists * 0.9) / per90, 2),
                "progPass": round(key_passes / per90, 1),
                "progCarry": round(dribbles_succ / per90, 1),
                "def": round((tackles + interceptions) / per90, 1),
                "duels": duels_pct,
                "price": 2.5,
            }
        )

    return mapped


def fetch_external_players(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "KGXScoutBot/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if isinstance(data, dict) and isinstance(data.get("players"), list):
        return data["players"]
    if isinstance(data, list):
        return data
    return []


def main():
    players = DEFAULT_PLAYERS

    if API_KEY:
        try:
            fetched = fetch_from_api_football(API_KEY)
            if fetched:
                players = fetched
            else:
                print("API-Football a răspuns fără jucători eligibili; păstrez lista curentă.")
        except Exception as exc:
            print(f"Avertisment la citirea API-Football: {exc}. Păstrez lista curentă.")
            if os.path.exists(OUTPUT_PATH):
                with open(OUTPUT_PATH, "r", encoding="utf-8") as f:
                    existing = json.load(f)
                    if isinstance(existing.get("players"), list) and existing["players"]:
                        players = existing["players"]
    elif SOURCE_URL:
        try:
            fetched = fetch_external_players(SOURCE_URL)
            if fetched:
                players = fetched
        except Exception as exc:
            print(f"Avertisment la citirea sursei externe: {exc}. Păstrez lista curentă.")
            if os.path.exists(OUTPUT_PATH):
                with open(OUTPUT_PATH, "r", encoding="utf-8") as f:
                    existing = json.load(f)
                    if isinstance(existing.get("players"), list) and existing["players"]:
                        players = existing["players"]

    payload = {
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "players": players,
    }

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"Actualizat {OUTPUT_PATH} cu {len(players)} jucători.")


if __name__ == "__main__":
    main()
