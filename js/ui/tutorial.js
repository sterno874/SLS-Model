const COMPLETION_KEY = "sls-guided-tutorial-complete";

function textFrom(document, id) {
  const value = document.getElementById(id)?.textContent?.trim();
  return value && value !== "–" && value !== "—" ? value : "";
}

function liveValues(document, fields) {
  const values = fields
    .map(([label, id]) => {
      const value = textFrom(document, id);
      return value ? `${label}: ${value}` : "";
    })
    .filter(Boolean);
  return values.length ? `Live app output — ${values.join(" · ")}` : "";
}

export const TUTORIAL_STEPS = [
  {
    id: "welcome",
    target: "#btnTutorial",
    title: "Welcome to the model",
    body:
      "This guided tour demonstrates the live interface without replacing any model logic. It temporarily selects Best Available Guess, then explains how assumptions flow into outputs. After the tour, the separate Understanding the failure case tab walks through unweighted-Cox failure scenarios at the announced 80th event."
  },
  {
    id: "best-available-guess",
    target: 'button[data-preset="best"]',
    title: "Start with Best Available Guess",
    body:
      "The tutorial’s Best Available Guess action selects the current durable-family point sensitivity by clicking this real preset control. Every slider, curve, and output therefore follows the same event path as a normal user action; the central Monte Carlo remains the separate five-family average.",
    demonstrateBest: true
  },
  {
    id: "survival-curves",
    target: "#outputCard",
    title: "Read survival and event curves",
    body:
      "The chart compares modeled marginal GPS, BAT, and pooled overall survival from randomization. Read the curve shape with the event-anchor rows below it: public pooled events constrain timing, but the blinded arm split remains modeled.",
    live: (document) =>
      liveValues(document, [
        ["BAT median", "oBatMed"],
        ["GPS median", "oGpsMed"],
        ["pooled median", "oPoolMed"],
        ["announced 80th event", "o80"]
      ])
  },
  {
    id: "master-sweep",
    target: "#masterSweepPanel",
    title: "Sweep bearish to bullish",
    body:
      "This master slider moves through coherent point-efficacy scenarios and updates curves in real time. It is a sensitivity path, not a probability scale. Timing-anchor fit is evaluated separately, so this sweep cannot manufacture efficacy evidence from blinded pooled counts.",
    live: (document) => textFrom(document, "masterSweepStateDescription")
  },
  {
    id: "model-family",
    target: ".eln-model-panel",
    title: "Choose model family and benefit",
    body:
      "The active engine controls whether the app mixes ELN prognostic groups or uses the legacy pooled family. ELN mix inputs shape marginal arm curves; the benefit control determines whether modeled GPS benefit is limited to durable responders or can leak outside them.",
    live: (document) => {
      const family = document.getElementById("modelFamily");
      const benefit = document.getElementById("benefitModel");
      const selected = (select) =>
        select?.querySelector(`option[value="${select.value}"]`)?.textContent?.trim() ||
        select?.value ||
        "";
      const mix = ["mixFav", "mixInt", "mixAdv"]
        .map((id) => document.getElementById(id)?.value)
        .filter((value) => value !== undefined)
        .join(" / ");
      return `Live state — ${selected(family)} · ${selected(benefit)}${mix ? ` · ELN mix ${mix}` : ""}`;
    }
  },
  {
    id: "family-averaging",
    target: ".model-family-weights",
    title: "Configure model-family averaging",
    body:
      "The central Monte Carlo averages five independently weighted efficacy families, including explicit null/shared-tail mass. These are configurable model probabilities, not estimates fitted from pooled event counts, and the tutorial leaves the controls unchanged.",
    live: (document) => {
      const fields = [
        ["null/shared tail", "familyWeightNull"],
        ["PH", "familyWeightPh"],
        ["delayed", "familyWeightDelayed"],
        ["durable", "familyWeightDurable"],
        ["responder", "familyWeightResponder"]
      ];
      const values = fields
        .map(([label, id]) => {
          const value = document.getElementById(id)?.value;
          return value === undefined ? "" : `${label} ${value}%`;
        })
        .filter(Boolean);
      return values.length ? `Live family weights — ${values.join(" · ")}` : "";
    }
  },
  {
    id: "uncertainty",
    target: "#showUncertainty",
    title: "Distinguish uncertainty from confidence",
    body:
      "Turn on model-interval ribbons here. These bands propagate assumption uncertainty and are not observed trial confidence intervals. Slider bands likewise show documented or assumed ranges according to their labels."
  },
  {
    id: "weighting",
    target: ".test-weight-control",
    title: "Compare analysis weighting",
    body:
      "Unweighted log-rank is the available base-case approximation. The late-weighted option is an exploratory sensitivity for delayed separation; neither reconstructs the unavailable patient-level stratified primary analysis.",
    live: (document) => textFrom(document, "testWeightStatus")
  },
  {
    id: "hr-significance",
    target: ".hr-metrics",
    title: "Interpret HR, Z, and significance",
    body:
      "HR summarizes the modeled marginal-arm contrast; the modeled log-rank Z drives the exact-80 significance verdict. Read P(significant) as a model sensitivity under configured assumptions—not as a disclosed trial p-value or a Bayesian posterior.",
    live: (document) =>
      liveValues(document, [
        ["projected HR", "oHRnum"],
        ["current significance readout", "oPower"]
      ])
  },
  {
    id: "monte-carlo",
    target: ".mc-panel",
    title: "Run Monte Carlo outputs",
    body:
      "Run the simulation to weight timing-nuisance draws with the fixed-126 event likelihood, independently average the five configured efficacy families, and score significance at exactly 80 deaths. Results always come from live controls and outputs; this tour hard-codes no result.",
    live: (document) =>
      liveValues(document, [
        ["status", "mcStatus"],
        ["result", "mcStats"]
      ])
  },
  {
    id: "current-state-tables",
    target: "#panelModelTables",
    title: "Inspect CW-style current-state tables",
    body:
      "Expand this table view for assumptions, modeled survival, public event fit, arm-status estimates, HR, and Z. Every cell is recomputed from the current app state; the layout is familiar, but the values are not imported from community models.",
    live: (document) => textFrom(document, "modelTableMeta")
  },
  {
    id: "t80",
    target: "#panelT80",
    title: "Simulate T80",
    body:
      "The T80 panel now treats the 80th event as announced on Oct 28, 2026 (trial month 68). Exact death date was not separately disclosed. Efficacy remains non-identifiable until topline; this panel is a timing bound, not an HR result.",
    live: (document) =>
      liveValues(document, [
        ["status", "t80Status"],
        ["result", "t80Stats"]
      ])
  },
  {
    id: "share-restore",
    target: ".hdr-tools",
    title: "Share, reset, or restore",
    body:
      "Copy share link preserves the current v5 controls, including timing inputs and model-family weights. The Best Available Guess demonstration uses the durable point-preset control. When you finish or cancel, the checked option restores the exact pre-tour state.",
    live: (document) => {
      const preset = document.querySelector('button[data-preset].p-def')?.textContent?.trim();
      return preset ? `Current highlighted scenario — ${preset}` : "";
    }
  }
];

