(function () {
  const api = window.meetflowDesktop;

  const orbView = document.getElementById("orb-view");
  const floatingOrb = document.getElementById("floating-orb");
  const panelView = document.getElementById("panel-view");
  const connDot = document.getElementById("conn-dot");
  const quotaLabel = document.getElementById("quota-label");
  const personalitySelect = document.getElementById("personality-select");
  const personaSelect = document.getElementById("persona-select");
  const btnMute = document.getElementById("btn-mute");
  const btnSettings = document.getElementById("btn-settings");
  const btnCollapse = document.getElementById("btn-collapse");
  const btnHide = document.getElementById("btn-hide");
  const settingsDrawer = document.getElementById("settings-drawer");
  const inputBackendUrl = document.getElementById("input-backend-url");
  const inputToken = document.getElementById("input-token");
  const btnSaveSettings = document.getElementById("btn-save-settings");
  const btnClearChat = document.getElementById("btn-clear-chat");
  const btnQuit = document.getElementById("btn-quit");
  const voiceOrb = document.getElementById("voice-orb");
  const voiceOrbIcon = document.getElementById("voice-orb-icon");
  const stateText = document.getElementById("state-text");
  const liveTranscript = document.getElementById("live-transcript");
  const btnLegendsAdvice = document.getElementById("btn-legends-advice");
  const btnInterrupt = document.getElementById("btn-interrupt");
  const messagesEl = document.getElementById("messages");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");

  let config = {
    backendUrl: "http://localhost:3000",
    companionToken: "",
    persona: "jarvis_hinglish",
    managerPersonality: "the_manager",
    arenaMode: "champions_arena",
    muted: false,
  };

  function applyArenaTheme(mode) {
    const valid = [
      "champions_arena",
      "tribal_chief",
      "the_chase",
      "captains_room",
    ];
    const resolved = valid.includes(mode) ? mode : "champions_arena";
    config.arenaMode = resolved;
    document.documentElement.setAttribute("data-arena-mode", resolved);
  }
  let convState = "idle";
  let messages = [];
  let recognition = null;

  const STATE_LABELS = {
    idle: "Ready — Click orb or Alt+Shift+L",
    listening: "Listening... (speak naturally)",
    processing: "Thinking with MeetFlow data...",
    speaking: "Speaking (JARVIS Hindi)...",
    waiting_confirmation: "Waiting for your confirmation",
    disconnected: "Disconnected — Check MeetFlow server",
    quota_exhausted: "Free-tier quota limit reached",
  };

  function setConvState(next) {
    convState = next;
    voiceOrb.className = `voice-orb state-${next}`;
    voiceOrbIcon.textContent =
      next === "listening" ? "⏹" : next === "processing" ? "⋯" : "🎙";
    stateText.textContent = STATE_LABELS[next] || "";
    btnInterrupt.classList.toggle("hidden", next !== "speaking");

    connDot.classList.remove("offline", "quota");
    if (next === "disconnected") connDot.classList.add("offline");
    else if (next === "quota_exhausted") connDot.classList.add("quota");
  }

  function authHeaders() {
    const h = { "Content-Type": "application/json" };
    if (config.companionToken) {
      h["X-MeetFlow-Companion-Token"] = config.companionToken;
    }
    return h;
  }

  function baseUrl() {
    return (config.backendUrl || "http://localhost:3000").replace(/\/+$/, "");
  }

  // --- Hindi JARVIS Neural TTS (Gemini 2.5 Flash Free-Tier) + Free Browser Fallback ---
  let activeAudio = null;
  let activeAudioUrl = null;
  let activeTtsAbort = null;

  function selectJarvisVoice(persona) {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    if (!voices.length) return null;
    const preferred =
      persona === "jarvis_hindi"
        ? ["microsoft madhur", "microsoft hemant", "google हिन्दी", "hindi", "microsoft prabhat"]
        : persona === "jarvis_english"
          ? ["microsoft george", "microsoft ryan", "microsoft prabhat", "microsoft ravi", "microsoft david"]
          : ["microsoft prabhat", "microsoft madhur", "microsoft hemant", "microsoft ravi", "google हिन्दी", "microsoft george"];

    for (const p of preferred) {
      const found = voices.find((v) => v.name.toLowerCase().includes(p));
      if (found) return found;
    }
    return (
      voices.find((v) => v.lang.toLowerCase().includes("-in") || v.lang.toLowerCase().startsWith("hi")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en")) ||
      voices[0]
    );
  }

  function cancelSpeech() {
    if (activeTtsAbort) {
      activeTtsAbort.abort();
      activeTtsAbort = null;
    }
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.src = "";
      } catch {}
      activeAudio = null;
    }
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl);
      activeAudioUrl = null;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }

  function speakBrowserFallback(clean, onDone) {
    if (!window.speechSynthesis) {
      onDone && onDone();
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    const v = selectJarvisVoice(config.persona);
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else {
      u.lang = config.persona === "jarvis_hindi" ? "hi-IN" : "en-IN";
    }
    u.rate = 0.97;
    u.pitch = 0.86;
    u.onstart = () => setConvState("speaking");
    u.onend = () => onDone && onDone();
    u.onerror = () => onDone && onDone();
    window.speechSynthesis.speak(u);
  }

  function speakJarvis(text, onDone) {
    if (config.muted) {
      onDone && onDone();
      return;
    }
    cancelSpeech();
    const clean = String(text || "").replace(/[*_`#]/g, "").trim();
    if (!clean) {
      onDone && onDone();
      return;
    }

    const controller = new AbortController();
    activeTtsAbort = controller;

    (async () => {
      try {
        const res = await fetch(`${baseUrl()}/api/assistant/tts`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ text: clean, persona: config.persona }),
          signal: controller.signal,
        });
        if (!res.ok) {
          if (!controller.signal.aborted) speakBrowserFallback(clean, onDone);
          return;
        }
        const blob = await res.blob();
        if (controller.signal.aborted) return;

        activeAudioUrl = URL.createObjectURL(blob);
        activeAudio = new Audio(activeAudioUrl);
        activeAudio.onplay = () => setConvState("speaking");
        activeAudio.onended = () => {
          cancelSpeech();
          onDone && onDone();
        };
        activeAudio.onerror = () => {
          cancelSpeech();
          speakBrowserFallback(clean, onDone);
        };
        await activeAudio.play();
      } catch {
        if (!controller.signal.aborted) speakBrowserFallback(clean, onDone);
      }
    })();
  }

  // --- Render Conversation ---
  function renderMessages() {
    messagesEl.innerHTML = "";
    if (messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "msg assistant";
      empty.textContent =
        "Namaste Sir! MeetFlow AI online hai. Apne tasks, meetings ya commitments ke baare mein poochiye.";
      messagesEl.appendChild(empty);
      return;
    }

    for (const m of messages) {
      const bubble = document.createElement("div");
      bubble.className = `msg ${m.role}`;
      bubble.textContent = m.content;
      messagesEl.appendChild(bubble);

      if (m.pendingAction && m.actionStatus === "pending") {
        const card = document.createElement("div");
        card.className = "confirm-card";
        const title = document.createElement("div");
        title.style.fontWeight = "600";
        title.textContent = "Confirm Action";
        const desc = document.createElement("div");
        desc.style.marginTop = "4px";
        desc.textContent = m.pendingAction.summary;

        const row = document.createElement("div");
        row.className = "confirm-actions";

        const btnOk = document.createElement("button");
        btnOk.className = "btn-primary";
        btnOk.textContent = "Confirm";
        btnOk.onclick = () => resolveAction(m.pendingAction.actionId, "confirm");

        const btnNo = document.createElement("button");
        btnNo.className = "btn-secondary";
        btnNo.textContent = "Cancel";
        btnNo.onclick = () => resolveAction(m.pendingAction.actionId, "deny");

        row.appendChild(btnOk);
        row.appendChild(btnNo);
        card.appendChild(title);
        card.appendChild(desc);
        card.appendChild(row);
        messagesEl.appendChild(card);
      }
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function syncFromBackend() {
    try {
      const res = await fetch(`${baseUrl()}/api/assistant/chat`, {
        headers: authHeaders(),
      });
      if (!res.ok) {
        setConvState("disconnected");
        quotaLabel.textContent = `Offline (${res.status})`;
        return;
      }
      const data = await res.json();
      messages = data.messages || [];
      if (data.arenaMode) {
        applyArenaTheme(data.arenaMode);
      }
      if (data.aiPersonality) {
        config.managerPersonality = data.aiPersonality;
        if (personalitySelect) personalitySelect.value = data.aiPersonality;
      }
      if (data.quota) {
        quotaLabel.textContent = `${data.quota.activeModel} · Free (${data.quota.requestsToday}/${data.quota.maxRequestsPerDay})`;
        setConvState(data.quota.isQuotaExhausted ? "quota_exhausted" : "idle");
      } else {
        setConvState("idle");
      }
      renderMessages();
    } catch {
      setConvState("disconnected");
      quotaLabel.textContent = "Disconnected · Start MeetFlow server";
    }
  }

  async function sendMessage(text, mode) {
    const clean = text.trim();
    if (!clean) return;
    cancelSpeech();
    setConvState("processing");

    messages.push({
      id: `local-${Date.now()}`,
      role: "user",
      content: clean,
    });
    renderMessages();

    try {
      const res = await fetch(`${baseUrl()}/api/assistant/chat`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          message: clean,
          source: "desktop",
          mode,
          persona: config.persona,
          managerPersonality: config.managerPersonality,
        }),
      });
      const data = await res.json();
      if (data.quota) {
        quotaLabel.textContent = `${data.quota.activeModel} · Free (${data.quota.requestsToday}/${data.quota.maxRequestsPerDay})`;
      }
      if (data.assistantMessage) {
        messages.pop();
        if (data.userMessage) messages.push(data.userMessage);
        messages.push(data.assistantMessage);
        renderMessages();

        if (data.quotaExhausted || res.status === 429) {
          setConvState("quota_exhausted");
          return;
        }
        const nextIdle = data.assistantMessage.pendingAction
          ? "waiting_confirmation"
          : "idle";
        speakJarvis(
          data.assistantMessage.spokenText || data.assistantMessage.content,
          () => setConvState(nextIdle)
        );
      } else {
        setConvState("idle");
      }
    } catch {
      setConvState("disconnected");
    }
  }

  async function resolveAction(actionId, decision) {
    try {
      const res = await fetch(`${baseUrl()}/api/assistant/confirm`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ actionId, decision, source: "desktop" }),
      });
      const data = await res.json();
      if (res.ok) {
        messages = messages.map((m) =>
          m.pendingAction && m.pendingAction.actionId === actionId
            ? { ...m, actionStatus: decision === "confirm" ? "confirmed" : "denied" }
            : m
        );
        if (data.assistantMessage) {
          messages.push(data.assistantMessage);
          speakJarvis(
            data.assistantMessage.spokenText || data.assistantMessage.content,
            () => setConvState("idle")
          );
        } else {
          setConvState("idle");
        }
        renderMessages();
      }
    } catch {
      setConvState("disconnected");
    }
  }

  function toggleVoice() {
    cancelSpeech();
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
      recognition = null;
      liveTranscript.classList.add("hidden");
      setConvState("idle");
      return;
    }

    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      stateText.textContent = "Speech recognition unavailable — use text chat";
      return;
    }

    let captured = "";
    recognition = new Ctor();
    recognition.lang = config.persona === "jarvis_hindi" ? "hi-IN" : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;
    setConvState("listening");

    recognition.onresult = (ev) => {
      let interim = "";
      for (let i = 0; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) captured += ev.results[i][0].transcript;
        else interim += ev.results[i][0].transcript;
      }
      const combined = (captured + " " + interim).trim();
      liveTranscript.textContent = combined;
      liveTranscript.classList.toggle("hidden", !combined);
    };

    recognition.onerror = () => {
      recognition = null;
      liveTranscript.classList.add("hidden");
      setConvState("idle");
    };

    recognition.onend = () => {
      recognition = null;
      liveTranscript.classList.add("hidden");
      if (captured.trim()) {
        void sendMessage(captured.trim(), "voice");
      } else if (convState === "listening") {
        setConvState("idle");
      }
    };

    try {
      recognition.start();
    } catch {
      recognition = null;
      setConvState("idle");
    }
  }

  // --- Draggable Floating Orb ---
  let dragging = false;
  let moved = false;
  let startScreenX = 0;
  let startScreenY = 0;

  floatingOrb.addEventListener("mousedown", (e) => {
    dragging = true;
    moved = false;
    startScreenX = e.screenX;
    startScreenY = e.screenY;
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const dx = e.screenX - startScreenX;
    const dy = e.screenY - startScreenY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    if (moved) {
      startScreenX = e.screenX;
      startScreenY = e.screenY;
      api.moveOrb(dx, dy, false);
    }
  });

  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      api.moveOrb(0, 0, true);
    } else {
      api.setExpanded(true);
    }
  });

  // --- UI Controls ---
  btnCollapse.onclick = () => {
    cancelSpeech();
    api.setExpanded(false);
  };
  btnHide.onclick = () => {
    cancelSpeech();
    api.hideToTray();
  };
  btnSettings.onclick = () => settingsDrawer.classList.toggle("hidden");
  btnMute.onclick = async () => {
    config.muted = !config.muted;
    if (config.muted) cancelSpeech();
    btnMute.textContent = config.muted ? "🔇" : "🔊";
    await api.saveConfig({ muted: config.muted });
  };
  personaSelect.onchange = async () => {
    config.persona = personaSelect.value;
    await api.saveConfig({ persona: config.persona });
  };
  if (personalitySelect) {
    personalitySelect.onchange = async () => {
      config.managerPersonality = personalitySelect.value;
      await api.saveConfig({ managerPersonality: config.managerPersonality });
    };
  }
  btnSaveSettings.onclick = async () => {
    config = await api.saveConfig({
      backendUrl: inputBackendUrl.value.trim() || "http://localhost:3000",
      companionToken: inputToken.value.trim(),
    });
    settingsDrawer.classList.add("hidden");
    await syncFromBackend();
  };
  btnClearChat.onclick = async () => {
    cancelSpeech();
    await fetch(`${baseUrl()}/api/assistant/chat`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    messages = [];
    renderMessages();
  };
  btnQuit.onclick = () => api.quitApp();
  voiceOrb.onclick = () => toggleVoice();
  if (btnLegendsAdvice) {
    btnLegendsAdvice.onclick = async () => {
      try {
        btnLegendsAdvice.disabled = true;
        setConvState("processing");
        const res = await fetch(`${baseUrl()}/api/legends/advice`, {
          method: "POST",
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.perspectives) {
          throw new Error(data.error || "Unable to fetch Legends' Advice.");
        }
        const p = data.perspectives;
        const formatted = [
          "What Would the Legends Do? (Inspired-by creative perspectives grounded in your real data)",
          "",
          `• THE TRIBAL CHIEF — ${p.tribal_chief.advice} [Next: ${p.tribal_chief.actionFocus}]`,
          `• THE CHASE MASTER — ${p.chase_master.advice} [Next: ${p.chase_master.actionFocus}]`,
          `• THE CAPTAIN — ${p.captain.advice} [Next: ${p.captain.actionFocus}]`,
        ].join("\n");
        messages.push({
          id: `legends-${Date.now()}`,
          role: "assistant",
          content: formatted,
          createdAt: new Date().toISOString(),
        });
        renderMessages();
        const spokenSummary = `Tribal Chief says: ${p.tribal_chief.actionFocus}. Chase Master says: ${p.chase_master.actionFocus}. The Captain says: ${p.captain.actionFocus}.`;
        speakJarvis(spokenSummary, () => setConvState("idle"));
      } catch (err) {
        messages.push({
          id: `legends-err-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? `Legends' Advice error: ${err.message}`
              : "Could not load Legends' Advice.",
          createdAt: new Date().toISOString(),
        });
        renderMessages();
        setConvState("idle");
      } finally {
        btnLegendsAdvice.disabled = false;
      }
    };
  }
  btnInterrupt.onclick = () => {
    cancelSpeech();
    setConvState("idle");
  };
  chatForm.onsubmit = (e) => {
    e.preventDefault();
    const val = chatInput.value;
    if (!val.trim()) return;
    chatInput.value = "";
    void sendMessage(val, "text");
  };

  // --- Main Process State Listeners ---
  api.onStateChange(({ expanded, triggerVoice }) => {
    orbView.classList.toggle("hidden", expanded);
    panelView.classList.toggle("hidden", !expanded);
    if (expanded) {
      void syncFromBackend().then(() => {
        if (triggerVoice) toggleVoice();
      });
    }
  });

  api.onToggleVoice(() => toggleVoice());

  // --- Init ---
  api.getConfig().then((loaded) => {
    config = { ...config, ...loaded };
    inputBackendUrl.value = config.backendUrl || "http://localhost:3000";
    inputToken.value = config.companionToken || "";
    personaSelect.value = config.persona || "jarvis_hinglish";
    btnMute.textContent = config.muted ? "🔇" : "🔊";
    if (window.speechSynthesis) window.speechSynthesis.getVoices();
  });
})();
