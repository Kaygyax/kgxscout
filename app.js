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
          .map((p) => `<li><strong>${p.name}</strong> <span class="badge b-pos">${p.assignedRole}</span> <span class="muted">Fit: <strong>${p.matchFitScore}</strong> • KGX: ${p.kgxScore} • ${p.horizon}</span></li>`)
          .join("")}</ol>`
      : `<p class="muted">Nu există suficienți jucători pentru Primul 11.</p>`;
    el("benchList").innerHTML = plan.bench.length
      ? `<ul class="squad-list">${plan.bench
          .map((p) => `<li><strong>${p.name}</strong> <span class="badge b-warn">${p.pos}</span> <span class="muted">Fit: <strong>${p.matchFitScore}</strong> • KGX: ${p.kgxScore} • ${p.horizon}</span></li>`)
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
    if (!selectedPlayer || !el("replacementsBox")) return;
    const matches = getReplacements(dataset.players || [], selectedPlayer);
    el("replacementsBox").innerHTML = `
      <h3>Înlocuitori pentru ${selectedPlayer.name} (${selectedPlayer.pos})</h3>
      ${
        matches.length
          ? `<ul class="squad-list">${matches
              .map((m) => `<li><strong>${m.name}</strong> <span class="muted">(${m.club || "Club"}, ${m.age ?? "?"} ani)</span><br/><span class="badge b-val">Fit ${m.fitScore}%</span><span class="badge b-hor">${m.horizon || "Prezent"}</span><span class="muted">KGX ${m.kgxScore} • Est. €${m.price ?? "?"}M</span></li>`)
              .join("")}</ul>`
          : `<p class="muted">Nu s-au găsit alternative similare pe acest post.</p>`
      }
    `;
  }

  function renderShortlist() {
    if (!el("shortlistItems")) return;
    const items = Object.values(ShortlistStore.getAll());
    updateKPIs();
    if (!items.length) {
      el("shortlistItems").innerHTML = `<p class="muted">Niciun jucător salvat încă în shortlist.</p>`;
      return;
    }
    el("shortlistItems").innerHTML = items
      .map(
        (it) => `
        <div style="border-bottom: 1px solid var(--border); padding: 9px 0; display: flex; justify-content: space-between; gap: 10px;">
          <div>
            <strong>${it.name}</strong>
            <span class="badge b-pos">${it.pos}</span>
            <span class="badge b-val">${it.status}</span>
            <div class="muted">${it.club} • KGX ${it.kgxScore} • ${it.horizon}</div>
            <div style="margin-top: 4px; font-size: 0.85rem;">${it.note || "Fără notiță"}</div>
          </div>
          <button type="button" class="btn-ghost" data-remove-key="${it.key}">Șterge</button>
        </div>`
      )
      .join("");
    el("shortlistItems").querySelectorAll("[data-remove-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ShortlistStore.remove(btn.dataset.removeKey);
        renderShortlist();
      });
    });
  }

  function renderTable() {
    if (!el("playersTableBody")) return;
    currentFilteredPlayers = filterPlayers(dataset.players || [], {
      entityType: el("filterEntity").value,
      pos: el("filterPos").value,
      horizon: el("filterHorizon").value,
      onlyUndervalued: el("filterUndervalued").checked,
      search: el("filterSearch").value,
    }).slice(0, 80);

    if (!currentFilteredPlayers.length) {
      el("playersTableBody").innerHTML = `<tr><td colspan="7" class="muted">Nu există jucători care să corespundă filtrelor.</td></tr>`;
      return;
    }

    el("playersTableBody").innerHTML = currentFilteredPlayers
      .map((p, idx) => {
        const contrib90 = (Number(p.xg ?? 0) + Number(p.xa ?? 0)).toFixed(2);
        return `
          <tr>
            <td class="player-cell">
              <strong>${p.name}</strong>
              ${p.isUndervalued ? `<span class="badge b-val">Subevaluat</span>` : ""}
              <div class="muted">${p.club} • ${p.mins ?? 0}' (${p.sampleReliability})</div>
            </td>
            <td><span class="badge b-pos">${p.pos}</span></td>
            <td><span class="score-pill">${p.kgxScore}</span></td>
            <td>${p.price != null ? `€${p.price}M` : "—"}</td>
            <td>${contrib90}</td>
            <td><span class="badge b-hor">${p.horizon}</span></td>
            <td>
              <button type="button" class="btn-ghost" data-rep-idx="${idx}">Înlocuitori</button>
              <button type="button" class="btn-ghost" data-save-idx="${idx}">Shortlist</button>
            </td>
          </tr>`;
      })
      .join("");

    el("playersTableBody").querySelectorAll("[data-rep-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedPlayer = currentFilteredPlayers[Number(btn.dataset.repIdx)];
        renderReplacements();
      });
    });

    el("playersTableBody").querySelectorAll("[data-save-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = currentFilteredPlayers[Number(btn.dataset.saveIdx)];
        const note = prompt(`Notiță scouting / profil psihologic pentru ${p.name}:`, "Urmărit pentru selecție / transfer") ?? "";
        ShortlistStore.save(p, { status: "Urmărit live", note });
        renderShortlist();
      });
    });
  }

  class KGXScoutAlgorithmJS {
    constructor(targetLeagueElo = 1850) {
      this.targetElo = targetLeagueElo;
    }
    calculateLeagueFactor(currentLeagueElo, k = 1.5) {
      return Math.pow(currentLeagueElo / this.targetElo, k);
    }
    calculateAgeMultiplier(age, recentGrowthRate) {
      if (age >= 25) return 1.0;
      const ageGap = 25 - age;
      return 1.0 + 0.04 * ageGap * (1 + Math.max(0, recentGrowthRate));
    }
    computeSampleStd(values) {
      if (values.length <= 1) return 0;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
      return Math.sqrt(variance);
    }
    runScoutingModel(rows, weights = { vaep: 0.45, progression: 0.30, pressure: 0.25 }) {
      const filtered = rows.filter((r) => Number(r.minutes_played ?? 0) >= 600).map((r) => ({ ...r }));
      if (!filtered.length) return [];

      const byPos = {};
      for (const r of filtered) {
        const pos = r.position || "CM";
        if (!byPos[pos]) byPos[pos] = [];
        byPos[pos].push(r);
      }

      const metrics = ["vaep_per_90", "progressive_actions_90", "defensive_pressure_90"];
      for (const posGroup of Object.values(byPos)) {
        for (const col of metrics) {
          const vals = posGroup.map((x) => Number(x[col] ?? 0));
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const std = this.computeSampleStd(vals);
          for (const item of posGroup) {
            item[`${col}_z`] = std === 0 ? 0 : (Number(item[col] ?? 0) - mean) / std;
          }
        }
      }

      for (const r of filtered) {
        r.raw_skill = weights.vaep * r.vaep_per_90_z + weights.progression * r.progressive_actions_90_z + weights.pressure * r.defensive_pressure_90_z;
        r.league_factor = this.calculateLeagueFactor(Number(r.league_elo ?? 1500));
        r.age_factor = this.calculateAgeMultiplier(Number(r.age ?? 24), Number(r.growth_rate ?? 0));
        r.reliability = Math.exp(-0.003 * Number(r.injury_days_last_year ?? 0));
        r.raw_total = r.raw_skill * r.league_factor * r.age_factor * r.reliability;
      }

      const totals = filtered.map((r) => r.raw_total);
      const minVal = Math.min(...totals);
      const maxVal = Math.max(...totals);

      for (const r of filtered) {
        r.KGX_Score = maxVal === minVal ? 75.0 : 50 + (49 * (r.raw_total - minVal)) / (maxVal - minVal);
        const mv = Math.max(0, Number(r.market_value_eur ?? 500000));
        r.Alpha_Value = r.KGX_Score / Math.log1p(mv / 100000);
      }

      return filtered.sort((a, b) => b.Alpha_Value - a.Alpha_Value);
    }
  }

  function mapLivePlayersToAlgoRows(players) {
    return (players || []).map((p) => ({
      player_name: `${p.name} (${p.club || "Club"})`,
      position: p.pos || "CM",
      age: Number(p.age ?? 24),
      minutes_played: Number(p.mins ?? 0),
      market_value_eur: Number(p.price ?? 5) * 1000000,
      league_elo: Math.round(1850 * Math.pow(Number(p.leagueFactor ?? 0.82), 1 / 1.5)),
      vaep_per_90: Number((Number(p.xg ?? 0) + Number(p.xa ?? 0)).toFixed(2)),
      progressive_actions_90: Number((Number(p.progPass ?? 0) + Number(p.progCarry ?? 0)).toFixed(2)),
      defensive_pressure_90: Number((Number(p.duels ?? 50) * 0.3).toFixed(2)),
      injury_days_last_year: Number(p.injuryDays ?? 5),
      growth_rate: Number(p.age ?? 24) <= 21 ? 0.25 : Number(p.age ?? 24) <= 23 ? 0.14 : 0.03,
    }));
  }

  function renderAlgorithmResults() {
    if (!el("algoResultsBody")) return;
    const source = el("algoDataSource").value;
    const targetElo = Number(el("algoTargetElo").value || 1850);
    const weights = {
      vaep: Number(el("algoWeightVaep").value || 0.45),
      progression: Number(el("algoWeightProg").value || 0.30),
      pressure: Number(el("algoWeightPress").value || 0.25),
    };
    const inputRows = source === "live" && dataset.players.length > 0 ? mapLivePlayersToAlgoRows(dataset.players) : SAMPLE_ALGO_DATA;
    const results = new KGXScoutAlgorithmJS(targetElo).runScoutingModel(inputRows, weights).slice(0, 40);

    if (el("algoResultBadge")) el("algoResultBadge").textContent = `${results.length} jucători evaluați`;
    if (!results.length) {
      el("algoResultsBody").innerHTML = `<tr><td colspan="8" class="muted">Nu există jucători cu minim 600 minute jucate.</td></tr>`;
      return;
    }

    el("algoResultsBody").innerHTML = results
      .map(
        (r) => `
        <tr>
          <td class="player-cell"><strong>${r.player_name}</strong></td>
          <td><span class="badge b-pos">${r.position}</span></td>
          <td>${r.age} ani</td>
          <td>€${(r.market_value_eur / 1000000).toFixed(2)}M</td>
          <td>${r.league_factor.toFixed(3)}</td>
          <td>${r.age_factor.toFixed(3)}</td>
          <td><span class="score-pill">${r.KGX_Score.toFixed(2)}</span></td>
          <td><span class="badge b-val">${r.Alpha_Value.toFixed(2)}</span></td>
        </tr>`
      )
      .join("");
  }

  async function fetchPlayersDataset() {
    const urls = [`./players.json?v=${Date.now()}`, `https://kgxscout.com/players.json?v=${Date.now()}`];
    let lastErr = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("Nu s-a putut încărca players.json");
  }

  async function init() {
    setupShowcaseImageFallback();
    updateKPIs();
    populateTeamSelectors();
    renderTable();
    renderShortlist();
    renderAlgorithmResults();

    try {
      const raw = await fetchPlayersDataset();
      const rawPlayers = extractPlayersArray(raw);
      const players = enrichPlayers(rawPlayers);
      const teams = normalizeTeams(raw && typeof raw === "object" ? raw : {}, players);
      dataset = {
        updatedAt: (raw && raw.updatedAt) || "",
        players,
        teams,
      };

      setStatusText(
        `Ultima actualizare: ${dataset.updatedAt || "N/A"} • ${players.length} jucători • ${Object.keys(teams).length} echipe`
      );
      if (el("emptyNotice")) el("emptyNotice").classList.toggle("hidden", players.length > 0);
    } catch (err) {
      setStatusText(`players.json indisponibil (${err && err.message ? err.message : "eroare"})`);
      if (el("emptyNotice")) el("emptyNotice").classList.remove("hidden");
    }

    updateKPIs();
    populateTeamSelectors();
    renderTable();
    renderShortlist();
    renderAlgorithmResults();
  }

  if (el("tacticScope")) el("tacticScope").addEventListener("change", populateTeamSelectors);
  if (el("myTeamSelect")) el("myTeamSelect").addEventListener("change", renderMatchSquad);
  if (el("opponentTeamSelect")) el("opponentTeamSelect").addEventListener("change", renderMatchSquad);
  if (el("buildSquadBtn")) el("buildSquadBtn").addEventListener("click", renderMatchSquad);

  ["filterEntity", "filterPos", "filterHorizon", "filterUndervalued", "filterSearch"].forEach((id) => {
    if (el(id)) {
      el(id).addEventListener("input", renderTable);
      el(id).addEventListener("change", renderTable);
    }
  });

  ["algoDataSource", "algoTargetElo", "algoWeightVaep", "algoWeightProg", "algoWeightPress"].forEach((id) => {
    if (el(id)) {
      el(id).addEventListener("input", renderAlgorithmResults);
      el(id).addEventListener("change", renderAlgorithmResults);
    }
  });
  if (el("runAlgoBtn")) el("runAlgoBtn").addEventListener("click", renderAlgorithmResults);

  if (el("copyPythonBtn") && el("pythonSourceCode")) {
    el("copyPythonBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(el("pythonSourceCode").textContent);
        el("copyPythonBtn").textContent = "Copiat!";
        setTimeout(() => {
          el("copyPythonBtn").textContent = "Copiază codul Python";
        }, 2000);
      } catch {
        el("copyPythonBtn").textContent = "Selectează și apasă Ctrl+C";
      }
    });
  }

  init();
})();
