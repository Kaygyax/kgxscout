const FORMATIONS = {
  compact_counter: {
    formation: "5-3-2",
    approach: "Bloc compact + tranziții rapide pe spațiile lăsate de adversar",
    slots: ["GK", "CB", "CB", "CB", "CM", "CM", "CM", "CM", "CM", "ST", "ST"],
    weights: { score: 0.45, def: 0.30, transition: 0.25 },
  },
  balanced_control: {
    formation: "4-2-3-1",
    approach: "Control echilibrat la mijloc + benzi rapide pentru progresie",
    slots: ["GK", "CB", "CB", "CM", "CM", "CM", "CM", "CM", "CM", "ST", "ST"],
    weights: { score: 0.55, def: 0.20, transition: 0.25 },
  },
  proactive_attack: {
    formation: "4-3-3",
    approach: "Inițiativă ofensivă + presiune pe construcția adversarului",
    slots: ["GK", "CB", "CB", "CM", "CM", "CM", "CM", "CM", "ST", "ST", "ST"],
    weights: { score: 0.55, atk: 0.30, transition: 0.15 },
  },
};

function tacticalPlayerRating(player, weights) {
  const tac = player.tacticalIndices || {};
  const scoreNorm = Number(player.kgxScore || 50);
  const defNorm = Number(tac.defensive ?? 50);
  const atkNorm = Number(tac.attacking ?? 50);
  const trNorm = Number(tac.transition ?? 50);

  return (
    scoreNorm * (weights.score || 0.5) +
    defNorm * (weights.def || 0) +
    atkNorm * (weights.atk || 0) +
    trNorm * (weights.transition || 0)
  );
}

export function filterScoutingPlayers(players, {
  entityType = "all",
  pos = "ALL",
  horizon = "ALL",
  onlyUndervalued = false,
  minMins = 0,
  search = "",
} = {}) {
  const q = search.trim().toLowerCase();

  return players.filter((p) => {
    if (entityType !== "all" && p.entityType !== entityType) return false;
    if (pos !== "ALL" && p.pos !== pos) return false;
    if (horizon !== "ALL" && p.horizon !== horizon) return false;
    if (onlyUndervalued && !p.isUndervalued) return false;
    if ((p.mins || 0) < minMins) return false;
    if (q) {
      const hay = `${p.name || ""} ${p.club || ""} ${p.league || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function findReplacements(players, targetPlayer, { preferCheaperOrYounger = true } = {}) {
  if (!targetPlayer) return [];

  return players
    .filter((p) => !(p.id === targetPlayer.id && p.teamId === targetPlayer.teamId))
    .filter((p) => p.pos === targetPlayer.pos && p.entityType === targetPlayer.entityType)
    .map((p) => {
      const scoreGap = Math.abs((p.kgxScore || 0) - (targetPlayer.kgxScore || 0));
      const priceSavings = (targetPlayer.price || 0) - (p.price || 0);
      const ageAdvantage = (targetPlayer.age || 25) - (p.age || 25);

      let fitScore = 100 - scoreGap * 2.2 + (p.valueIndex || 0) * 0.25;
      if (preferCheaperOrYounger) {
        if (priceSavings > 0) fitScore += Math.min(15, priceSavings * 0.6);
        if (ageAdvantage > 0) fitScore += Math.min(10, ageAdvantage * 2.0);
      }

      return { ...p, fitScore: Number(fitScore.toFixed(1)) };
    })
    .sort((a, b) => b.fitScore - a.fitScore)
    .slice(0, 5);
}

export function buildMatchSquad({
  players,
  myTeamId,
  opponentTeamId,
  teams = {},
}) {
  const squadPool = players.filter((p) => Number(p.teamId) === Number(myTeamId));
  const meMeta = teams[String(myTeamId)] || { name: "Echipa mea", levelFactor: 0.8 };
  const oppMeta = teams[String(opponentTeamId)] || {
    name: "Adversar",
    levelFactor: 0.9,
    playStyle: "possession",
  };

  const levelGap = (oppMeta.levelFactor || 0.9) - (meMeta.levelFactor || 0.8);
  let blueprint = FORMATIONS.balanced_control;

  if (levelGap >= 0.12 || oppMeta.playStyle === "possession") {
    blueprint = FORMATIONS.compact_counter;
  } else if (levelGap <= -0.05) {
    blueprint = FORMATIONS.proactive_attack;
  }

  const ranked = [...squadPool]
    .map((p) => ({
      ...p,
      matchFitScore: Number(tacticalPlayerRating(p, blueprint.weights).toFixed(1)),
    }))
    .sort((a, b) => b.matchFitScore - a.matchFitScore);

  const usedKeys = new Set();
  const startingXI = [];

  for (const slotPos of blueprint.slots) {
    const candidate =
      ranked.find((p) => !usedKeys.has(`${p.teamId}_${p.id}`) && p.pos === slotPos) ||
      ranked.find((p) => !usedKeys.has(`${p.teamId}_${p.id}`));

    if (candidate) {
      usedKeys.add(`${candidate.teamId}_${candidate.id}`);
      startingXI.push({ ...candidate, assignedRole: slotPos });
    }
  }

  const bench = ranked
    .filter((p) => !usedKeys.has(`${p.teamId}_${p.id}`))
    .slice(0, 7);

  const focusText =
    blueprint === FORMATIONS.compact_counter
      ? "dueluri, închidere și tranziții rapide"
      : blueprint === FORMATIONS.proactive_attack
        ? "contribuții ofensive și progresie"
        : "echilibru între faza defensivă și ieșirea cu mingea";

  const rationale = [
    `Adversar bifat: ${oppMeta.name} (nivel ${oppMeta.levelFactor ?? "N/A"}, stil ${oppMeta.playStyle || "echilibrat"}).`,
    `Formație recomandată pentru ${meMeta.name}: ${blueprint.formation} — ${blueprint.approach}.`,
    `Selecția favorizează jucătorii cu profil adaptat pentru ${focusText}.`,
  ];

  return {
    myTeam: meMeta.name,
    opponentTeam: oppMeta.name,
    entityType: meMeta.entityType || "club",
    formation: blueprint.formation,
    approach: blueprint.approach,
    startingXI,
    bench,
    rationale,
  };
}

const STORAGE_KEY = "kgx_scouting_shortlist_v1";

export const ShortlistManager = {
  getAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  },
  savePlayer(player, { status = "Urmărit live", note = "" } = {}) {
    const map = this.getAll();
    const key = `${player.teamId}_${player.id}`;
    map[key] = {
      id: player.id,
      teamId: player.teamId,
      name: player.name,
      club: player.club,
      entityType: player.entityType,
      pos: player.pos,
      horizon: player.horizon,
      kgxScore: player.kgxScore,
      status,
      note,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    return map;
  },
  removePlayer(player) {
    const map = this.getAll();
    delete map[`${player.teamId}_${player.id}`];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    return map;
  },
};
