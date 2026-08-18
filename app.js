/* ============================================================
   Cadência — treino por frases ao piano
   App PWA sem dependências. Tudo fica guardado no telemóvel.
   ============================================================ */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ── Armazenamento ──────────────────────────────────────── */
  const KEYS = {
    routines: "cadencia.routines.v1",
    history: "cadencia.history.v1",
    settings: "cadencia.settings.v1",
  };

  const read = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  };

  const write = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast("Não deu para guardar. O armazenamento do navegador está cheio ou bloqueado.");
      return false;
    }
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const DEFAULT_SETTINGS = { sound: true, vibrate: true, wakelock: true, prep: 5, theme: "auto" };

  let settings = Object.assign({}, DEFAULT_SETTINGS, read(KEYS.settings, {}));
  let routines = read(KEYS.routines, null);
  let history = read(KEYS.history, []);

  if (routines === null) {
    routines = [seedRoutine()];
    write(KEYS.routines, routines);
  }

  function seedRoutine() {
    const b = (name, kind, seconds, reps = 1) => ({ id: uid(), name, kind, seconds, reps });
    return {
      id: uid(),
      name: "Estudo por frases",
      rounds: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      blocks: [
        b("Aquecimento lento", "work", 180),
        b("Descanso", "rest", 30),
        b("Frase A — mão direita", "work", 120, 2),
        b("Descanso", "rest", 30),
        b("Frase A — mão esquerda", "work", 120, 2),
        b("Descanso", "rest", 45),
        b("Mãos juntas, a tempo", "work", 240),
        b("Descanso", "rest", 45),
        b("Tocar de seguida", "work", 180),
      ],
    };
  }

  /* ── Formatação ─────────────────────────────────────────── */
  function fmtClock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  }

  function fmtDuration(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    return `${h} h ${String(m % 60).padStart(2, "0")}`;
  }

  function fmtWhen(ts) {
    const d = new Date(ts);
    const today = new Date();
    const sameDay = (a, b) =>
      a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    const yesterday = new Date(today.getTime() - 86400000);
    const time = d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
    if (sameDay(d, today)) return `Hoje, ${time}`;
    if (sameDay(d, yesterday)) return `Ontem, ${time}`;
    return `${d.toLocaleDateString("pt-PT", { day: "2-digit", month: "short" })}, ${time}`;
  }

  const escapeHtml = (str) =>
    String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const routineSeconds = (r) => ({
    work: r.blocks.filter((b) => b.kind === "work").reduce((t, b) => t + b.seconds * b.reps, 0) * r.rounds,
    rest: r.blocks.filter((b) => b.kind === "rest").reduce((t, b) => t + b.seconds * b.reps, 0) * r.rounds,
  });

  /* ── Navegação entre ecrãs ──────────────────────────────── */
  const VIEWS = ["home", "editor", "runner", "summary", "history"];
  let currentView = "home";

  function showView(name) {
    currentView = name;
    VIEWS.forEach((v) => {
      $(`#view-${v}`).hidden = v !== name;
    });
    const scroll = $(`#view-${name} .scroll`);
    if (scroll) scroll.scrollTop = 0;
    maybeShowUpdate();
  }

  let toastTimer;
  function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  /* ── Versão nova ────────────────────────────────────────── */
  // Nunca interromper um treino a meio: o aviso espera pelo fim da sessão.
  let updateReady = false;

  function maybeShowUpdate() {
    const bar = $("#update-bar");
    if (!bar) return;
    bar.hidden = !updateReady || run.active;
  }

  $("#update-bar").addEventListener("click", () => {
    location.reload();
  });

  /* ── Som e vibração ─────────────────────────────────────── */
  let audioCtx = null;

  function primeAudio() {
    if (!settings.sound) return;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch {
      audioCtx = null;
    }
  }

  function tone(freq, at = 0, duration = 0.12, gain = 0.2, type = "sine") {
    if (!settings.sound || !audioCtx) return;
    const start = audioCtx.currentTime + at;
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  function buzz(pattern) {
    if (!settings.vibrate) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* sem vibração neste dispositivo */
    }
  }

  const CUES = {
    countdown: () => {
      tone(880, 0, 0.07, 0.16, "triangle");
      buzz(25);
    },
    work: () => {
      tone(660, 0, 0.14, 0.22);
      tone(990, 0.14, 0.22, 0.22);
      buzz([50, 60, 50]);
    },
    rest: () => {
      tone(392, 0, 0.3, 0.18, "sine");
      buzz(90);
    },
    prep: () => {
      tone(523, 0, 0.1, 0.14, "triangle");
      buzz(30);
    },
    done: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.16, 0.34, 0.2));
      buzz([90, 70, 90, 70, 180]);
    },
  };

  /* ── Ecrã sempre ligado ─────────────────────────────────── */
  let wakeLock = null;

  async function keepScreenOn() {
    if (!settings.wakelock || !("wakeLock" in navigator) || wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
    } catch {
      wakeLock = null;
    }
  }

  function releaseScreen() {
    try {
      wakeLock?.release();
    } catch {
      /* já libertado */
    }
    wakeLock = null;
  }

  /* ════════════════════════════════════════════════════════
     Biblioteca de treinos
     ════════════════════════════════════════════════════════ */
  function renderHome() {
    const list = $("#routine-list");
    list.innerHTML = routines
      .map((r) => {
        const { work, rest } = routineSeconds(r);
        const total = work + rest;
        const workPct = total ? (work / total) * 100 : 0;
        const blocks = r.blocks.reduce((t, b) => t + b.reps, 0) * r.rounds;
        const roundsLabel = r.rounds > 1 ? ` · ${r.rounds} voltas` : "";
        return `
          <li class="routine" data-id="${r.id}">
            <div class="routine-body" data-act="edit" role="button" tabindex="0">
              <p class="routine-name">${escapeHtml(r.name)}</p>
              <p class="routine-meta">${fmtDuration(total)} · ${blocks} ${blocks === 1 ? "bloco" : "blocos"}${roundsLabel}</p>
              <div class="routine-mix" aria-hidden="true">
                <i class="mix-work" style="width:${workPct}%"></i>
                <i class="mix-rest" style="width:${100 - workPct}%"></i>
              </div>
            </div>
            <div class="routine-actions">
              <button class="start-btn" type="button" data-act="start" aria-label="Começar ${escapeHtml(r.name)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13L19 12z"/></svg>
              </button>
            </div>
          </li>`;
      })
      .join("");
    $("#routines-empty").hidden = routines.length > 0;
  }

  $("#routine-list").addEventListener("click", (e) => {
    const li = e.target.closest(".routine");
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!li || !act) return;
    const routine = routines.find((r) => r.id === li.dataset.id);
    if (!routine) return;
    if (act === "start") startSession(routine);
    if (act === "edit") openEditor(routine);
  });

  $("#routine-list").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const body = e.target.closest('[data-act="edit"]');
    if (!body) return;
    e.preventDefault();
    const routine = routines.find((r) => r.id === body.closest(".routine").dataset.id);
    if (routine) openEditor(routine);
  });

  $("#btn-new-routine").addEventListener("click", () => openEditor(null));
  $$("[data-go]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const target = btn.dataset.go;
      if (target === "history") renderHistory();
      if (target === "home") renderHome();
      showView(target);
    })
  );

  /* ════════════════════════════════════════════════════════
     Editor de treino
     ════════════════════════════════════════════════════════ */
  let draft = null;

  function newBlock(kind) {
    return {
      id: uid(),
      name: kind === "work" ? "Frase nova" : "Descanso",
      kind,
      seconds: kind === "work" ? 120 : 30,
      reps: 1,
    };
  }

  function openEditor(routine) {
    draft = routine
      ? JSON.parse(JSON.stringify(routine))
      : { id: null, name: "", rounds: 1, blocks: [newBlock("work"), newBlock("rest")] };
    $("#editor-title").textContent = routine ? "Editar treino" : "Novo treino";
    $("#routine-name").value = draft.name;
    $("#editor-delete").hidden = !routine;
    renderEditor();
    showView("editor");
  }

  function renderEditor() {
    $("#block-list").innerHTML = draft.blocks
      .map(
        (b, i) => `
        <li class="block" data-id="${b.id}" data-kind="${b.kind}">
          <div class="block-head">
            <button class="kind-chip" type="button" data-act="kind" data-kind="${b.kind}"
                    aria-label="Trocar entre frase e descanso">${b.kind === "work" ? "Frase" : "Descanso"}</button>
            <input class="block-name" type="text" value="${escapeHtml(b.name)}" maxlength="48"
                   aria-label="Nome do bloco" autocomplete="off">
            <button class="tool-btn" type="button" data-act="remove" aria-label="Remover bloco">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
          <div class="block-controls">
            <div class="stepper">
              <button class="step-btn" type="button" data-act="sec-" aria-label="Menos tempo">−</button>
              <span class="step-value" data-role="seconds">${fmtClock(b.seconds)}</span>
              <button class="step-btn" type="button" data-act="sec+" aria-label="Mais tempo">+</button>
            </div>
            <div class="stepper">
              <button class="step-btn" type="button" data-act="rep-" aria-label="Menos repetições">−</button>
              <span class="step-value step-value-sm" data-role="reps">×${b.reps}</span>
              <button class="step-btn" type="button" data-act="rep+" aria-label="Mais repetições">+</button>
            </div>
            <div class="block-tools">
              <button class="tool-btn" type="button" data-act="up" ${i === 0 ? "disabled" : ""} aria-label="Subir bloco">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>
              </button>
              <button class="tool-btn" type="button" data-act="down" ${
                i === draft.blocks.length - 1 ? "disabled" : ""
              } aria-label="Descer bloco">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
              </button>
            </div>
          </div>
        </li>`
      )
      .join("");
    $("#blocks-empty").hidden = draft.blocks.length > 0;
    $("#rounds-value").textContent = `${draft.rounds}×`;
    updateEditorTotal();
  }

  function updateEditorTotal() {
    const { work, rest } = routineSeconds(draft);
    $("#editor-total").textContent = `${fmtDuration(work + rest)} no total`;
  }

  // Passo adaptado à duração: afinação fina nos blocos curtos.
  const stepFor = (seconds) => (seconds < 60 ? 5 : seconds < 300 ? 15 : 30);

  function editBlock(id, act) {
    const block = draft.blocks.find((b) => b.id === id);
    const index = draft.blocks.findIndex((b) => b.id === id);
    if (!block) return "none";

    switch (act) {
      case "sec+":
        block.seconds = Math.min(3600, block.seconds + stepFor(block.seconds));
        return "value";
      case "sec-":
        block.seconds = Math.max(5, block.seconds - stepFor(block.seconds - 1));
        return "value";
      case "rep+":
        block.reps = Math.min(20, block.reps + 1);
        return "value";
      case "rep-":
        block.reps = Math.max(1, block.reps - 1);
        return "value";
      case "kind":
        block.kind = block.kind === "work" ? "rest" : "work";
        return "full";
      case "remove":
        draft.blocks.splice(index, 1);
        return "full";
      case "up":
        if (index > 0) draft.blocks.splice(index - 1, 0, draft.blocks.splice(index, 1)[0]);
        return "full";
      case "down":
        if (index < draft.blocks.length - 1) draft.blocks.splice(index + 1, 0, draft.blocks.splice(index, 1)[0]);
        return "full";
      default:
        return "none";
    }
  }

  function applyBlockAction(li, act) {
    const id = li.dataset.id;
    const result = editBlock(id, act);
    if (result === "full") {
      renderEditor();
    } else if (result === "value") {
      const block = draft.blocks.find((b) => b.id === id);
      $('[data-role="seconds"]', li).textContent = fmtClock(block.seconds);
      $('[data-role="reps"]', li).textContent = `×${block.reps}`;
      updateEditorTotal();
    }
  }

  const blockList = $("#block-list");

  blockList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    const li = e.target.closest(".block");
    if (!btn || !li || btn.dataset.repeated) return;
    applyBlockAction(li, btn.dataset.act);
  });

  blockList.addEventListener("input", (e) => {
    if (!e.target.classList.contains("block-name")) return;
    const block = draft.blocks.find((b) => b.id === e.target.closest(".block").dataset.id);
    if (block) block.name = e.target.value;
  });

  // Manter premido acelera os steppers (chegar a 8 minutos sem 30 toques).
  let holdTimer = null;
  let holdInterval = null;

  function stopHold(btn) {
    clearTimeout(holdTimer);
    clearInterval(holdInterval);
    holdTimer = holdInterval = null;
    if (btn) setTimeout(() => delete btn.dataset.repeated, 0);
  }

  blockList.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest(".step-btn");
    const li = e.target.closest(".block");
    if (!btn || !li) return;
    holdTimer = setTimeout(() => {
      btn.dataset.repeated = "1";
      holdInterval = setInterval(() => applyBlockAction(li, btn.dataset.act), 110);
    }, 450);
    const end = () => {
      stopHold(btn);
      btn.removeEventListener("pointerup", end);
      btn.removeEventListener("pointercancel", end);
      btn.removeEventListener("pointerleave", end);
    };
    btn.addEventListener("pointerup", end);
    btn.addEventListener("pointercancel", end);
    btn.addEventListener("pointerleave", end);
  });

  $("#routine-name").addEventListener("input", (e) => {
    draft.name = e.target.value;
  });

  $("#rounds-plus").addEventListener("click", () => {
    draft.rounds = Math.min(10, draft.rounds + 1);
    $("#rounds-value").textContent = `${draft.rounds}×`;
    updateEditorTotal();
  });

  $("#rounds-minus").addEventListener("click", () => {
    draft.rounds = Math.max(1, draft.rounds - 1);
    $("#rounds-value").textContent = `${draft.rounds}×`;
    updateEditorTotal();
  });

  $$("[data-add]").forEach((btn) =>
    btn.addEventListener("click", () => {
      draft.blocks.push(newBlock(btn.dataset.add));
      renderEditor();
      const last = blockList.lastElementChild;
      last?.scrollIntoView({ block: "center", behavior: "smooth" });
      $(".block-name", last)?.focus();
    })
  );

  $("#editor-save").addEventListener("click", () => {
    if (draft.blocks.length === 0) {
      toast("Junta pelo menos um bloco.");
      return;
    }
    draft.name = draft.name.trim() || "Treino sem nome";
    draft.blocks.forEach((b) => {
      b.name = b.name.trim() || (b.kind === "work" ? "Frase" : "Descanso");
    });
    draft.updatedAt = Date.now();

    if (draft.id) {
      routines = routines.map((r) => (r.id === draft.id ? draft : r));
    } else {
      draft.id = uid();
      draft.createdAt = Date.now();
      routines = [draft, ...routines];
    }
    write(KEYS.routines, routines);
    renderHome();
    showView("home");
    toast("Treino guardado.");
  });

  $("#editor-back").addEventListener("click", () => {
    renderHome();
    showView("home");
  });

  $("#editor-delete").addEventListener("click", () => {
    if (!draft.id) return;
    if (!confirm(`Eliminar “${draft.name || "este treino"}”? Não dá para recuperar.`)) return;
    routines = routines.filter((r) => r.id !== draft.id);
    write(KEYS.routines, routines);
    renderHome();
    showView("home");
    toast("Treino eliminado.");
  });

  /* ════════════════════════════════════════════════════════
     Motor do cronómetro
     ════════════════════════════════════════════════════════ */
  const RING_LENGTH = 2 * Math.PI * 54;

  const run = {
    active: false,
    running: false,
    routine: null,
    steps: [],
    index: 0,
    stepEndsAt: 0, // instante em que o bloco acaba (com o treino a correr)
    pausedLeft: 0, // milissegundos que faltam (em pausa)
    committed: new Map(), // nome da frase -> ms já cumpridos
    workMs: 0,
    restMs: 0,
    startedAt: 0,
    lastShownSecond: -1,
    ticker: null,
  };

  function buildSteps(routine) {
    const steps = [];
    if (settings.prep > 0) {
      steps.push({ name: "Preparar", kind: "prep", seconds: settings.prep, rep: 1, reps: 1, round: 1 });
    }
    for (let round = 1; round <= routine.rounds; round++) {
      for (const block of routine.blocks) {
        for (let rep = 1; rep <= block.reps; rep++) {
          steps.push({
            name: block.name,
            kind: block.kind,
            seconds: block.seconds,
            rep,
            reps: block.reps,
            round,
          });
        }
      }
    }
    return steps;
  }

  const stepMs = (i) => (run.steps[i]?.seconds ?? 0) * 1000;

  const leftMs = () => (run.running ? Math.max(0, run.stepEndsAt - Date.now()) : run.pausedLeft);

  const currentElapsedMs = () => {
    const total = stepMs(run.index);
    return Math.min(total, Math.max(0, total - leftMs()));
  };

  function commitCurrentStep(fullStep = false) {
    const step = run.steps[run.index];
    if (!step || step.kind === "prep") return;
    const ms = fullStep ? stepMs(run.index) : currentElapsedMs();
    if (ms <= 0) return;
    run.committed.set(step.name, (run.committed.get(step.name) || 0) + ms);
    if (step.kind === "work") run.workMs += ms;
    else run.restMs += ms;
  }

  function startSession(routine) {
    if (!routine.blocks.length) {
      toast("Este treino ainda não tem blocos.");
      return;
    }
    primeAudio();
    run.active = true;
    run.running = true;
    run.routine = routine;
    run.steps = buildSteps(routine);
    run.index = 0;
    run.committed = new Map();
    run.workMs = 0;
    run.restMs = 0;
    run.startedAt = Date.now();
    run.lastShownSecond = -1;
    run.stepEndsAt = Date.now() + stepMs(0);

    $("#runner-routine").textContent = routine.name;
    $(".ico-pause").hidden = false;
    $(".ico-play").hidden = true;
    $("#btn-play").setAttribute("aria-label", "Pausa");
    showView("runner");
    keepScreenOn();
    cueForStep(run.steps[0]);
    renderRunner(true);

    clearInterval(run.ticker);
    run.ticker = setInterval(tick, 100);
  }

  function cueForStep(step) {
    if (!step) return;
    if (step.kind === "work") CUES.work();
    else if (step.kind === "rest") CUES.rest();
    else CUES.prep();
  }

  function tick() {
    if (!run.active) return;
    if (run.running) {
      const now = Date.now();
      // Recupera blocos que passaram enquanto o ecrã esteve desligado.
      while (run.stepEndsAt <= now) {
        commitCurrentStep(true);
        run.index++;
        if (run.index >= run.steps.length) {
          finishSession(true);
          return;
        }
        run.stepEndsAt += stepMs(run.index);
        run.lastShownSecond = -1;
        if (run.stepEndsAt > now) cueForStep(run.steps[run.index]);
      }
    }
    renderRunner();
  }

  function renderRunner(resetRing = false) {
    const step = run.steps[run.index];
    if (!step) return;

    const left = leftMs();
    const shown = Math.max(0, Math.ceil(left / 1000));
    const view = $("#view-runner");
    view.dataset.kind = step.kind;
    view.classList.toggle("paused", !run.running);

    $("#runner-kind").textContent = step.kind === "work" ? "A tocar" : step.kind === "rest" ? "Descanso" : "Preparar";
    $("#runner-kind").dataset.kind = step.kind;
    $("#runner-phrase").textContent = step.name;

    const playable = run.steps.filter((s) => s.kind !== "prep").length;
    const position = run.steps.slice(0, run.index + 1).filter((s) => s.kind !== "prep").length;
    $("#runner-count").textContent = step.kind === "prep" ? "" : `${position}/${playable}`;

    const clock = $("#runner-clock");
    if (shown !== run.lastShownSecond) {
      clock.textContent = fmtClock(shown);
      if (run.running && shown > 0 && shown <= 3) {
        CUES.countdown();
        clock.classList.remove("beat");
        void clock.offsetWidth;
        clock.classList.add("beat");
      }
      run.lastShownSecond = shown;
    }

    const repLabel = step.reps > 1 ? `repetição ${step.rep} de ${step.reps}` : "";
    const roundLabel = run.routine.rounds > 1 ? `volta ${step.round} de ${run.routine.rounds}` : "";
    $("#runner-rep").textContent = [repLabel, roundLabel].filter(Boolean).join(" · ");

    const next = run.steps[run.index + 1];
    $("#runner-next").innerHTML = next
      ? `a seguir · <b>${escapeHtml(next.name)}</b> · ${fmtClock(next.seconds)}`
      : "último bloco";

    const total = stepMs(run.index) || 1;
    const ringEl = $("#ring-fill");
    if (resetRing || run.lastRingStep !== run.index) {
      ringEl.style.transition = "none";
      run.lastRingStep = run.index;
      requestAnimationFrame(() => {
        ringEl.style.transition = "";
      });
    }
    ringEl.style.strokeDashoffset = String(RING_LENGTH * (1 - Math.max(0, Math.min(1, left / total))));

    const done = run.steps.slice(0, run.index).reduce((t, s) => t + s.seconds * 1000, 0) + currentElapsedMs();
    const sessionTotal = run.steps.reduce((t, s) => t + s.seconds * 1000, 0);
    $("#session-fill").style.width = `${(done / sessionTotal) * 100}%`;
    $("#session-elapsed").textContent = fmtClock(done / 1000);
    $("#session-left").textContent = fmtClock((sessionTotal - done) / 1000);
  }

  function togglePlay() {
    if (!run.active) return;
    if (run.running) {
      run.pausedLeft = leftMs();
      run.running = false;
    } else {
      primeAudio();
      run.stepEndsAt = Date.now() + run.pausedLeft;
      run.running = true;
      keepScreenOn();
    }
    $(".ico-pause").hidden = !run.running;
    $(".ico-play").hidden = run.running;
    $("#btn-play").setAttribute("aria-label", run.running ? "Pausa" : "Continuar");
    renderRunner();
  }

  function jump(delta) {
    if (!run.active) return;
    // Recomeçar o bloco atual se já passaram mais de 2 segundos dele.
    if (delta < 0 && currentElapsedMs() > 2000) {
      commitCurrentStep();
      restartStep();
      return;
    }
    commitCurrentStep();
    const target = run.index + delta;
    if (target < 0) {
      restartStep();
      return;
    }
    if (target >= run.steps.length) {
      finishSession(true);
      return;
    }
    run.index = target;
    restartStep();
    cueForStep(run.steps[run.index]);
  }

  function restartStep() {
    run.lastShownSecond = -1;
    if (run.running) run.stepEndsAt = Date.now() + stepMs(run.index);
    else run.pausedLeft = stepMs(run.index);
    renderRunner(true);
  }

  function stopSession(completed) {
    clearInterval(run.ticker);
    run.ticker = null;
    run.active = false;
    run.running = false;
    releaseScreen();
    return completed;
  }

  function finishSession(completed) {
    if (!run.active) return;
    if (!completed) commitCurrentStep();
    stopSession(completed);
    if (completed) CUES.done();

    const phrases = Array.from(run.committed.entries())
      .map(([name, ms]) => ({ name, seconds: Math.round(ms / 1000) }))
      .filter((p) => p.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds);

    const record = {
      id: uid(),
      routineId: run.routine.id,
      routineName: run.routine.name,
      startedAt: run.startedAt,
      endedAt: Date.now(),
      completed,
      workSeconds: Math.round(run.workMs / 1000),
      restSeconds: Math.round(run.restMs / 1000),
      phrases,
    };

    if (record.workSeconds + record.restSeconds >= 10) {
      history = [record, ...history].slice(0, 200);
      write(KEYS.history, history);
    }

    renderSummary(record);
    showView("summary");
  }

  $("#btn-play").addEventListener("click", togglePlay);
  $("#btn-next").addEventListener("click", () => jump(1));
  $("#btn-prev").addEventListener("click", () => jump(-1));
  $("#runner-close").addEventListener("click", () => {
    const elapsed = run.workMs + run.restMs + currentElapsedMs();
    if (elapsed > 20000 && !confirm("Terminar o treino? A sessão fica registada no histórico.")) return;
    finishSession(false);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (run.active) {
      if (run.running) keepScreenOn();
      tick();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (currentView !== "runner") return;
    if (e.target.matches("input, textarea")) return;
    if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    }
    if (e.code === "ArrowRight") jump(1);
    if (e.code === "ArrowLeft") jump(-1);
  });

  /* ════════════════════════════════════════════════════════
     Resumo da sessão
     ════════════════════════════════════════════════════════ */
  function tallyList(items) {
    if (!items.length) return '<li class="empty">Sem tempo registado.</li>';
    const max = items[0].seconds || 1;
    return items
      .map(
        (p) => `
        <li class="tally">
          <span class="tally-name">${escapeHtml(p.name)}</span>
          <span class="tally-time">${fmtClock(p.seconds)}</span>
          <span class="tally-bar"><i style="width:${(p.seconds / max) * 100}%"></i></span>
        </li>`
      )
      .join("");
  }

  function renderSummary(record) {
    $("#summary-eyebrow").textContent = record.completed ? "Treino concluído" : "Treino interrompido";
    $("#summary-title").textContent = record.routineName;
    $("#sum-total").textContent = fmtDuration(record.workSeconds + record.restSeconds);
    $("#sum-work").textContent = fmtDuration(record.workSeconds);
    $("#sum-rest").textContent = fmtDuration(record.restSeconds);
    $("#sum-phrases").innerHTML = tallyList(record.phrases.filter((p) => p.name !== "Descanso"));
  }

  $("#sum-home").addEventListener("click", () => {
    renderHome();
    showView("home");
  });

  $("#sum-again").addEventListener("click", () => {
    const routine = routines.find((r) => r.id === run.routine?.id) || run.routine;
    if (routine) startSession(routine);
  });

  /* ════════════════════════════════════════════════════════
     Histórico
     ════════════════════════════════════════════════════════ */
  function renderHistory() {
    const weekAgo = Date.now() - 7 * 86400000;
    const weekSeconds = history.filter((h) => h.endedAt >= weekAgo).reduce((t, h) => t + h.workSeconds, 0);
    const allSeconds = history.reduce((t, h) => t + h.workSeconds, 0);

    $("#hist-week").textContent = fmtDuration(weekSeconds);
    $("#hist-total").textContent = fmtDuration(allSeconds);
    $("#hist-sessions").textContent = String(history.length);

    const byPhrase = new Map();
    history.forEach((h) =>
      h.phrases.forEach((p) => {
        if (p.name === "Descanso") return;
        byPhrase.set(p.name, (byPhrase.get(p.name) || 0) + p.seconds);
      })
    );
    const top = Array.from(byPhrase.entries())
      .map(([name, seconds]) => ({ name, seconds }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 6);
    $("#hist-phrases").innerHTML = tallyList(top);

    $("#history-list").innerHTML = history
      .slice(0, 40)
      .map(
        (h) => `
        <li class="history-item">
          <div>
            <p class="history-when">${fmtWhen(h.endedAt)}${h.completed ? "" : ' · <span class="history-partial">interrompido</span>'}</p>
            <p class="history-name">${escapeHtml(h.routineName)}</p>
          </div>
          <p class="history-time"><b>${fmtClock(h.workSeconds)}</b><span>a tocar</span></p>
        </li>`
      )
      .join("");
    $("#history-empty").hidden = history.length > 0;
  }

  $("#history-clear").addEventListener("click", () => {
    if (!history.length) return;
    if (!confirm("Apagar todo o histórico de sessões?")) return;
    history = [];
    write(KEYS.history, history);
    renderHistory();
    toast("Histórico apagado.");
  });

  /* ════════════════════════════════════════════════════════
     Definições
     ════════════════════════════════════════════════════════ */
  function applyTheme() {
    const root = document.documentElement;
    if (settings.theme === "auto") root.removeAttribute("data-theme");
    else root.dataset.theme = settings.theme;
    const dark =
      settings.theme === "dark" ||
      (settings.theme === "auto" && !window.matchMedia("(prefers-color-scheme: light)").matches);
    // Pode não existir quando a página é embebida noutro documento.
    $('meta[name="theme-color"]')?.setAttribute("content", dark ? "#14100D" : "#F4EFE4");
  }

  function renderSettings() {
    $("#set-sound").checked = settings.sound;
    $("#set-vibrate").checked = settings.vibrate;
    $("#set-wakelock").checked = settings.wakelock;
    $$("#set-prep button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.prep) === settings.prep)));
    $$("#set-theme button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.theme === settings.theme)));
  }

  function saveSettings() {
    write(KEYS.settings, settings);
    renderSettings();
    applyTheme();
  }

  function openSheet(open) {
    $("#sheet-settings").hidden = !open;
    $("#sheet-backdrop").hidden = !open;
    if (open) renderSettings();
  }

  $("#btn-settings").addEventListener("click", () => openSheet(true));
  $("#sheet-close").addEventListener("click", () => openSheet(false));
  $("#sheet-backdrop").addEventListener("click", () => openSheet(false));

  $("#set-sound").addEventListener("change", (e) => {
    settings.sound = e.target.checked;
    saveSettings();
    if (settings.sound) {
      primeAudio();
      CUES.prep();
    }
  });
  $("#set-vibrate").addEventListener("change", (e) => {
    settings.vibrate = e.target.checked;
    saveSettings();
    if (settings.vibrate) buzz(40);
  });
  $("#set-wakelock").addEventListener("change", (e) => {
    settings.wakelock = e.target.checked;
    saveSettings();
    if (!settings.wakelock) releaseScreen();
  });
  $("#set-prep").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    settings.prep = Number(btn.dataset.prep);
    saveSettings();
  });
  $("#set-theme").addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    settings.theme = btn.dataset.theme;
    saveSettings();
  });

  window.matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", applyTheme);

  /* ── Arranque ───────────────────────────────────────────── */
  applyTheme();
  renderHome();
  showView("home");

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data?.type !== "cadencia-updated") return;
      updateReady = true;
      maybeShowUpdate();
    });

    window.addEventListener("load", async () => {
      try {
        // updateViaCache: "none" — o browser vai sempre buscar o sw.js à rede,
        // senão uma cópia em cache podia esconder um deploy durante horas.
        const registration = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
        // Uma app instalada pode ficar aberta dias: procurar versão nova ao voltar.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") registration.update().catch(() => {});
        });
      } catch {
        /* offline fica indisponível, a app continua a funcionar */
      }
    });
  }
})();
