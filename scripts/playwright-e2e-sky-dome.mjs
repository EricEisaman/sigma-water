import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = "http://localhost:3000";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForServer(child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) {
      throw new Error("Dev server exited early with code " + child.exitCode);
    }
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {}
    await sleep(500);
  }
  throw new Error("Dev server did not become ready at " + BASE_URL);
}

async function sampleScreenshot(page) {
  const buffer = await page.screenshot();
  return page.evaluate(async (base64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + base64;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, img.width, img.height).data;
    const bands = { top: [0, 0, 0, 0], mid: [0, 0, 0, 0], bottom: [0, 0, 0, 0] };
    let total = 0;
    let blue = 0;
    let bright = 0;
    for (let y = 0; y < img.height; y += 8) {
      for (let x = 0; x < img.width; x += 8) {
        const idx = (y * img.width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        total++;
        if (b > r + 30 && b > g + 10) blue++;
        if (r > 235 && g > 225 && b > 190) bright++;
        let band = null;
        if (y < img.height * 0.15) band = bands.top;
        else if (y > img.height * 0.85) band = bands.bottom;
        else if (y > img.height * 0.4 && y < img.height * 0.6) band = bands.mid;
        if (band) { band[0] += r; band[1] += g; band[2] += b; band[3]++; }
      }
    }
    const avg = (band) => band.slice(0, 3).map((v) => Math.round(v / Math.max(band[3], 1)));
    return {
      top: avg(bands.top),
      mid: avg(bands.mid),
      bottom: avg(bands.bottom),
      blueFraction: blue / total,
      brightFraction: bright / total,
    };
  }, buffer.toString("base64"));
}

async function runVariant(browser, label, query) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const logs = [];
  const errors = [];
  page.on("console", (msg) => {
    logs.push(msg.text());
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));
  try {
    await page.goto(BASE_URL + "/" + query, { waitUntil: "domcontentloaded" });
    for (let i = 0; i < 60; i++) {
      const ready = logs.some((l) => l.includes("Sky dome initialized"))
        && logs.some((l) => l.includes("First render frame"));
      if (ready) break;
      await sleep(500);
    }
    assert(
      logs.some((l) => l.includes("Sky dome initialized")),
      label + ": sky dome marker missing. Logs: " + logs.join(" | "),
    );
    const shaderErrors = errors.filter((e) => /shader|compile|wgsl|glsl/i.test(e));
    assert(shaderErrors.length === 0, label + ": shader errors: " + shaderErrors.join(" | "));
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(400, 600);
      await page.mouse.down();
      await page.mouse.move(590, 100, { steps: 20 });
      await page.mouse.up();
      await sleep(120);
    }
    await sleep(800);
    const sample = await sampleScreenshot(page);
    const renderer = logs.some((l) => l.includes("WebGPU engine initialized")) ? "webgpu" : "webgl";
    console.log(label + " renderer=" + renderer + " sample=" + JSON.stringify(sample));
    assert(sample.blueFraction > 0.25, label + ": sky blue fraction too low: " + sample.blueFraction);
    assert(sample.brightFraction > 0.0005, label + ": sun glow fraction too low: " + sample.brightFraction);
    assert(sample.top[2] > sample.top[0] + 40, label + ": zenith band not blue: " + sample.top);
    const lum = (c) => c[0] + c[1] + c[2];
    assert(lum(sample.bottom) > lum(sample.top), label + ": horizon band not brighter than zenith band");
    return renderer;
  } finally {
    await context.close();
  }
}

async function run() {
  const server = spawn("node", ["scripts/dev.mjs"], { detached: true, stdio: "ignore" });
  let browser;
  try {
    await waitForServer(server);
    browser = await chromium.launch({ headless: true });
    const def = await runVariant(browser, "default", "");
    const gl = await runVariant(browser, "forced-webgl", "?webgl=true");
    assert(gl === "webgl", "forced-webgl variant did not use WebGL");
    console.log("Sky dome e2e passed: default=" + def + " forced-webgl=" + gl);
  } finally {
    if (browser) await browser.close();
    try { process.kill(-server.pid, "SIGTERM"); } catch {}
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
