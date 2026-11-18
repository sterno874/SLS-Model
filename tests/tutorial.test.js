import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { initTutorial } from "../js/ui/tutorial.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function fixture({ complete = true } = {}) {
  const optional = complete
    ? `
      <div id="outputCard"><span id="oBatMed">live BAT</span><span id="oGpsMed">live GPS</span></div>
      <section id="masterSweepPanel"><span id="masterSweepStateDescription">Current live state</span></section>
      <section class="eln-model-panel">
        <select id="modelFamily"><option value="eln" selected>ELN live</option></select>
        <select id="benefitModel"><option value="durable" selected>Durable live</option></select>
        <input id="mixFav" value="20"><input id="mixInt" value="50"><input id="mixAdv" value="30">
      </section>
      <details class="model-family-weights"><summary>Family weights</summary>
        <input id="familyWeightNull" value="10"><input id="familyWeightPh" value="15">
        <input id="familyWeightDelayed" value="20"><input id="familyWeightDurable" value="25">
        <input id="familyWeightResponder" value="30">
      </details>
      <input id="showUncertainty" type="checkbox">
      <div class="test-weight-control"><span id="testWeightStatus">Unweighted live</span></div>
      <div class="hr-metrics"><span id="oHRnum">live HR</span><span id="oPower">live Z</span></div>
      <div class="mc-panel"><span id="mcStatus">not run</span><span id="mcStats"></span></div>
      <details id="panelModelTables"><summary>Tables</summary><span id="modelTableMeta">live table state</span></details>
      <details id="panelT80"><summary>T80</summary><span id="t80Status">not run</span></details>
      <div class="hdr-tools"><button id="btnShare">Share</button></div>`
    : "";
  const { window } = parseHTML(`
    <!doctype html><html><body>
      <button id="btnTutorial">Tutorial</button>
      <button class="tabbtn active" data-tab="gps">GPS</button>
      <button id="modeForward">Forward</button>
      <button data-preset="best">Best Available Guess</button>
      ${optional}
    </body></html>`);
  const location = { pathname: "/index.html", search: "?view=model", hash: "#custom" };
  const replacedUrls = [];
  window.location = location;
  window.history = {
    replaceState(_state, _title, url) {
      replacedUrls.push(url);
    }
  };
  window.innerWidth = 1200;
  window.innerHeight = 800;
  window.scrollX = 12;
  window.scrollY = 34;
  window.scrollTo = () => {};
  window.requestAnimationFrame = (callback) => callback();
  window.setTimeout = (callback, delay) => (delay === 4500 ? 0 : setTimeout(callback, delay));
  window.clearTimeout = (timer) => clearTimeout(timer);
  window.matchMedia = () => ({ matches: true });
  window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { left: 30, top: 40, right: 230, bottom: 100, width: 200, height: 60 };
  };
  window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
  return { window, document: window.document, replacedUrls };
}

function keydown(window, document, key, shiftKey = false) {
  const event = new window.Event("keydown", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    key: { value: key },
    shiftKey: { value: shiftKey }
  });
  document.dispatchEvent(event);
}

test("tutorial launches as an accessible dialog and navigates steps", () => {
  const { window, document } = fixture();
  const controller = initTutorial({ window, document, captureState: () => ({ value: "custom" }) });

  document.getElementById("btnTutorial").click();
  assert.equal(controller.isActive(), true);
  assert.equal(controller.getStep(), "welcome");
  assert.ok(controller.getStepCount() >= 10);
  const dialog = document.querySelector(".tutorial-popover");
  assert.equal(dialog.getAttribute("role"), "dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true");

  document.querySelector(".tutorial-next").click();
  assert.equal(controller.getStep(), "best-available-guess");
  document.querySelector(".tutorial-previous").click();
  assert.equal(controller.getStep(), "welcome");
});

test("Best Available Guess demonstration uses the existing button event path", () => {
  const { window, document } = fixture();
  let bestClicks = 0;
  document.querySelector('button[data-preset="best"]').addEventListener("click", () => {
    bestClicks += 1;
  });
  const controller = initTutorial({ window, document, captureState: () => ({}) });

  controller.start();
  controller.next();
  assert.equal(controller.getStep(), "best-available-guess");
  assert.equal(bestClicks, 1);
});

