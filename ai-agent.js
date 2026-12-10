(function () {
  var ENDPOINT_URL = "https://kgxscout-ai-agent.alexykgx.workers.dev";

  function buildContextSummary() {
    var rows = [];
    var tableRows = document.querySelectorAll("#playersTableBody tr");
    for (var i = 0; i < Math.min(tableRows.length, 25); i++) {
      var cells = tableRows[i].querySelectorAll("td");
      if (cells.length >= 6) {
        var txt = [];
        for (var c = 0; c < 6; c++) {
          txt.push(cells[c].innerText.replace(/\s+/g, " ").trim());
        }
        rows.push(txt.join(" | "));
      }
    }

    var tacticText = "";
    var tacBox = document.getElementById("tacticSummary");
    if (tacBox) {
      tacticText = tacBox.innerText.replace(/\s+/g, " ").trim();
    }

    var parts = [];
    if (tacticText) parts.push("Rezumat tactic: " + tacticText);
    if (rows.length) parts.push("Jucători vizibili (max 25):\n" + rows.join("\n"));
    return parts.join("\n\n");
  }

  function createWidget() {
    if (document.getElementById("kgxAiRoot")) return;

    var root = document.createElement("div");
    root.id = "kgxAiRoot";
    root.innerHTML = [
      '<button type="button" id="kgxAiToggle" style="position:fixed;right:20px;bottom:20px;z-index:60;background:#10b981;color:#04120d;border:none;border-radius:999px;padding:12px 18px;font-weight:700;cursor:pointer;box-shadow:0 10px 25px rgba(0,0,0,0.35);">Asistent IA KGX</button>',
      '<div id="kgxAiPanel" style="display:none;position:fixed;right:20px;bottom:72px;z-index:60;width:360px;max-width:calc(100vw - 32px);background:#0d1721;color:#eef4f8;border:1px solid rgba(148,163,184,0.22);border-radius:14px;box-shadow:0 16px 36px rgba(0,0,0,0.45);overflow:hidden;">',
      '  <div style="padding:12px 14px;background:#111e2b;border-bottom:1px solid rgba(148,163,184,0.16);display:flex;justify-content:space-between;align-items:center;">',
      '    <div><strong style="font-size:0.92rem;">KGX Analyst AI</strong><div style="font-size:0.74rem;color:#9eb0c2;">Scouting • Înlocuitori • Tactică</div></div>',
      '    <button type="button" id="kgxAiClose" style="background:transparent;color:#9eb0c2;border:1px solid rgba(148,163,184,0.2);border-radius:6px;padding:3px 8px;cursor:pointer;">✕</button>',
      '  </div>',
      '  <div id="kgxAiMessages" style="padding:12px;height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;font-size:0.84rem;">',
      '    <div style="background:#111e2b;padding:9px 11px;border-radius:10px;color:#cbd5e1;">Salut! Întreabă-mă despre jucători subevaluați, înlocuitori sau planul de joc.</div>',
      '  </div>',
      '  <form id="kgxAiForm" style="display:flex;gap:8px;padding:10px;border-top:1px solid rgba(148,163,184,0.16);background:#0a121a;">',
      '    <input id="kgxAiInput" type="text" placeholder="Scrie o întrebare..." required style="flex:1;background:#111e2b;color:#eef4f8;border:1px solid rgba(148,163,184,0.2);border-radius:8px;padding:8px 10px;font-size:0.84rem;" />',
      '    <button type="submit" id="kgxAiSend" style="background:#2563eb;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:600;cursor:pointer;">Trimite</button>',
      '  </form>',
      '</div>'
    ].join("");

    document.body.appendChild(root);

    var toggleBtn = document.getElementById("kgxAiToggle");
    var closeBtn = document.getElementById("kgxAiClose");
    var panel = document.getElementById("kgxAiPanel");
    var form = document.getElementById("kgxAiForm");
    var input = document.getElementById("kgxAiInput");
    var sendBtn = document.getElementById("kgxAiSend");
    var msgBox = document.getElementById("kgxAiMessages");

    function appendMsg(sender, text, isError) {
      var div = document.createElement("div");
      div.style.padding = "9px 11px";
      div.style.borderRadius = "10px";
      div.style.whiteSpace = "pre-wrap";
      div.style.lineHeight = "1.45";
      if (sender === "user") {
        div.style.background = "rgba(37, 99, 235, 0.25)";
        div.style.alignSelf = "flex-end";
      } else {
        div.style.background = isError ? "rgba(239, 68, 68, 0.18)" : "#111e2b";
        div.style.color = isError ? "#fca5a5" : "#eef4f8";
      }
      div.textContent = text;
      msgBox.appendChild(div);
      msgBox.scrollTop = msgBox.scrollHeight;
      return div;
    }

    toggleBtn.addEventListener("click", function () {
      panel.style.display = panel.style.display === "none" ? "block" : "none";
      if (panel.style.display === "block") input.focus();
    });

    closeBtn.addEventListener("click", function () {
      panel.style.display = "none";
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (!q) return;

      appendMsg("user", q, false);
      input.value = "";
      sendBtn.disabled = true;
      var loadingNode = appendMsg("bot", "Analizez datele...", false);

      fetch(ENDPOINT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: q,
          context: buildContextSummary()
        })
      })
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
            return data;
          });
        })
        .then(function (data) {
          loadingNode.textContent = data.reply || "Răspuns gol.";
        })
        .catch(function (err) {
          loadingNode.remove();
          appendMsg("bot", "Eroare: " + (err.message || "Nu s-a putut contacta agentul."), true);
        })
        .finally(function () {
          sendBtn.disabled = false;
        });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createWidget);
  } else {
    createWidget();
  }
})();
