(function () {
  const SHORTLIST_KEY = "kgxscout_shortlist_v1";

  const SAMPLE_ALGO_DATA = [
    {
      player_name: "Jucător A (Liga 2 Belgia)",
      position: "CM",
      age: 20,
      minutes_played: 1450,
      market_value_eur: 800000,
      league_elo: 1420,
      vaep_per_90: 0.42,
      progressive_actions_90: 9.8,
      defensive_pressure_90: 18.2,
      injury_days_last_year: 5,
      growth_rate: 0.22,
    },
    {
      player_name: "Jucător B (Premier League)",
      position: "CM",
      age: 27,
      minutes_played: 2100,
      market_value_eur: 45000000,
      league_elo: 1860,
      vaep_per_90: 0.48,
      progressive_actions_90: 10.1,
      defensive_pressure_90: 17.5,
      injury_days_last_year: 12,
      growth_rate: 0.02,
    },
    {
      player_name: "Jucător C (Superliga România)",
      position: "CM",
      age: 19,
      minutes_played: 1200,
      market_value_eur: 650000,
      league_elo: 1350,
      vaep_per_90: 0.39,
      progressive_actions_90: 8.9,
      defensive_pressure_90: 19.5,
      injury_days_last_year: 0,
      growth_rate: 0.30,
    },
  ];

  let dataset = { players: [], teams: {}, updatedAt: "" };
  let selectedPlayer = null;
  let currentFilteredPlayers = [];

  const el = (id) => document.getElementById(id);

  function setStatusText(text) {
    ["metaInfo", "tacticsMetaInfo", "radarMetaInfo"].forEach((id) => {
      if (el(id)) el(id).textContent = text;
    });
  }

  const ShortlistStore = {
    getAll() {
      try {
        return JSON.parse(localStorage.getItem(SHORTLIST_KEY) || "{}");
      } catch {
        return {};
      }
    },
    save(player, meta = {}) {
      const all = this.getAll();
      const key = `${player.teamId ?? "0"}_${player.id ?? player.name}`;
      all[key] = {
        key,
        id: player.id ?? player.name,
        teamId: player.teamId ?? 0,
        name: player.name,
        pos: player.pos,
        club: player.club,
        kgxScore: player.kgxScore,
        horizon: player.horizon || "Prezent",
        status: meta.status || "Urmărit live",
        note: meta.note || "",
      };
      localStorage.setItem(SHORTLIST_KEY, JSON.stringify(all));
    },
    remove(key) {
      const all = this.getAll();
      delete all[key];
      localStorage.setItem(SHORTLIST_KEY, JSON.stringify(all));
    },
  };

  function setupShowcaseImageFallback() {
    const img = el("heroShowcaseImg");
    if (!img) return;
    const fallbacks = [
      "./Gemini_Generated_Image.jpeg",
      "./kgx-banner.jpg",
      "./Gemini_Generated_Image.jpg",
      "https://kgxscout.com/Gemini_Generated_Image.jpeg",
    ];
    let idx = 0;
    img.addEventListener("error", () => {
      idx += 1;
      if (idx < fallbacks.length) {
        img.src = fallbacks[idx];
      }
    });
  }

  function extractPlayersArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (!raw || typeof raw !== "object") return [];
    if (Array.isArray(raw.players)) return raw.players;
    if (Array.isArray(raw.data)) return raw.data;
    if (raw.players && typeof raw.players === "object") return Object.values(raw.players);
    return [];
  }

  function inferHorizon(p) {
    if (p.horizon) return p.horizon;
    const age = Number(p.age ?? 24);
    const mins = Number(p.mins ?? p.minutes_played ?? 0);
    const score = Number(p.kgxScore ?? p.KGX_Score ?? 60);
    if (age <= 21) return "Viitor";
    if (age <= 23 && (mins >= 600 || score >= 70)) return "Prezent & Viitor";
    return "Prezent";
  }

  function inferValueIndex(p) {
    if (typeof p.valueIndex === "number") return p.valueIndex;
    const score = Number(p.kgxScore ?? p.KGX_Score ?? 60);
    const price = Math.max(0.3, Number(p.price ?? (p.market_value_eur ? p.market_value_eur / 1000000 : 5)));
    const factor = Number(p.leagueFactor ?? 0.8);
    const age = Number(p.age ?? 24);
    const bonus = age <= 23 && factor <= 0.82 ? 1.08 : 1.0;
    return Number(
      Math.min(100, Math.max(1, ((Math.pow(score, 1.35) / Math.pow(price, 0.55)) * bonus) / 10)).toFixed(1)
    );
  }

  function enrichPlayers(rawPlayers) {
    return (Array.isArray(rawPlayers) ? rawPlayers : []).map((p, i) => {
      const horizon = inferHorizon(p);
      const valueIndex = inferValueIndex(p);
      const mins = Number(p.mins ?? p.minutes_played ?? 0);
      const kgxScore = Number(p.kgxScore ?? p.KGX_Score ?? 60);
      const priceVal = p.price ?? (typeof p.market_value_eur === "number" ? Number((p.market_value_eur / 1000000).toFixed(2)) : null);
      const priceNum = Number(priceVal ?? 10);
      const isUndervalued = Boolean(
        p.isUndervalued || (valueIndex >= 32 && mins >= 300) || (kgxScore >= 72 && priceNum <= 28 && mins >= 300)
      );
      const duels = Number(p.duels ?? 50);
      const xg = Number(p.xg ?? 0);
      const xa = Number(p.xa ?? 0);
      const progPass = Number(p.progPass ?? 0);
      const progCarry = Number(p.progCarry ?? progPass * 0.65);
      const defVal = Number(p.def ?? duels / 35);

      return {
        ...p,
        id: p.id ?? `p_${i}`,
        name: p.name || p.player_name || `Jucător #${i + 1}`,
        pos: p.pos || p.position || "CM",
        club: p.club || p.team || p.league || "Club necunoscut",
        entityType: p.entityType || "club",
        mins,
        kgxScore,
        price: priceVal,
        xg,
        xa,
        horizon,
        valueIndex,
        isUndervalued,
        sampleReliability:
          p.sampleReliability || (mins >= 1500 ? "Consolidat" : mins >= 540 ? "Moderat" : "Eșantion mic"),
        tacticalIndices: p.tacticalIndices || {
          defensive: Number(Math.min(100, duels * 0.8 + defVal * 12).toFixed(1)),
          attacking: Number(Math.min(100, (xg + xa) * 45 + progPass * 6).toFixed(1)),
          transition: Number(Math.min(100, (progPass + progCarry) * 9 + kgxScore * 0.35).toFixed(1)),
        },
      };
    });
  }

  function normalizeTeams(rawData, players) {
    const map = {};
    if (rawData && rawData.teams && typeof rawData.teams === "object") {
      for (const [k, v] of Object.entries(rawData.teams)) {
        map[String(k)] = { ...v };
      }
    }
    for (const p of players) {
      const key = String(p.teamId ?? p.club);
      if (!map[key]) {
        map[key] = {
          teamId: p.teamId ?? key,
          name: p.team || p.club || "Echipă",
          league: p.league || "",
          entityType: p.entityType || "club",
          levelFactor: p.leagueFactor ?? 0.85,
          playStyle: p.playStyle || "possession",
        };
      }
    }
    return map;
  }

  function updateKPIs() {
    const players = dataset.players || [];
    const teams = Object.keys(dataset.teams || {}).length;
    const undervalued = players.filter((p) => p.isUndervalued).length;
    const shortlisted = Object.keys(ShortlistStore.getAll()).length;

    if (el("kpiPlayers")) el("kpiPlayers").textContent = String(players.length);
    if (el("kpiTeams")) el("kpiTeams").textContent = String(teams);
    if (el("kpiUndervalued")) el("kpiUndervalued").textContent = String(undervalued);
    if (el("kpiShortlist")) el("kpiShortlist").textContent = String(shortlisted);

    if (el("radarKpiPlayers")) el("radarKpiPlayers").textContent = String(players.length);
    if (el("radarKpiUndervalued")) el("radarKpiUndervalued").textContent = String(undervalued);
    if (el("radarKpiShortlist")) el("radarKpiShortlist").textContent = String(shortlisted);
  }

  function buildSquad(players, teams, myTeamId, oppTeamId) {
    const myTeamObj = teams[String(myTeamId)] || {};
    const oppTeamObj = teams[String(oppTeamId)] || {};
    const myName = myTeamObj.name || "Echipa mea";
    const oppName = oppTeamObj.name || "Adversar";
    const myFactor = Number(myTeamObj.levelFactor ?? 0.85);
    const oppFactor = Number(oppTeamObj.levelFactor ?? 0.85);
    const oppStyle = oppTeamObj.playStyle || "possession";

    let formation = "4-3-3";
    let approach = "Control echilibrat și progresie organizată pe benzi.";
    const rationale = [];

    if (oppFactor - myFactor >= 0.08 || oppStyle === "possession") {
      formation = "5-3-2";
      approach = "Bloc compact + tranziții rapide pe spațiile lăsate de adversar.";
      rationale.push(`Adversar identificat: ${oppName} (coeficient nivel ${oppFactor.toFixed(2)}, stil ${oppStyle}).`);
      rationale.push(`Formație recomandată pentru ${myName}: ${formation} — densitate centrală și ieșiri rapide pe contraatac.`);
    } else if (myFactor - oppFactor >= 0.06) {
      formation = "4-2-3-1";
      approach = "Presing susținut, posesie superioară și creație între linii.";
      rationale.push(`${myName} are avantaj de nivel (${myFactor.toFixed(2)} vs ${oppFactor.toFixed(2)}).`);
      rationale.push(`Formație recomandată: ${formation} — dublu pivot pentru echilibru și trei oameni ofensivi de creație.`);
    } else {
      rationale.push(`Duel echilibrat între ${myName} și ${oppName}.`);
      rationale.push(`Formație recomandată: ${formation} — echilibru între presing, tranziție și densitate la mijloc.`);
    }

    const squadPool = players.filter((p) => String(p.teamId) === String(myTeamId));
    const pool = squadPool.length >= 11 ? squadPool : players;

    const slots =
      formation === "5-3-2"
        ? ["GK", "CB", "CB", "CB", "CM", "CM", "CM", "ST", "ST", "CM", "CB"]
        : formation === "4-2-3-1"
        ? ["GK", "CB", "CB", "CM", "CM", "CM", "CM", "CM", "ST", "ST", "CB"]
        : ["GK", "CB", "CB", "CM", "CM", "CM", "ST", "ST", "ST", "CB", "CM"];

    function scoreForSlot(p, role) {
      const ti = p.tacticalIndices || {};
      const defS = Number(ti.defensive ?? 60);
      const attS = Number(ti.attacking ?? 60);
      const trnS = Number(ti.transition ?? 60);
      const base = Number(p.kgxScore ?? 60) * 0.55;

      let roleBonus = 0;
      if (p.pos === role) roleBonus += 12;
      else if (role === "GK" && p.pos !== "GK") roleBonus -= 40;
      else if (role === "ST" && p.pos === "ST") roleBonus += 14;
      else if (role === "CB" && p.pos === "CB") roleBonus += 10;

      const styleScore =
        role === "ST"
          ? attS * 0.3 + trnS * 0.15
          : role === "CB" || role === "GK"
          ? defS * 0.3 + trnS * 0.15
          : trnS * 0.25 + attS * 0.15;

      return Number((base + styleScore + roleBonus).toFixed(1));
    }

    const usedIds = new Set();
    const startingXI = [];

    for (const role of slots) {
      const candidates = pool
        .filter((p) => !usedIds.has(p.id))
        .map((p) => ({ ...p, matchFitScore: scoreForSlot(p, role) }))
        .sort((a, b) => b.matchFitScore - a.matchFitScore);

      const pick = candidates[0];
      if (pick) {
        usedIds.add(pick.id);
        startingXI.push({ ...pick, assignedRole: role });
      }
    }

    const bench = pool
      .filter((p) => !usedIds.has(p.id))
      .map((p) => ({ ...p, matchFitScore: scoreForSlot(p, p.pos) }))
      .sort((a, b) => b.matchFitScore - a.matchFitScore)
      .slice(0, 7);

    return { formation, myName, oppName, approach, rationale, startingXI, bench };
  }

  function populateTeamSelectors() {
    if (!el("tacticScope") || !el("myTeamSelect") || !el("opponentTeamSelect")) return;
    const scope = el("tacticScope").value;
    const list = Object.values(dataset.teams || {}).filter((t) => (t.entityType || "club") === scope);
    const mySel = el("myTeamSelect");
    const oppSel = el("opponentTeamSelect");

    if (!list.length) {
      mySel.innerHTML = `<option value="">Nicio echipă</option>`;
      oppSel.innerHTML = `<option value="">Nicio echipă</option>`;
      renderMatchSquad();
      return;
    }

    mySel.innerHTML = list.map((t) => `<option value="${t.teamId}">${t.name}${t.league ? ` • ${t.league}` : ""}</option>`).join("");
    oppSel.innerHTML = list.map((t) => `<option value="${t.teamId}">${t.name}${t.league ? ` • ${t.league}` : ""}</option>`).join("");
    if (list.length > 1) oppSel.value = String(list[1].teamId);
    renderMatchSquad();
  }

  function renderMatchSquad() {
    if (!el("myTeamSelect") || !el("opponentTeamSelect")) return;
    const myId = el("myTeamSelect").value;
    const oppId = el("opponentTeamSelect").value;

    if (!myId) {
      el("tacticSummary").innerHTML = `<p class="muted">Nu există echipe disponibile în categoria selectată.</p>`;
      el("startingXIList").innerHTML = `<p class="muted">Niciun jucător disponibil.</p>`;
      el("benchList").innerHTML = `<p class="muted">Nicio rezervă disponibilă.</p>`;
      return;
    }

    const plan = buildSquad(dataset.players || [], dataset.teams || {}, myId, oppId);
    el("tacticSummary").innerHTML = `
      <div>
        <span class="badge b-val">Formație recomandată: ${plan.formation}</span>
        <span class="badge b-pos">${plan.myName} vs ${plan.oppName}</span>
      </div>
      <p style="margin: 8px 0 6px;"><strong>Abordare:</strong> ${plan.approach}</p>
      <ul class="squad-list muted">${plan.rationale.map((r) => `<li>${r}</li>`).join("")}</ul>
    `;
    el("startingXIList").innerHTML = plan.startingXI.length
      ? `<ol class="squad-list">${plan.startingXI
          .map((p) => `<li><strong>${p.name}</strong> <span class="badge b-pos">${p.assignedRole}</span> <span class="muted">Fit: <strong>${p.matchFitScore}</strong> • KGX: ${p.kgxScore} •${p.horizon}</span></li>`)
          .join("")}</ol>`
      : `<p class="muted">Nu există suficienți jucători pentru Primul 11.</p>`;
    el("benchList").innerHTML = plan.bench.length
      ? `<ul class="squad-list">${plan.bench
          .map((p) => `<li><strong>${p.name}</strong> <span class="badge b-warn">${p.pos}</span> <span class="muted">Fit: <strong>${p.matchFitScore}</strong> • KGX: ${p.kgxScore} •${p.horizon}</span></li>`)
          .join("")}</ul>`
      : `<p class="muted">Nicio rezervă disponibilă.</p>`;
  }

  function filterPlayers(players, filters) {
    const q = (filters.search || "").trim().toLowerCase();
    return players
      .filter((p) => {
        if (filters.entityType && filters.entityType !== "all" && (p.entityType || "club") !== filters.entityType) return false;
        if (filters.pos && filters.pos !== "ALL" && p.pos !== filters.pos) return false;
        if (filters.horizon && filters.horizon !== "ALL" && p.horizon !== filters.horizon) return false;
        if (filters.onlyUndervalued && !p.isUndervalued) return false;
        if (q) {
          const hay = `${p.name || ""} ${p.club || ""} ${p.league || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.kgxScore ?? 0) - Number(a.kgxScore ?? 0));
  }

  function getReplacements(players, target) {
    if (Array.isArray(target.similarPlayers) && target.similarPlayers.length > 0) {
      return target.similarPlayers.map((sp) => ({
        ...sp,
        fitScore: Math.max(60, Math.min(99, Math.round(100 - Math.abs((sp.kgxScore ?? 70) - (target.kgxScore ?? 70)) * 2.5))),
      }));
    }
    return players
      .filter((p) => p.id !== target.id && p.pos === target.pos && (p.entityType || "club") === (target.entityType || "club"))
      .map((p) => {
        const diff = Math.abs(Number(p.kgxScore ?? 60) - Number(target.kgxScore ?? 60)) + Math.abs(Number(p.age ?? 24) - Number(target.age ?? 24)) * 0.7;
        return { ...p, fitScore: Math.max(55, Math.min(99, Math.round(98 - diff * 1.8))) };
      })
      .sort((a, b) => b.fitScore - a.fitScore)
      .slice(0, 4);
  }

  function renderReplacements() {
    if (!selectedPlayer || !el("replacementsBox