test("finish and cancel restore the captured pre-tour state by default", () => {
  for (const exit of ["finish", "cancel"]) {
    const { window, document, replacedUrls } = fixture();
    const state = {
      v: 5,
      tab: "value",
      gps: {
        modelFamily: "eln",
        efficacyFamily: "average",
        timingMedian: 15.5,
        familyWeightNull: 10,
        familyWeightDurable: 30
      }
    };
    let restored = null;
    document.querySelector('button[data-preset="best"]').addEventListener("click", () => {
      state.gps.familyWeightDurable = 100;
    });
    const controller = initTutorial({
      window,
      document,
      captureState: () => state,
      restoreState: (snapshot) => {
        restored = snapshot;
      }
    });
    controller.start();
    controller.next();
    window.location.hash = "#tutorial-demo";
    controller[exit]();
    assert.deepEqual(restored, {
      v: 5,
      tab: "value",
      gps: {
        modelFamily: "eln",
        efficacyFamily: "average",
        timingMedian: 15.5,
        familyWeightNull: 10,
        familyWeightDurable: 30
      }
    });
    assert.equal(replacedUrls.at(-1), "/index.html?view=model#custom");
    assert.match(document.querySelector(".tutorial-announcement").textContent, /restored/i);
  }
});

test("family averaging step reads live controls without changing them", () => {
  const { window, document } = fixture();
  const controller = initTutorial({ window, document, captureState: () => ({ v: 5 }) });

  controller.start();
  while (controller.getStep() !== "family-averaging") controller.next();

  assert.match(document.getElementById("tutorialLive").textContent, /null\/shared tail 10%/);
  assert.match(document.getElementById("tutorialLive").textContent, /durable 25%/);
  assert.equal(document.getElementById("familyWeightResponder").value, "30");
});

test("restore choice can explicitly keep the demonstrated state", () => {
  const { window, document } = fixture();
  let restores = 0;
  const controller = initTutorial({
    window,
    document,
    captureState: () => ({ scenario: "custom" }),
    restoreState: () => {
      restores += 1;
    }
  });
  controller.start();
  document.getElementById("tutorialRestore").checked = false;
  controller.cancel();
  assert.equal(restores, 0);
  assert.match(document.querySelector(".tutorial-announcement").textContent, /kept/i);
});

test("missing or hidden targets are omitted without breaking navigation", () => {
  const { window, document } = fixture({ complete: false });
  const hidden = document.querySelector('button[data-preset="best"]');
  hidden.hidden = true;
  const controller = initTutorial({ window, document, captureState: () => ({}) });

  controller.start();
  assert.equal(controller.getStepCount(), 1);
  assert.equal(controller.getStep(), "welcome");
  controller.finish();
  assert.equal(controller.isActive(), false);
});

test("Escape exits, restores focus, and emits no window errors", () => {
  const { window, document } = fixture();
  const errors = [];
  window.addEventListener("error", (event) => errors.push(event.error || event.message));
  let restored = false;
  const launch = document.getElementById("btnTutorial");
  let focusReturns = 0;
  launch.focus = () => {
    focusReturns += 1;
  };
  const controller = initTutorial({
    window,
    document,
    captureState: () => ({ scenario: "custom" }),
    restoreState: () => {
      restored = true;
    }
  });

  controller.start();
  keydown(window, document, "Escape");
  assert.equal(controller.isActive(), false);
  assert.equal(restored, true);
  assert.equal(focusReturns, 1);
  assert.deepEqual(errors, []);
});

test("tutorial assets and bootstrap wiring are present", () => {
  const html = readFileSync(path.join(root, "index.html"), "utf8");
  const main = readFileSync(path.join(root, "js/main.js"), "utf8");
  const css = readFileSync(path.join(root, "css/tutorial.css"), "utf8");
  assert.match(html, /id="btnTutorial"/);
  assert.match(html, /href="css\/tutorial\.css(?:\?[^"]*)?"/);
  assert.match(main, /import \{ initTutorial \} from '\.\/ui\/tutorial\.js'/);
  assert.match(main, /initTutorial\(\{\s*captureState,\s*restoreState:applyState\s*\}\)/);
  assert.doesNotMatch(main, /captureState:\(\)=>\(\{\.\.\.captureState\(\),v:2\}\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(max-width: 640px\)/);
});