function isAvailable(element) {
  if (!element) return false;
  let node = element;
  while (node && node.nodeType === 1) {
    if (node.hidden || node.getAttribute("aria-hidden") === "true") return false;
    node = node.parentElement;
  }
  return true;
}

function cloneState(state) {
  if (state == null) return state;
  try {
    return JSON.parse(JSON.stringify(state));
  } catch (_) {
    return state;
  }
}

function focusableElements(dialog) {
  return [...dialog.querySelectorAll("button, input, select, textarea, a[href], [tabindex]")]
    .filter((element) => !element.disabled && element.getAttribute("tabindex") !== "-1");
}

export function initTutorial(options = {}) {
  const document = options.document || globalThis.document;
  const window = options.window || globalThis.window;
  const launchButton = document?.getElementById("btnTutorial");
  if (!document || !window || !launchButton) return null;
  if (launchButton.__tutorialController) return launchButton.__tutorialController;

  const captureState = options.captureState || (() => null);
  const restoreState = options.restoreState || (() => {});
  const navigateToGps =
    options.navigateToGps ||
    (() => document.querySelector('.tabbtn[data-tab="gps"]')?.click());
  const activateBestAvailableGuess =
    options.activateBestAvailableGuess ||
    (() => {
      navigateToGps();
      document.getElementById("modeForward")?.click();
      document.querySelector('button[data-preset="best"]')?.click();
    });

  const overlay = document.createElement("div");
  overlay.className = "tutorial-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-hidden", "true");

  const spotlight = document.createElement("div");
  spotlight.className = "tutorial-spotlight";
  spotlight.hidden = true;
  spotlight.setAttribute("aria-hidden", "true");

  const dialog = document.createElement("section");
  dialog.className = "tutorial-popover";
  dialog.id = "guidedTutorialDialog";
  dialog.hidden = true;
  dialog.tabIndex = -1;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "tutorialTitle");
  dialog.setAttribute("aria-describedby", "tutorialBody");
  dialog.innerHTML = `
    <div class="tutorial-heading">
      <div>
        <div class="tutorial-counter" id="tutorialCounter"></div>
        <h2 id="tutorialTitle"></h2>
      </div>
      <button type="button" class="tutorial-close" aria-label="Close tutorial">×</button>
    </div>
    <p id="tutorialBody"></p>
    <p id="tutorialLive" class="tutorial-live" aria-live="polite"></p>
    <div class="tutorial-footer">
      <label class="tutorial-restore">
        <input type="checkbox" id="tutorialRestore" checked>
        Restore my pre-tour settings on exit
      </label>
      <div class="tutorial-actions">
        <button type="button" class="tutorial-cancel">Cancel</button>
        <button type="button" class="tutorial-previous">Previous</button>
        <button type="button" class="tutorial-next primary">Next</button>
      </div>
    </div>`;

  const announcement = document.createElement("div");
  announcement.className = "tutorial-announcement";
  announcement.hidden = true;
  announcement.setAttribute("role", "status");
  announcement.setAttribute("aria-live", "polite");

  document.body.append(overlay, spotlight, dialog, announcement);
  launchButton.setAttribute("aria-controls", dialog.id);

  const counter = dialog.querySelector("#tutorialCounter");
  const title = dialog.querySelector("#tutorialTitle");
  const body = dialog.querySelector("#tutorialBody");
  const live = dialog.querySelector("#tutorialLive");
  const restoreToggle = dialog.querySelector("#tutorialRestore");
  const closeButton = dialog.querySelector(".tutorial-close");
  const cancelButton = dialog.querySelector(".tutorial-cancel");
  const previousButton = dialog.querySelector(".tutorial-previous");
  const nextButton = dialog.querySelector(".tutorial-next");

  let active = false;
  let steps = [];
  let index = 0;
  let snapshot = null;
  let locationSnapshot = "";
  let scrollSnapshot = { left: 0, top: 0 };
  let returnFocus = null;
  let currentTarget = null;
  let announcementTimer = null;

  const reducedMotion = () =>
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  function targetFor(step) {
    const selectors = Array.isArray(step.target) ? step.target : [step.target];
    for (const selector of selectors) {
      const element = typeof selector === "function" ? selector(document) : document.querySelector(selector);
      if (isAvailable(element)) return element;
    }
    return null;
  }

  function announce(message) {
    if (announcementTimer) window.clearTimeout(announcementTimer);
    announcement.textContent = message;
    announcement.hidden = false;
    announcementTimer = window.setTimeout(() => {
      announcement.hidden = true;
    }, 4500);
  }

  function position() {
    if (!active || !currentTarget || !currentTarget.getBoundingClientRect) return;
    const targetRect = currentTarget.getBoundingClientRect();
    const pad = 8;
    spotlight.style.left = `${Math.max(4, targetRect.left - pad)}px`;
    spotlight.style.top = `${Math.max(4, targetRect.top - pad)}px`;
    spotlight.style.width = `${Math.max(16, Math.min(window.innerWidth - 8, targetRect.width + pad * 2))}px`;
    spotlight.style.height = `${Math.max(16, Math.min(window.innerHeight - 8, targetRect.height + pad * 2))}px`;

    const dialogRect = dialog.getBoundingClientRect();
    const margin = 12;
    const gap = 14;
    let left = targetRect.right + gap;
    let top = targetRect.top;
    if (left + dialogRect.width > window.innerWidth - margin) {
      left = targetRect.left - dialogRect.width - gap;
    }
    if (left < margin) {
      left = Math.min(window.innerWidth - dialogRect.width - margin, Math.max(margin, targetRect.left));
      top = targetRect.bottom + gap;
      if (top + dialogRect.height > window.innerHeight - margin) {
        top = targetRect.top - dialogRect.height - gap;
      }
    }
    dialog.style.left = `${Math.max(margin, Math.min(left, window.innerWidth - dialogRect.width - margin))}px`;
    dialog.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - dialogRect.height - margin))}px`;
  }

  function showStep(nextIndex, focus = true) {
    if (!active || !steps.length) return;
    index = Math.max(0, Math.min(nextIndex, steps.length - 1));
    let step = steps[index];
    currentTarget = targetFor(step);
    if (!currentTarget) {
      steps.splice(index, 1);
      if (!steps.length) {
        stop("cancel");
        return;
      }
      if (index >= steps.length) index = steps.length - 1;
      showStep(index, focus);
      return;
    }
    if (step.demonstrateBest) {
      activateBestAvailableGuess();
      currentTarget = targetFor(step);
    }
    currentTarget?.scrollIntoView?.({
      block: "center",
      inline: "nearest",
      behavior: reducedMotion() ? "auto" : "smooth"
    });
    counter.textContent = `Step ${index + 1} of ${steps.length}`;
    title.textContent = step.title;
    body.textContent = step.body;
    const liveText = step.live?.(document) || "";
    live.textContent = liveText;
    live.hidden = !liveText;
    previousButton.disabled = index === 0;
    nextButton.textContent = index === steps.length - 1 ? "Finish" : "Next";
    dialog.dataset.step = step.id;
    window.requestAnimationFrame?.(() => {
      position();
      if (focus) nextButton.focus();
    });
  }

  function start() {
    if (active) return;
    snapshot = cloneState(captureState());
    locationSnapshot = window.location
      ? `${window.location.pathname || ""}${window.location.search || ""}${window.location.hash || ""}`
      : "";
    scrollSnapshot = { left: window.scrollX || 0, top: window.scrollY || 0 };
    returnFocus = document.activeElement;
    navigateToGps();
    steps = TUTORIAL_STEPS.filter((step) => targetFor(step));
    if (!steps.length) return;
    active = true;
    document.documentElement.classList.add("tutorial-active");
    overlay.hidden = false;
    spotlight.hidden = false;
    dialog.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    restoreToggle.checked = true;
    showStep(0);
  }

  function stop(reason = "cancel") {
    if (!active) return;
    const shouldRestore = restoreToggle.checked && snapshot != null;
    if (shouldRestore) {
      restoreState(cloneState(snapshot));
      if (locationSnapshot && window.history?.replaceState) {
        window.history.replaceState(null, "", locationSnapshot);
      }
      window.requestAnimationFrame?.(() => {
        window.scrollTo?.({ ...scrollSnapshot, behavior: "auto" });
      });
    }
    if (reason === "finish") {
      try {
        window.localStorage?.setItem(COMPLETION_KEY, "1");
      } catch (_) {
        // Storage can be unavailable in private or embedded contexts.
      }
    }
    active = false;
    document.documentElement.classList.remove("tutorial-active");
    overlay.hidden = true;
    spotlight.hidden = true;
    dialog.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    currentTarget = null;
    const message = shouldRestore
      ? "Tutorial closed. Your pre-tour settings were restored."
      : "Tutorial closed. The demonstrated settings were kept.";
    announce(message);
    if (returnFocus?.focus) returnFocus.focus();
    else launchButton.focus();
  }

  function onKeydown(event) {
    if (!active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      stop("cancel");
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = focusableElements(dialog);
    if (!focusable.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  launchButton.addEventListener("click", start);
  closeButton.addEventListener("click", () => stop("cancel"));
  cancelButton.addEventListener("click", () => stop("cancel"));
  previousButton.addEventListener("click", () => showStep(index - 1));
  nextButton.addEventListener("click", () => {
    if (index === steps.length - 1) stop("finish");
    else showStep(index + 1);
  });
  overlay.addEventListener("click", () => stop("cancel"));
  document.addEventListener("keydown", onKeydown);
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, true);

  const controller = {
    start,
    cancel: () => stop("cancel"),
    finish: () => stop("finish"),
    next: () => showStep(index + 1, false),
    previous: () => showStep(index - 1, false),
    isActive: () => active,
    getStep: () => steps[index]?.id || null,
    getStepCount: () => steps.length
  };
  launchButton.__tutorialController = controller;
  return controller;
}
