import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone

OUTPUT_PATH = "players.json"
API_KEY = os.environ.get("FOOTBALL_API_KEY", "").strip()
SOURCE_URL = os.environ.get("PLAYERS_SOURCE_URL", "").strip()

# Modifică SEASON în "2025" după ce activezi abonamentul plătit pe API-Football.
SEASON = os.environ.get("FOOTBALL_SEASON", "2024").strip()
# Exemple ligi: "39" = Premier League, "283" = SuperLiga România, "140" = La Liga, "78" = Bundesliga, "135" = Serie A
LEAGUE_IDS = [
    x.strip()
    for x in os.environ.get("FOOTBALL_LEAGUES", "39,283").split(",")
    if x.strip()
]
MAX_PAGES_PER_LEAGUE = int(os.environ.get("MAX_PAGES_PER_LEAGUE", "3"))

LEAGUE_FACTORS = {
    "39": 1.0,
    "140": 0.96,
    "78": 0.94,
    "135": 0.94,
    "61": 0.90,
    "283": 0.72,
}

DEFAULT_PLAYERS = [
    {
        "id": 1,
        "name": "Kendry Páez-M",
        "teamId": 101,
        "team": "Independiente del Valle",
        "league": "Liga Pro",
        "club": "Independiente del Valle (Liga Pro)",
        "pos": "AM/W",
        "age": 18,
        "leagueFactor": 0.75,
        "mins": 1640,
        "xg": 0.28,
        "xa": 0.34,
        "progPass": 6.4,
        "progCarry": 4.5,
        "def": 2.9,
        "duels": 54.0,
        "price": 12.0,
    },
    {
        "id": 5,
        "name": "Andrei Borza-R",
        "teamId": 102,
        "team": "Rapid București",
        "league": "SuperLiga",
        "club": "Rapid București (SuperLiga)",
        "pos": "FB",
        "age": 19,
        "leagueFactor": 0.72,
        "mins": 1950,
        "xg": 0.08,
        "xa": 0.19,
        "progPass": 6.5,
        "progCarry": 3.4,
        "def": 5.1,
        "duels": 58.0,
        "price": 2.2,
    },
    {
        "id": 26,
        "name": "Abdukodir Khusanov",
        "teamId": 103,
        "team": "Lens",
        "league": "Ligue 1",
        "club": "Lens (Ligue 1)",
        "pos": "CB",
        "age": 20,
        "leagueFactor": 0.90,
        "mins": 1680,
        "xg": 0.06,
        "xa": 0.04,
        "progPass": 6.7,
        "progCarry": 2.8,
        "def": 7.3,
        "duels": 72.0,
        "price": 12.0,
    },
    {
        "id": 201,
        "name": "Cristian Săpunaru-Vet",
        "teamId": 102,
        "team": "Rapid București",
        "league": "SuperLiga",
        "club": "Rapid București (SuperLiga)",
        "pos": "CB",
        "age": 34,
        "leagueFactor": 0.72,
        "mins": 1420,
        "xg": 0.04,
        "xa": 0.02,
        "progPass": 4.1,
        "progCarry": 1.1,
        "def": 5.4,
        "duels": 61.0,
        "price": 0.4,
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


def compute_kgx_score(p: dict) -> float:
    pos = p.get("pos", "DM/CM")
    xg = float(p.get("xg", 0) or 0)
    xa = float(p.get("xa", 0) or 0)
    pp = float(p.get("progPass", 0) or 0)
    pc = float(p.get("progCarry", 0) or 0)
    df = float(p.get("def", 0) or 0)
    du = float(p.get("duels", 50) or 50)
    lf = float(p.get("leagueFactor", 0.75) or 0.75)

    attack = min(100.0, (xg * 85.0) + (xa * 90.0))
    progression = min(100.0, (pp * 8.5) + (pc * 9.5))
    defense = min(100.0, (df * 9.0) + (du * 0.45))

    weights = {
        "ST": (0.55, 0.25, 0.20),
        "AM/W": (0.45, 0.35, 0.20),
        "DM/CM": (0.20, 0.45, 0.35),
        "FB": (0.20, 0.40, 0.40),
        "CB": (0.10, 0.25, 0.65),
        "GK": (0.05, 0.25, 0.70),
    }
    w_att, w_prog, w_def = weights.get(pos, (0.30, 0.35, 0.35))
    raw = (attack * w_att) + (progression * w_prog) + (defense * w_def)
    scaled = raw * (0.75 + 0.25 * lf)
    return round(max(10.0, min(99.0, scaled)), 1)


def estimate_price_millions(p: dict) -> float:
    score = float(p.get("kgxScore", 50) or 50)
    age = int(p.get("age", 25) or 25)
    lf = float(p.get("leagueFactor", 0.75) or 0.75)

    age_mult = 1.25 if age <= 21 else (1.10 if age <= 24 else (0.95 if age <= 28 else 0.65))
    base = ((score / 50.0) ** 2.1) * 2.5 * lf * age_mult
    return round(max(0.2, min(120.0, base)), 1)


def enrich_player(p: dict) -> dict:
    item = dict(p)
    if not item.get("team"):
        club_str = item.get("club") or "Club Necunoscut"
        item["team"] = club_str.split(" (")[0].strip()
    if not item.get("league"):
        club_str = item.get("club") or ""
        if "(" in club_str and club_str.endswith(")"):
            item["league"] = club_str.split("(")[-1][:-1].strip()
        else:
            item["league"] = "Ligă"
    item["club"] = f"{item['team']} ({item['league']})"
    item["kgxScore"] = compute_kgx_score(item)
    if not item.get("price"):
        item["price"] = estimate_price_millions(item)
    return item


def fetch_from_api_football(api_key: str):
    mapped_by_key = {}
    last_error = None

    for league_id in LEAGUE_IDS:
        lf = LEAGUE_FACTORS.get(league_id, 0.75)
        for page in range(1, MAX_PAGES_PER_LEAGUE + 1):
            params = urllib.parse.urlencode(
                {"league": league_id, "season": SEASON, "page": str(page)}
            )
            url = f"https://v3.football.api-sports.io/players?{params}"
            req = urllib.request.Request(
                url,
                headers={
                    "x-apisports-key": api_key,
                    "User-Agent": "KGXScoutBot/1.0",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=25) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
            except Exception as exc:
                last_error = exc
                break

            errors = payload.get("errors")
            if errors:
                last_error = RuntimeError(f"Eroare API-Football: {errors}")
                break

            items = payload.get("response") or []
            if not items:
                break

            for entry in items:
                p = entry.get("player") or {}
                stats_list = entry.get("statistics") or []
                st = stats_list[0] if stats_list else {}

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

                duels_pct = (
                    round((duels_won / duels_total) * 100, 1)
                    if duels_total > 0
                    else 55.0
                )
                team_obj = st.get("team") or {}
                league_obj = st.get("league") or {}
                team_name = team_obj.get("name") or "Club Necunoscut"
                league_name = league_obj.get("name") or f"Liga {league_id}"
                api_pos = ((st.get("games") or {}).get("position")) or ""
                age = p.get("age")
                pid = p.get("id") or len(mapped_by_key) + 1
                unique_key = f"{pid}_{team_obj.get('id') or team_name}"

                raw_player = {
                    "id": pid,
                    "name": p.get("name") or "Jucător",
                    "teamId": team_obj.get("id"),
                    "team": team_name,
                    "league": league_name,
                    "club": f"{team_name} ({league_name})",
                    "pos": map_pos(api_pos),
                    "age": age if isinstance(age, int) else 24,
                    "leagueFactor": lf,
                    "mins": int(mins),
                    "xg": round((goals * 0.85) / per90, 2),
                    "xa": round((assists * 0.9) / per90, 2),
                    "progPass": round(key_passes / per90, 1),
                    "progCarry": round(dribbles_succ / per90, 1),
                    "def": round((tackles + interceptions) / per90, 1),
                    "duels": duels_pct,
                }
                mapped_by_key[unique_key] = enrich_player(raw_player)

            paging = payload.get("paging") or {}
            total_pages = paging.get("total") or 1
            if page >= int(total_pages):
                break

    if not mapped_by_key and last_error is not None:
        raise last_error

    return list(mapped_by_key.values())


def fetch_external_players(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "KGXScoutBot/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if isinstance(data, dict) and isinstance(data.get("players"), list):
        return [enrich_player(x) for x in data["players"]]
    if isinstance(data, list):
        return [enrich_player(x) for x in data]
    return []


def load_existing_players():
    if os.path.exists(OUTPUT_PATH):
        try:
            with open(OUTPUT_PATH, "r", encoding="utf-8") as f:
                existing = json.load(f)
                if isinstance(existing.get("players"), list) and existing["players"]:
                    return [enrich_player(x) for x in existing["players"]]
        except Exception:
            pass
    return [enrich_player(x) for x in DEFAULT_PLAYERS]


def main():
    players = load_existing_players()

    if API_KEY:
        try:
            fetched = fetch_from_api_football(API_KEY)
            if fetched:
                players = fetched
            else:
                print(
                    "API-Football a răspuns fără jucători eligibili; păstrez lista curentă."
                )
        except Exception as exc:
            print(
                f"Avertisment la citirea API-Football: {exc}. Păstrez lista curentă."
            )
    elif SOURCE_URL:
        try:
            fetched = fetch_external_players(SOURCE_URL)
            if fetched:
                players = fetched
        except Exception as exc:
            print(
                f"Avertisment la citirea sursei externe: {exc}. Păstrez lista curentă."
            )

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
