(function () {
  var SHORTLIST_KEY = "kgxscout_shortlist_v1";
  var SCOUT_ENGINE_URL = "https://kgxscout-scout-engine.alexykgx.workers.dev";

  var SAMPLE_ALGO_DATA = [
    {
      player_name: "Jucator A (Liga 2 Belgia)",
      position: "CM",
      age: 20,
      minutes_played: 1450,
      market_value_eur: 800000,
      league_elo: 1420,
      vaep_per_90: 0.42,
      progressive_actions_90: 9.8,
      defensive_pressure_90: 18.2,
      injury_days_last_year: 5,
      growth_rate: 0.22
    },
    {
      player_name: "Jucator B (Premier League)",
      position: "CM",
      age: 27,
      minutes_played: 2100,
      market_value_eur: 45000000,
      league_elo: 1860,
      vaep_per_90: 0.48,
      progressive_actions_90: 10.1,
      defensive_pressure_90: 17.5,
      injury_days_last_year: 12,
      growth_rate: 0.02
    },
    {
      player_name: "Jucator C (Superliga Romania)",
      position: "CM",
      age: 19,
      minutes_played: 1200,
      market_value_eur: 650000,
      league_elo: 1350,
      vaep_per_90: 0.39,
      progressive_actions_90: 8.9,
      defensive_pressure_90: 19.5,
      injury_days_last_year: 0,
      growth_rate: 0.30
    }
  ];

  // Mapare implicita liga -> tara pentru cluburile din dataset
  var LEAGUE_COUNTRY_MAP = {
    "premier league": "Anglia",
    "championship": "Anglia",
    "la liga": "Spania",
    "segunda division": "Spania",
    "serie a": "Italia",
    "serie b": "Italia",
    "bundesliga": "Germania",
    "2. bundesliga": "Germania",
    "ligue 1": "Franta",
    "ligue 2": "Franta",
    "superliga": "Romania",
    "superliga romania": "Romania",
    "liga 1": "Romania",
    "liga 2": "Romania",
    "liga portugal": "Portugalia",
    "primeira liga": "Portugalia",
    "eredivisie": "Tarile de Jos",
    "jupiler pro league": "Belgia",
    "challenger pro league": "Belgia",
    "super lig": "Turcia",
    "scottish premiership": "Scotia"
  };

  var dataset = { players: [], teams: {}, updatedAt: "" };
  var selectedPlayer = null;
  var currentFilteredPlayers = [];
  var currentTacticScope = "club";

  function el(id) {
    return document.getElementById(id);
  }

  function num(val, fallback) {
    var n = Number(val);
    return isNaN(n) ? fallback : n;
  }

  function setStatusText(text) {
    var ids = ["metaInfo", "tacticsMetaInfo", "radarMetaInfo"];
    for (var i = 0; i < ids.length; i++) {
      var node = el(ids[i]);
      if (node) node.textContent = text;
    }
  }

  function inferCountryForTeam(teamObj) {
    if (!teamObj) return "Alte tari";
    if (teamObj.country && String(teamObj.country).trim()) {
      return String(teamObj.country).trim();
    }
    var lg = String(teamObj.league || "").trim().toLowerCase();
    if (lg && LEAGUE_COUNTRY_MAP[lg]) {
      return LEAGUE_COUNTRY_MAP[lg];
    }
    if (lg.indexOf("romania") !== -1 || lg.indexOf("superliga") !== -1) return "Romania";
    if (lg.indexOf("premier") !== -1 || lg.indexOf("england") !== -1) return "Anglia";
    if (lg.indexOf("la liga") !== -1 || lg.indexOf("spain") !== -1) return "Spania";
    if (lg.indexOf("serie a") !== -1 || lg.indexOf("italy") !== -1) return "Italia";
    if (lg.indexOf("bundesliga") !== -1 || lg.indexOf("germany") !== -1) return "Germania";
    if (lg.indexOf("ligue 1") !== -1 || lg.indexOf("france") !== -1) return "Franta";
    if (lg.indexOf("portugal") !== -1) return "Portugalia";
    if (lg.indexOf("eredivisie") !== -1 || lg.indexOf("netherlands") !== -1) return "Tarile de Jos";
    if (lg.indexOf("belg") !== -1) return "Belgia";
    return "Internationale / Alte tari";
  }

  var ShortlistStore = {
    getAll: function () {
      try {
        return JSON.parse(localStorage.getItem(SHORTLIST_KEY) || "{}");
      } catch (e) {
        return {};
      }
    },
    save: function (player, meta) {
      var m = meta || {};
      var all = this.getAll();
      var tId = player.teamId != null ? player.teamId : "0";
      var pId = player.id != null ? player.id : player.name;
      var key = tId + "_" + pId;
      all[key] = {
        key: key,
        id: pId,
        teamId: tId,
        name: player.name,
        pos: player.pos,
        club: player.club,
        kgxScore: player.kgxScore,
        horizon: player.horizon || "Prezent",
        status: m.status || "Urmarit live",
        note: m.note || ""
      };
      localStorage.setItem(SHORTLIST_KEY, JSON.stringify(all));
    },
    remove: function (key) {
      var all = this.getAll();
      delete all[key];
      localStorage.setItem(SHORTLIST_KEY, JSON.stringify(all));
    }
  };

  function setupShowcaseImageFallback() {
    var img = el("heroShowcaseImg");
    if (!img) return;
    var fallbacks = [
      "./Gemini_Generated_Image.jpeg",
      "./kgx-banner.jpg",
      "./Gemini_Generated_Image.jpg",
      "https://kgxscout.com/Gemini_Generated_Image.jpeg"
    ];
    var idx = 0;
    img.src = fallbacks[0];
    img.addEventListener("error", function () {
      idx += 1;
      if (idx < fallbacks.length) {
        img.src = fallbacks[idx];
      }
    });
  }

  function extractPlayersArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "object") return [];
    if (Array.isArray(raw.players)) return raw.players;
    if (Array.isArray(raw.data)) return raw.data;
    if (raw.players && typeof raw.players === "object") {
      return Object.keys(raw.players).map(function (k) {
        return raw.players[k];
      });
    }
    return [];
  }

  function inferHorizon(p) {
    if (p.horizon) return p.horizon;
    var age = num(p.age, 24);
    var mins = num(p.mins != null ? p.mins : p.minutes_played, 0);
    var score = num(p.kgxScore != null ? p.kgxScore : p.KGX_Score, 60);
    if (age <= 21) return "Viitor";
    if (age <= 23 && (mins >= 600 || score >= 70)) return "Prezent & Viitor";
    return "Prezent";
  }

  function inferValueIndex(p) {
    if (typeof p.valueIndex === "number") return p.valueIndex;
    var score = num(p.kgxScore != null ? p.kgxScore : p.KGX_Score, 60);
    var rawPrice = p.price != null ? p.price : p.market_value_eur ? p.market_value_eur / 1000000 : 5;
    var price = Math.max(0.3, num(rawPrice, 5));
    var factor = num(p.leagueFactor, 0.8);
    var age = num(p.age, 24);
    var bonus = age <= 23 && factor <= 0.82 ? 1.08 : 1.0;
    var val = ((Math.pow(score, 1.35) / Math.pow(price, 0.55)) * bonus) / 10;
    return Number(Math.min(100, Math.max(1, val)).toFixed(1));
  }

  function enrichPlayers(rawPlayers) {
    var list = Array.isArray(rawPlayers) ? rawPlayers : [];
    return list.map(function (p, i) {
      var item = p || {};
      var horizon = inferHorizon(item);
      var valueIndex = inferValueIndex(item);
      var mins = num(item.mins != null ? item.mins : item.minutes_played, 0);
      var kgxScore = num(item.kgxScore != null ? item.kgxScore : item.KGX_Score, 60);
      var priceVal =
        item.price != null
          ? item.price
          : typeof item.market_value_eur === "number"
          ? Number((item.market_value_eur / 1000000).toFixed(2))
          : null;
      var priceNum = num(priceVal, 10);
      var isUndervalued = Boolean(
        item.isUndervalued || (valueIndex >= 32 && mins >= 300) || (kgxScore >= 72 && priceNum <= 28 && mins >= 300)
      );
      var duels = num(item.duels, 50);
      var xg = num(item.xg, 0);
      var xa = num(item.xa, 0);
      var progPass = num(item.progPass, 0);
      var progCarry = num(item.progCarry, progPass * 0.65);
      var defVal = num(item.def, duels / 35);

      return Object.assign({}, item, {
        id: item.id != null ? item.id : "p_" + i,
        name: item.name || item.player_name || "Jucator #" + (i + 1),
        pos: item.pos || item.position || "CM",
        club: item.club || item.team || item.league || "Club necunoscut",
        country: item.country || item.nation || "",
        entityType: item.entityType || "club",
        mins: mins,
        kgxScore: kgxScore,
        price: priceVal,
        xg: xg,
        xa: xa,
        horizon: horizon,
        valueIndex: valueIndex,
        isUndervalued: isUndervalued,
        sampleReliability:
          item.sampleReliability || (mins >= 1500 ? "Consolidat" : mins >= 540 ? "Moderat" : "Esantion mic"),
        tacticalIndices: item.tacticalIndices || {
          defensive: Number(Math.min(100, duels * 0.8 + defVal * 12).toFixed(1)),
          attacking: Number(Math.min(100, (xg + xa) * 45 + progPass * 6).toFixed(1)),
          transition: Number(Math.min(100, (progPass + progCarry) * 9 + kgxScore * 0.35).toFixed(1))
        }
      });
    });
  }

  function normalizeTeams(rawData, players) {
    var map = {};
    if (rawData && rawData.teams && typeof rawData.teams === "object") {
      Object.keys(rawData.teams).forEach(function (k) {
        var tObj = Object.assign({}, rawData.teams[k]);
        if (!tObj.country) tObj.country = inferCountryForTeam(tObj);
        map[String(k)] = tObj;
      });
    }
    players.forEach(function (p) {
      var key = String(p.teamId != null ? p.teamId : p.club);
      if (!map[key]) {
        var created = {
          teamId: p.teamId != null ? p.teamId : key,
          name: p.team || p.club || "Echipa",
          league: p.league || "Liga principala",
          country: p.country || "",
          entityType: p.entityType || "club",
          levelFactor: num(p.leagueFactor, 0.85),
          playStyle: p.playStyle || "possession"
        };
        created.country = inferCountryForTeam(created);
        map[key] = created;
      } else if (!map[key].country) {
        map[key].country = inferCountryForTeam(map[key]);
      }
    });
    return map;
  }

  function updateKPIs() {
    var players = dataset.players || [];
    var teamsCount = Object.keys(dataset.teams || {}).length;
    var undervaluedCount = players.filter(function (p) {
      return p.isUndervalued;
    }).length;
    var shortlistCount = Object.keys(ShortlistStore.getAll()).length;

    if (el("kpiPlayers")) el("kpiPlayers").textContent = String(players.length);
    if (el("kpiTeams")) el("kpiTeams").textContent = String(teamsCount);
    if (el("kpiUndervalued")) el("kpiUndervalued").textContent = String(undervaluedCount);
    if (el("kpiShortlist")) el("kpiShortlist").textContent = String(shortlistCount);

    if (el("radarKpiPlayers")) el("radarKpiPlayers").textContent = String(players.length);
    if (el("radarKpiUndervalued")) el("radarKpiUndervalued").textContent = String(undervaluedCount);
    if (el("radarKpiShortlist")) el("radarKpiShortlist").textContent = String(shortlistCount);
  }

  function buildGameplanNotes(myName, oppName, oppStyle, myFactor, oppFactor) {
    var notes = [];
    if (oppStyle === "possession") {
      notes.push("Atac pe spatii: bloc compact la mijloc si iesiri rapide in spatele liniei inaintate a lui " + oppName + ".");
    } else if (oppStyle === "high_press") {
      notes.push("Iesire din presing: eliberare rapida prin omul liber si pase verticale directe spre zonele libere.");
    } else if (oppStyle === "direct_transition") {
      notes.push("Controlul tranzitiei negative: pastram echilibrul defensiv cand atacam si acoperim rapid culoarele centrale.");
    } else {
      notes.push("Desfacerea blocului organizat: schimbari rapide de parte, supraincarcari in benzi si faze fixe lucrate.");
    }

    if (oppFactor > myFactor + 0.05) {
      notes.push("Managementul ritmului: alternam fazele de temporizare cu accelerari scurte pe benzi.");
    } else {
      notes.push("Initiativa: mentinem linia de presing coordonata si presiunea constanta in treimea adversa.");
    }
    return notes;
  }

  function resolveTeamByIdOrName(teams, idOrName) {
    var key = String(idOrName || "").trim();
    if (!key) return {};
    if (teams[key]) return teams[key];
    var lower = key.toLowerCase();
    var allKeys = Object.keys(teams);
    for (var i = 0; i < allKeys.length; i++) {
      var t = teams[allKeys[i]];
      if (t && String(t.name || "").trim().toLowerCase() === lower) {
        return t;
      }
    }
    return { teamId: key, name: key, levelFactor: 0.85, playStyle: "possession" };
  }

  function buildSquad(players, teams, myTeamId, oppTeamId) {
    var myTeamObj = resolveTeamByIdOrName(teams, myTeamId);
    var oppTeamObj = resolveTeamByIdOrName(teams, oppTeamId);
    var myName = myTeamObj.name || String(myTeamId || "Echipa mea");
    var oppName = oppTeamObj.name || String(oppTeamId || "Adversar");
    var myFactor = num(myTeamObj.levelFactor, 0.85);
    var oppFactor = num(oppTeamObj.levelFactor, 0.85);
    var oppStyle = oppTeamObj.playStyle || "possession";

    var formation = "4-3-3";
    var approach = "Control echilibrat si progresie organizata pe benzi.";
    var rationale = [];

    if (oppFactor - myFactor >= 0.08 || oppStyle === "possession") {
      formation = "5-3-2";
      approach = "Bloc compact + tranzitii rapide pe spatiile lasate de adversar.";
      rationale.push("Adversar identificat: " + oppName + " (coeficient nivel " + oppFactor.toFixed(2) + ", stil " + oppStyle + ").");
      rationale.push("Formatie recomandata pentru " + myName + ": " + formation + " - densitate centrala si iesiri rapide pe contraatac.");
    } else if (myFactor - oppFactor >= 0.06) {
      formation = "4-2-3-1";
      approach = "Presing sustinut, posesie superioara si creatie intre linii.";
      rationale.push(myName + " are avantaj de nivel (" + myFactor.toFixed(2) + " vs " + oppFactor.toFixed(2) + ").");
      rationale.push("Formatie recomandata: " + formation + " - dublu pivot pentru echilibru si trei oameni ofensivi de creatie.");
    } else {
      rationale.push("Duel echilibrat intre " + myName + " si " + oppName + ".");
      rationale.push("Formatie recomandata: " + formation + " - echilibru intre presing, tranzitie si densitate la mijloc.");
    }

    var gameplan = buildGameplanNotes(myName, oppName, oppStyle, myFactor, oppFactor);
    for (var g = 0; g < gameplan.length; g++) {
      rationale.push(gameplan[g]);
    }

    var myNameLower = myName.toLowerCase();
    var squadPool = players.filter(function (p) {
      var pTeamId = String(p.teamId != null ? p.teamId : "");
      var pClub = String(p.club || p.team || "").trim().toLowerCase();
      return (myTeamObj.teamId != null && pTeamId === String(myTeamObj.teamId)) || pClub === myNameLower;
    });
    var pool = squadPool.length >= 11 ? squadPool : players;

    var slots =
      formation === "5-3-2"
        ? ["GK", "CB", "CB", "CB", "CM", "CM", "CM", "ST", "ST", "CM", "CB"]
        : formation === "4-2-3-1"
        ? ["GK", "CB", "CB", "CM", "CM", "CM", "CM", "CM", "ST", "ST", "CB"]
        : ["GK", "CB", "CB", "CM", "CM", "CM", "ST", "ST", "ST", "CB", "CM"];

    function scoreForSlot(p, role) {
      var ti = p.tacticalIndices || {};
      var defS = num(ti.defensive, 60);
      var attS = num(ti.attacking, 60);
      var trnS = num(ti.transition, 60);
      var base = num(p.kgxScore, 60) * 0.55;

      var roleBonus = 0;
      if (p.pos === role) roleBonus += 12;
      else if (role === "GK" && p.pos !== "GK") roleBonus -= 40;
      else if (role === "ST" && p.pos === "ST") roleBonus += 14;
      else if (role === "CB" && p.pos === "CB") roleBonus += 10;

      var styleScore =
        role === "ST"
          ? attS * 0.3 + trnS * 0.15
          : role === "CB" || role === "GK"
          ? defS * 0.3 + trnS * 0.15
          : trnS * 0.25 + attS * 0.15;

      return Number((base + styleScore + roleBonus).toFixed(1));
    }

    var usedIds = {};
    var startingXI = [];

    for (var i = 0; i < slots.length; i++) {
      var role = slots[i];
      var candidates = pool
        .filter(function (p) {
          return !usedIds[p.id];
        })
        .map(function (p) {
          return Object.assign({}, p, { matchFitScore: scoreForSlot(p, role) });
        })
        .sort(function (a, b) {
          return b.matchFitScore - a.matchFitScore;
        });

      var pick = candidates[0];
      if (pick) {
        usedIds[pick.id] = true;
        startingXI.push(Object.assign({}, pick, { assignedRole: role }));
      }
    }

    var bench = pool
      .filter(function (p) {
        return !usedIds[p.id];
      })
      .map(function (p) {
        return Object.assign({}, p, { matchFitScore: scoreForSlot(p, p.pos) });
      })
      .sort(function (a, b) {
        return b.matchFitScore - a.matchFitScore;
      })
      .slice(0, 7);

    return {
      formation: formation,
      myName: myName,
      oppName: oppName,
      approach: approach,
      rationale: rationale,
      startingXI: startingXI,
      bench: bench
    };
  }

  function renderPlanToDom(myIdOrName, oppIdOrName) {
    if (!myIdOrName) {
      if (el("tacticSummary")) {
        el("tacticSummary").innerHTML = '<p class="muted">Nu exista echipe disponibile in categoria selectata.</p>';
      }
      if (el("startingXIList")) el("startingXIList").innerHTML = '<p class="muted">Niciun jucator disponibil.</p>';
      if (el("benchList")) el("benchList").innerHTML = '<p class="muted">Nicio rezerva disponibila.</p>';
      return;
    }

    var plan = buildSquad(dataset.players || [], dataset.teams || {}, myIdOrName, oppIdOrName);
    if (el("tacticSummary")) {
      el("tacticSummary").innerHTML =
