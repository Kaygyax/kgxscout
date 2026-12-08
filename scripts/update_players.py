import json
import os
import urllib.request
from datetime import datetime, timezone

OUTPUT_PATH = "players.json"
# Opțional: poți seta în GitHub Secrets un URL către un feed JSON/API extern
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
    if SOURCE_URL:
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
