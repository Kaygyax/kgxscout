(function () {
  var SHORTLIST_KEY = "kgxscout_shortlist_v1";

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
        '<div><span class="badge b-val">Formatie recomandata: ' +
        plan.formation +
        '</span> <span class="badge b-pos">' +
        plan.myName +
        " vs " +
        plan.oppName +
        '</span></div><p style="margin: 8px 0 6px;"><strong>Abordare:</strong> ' +
        plan.approach +
        '</p><ul class="squad-list muted">' +
        plan.rationale
          .map(function (r) {
            return "<li>" + r + "</li>";
          })
          .join("") +
        "</ul>";
    }

    if (el("startingXIList")) {
      el("startingXIList").innerHTML = plan.startingXI.length
        ? '<ol class="squad-list">' +
          plan.startingXI
            .map(function (p) {
              return (
                "<li><strong>" +
                p.name +
                '</strong> <span class="badge b-pos">' +
                p.assignedRole +
                '</span> <span class="muted">Fit: <strong>' +
                p.matchFitScore +
                "</strong> • KGX: " +
                p.kgxScore +
                " • " +
                p.horizon +
                "</span></li>"
              );
            })
            .join("") +
          "</ol>"
        : '<p class="muted">Nu exista suficienti jucatori in dataset pentru aceasta selectie.</p>';
    }

    if (el("benchList")) {
      el("benchList").innerHTML = plan.bench.length
        ? '<ul class="squad-list">' +
          plan.bench
            .map(function (p) {
              return (
                "<li><strong>" +
                p.name +
                '</strong> <span class="badge b-warn">' +
                p.pos +
                '</span> <span class="muted">Fit: <strong>' +
                p.matchFitScore +
                "</strong> • KGX: " +
                p.kgxScore +
                " • " +
                p.horizon +
                "</span></li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="muted">Nicio rezerva disponibila.</p>';
    }
  }

  // Controller dedicat pentru tactics.html (modeClubBtn, modeNationalBtn, homeCountrySelect, homeLeagueSelect, homeTeamSelect, awayCountrySelect, awayLeagueSelect, awayTeamSelect, generateTacticBtn)
  var refreshCustomTacticsPage = null;

  function setupCustomTacticsPageSelectors() {
    var modeClub = el("modeClubBtn");
    var modeNat = el("modeNationalBtn");
    if (!modeClub || !modeNat) return;

    var homeClubBox = el("homeClubControls");
    var awayClubBox = el("awayClubControls");
    var homeCountry = el("homeCountrySelect");
    var homeLeague = el("homeLeagueSelect");
    var homeTeam = el("homeTeamSelect");
    var awayCountry = el("awayCountrySelect");
    var awayLeague = el("awayLeagueSelect");
    var awayTeam = el("awayTeamSelect");
    var genBtn = el("generateTacticBtn");

    var activeMode = "club";

    var FALLBACK_CLUB_DATA = {
      "Romania": {
        "SuperLiga": ["FCSB", "Universitatea Craiova", "CFR Cluj", "Rapid Bucuresti", "Farul Constanta"],
        "Liga 2": ["Steaua Bucuresti", "FC Arges", "CSM Resita"]
      },
      "Anglia": {
        "Premier League": ["Arsenal", "Liverpool", "Manchester City", "Chelsea", "Aston Villa", "Newcastle United"],
        "Championship": ["Leeds United", "Burnley", "Sheffield United"]
      },
      "Spania": {
        "La Liga": ["Real Madrid", "FC Barcelona", "Atletico Madrid", "Real Sociedad", "Athletic Bilbao"],
        "Segunda Division": ["Granada", "Elche", "Real Valladolid"]
      },
      "Italia": {
        "Serie A": ["Inter Milan", "AC Milan", "Napoli", "Juventus", "Atalanta"],
        "Serie B": ["Palermo", "Sampdoria", "Cremonese"]
      },
      "Germania": {
        "Bundesliga": ["Bayern Munich", "Bayer Leverkusen", "Borussia Dortmund", "RB Leipzig", "VfB Stuttgart"],
        "2. Bundesliga": ["Hamburger SV", "FC Koln", "Fortuna Dusseldorf"]
      },
      "Franta": {
        "Ligue 1": ["Paris Saint-Germain", "AS Monaco", "Olympique Marseille", "Lille", "Lyon"],
        "Ligue 2": ["FC Metz", "Caen", "Guingamp"]
      },
      "Portugalia": {
        "Liga Portugal": ["Sporting CP", "FC Porto", "SL Benfica", "SC Braga"]
      },
      "Tarile de Jos": {
        "Eredivisie": ["PSV Eindhoven", "Ajax", "Feyenoord", "AZ Alkmaar"]
      }
    };

    var FALLBACK_NATIONALS = [
      "Romania",
      "Spania",
      "Franta",
      "Germania",
      "Anglia",
      "Italia",
      "Portugalia",
      "Tarile de Jos",
      "Argentina",
      "Brazilia"
    ];

    function getClubTree() {
      var tree = {};
      Object.keys(FALLBACK_CLUB_DATA).forEach(function (c) {
        tree[c] = {};
        Object.keys(FALLBACK_CLUB_DATA[c]).forEach(function (l) {
          tree[c][l] = FALLBACK_CLUB_DATA[c][l].slice();
        });
      });

      var teamsObj = dataset && dataset.teams ? dataset.teams : {};
      Object.keys(teamsObj).forEach(function (k) {
        var t = teamsObj[k];
        if (!t || (t.entityType || "club") !== "club" || !t.name) return;
        var country = t.country || inferCountryForTeam(t);
        var league = String(t.league || "Liga principala").trim();
        if (!tree[country]) tree[country] = {};
        if (!tree[country][league]) tree[country][league] = [];
        if (tree[country][league].indexOf(t.name) === -1) {
          tree[country][league].push(t.name);
        }
      });
      return tree;
    }

    function getNationalList() {
      var set = {};
      FALLBACK_NATIONALS.forEach(function (n) {
        set[n] = true;
      });
      var teamsObj = dataset && dataset.teams ? dataset.teams : {};
      Object.keys(teamsObj).forEach(function (k) {
        var t = teamsObj[k];
        if (t && t.entityType === "national" && t.name) {
          set[t.name] = true;
        }
      });
      return Object.keys(set).sort(function (a, b) {
        return a.localeCompare(b, "ro");
      });
    }

    function fillCountries(sel, preferred) {
      if (!sel) return;
      var prev = sel.value;
      var tree = getClubTree();
      var countries = Object.keys(tree).sort(function (a, b) {
        return a.localeCompare(b, "ro");
      });
      sel.innerHTML =
        '<option value="">Alege tara</option>' +
        countries
          .map(function (c) {
            return '<option value="' + c + '">' + c + "</option>";
          })
          .join("");
      if (prev && tree[prev]) {
        sel.value = prev;
      } else if (preferred && tree[preferred]) {
        sel.value = preferred;
      }
    }

    function fillLeaguesAndTeams(countrySel, leagueSel, teamSel, preferredTeam) {
      if (!countrySel || !leagueSel || !teamSel) return;
      var tree = getClubTree();
      var c = countrySel.value;

      if (!c || !tree[c]) {
        leagueSel.disabled = true;
        leagueSel.innerHTML = '<option value="ALL">Toate ligile</option>';
        teamSel.disabled = true;
        teamSel.innerHTML = '<option value="">Alege mai intai tara</option>';
        return;
      }

      var prevLeague = leagueSel.value;
      var leagues = Object.keys(tree[c]).sort(function (a, b) {
        return a.localeCompare(b, "ro");
      });
      leagueSel.disabled = false;
      leagueSel.innerHTML =
        '<option value="ALL">Toate ligile din ' +
        c +
        " (" +
        leagues.length +
        ")</option>" +
        leagues
          .map(function (lg) {
            return '<option value="' + lg + '">' + lg + "</option>";
          })
          .join("");

      if (prevLeague && (prevLeague === "ALL" || tree[c][prevLeague])) {
        leagueSel.value = prevLeague;
      } else {
        leagueSel.value = "ALL";
      }

      fillTeamsFromLeague(c, leagueSel, teamSel, preferredTeam);
    }

    function fillTeamsFromLeague(country, leagueSel, teamSel, preferredTeam) {
      if (!leagueSel || !teamSel) return;
      var prevTeam = teamSel.value;
      var tree = getClubTree();
      var leaguesObj = tree[country] || {};
      var chosenLeague = leagueSel.value;
      var list = [];

      if (!chosenLeague || chosenLeague === "ALL") {
        Object.keys(leaguesObj).forEach(function (lg) {
          leaguesObj[lg].forEach(function (tm) {
            if (list.indexOf(tm) === -1) list.push(tm);
          });
        });
      } else {
        list = (leaguesObj[chosenLeague] || []).slice();
      }

      list.sort(function (a, b) {
        return a.localeCompare(b, "ro");
      });
      teamSel.disabled = list.length === 0;
      teamSel.innerHTML = list.length
        ? list
            .map(function (tm) {
              return '<option value="' + tm + '">' + tm + "</option>";
            })
            .join("")
        : '<option value="">Nicio echipa disponibila</option>';

      if (prevTeam && list.indexOf(prevTeam) !== -1) {
        teamSel.value = prevTeam;
      } else if (preferredTeam && list.indexOf(preferredTeam) !== -1) {
        teamSel.value = preferredTeam;
      }
    }

    function renderCustomTacticPlan() {
      var hTeam = homeTeam ? homeTeam.value : "";
      var aTeam = awayTeam ? awayTeam.value : "";
      renderPlanToDom(hTeam, aTeam);
    }

    function applyMode(mode) {
      activeMode = mode === "national" ? "national" : "club";
      modeClub.classList.toggle("is-active", activeMode === "club");
      modeNat.classList.toggle("is-active", activeMode === "national");

      var isClub = activeMode === "club";
      if (homeClubBox) homeClubBox.style.display = isClub ? "" : "none";
      if (awayClubBox) awayClubBox.style.display = isClub ? "" : "none";

      if (isClub) {
        fillCountries(homeCountry, "Romania");
        fillLeaguesAndTeams(homeCountry, homeLeague, homeTeam, "Universitatea Craiova");
        fillCountries(awayCountry, "Anglia");
        fillLeaguesAndTeams(awayCountry, awayLeague, awayTeam, "Arsenal");
      } else {
        var nats = getNationalList();
        var prevHome = homeTeam ? homeTeam.value : "";
        var prevAway = awayTeam ? awayTeam.value : "";
        var opts = nats
          .map(function (n) {
            return '<option value="' + n + '">' + n + "</option>";
          })
          .join("");
        if (homeTeam) {
          homeTeam.disabled = false;
          homeTeam.innerHTML = opts;
          if (prevHome && nats.indexOf(prevHome) !== -1) homeTeam.value = prevHome;
          else if (nats.indexOf("Romania") !== -1) homeTeam.value = "Romania";
        }
        if (awayTeam) {
          awayTeam.disabled = false;
          awayTeam.innerHTML = opts;
          if (prevAway && nats.indexOf(prevAway) !== -1) awayTeam.value = prevAway;
          else if (nats.indexOf("Spania") !== -1) awayTeam.value = "Spania";
        }
      }
      renderCustomTacticPlan();
    }

    modeClub.addEventListener("click", function () {
      applyMode("club");
    });
    modeNat.addEventListener("click", function () {
      applyMode("national");
    });

    if (homeCountry) {
      homeCountry.addEventListener("change", function () {
        homeLeague.value = "ALL";
        fillLeaguesAndTeams(homeCountry, homeLeague, homeTeam);
        renderCustomTacticPlan();
      });
    }
    if (homeLeague) {
      homeLeague.addEventListener("change", function () {
        fillTeamsFromLeague(homeCountry.value, homeLeague, homeTeam);
        renderCustomTacticPlan();
      });
    }
    if (homeTeam) homeTeam.addEventListener("change", renderCustomTacticPlan);

    if (awayCountry) {
      awayCountry.addEventListener("change", function () {
        awayLeague.value = "ALL";
        fillLeaguesAndTeams(awayCountry, awayLeague, awayTeam);
        renderCustomTacticPlan();
      });
    }
    if (awayLeague) {
      awayLeague.addEventListener("change", function () {
        fillTeamsFromLeague(awayCountry.value, awayLeague, awayTeam);
        renderCustomTacticPlan();
      });
    }
    if (awayTeam) awayTeam.addEventListener("change", renderCustomTacticPlan);

    if (genBtn) {
      genBtn.addEventListener("click", function () {
        renderCustomTacticPlan();
      });
    }

    refreshCustomTacticsPage = function () {
      applyMode(activeMode);
    };

    applyMode("club");
  }

  function populateTeamSelectors() {
    if (typeof refreshCustomTacticsPage === "function") {
      refreshCustomTacticsPage();
    }
    if (!el("tacticScope") || !el("myTeamSelect") || !el("opponentTeamSelect")) return;
    var scope = el("tacticScope").value;
    var list = Object.keys(dataset.teams || {})
      .map(function (k) {
        return dataset.teams[k];
      })
      .filter(function (t) {
        return (t.entityType || "club") === scope;
      });

    var mySel = el("myTeamSelect");
    var oppSel = el("opponentTeamSelect");

    if (!list.length) {
      mySel.innerHTML = '<option value="">Nicio echipa</option>';
      oppSel.innerHTML = '<option value="">Nicio echipa</option>';
      renderMatchSquad();
      return;
    }

    mySel.innerHTML = list
      .map(function (t) {
        return '<option value="' + t.teamId + '">' + t.name + (t.league ? " • " + t.league : "") + "</option>";
      })
      .join("");

    oppSel.innerHTML = list
      .map(function (t) {
        return '<option value="' + t.teamId + '">' + t.name + (t.league ? " • " + t.league : "") + "</option>";
      })
      .join("");

    if (list.length > 1) oppSel.value = String(list[1].teamId);
    renderMatchSquad();
  }

  function renderMatchSquad() {
    if (!el("myTeamSelect") || !el("opponentTeamSelect")) return;
    renderPlanToDom(el("myTeamSelect").value, el("opponentTeamSelect").value);
  }

  function filterPlayers(players, filters) {
    var q = (filters.search || "").trim().toLowerCase();
    return players
      .filter(function (p) {
        if (filters.entityType && filters.entityType !== "all" && (p.entityType || "club") !== filters.entityType) {
          return false;
        }
        if (filters.pos && filters.pos !== "ALL" && p.pos !== filters.pos) return false;
        if (filters.horizon && filters.horizon !== "ALL" && p.horizon !== filters.horizon) return false;
        if (filters.onlyUndervalued && !p.isUndervalued) return false;
        if (q) {
          var hay = ((p.name || "") + " " + (p.club || "") + " " + (p.league || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      })
      .sort(function (a, b) {
        return num(b.kgxScore, 0) - num(a.kgxScore, 0);
      });
  }

  function getReplacements(players, target) {
    if (Array.isArray(target.similarPlayers) && target.similarPlayers.length > 0) {
      return target.similarPlayers.map(function (sp) {
        var diffSp = Math.abs(num(sp.kgxScore, 70) - num(target.kgxScore, 70)) * 2.2;
        return Object.assign({}, sp, {
          fitScore: Math.max(60, Math.min(99, Math.round(99 - diffSp)))
        });
      });
    }
    var targetScore = num(target.kgxScore, 60);
    var targetAge = num(target.age, 24);
    var targetPrice = num(target.price, 10);

    return players
      .filter(function (p) {
        return p.id !== target.id && p.pos === target.pos && (p.entityType || "club") === (target.entityType || "club");
      })
      .map(function (p) {
        var scoreDiff = Math.abs(num(p.kgxScore, 60) - targetScore) * 1.4;
        var ageDiff = Math.abs(num(p.age, 24) - targetAge) * 0.65;
        var candPrice = num(p.price, targetPrice);
        var valueBonus =
          candPrice > 0 && targetPrice > 0 && candPrice < targetPrice ? Math.min(6, (targetPrice - candPrice) * 0.25) : 0;
        var horizonBonus = p.horizon === "Prezent & Viitor" || p.horizon === "Viitor" ? 2.5 : 0;
        var rawFit = 98 - (scoreDiff + ageDiff) + valueBonus + horizonBonus;
        return Object.assign({}, p, {
          fitScore: Math.max(55, Math.min(99, Math.round(rawFit)))
        });
      })
      .sort(function (a, b) {
        return b.fitScore - a.fitScore;
      })
      .slice(0, 4);
  }

  function renderReplacements() {
    if (!selectedPlayer || !el("replacementsBox")) return;
    var matches = getReplacements(dataset.players || [], selectedPlayer);
    el("replacementsBox").innerHTML =
      "<h3>Inlocuitori pentru " +
      selectedPlayer.name +
      " (" +
      selectedPlayer.pos +
      ")</h3>" +
      (matches.length
        ? '<ul class="squad-list">' +
          matches
            .map(function (m) {
              return (
                "<li><strong>" +
                m.name +
                '</strong> <span class="muted">(' +
                (m.club || "Club") +
                ", " +
                (m.age != null ? m.age : "?") +
                ' ani)</span><br/><span class="badge b-val">Fit ' +
                m.fitScore +
                '%</span><span class="badge b-hor">' +
                (m.horizon || "Prezent") +
                '</span><span class="muted">KGX ' +
                m.kgxScore +
                " • Est. EUR " +
                (m.price != null ? m.price : "?") +
                "M</span></li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="muted">Nu s-au gasit alternative similare pe acest post.</p>');
  }

  function renderShortlist() {
    if (!el("shortlistItems")) return;
    var all = ShortlistStore.getAll();
    var items = Object.keys(all).map(function (k) {
      return all[k];
    });
    updateKPIs();
    if (!items.length) {
      el("shortlistItems").innerHTML = '<p class="muted">Niciun jucator salvat inca in shortlist.</p>';
      return;
    }
    el("shortlistItems").innerHTML = items
      .map(function (it) {
        return (
          '<div style="border-bottom: 1px solid var(--border); padding: 9px 0; display: flex; justify-content: space-between; gap: 10px;"><div><strong>' +
          it.name +
          '</strong> <span class="badge b-pos">' +
          it.pos +
          '</span> <span class="badge b-val">' +
          it.status +
          '</span><div class="muted">' +
          it.club +
          " • KGX " +
          it.kgxScore +
          " • " +
          it.horizon +
          '</div><div style="margin-top: 4px; font-size: 0.85rem;">' +
          (it.note || "Fara notita") +
          '</div></div><button type="button" class="btn-ghost" data-remove-key="' +
          it.key +
          '">Sterge</button></div>'
        );
      })
      .join("");

    var btns = el("shortlistItems").querySelectorAll("[data-remove-key]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        ShortlistStore.remove(this.getAttribute("data-remove-key"));
        renderShortlist();
      });
    }
  }

  function renderTable() {
    if (!el("playersTableBody")) return;
    currentFilteredPlayers = filterPlayers(dataset.players || [], {
      entityType: el("filterEntity").value,
      pos: el("filterPos").value,
      horizon: el("filterHorizon").value,
      onlyUndervalued: el("filterUndervalued").checked,
      search: el("filterSearch").value
    }).slice(0, 80);

    if (!currentFilteredPlayers.length) {
      el("playersTableBody").innerHTML =
        '<tr><td colspan="7" class="muted">Nu exista jucatori care sa corespunda filtrelor.</td></tr>';
      return;
    }

    el("playersTableBody").innerHTML = currentFilteredPlayers
      .map(function (p, idx) {
        var contrib90 = (num(p.xg, 0) + num(p.xa, 0)).toFixed(2);
        return (
          '<tr><td class="player-cell"><strong>' +
          p.name +
          "</strong>" +
          (p.isUndervalued ? ' <span class="badge b-val">Subevaluat</span>' : "") +
          '<div class="muted">' +
          p.club +
          " • " +
          num(p.mins, 0) +
          "' (" +
          p.sampleReliability +
          ')</div></td><td><span class="badge b-pos">' +
          p.pos +
          '</span></td><td><span class="score-pill">' +
          p.kgxScore +
          "</span></td><td>" +
          (p.price != null ? "EUR " + p.price + "M" : "-") +
          "</td><td>" +
          contrib90 +
          '</td><td><span class="badge b-hor">' +
          p.horizon +
          '</span></td><td><button type="button" class="btn-ghost" data-rep-idx="' +
          idx +
          '">Inlocuitori</button> <button type="button" class="btn-ghost" data-save-idx="' +
          idx +
          '">Shortlist</button></td></tr>'
        );
      })
      .join("");

    var repBtns = el("playersTableBody").querySelectorAll("[data-rep-idx]");
    for (var i = 0; i < repBtns.length; i++) {
      repBtns[i].addEventListener("click", function () {
        selectedPlayer = currentFilteredPlayers[Number(this.getAttribute("data-rep-idx"))];
        renderReplacements();
      });
    }

    var saveBtns = el("playersTableBody").querySelectorAll("[data-save-idx]");
    for (var j = 0; j < saveBtns.length; j++) {
      saveBtns[j].addEventListener("click", function () {
        var p = currentFilteredPlayers[Number(this.getAttribute("data-save-idx"))];
        var noteAns = prompt(
          "Notita scouting / profil psihologic pentru " + p.name + ":",
          "Urmarit pentru selectie / transfer"
        );
        ShortlistStore.save(p, { status: "Urmarit live", note: noteAns || "" });
        renderShortlist();
      });
    }
  }

  function KGXScoutAlgorithmJS(targetLeagueElo) {
    this.targetElo = targetLeagueElo || 1850;
  }

  KGXScoutAlgorithmJS.prototype.calculateLeagueFactor = function (currentLeagueElo, k) {
    var expK = k != null ? k : 1.5;
    return Math.pow(currentLeagueElo / this.targetElo, expK);
  };

  KGXScoutAlgorithmJS.prototype.calculateAgeMultiplier = function (age, recentGrowthRate) {
    if (age >= 25) return 1.0;
    var ageGap = 25 - age;
    return 1.0 + 0.04 * ageGap * (1 + Math.max(0, recentGrowthRate));
  };

  KGXScoutAlgorithmJS.prototype.computeSampleStd = function (values) {
    if (values.length <= 1) return 0;
    var sum = 0;
    for (var i = 0; i < values.length; i++) sum += values[i];
    var mean = sum / values.length;
    var sqDiffSum = 0;
    for (var j = 0; j < values.length; j++) {
      var d = values[j] - mean;
      sqDiffSum += d * d;
    }
    return Math.sqrt(sqDiffSum / (values.length - 1));
  };

  KGXScoutAlgorithmJS.prototype.runScoutingModel = function (rows, weights) {
    var w = weights || { vaep: 0.45, progression: 0.30, pressure: 0.25 };
    var filtered = rows
      .filter(function (r) {
        return num(r.minutes_played, 0) >= 600;
      })
      .map(function (r) {
        return Object.assign({}, r);
      });

    if (!filtered.length) return [];

    var byPos = {};
    for (var i = 0; i < filtered.length; i++) {
      var r = filtered[i];
      var pos = r.position || "CM";
      if (!byPos[pos]) byPos[pos] = [];
      byPos[pos].push(r);
    }

    var metrics = ["vaep_per_90", "progressive_actions_90", "defensive_pressure_90"];
    var self = this;
    Object.keys(byPos).forEach(function (posKey) {
      var posGroup = byPos[posKey];
      for (var m = 0; m < metrics.length; m++) {
        var col = metrics[m];
        var vals = posGroup.map(function (x) {
          return num(x[col], 0);
        });
        var total = 0;
        for (var k = 0; k < vals.length; k++) total += vals[k];
        var mean = total / vals.length;
        var std = self.computeSampleStd(vals);
        for (var idx = 0; idx < posGroup.length; idx++) {
          var mins = num(posGroup[idx].minutes_played, 600);
          var sampleShrink = Math.min(1, mins / 1500);
          var zRaw = std === 0 ? 0 : (num(posGroup[idx][col], 0) - mean) / std;
          posGroup[idx][col + "_z"] = zRaw * (0.75 + 0.25 * sampleShrink);
        }
      }
    });

    for (var idx2 = 0; idx2 < filtered.length; idx2++) {
      var item = filtered[idx2];
      item.raw_skill =
        w.vaep * num(item.vaep_per_90_z, 0) +
        w.progression * num(item.progressive_actions_90_z, 0) +
        w.pressure * num(item.defensive_pressure_90_z, 0);
      item.league_factor = this.calculateLeagueFactor(num(item.league_elo, 1500), 1.5);
      item.age_factor = this.calculateAgeMultiplier(num(item.age, 24), num(item.growth_rate, 0));
      item.reliability = Math.exp(-0.003 * num(item.injury_days_last_year, 0));
      item.raw_total = item.raw_skill * item.league_factor * item.age_factor * item.reliability;
    }

    var totals = filtered.map(function (x) {
      return x.raw_total;
    });
    var minVal = Math.min.apply(null, totals);
    var maxVal = Math.max.apply(null, totals);

    for (var idx3 = 0; idx3 < filtered.length; idx3++) {
      var row = filtered[idx3];
      row.KGX_Score = maxVal === minVal ? 75.0 : 50 + (49 * (row.raw_total - minVal)) / (maxVal - minVal);
      var mv = Math.max(0, num(row.market_value_eur, 500000));
      row.Alpha_Value = row.KGX_Score / Math.log1p(mv / 100000);
    }

    return filtered.sort(function (a, b) {
      return b.Alpha_Value - a.Alpha_Value;
    });
  };

  function mapLivePlayersToAlgoRows(players) {
    return (players || []).map(function (p) {
      var age = num(p.age, 24);
      var growth = age <= 21 ? 0.25 : age <= 23 ? 0.14 : 0.03;
      return {
        player_name: p.name + " (" + (p.club || "Club") + ")",
        position: p.pos || "CM",
        age: age,
        minutes_played: num(p.mins, 0),
        market_value_eur: num(p.price, 5) * 1000000,
        league_elo: Math.round(1850 * Math.pow(num(p.leagueFactor, 0.82), 1 / 1.5)),
        vaep_per_90: Number((num(p.xg, 0) + num(p.xa, 0)).toFixed(2)),
        progressive_actions_90: Number((num(p.progPass, 0) + num(p.progCarry, 0)).toFixed(2)),
        defensive_pressure_90: Number((num(p.duels, 50) * 0.3).toFixed(2)),
        injury_days_last_year: num(p.injuryDays, 5),
        growth_rate: growth
      };
    });
  }

  function renderAlgorithmResults() {
    if (!el("algoResultsBody")) return;
    var source = el("algoDataSource").value;
    var targetElo = num(el("algoTargetElo").value, 1850);
    var weights = {
      vaep: num(el("algoWeightVaep").value, 0.45),
      progression: num(el("algoWeightProg").value, 0.30),
      pressure: num(el("algoWeightPress").value, 0.25)
    };
    var inputRows =
      source === "live" && dataset.players.length > 0 ? mapLivePlayersToAlgoRows(dataset.players) : SAMPLE_ALGO_DATA;
    var results = new KGXScoutAlgorithmJS(targetElo).runScoutingModel(inputRows, weights).slice(0, 40);

    if (el("algoResultBadge")) el("algoResultBadge").textContent = results.length + " jucatori evaluati";
    if (!results.length) {
      el("algoResultsBody").innerHTML =
        '<tr><td colspan="8" class="muted">Nu exista jucatori cu minim 600 minute jucate.</td></tr>';
      return;
    }

    el("algoResultsBody").innerHTML = results
      .map(function (r) {
        return (
          '<tr><td class="player-cell"><strong>' +
          r.player_name +
          '</strong></td><td><span class="badge b-pos">' +
          r.position +
          "</span></td><td>" +
          r.age +
          " ani</td><td>EUR " +
          (r.market_value_eur / 1000000).toFixed(2) +
          "M</td><td>" +
          r.league_factor.toFixed(3) +
          "</td><td>" +
          r.age_factor.toFixed(3) +
          '</td><td><span class="score-pill">' +
          r.KGX_Score.toFixed(2) +
          '</span></td><td><span class="badge b-val">' +
          r.Alpha_Value.toFixed(2) +
          "</span></td></tr>"
        );
      })
      .join("");
  }

  function fetchPlayersDataset() {
    var ts = Date.now();
    var urls = ["./players.json?v=" + ts, "https://kgxscout.com/players.json?v=" + ts];
    var idx = 0;

    function tryNext(lastErr) {
      if (idx >= urls.length) {
        return Promise.reject(lastErr || new Error("Nu s-a putut incarca players.json"));
      }
      var url = urls[idx++];
      return fetch(url, { cache: "no-store" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .catch(function (err) {
          return tryNext(err);
        });
    }

    return tryNext(null);
  }

  function bindEvents() {
    if (el("tacticScope")) el("tacticScope").addEventListener("change", populateTeamSelectors);
    if (el("myTeamSelect")) el("myTeamSelect").addEventListener("change", renderMatchSquad);
    if (el("opponentTeamSelect")) el("opponentTeamSelect").addEventListener("change", renderMatchSquad);
    if (el("buildSquadBtn")) el("buildSquadBtn").addEventListener("click", renderMatchSquad);

    if (el("filterEntity")) el("filterEntity").addEventListener("change", renderTable);
    if (el("filterPos")) el("filterPos").addEventListener("change", renderTable);
    if (el("filterHorizon")) el("filterHorizon").addEventListener("change", renderTable);
    if (el("filterUndervalued")) el("filterUndervalued").addEventListener("change", renderTable);
    if (el("filterSearch")) el("filterSearch").addEventListener("input", renderTable);

    if (el("runAlgoBtn")) el("runAlgoBtn").addEventListener("click", renderAlgorithmResults);
  }

  function init() {
    setupShowcaseImageFallback();
    setupCustomTacticsPageSelectors();
    bindEvents();
    updateKPIs();
    populateTeamSelectors();
    renderTable();
    renderShortlist();
    renderAlgorithmResults();

    fetchPlayersDataset()
      .then(function (raw) {
        var rawPlayers = extractPlayersArray(raw);
        var players = enrichPlayers(rawPlayers);
        var teams = normalizeTeams(raw && typeof raw === "object" ? raw : {}, players);
        var updatedAt = raw && typeof raw === "object" && raw.updatedAt ? raw.updatedAt : "";

        dataset = {
          players: players,
          teams: teams,
          updatedAt: updatedAt
        };

        var teamsCount = Object.keys(teams).length;
        var status =
          "Ultima actualizare: " +
          (updatedAt || "recent") +
          " • " +
          players.length +
          " jucatori • " +
          teamsCount +
          " echipe";
        setStatusText(status);

        if (el("emptyNotice")) {
          if (players.length === 0) el("emptyNotice").classList.remove("hidden");
          else el("emptyNotice").classList.add("hidden");
        }

        updateKPIs();
        populateTeamSelectors();
        renderTable();
        renderShortlist();
        renderAlgorithmResults();
      })
      .catch(function (err) {
        setStatusText("Eroare la incarcarea players.json (" + (err && err.message ? err.message : "necunoscuta") + ")");
        if (el("emptyNotice")) el("emptyNotice").classList.remove("hidden");
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  (function ensureAiAgentLoaded() {
    if (document.getElementById("kgxAiRoot")) return;
    if (document.querySelector('script[src$="ai-agent.js"]')) return;

    var s = document.createElement("script");
    s.src = "./ai-agent.js";
    s.defer = true;
    (document.body || document.documentElement).appendChild(s);
  })();
})();
