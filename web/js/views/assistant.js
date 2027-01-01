// The AI drawer. Runs on the viewer's own Claude account when the page is opened on claude.ai.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { context, tools, INSTRUCTIONS, suggestPrompt, photoPrompt, marketPrompt } from "../ai.js";
import { capability } from "../claude.js";
import { PACKAGES, packagesFor, payoff, setPackage } from "../engine.js";
import { NOW_YEAR, setState, updateProject, model, useStore, currentProject } from "../store.js";
import { html, eur, signed } from "../ui.js";

// Conversations are kept per project for as long as the page is open.
const threads = new Map();
const OFF = { not_granted: true, sampling_disabled: true, not_declared: true, capability_disabled: true, capability_removed: true };
const explain = (e) =>
  e?.code === "rate_limited" ? "Too many requests right now, or your Claude usage limit is reached. Try again later."
  : OFF[e?.code] ? "AI is not allowed for this page. Reload and choose Allow when asked."
  : e?.code === "session_expired" ? "Your Claude session expired. Sign in again."
  : e?.code === "image_rejected" ? "That picture could not be read. Try a JPEG or PNG under 20 MB."
  : "Claude could not answer just now. Please try again.";

const https = (url) => /^https:\/\//i.test(url || "");

export function Assistant() {
  const s = useStore();
  const project = currentProject();
  const [ai, setAi] = useState(undefined);
  const [limits, setLimits] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  const abort = useRef(null);
  const end = useRef(null);
  const fileInput = useRef(null);
  if (!threads.has(project.id)) threads.set(project.id, []);
  const thread = threads.get(project.id);
  const redraw = () => setTick((n) => n + 1);

  useEffect(() => {
    capability("sample").then(async (sample) => {
      setAi(() => sample);
      if (sample) setLimits(await sample.limits().catch(() => ({})));
    });
  }, []);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [thread.length, busy]);

  async function run(userText, work) {
    if (busy) return;
    const reply = { role: "assistant", text: "Thinking…", actions: [] };
    thread.push({ role: "user", text: userText }, reply);
    setBusy(true);
    redraw();
    abort.current = new AbortController();
    try {
      await work(reply, abort.current.signal);
    } catch (e) {
      console.warn(e);
      reply.failed = e?.code !== "cancelled";
      reply.text = e?.code === "cancelled" ? e.text || "Stopped." : e?.text && e.code !== "refused" && e.code !== "invalid_json" ? `${e.text}\n\n${explain(e)}` : explain(e);
    } finally {
      setBusy(false);
      redraw();
    }
  }

  const ask = (text) =>
    run(text, async (reply, signal) => {
      const history = thread.slice(0, -1).filter((m) => m.text && !m.failed).slice(-10).map((m) => ({ role: m.role, content: m.text }));
      const input = [{ role: "user", content: `${INSTRUCTIONS}\nProject data: ${JSON.stringify(context())}` }, ...history];
      const options = { signal, cache: false, onText: ({ text: t }) => { reply.text = t; redraw(); } };
      if (limits?.tools) options.tools = tools((note) => { reply.actions.push(note); redraw(); });
      const result = await ai(input, options);
      reply.text = result.text;
    });

  const suggest = () =>
    run("Which renovations should I do?", async (reply, signal) => {
      const data = await ai.json(suggestPrompt(), { signal });
      const rows = payoff(currentProject(), model(currentProject()).plan, s.prices, NOW_YEAR);
      reply.picks = (data.picks || []).flatMap((pick) => {
        const row = rows.find((r) => r.roomId === pick.room && r.pkg === pick.package);
        return row ? [{ ...row, verdict: pick.verdict === "do" ? "do" : "skip", tier: ["budget", "mid", "premium"].includes(pick.tier) ? pick.tier : row.tier, why: String(pick.why || ""), confidence: String(pick.confidence || "") }] : [];
      });
      reply.text = String(data.headline || "Here is what I would do.");
      reply.assumptions = (data.assumptions || []).map(String);
      reply.byAi = true;
    });

  // Without AI the same list is ranked by the model's own numbers, and says so.
  function calculate() {
    const rows = payoff(project, model(project).plan, s.prices, NOW_YEAR);
    thread.push({ role: "user", text: "Which renovations pay off?" }, {
      role: "assistant",
      text: "Ranked by FlipWise's own calculation (not AI): value added compared with cost.",
      picks: rows.slice(0, 7).map((r) => ({ ...r, verdict: r.net > 0 ? "do" : "skip", why: r.net > 0 ? "Adds more value than it costs." : "Costs more than it adds.", confidence: "" })),
      assumptions: [],
    });
    redraw();
  }

  const market = () =>
    run("What do similar homes sell for?", async (reply, signal) => {
      const result = await ai(marketPrompt(), { signal, webSearch: true, onText: ({ text }) => { reply.text = text; redraw(); } });
      reply.text = result.text;
      reply.sources = (result.sources || []).filter((x) => https(x.url)).slice(0, 5);
    });

  async function photo(file) {
    if (!file) return;
    let blob, url;
    try {
      // Re-encoding through a canvas drops EXIF data, including location.
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
      url = canvas.toDataURL("image/jpeg", 0.6);
    } catch {
      thread.push({ role: "assistant", text: "That file could not be opened as a picture.", failed: true });
      return redraw();
    }
    const room = model(project).plan.rooms.find((r) => r.id === s.room);
    await run("Look at this photo.", async (reply, signal) => {
      thread[thread.length - 2].image = url;
      redraw();
      const data = await ai.json(photoPrompt(room?.name), { signal, images: blob });
      reply.text = String(data.summary || "");
      reply.photo = {
        roomType: String(data.roomType || "other"),
        issues: (data.issues || []).map(String),
        dated: (data.dated || []).map(String),
        picks: (data.picks || []).filter((p) => PACKAGES[p.package]?.rooms.includes(data.roomType)).map((p) => ({ pkg: p.package, why: String(p.why || "") })),
        confidence: String(data.confidence || ""),
        roomId: room?.type === data.roomType ? room.id : model(project).plan.rooms.find((r) => r.type === data.roomType)?.id,
      };
    });
  }

  const apply = (items) => {
    updateProject(project.id, (p) => {
      const { plan } = model(p);
      let scope = p.scope;
      for (const item of items) {
        const room = plan.rooms.find((r) => r.id === item.roomId);
        if (room && packagesFor(room).includes(item.pkg)) scope = setPackage(scope, item.roomId, item.pkg, item.verdict === "skip" ? "off" : item.tier || "mid");
      }
      return { scope };
    });
    setState({ mode: "compare" });
  };

  const ready = !!ai;
  const submit = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !ready || busy) return;
    setDraft("");
    ask(text);
  };

  return html`
    <aside class="assistant" aria-label="AI assistant">
      <header>
        <div><h2>Ask FlipWise AI</h2><p>${project.name}</p></div>
        <button type="button" onClick=${() => setState({ assistant: false })} aria-label="Close assistant">Close</button>
      </header>
      <div class="thread" aria-live="polite">
        ${ai === undefined ? html`<p class="muted">Connecting to Claude…</p>` : null}
        ${ai === null ? html`<div class="notice">AI is not available in this view. It works when the page is opened on claude.ai by someone signed in, and runs on their Claude account. The calculation below still works.</div>` : null}
        ${ready && !thread.length ? html`<p class="muted">Ask about this deal, or tell me to change it: “make the kitchen premium and show me”, “what if I sell for 290,000?” Only property facts and numbers are sent, never the street address.</p>` : null}
        ${thread.map((m, i) => html`
          <div key=${project.id + i} class=${`message ${m.role} ${m.failed ? "failed" : ""}`}>
            ${m.image ? html`<img src=${m.image} alt="Your uploaded room photo" />` : null}
            <p>${m.text}</p>
            ${m.actions?.length ? html`<ul class="actions">${m.actions.map((a) => html`<li>${a}</li>`)}</ul>` : null}
            ${m.picks?.length ? html`
              <ul class="picks">
                ${m.picks.map((p) => html`<li class=${p.verdict}>
                  <div><span class="verdict">${p.verdict === "do" ? "Do" : "Skip"}</span><b>${p.name}</b><small>${p.roomName}</small></div>
                  <p>${p.why}</p>
                  <small>Costs ${eur(p.cost)}, adds about ${eur(p.value)} (${signed(p.value - p.cost)})${p.confidence ? ` · ${p.confidence} confidence` : ""}</small>
                </li>`)}
              </ul>
              <button type="button" class="primary" onClick=${() => apply(m.picks)}>Apply these to the model</button>` : null}
            ${m.assumptions?.length ? html`<details><summary>Assumptions</summary><ul>${m.assumptions.map((a) => html`<li>${a}</li>`)}</ul></details>` : null}
            ${m.byAi ? html`<small class="muted">AI estimate, not a guarantee. Costs and values are FlipWise's calculations.</small>` : null}
            ${m.photo ? html`
              <div class="photo-result">
                ${m.photo.issues.length ? html`<p><b>Condition:</b> ${m.photo.issues.join("; ")}</p>` : null}
                ${m.photo.dated.length ? html`<p><b>Dated:</b> ${m.photo.dated.join("; ")}</p>` : null}
                ${m.photo.picks.length ? html`<ul>${m.photo.picks.map((p) => html`<li><b>${PACKAGES[p.pkg].name}.</b> ${p.why}</li>`)}</ul>` : null}
                <small class="muted">${m.photo.confidence} confidence, from one photo.</small>
                ${m.photo.picks.length && m.photo.roomId ? html`<button type="button" class="primary" onClick=${() => { apply(m.photo.picks.map((p) => ({ roomId: m.photo.roomId, pkg: p.pkg, verdict: "do" }))); setState({ room: m.photo.roomId }); }}>Add to the plan</button>` : null}
              </div>` : null}
            ${m.sources?.length ? html`<ul class="sources">${m.sources.map((x) => html`<li><a href=${x.url} target="_blank" rel="noreferrer">${x.title || x.url}</a></li>`)}</ul>` : null}
          </div>`)}
        <div ref=${end}></div>
      </div>
      <div class="quick">
        <button type="button" disabled=${busy || ai === undefined} onClick=${ready ? suggest : calculate}>Best renovations</button>
        ${ready && limits?.images ? html`<button type="button" disabled=${busy} onClick=${() => fileInput.current.click()}>Check a room photo</button>` : null}
        ${ready && limits?.webSearch ? html`<button type="button" disabled=${busy} onClick=${market}>Search market prices</button>` : null}
        <input id="photo-input" ref=${fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange=${(e) => { photo(e.target.files[0]); e.target.value = ""; }} />
      </div>
      <form onSubmit=${submit}>
        <label class="visually-hidden" for="ask-input">Your question</label>
        <input id="ask-input" value=${draft} onInput=${(e) => setDraft(e.target.value)} placeholder=${ready ? "Ask or tell it what to change" : "AI needs claude.ai"} disabled=${!ready} autocomplete="off" />
        ${busy ? html`<button type="button" onClick=${() => abort.current?.abort()}>Stop</button>` : html`<button type="submit" class="primary" disabled=${!ready || !draft.trim()}>Send</button>`}
      </form>
    </aside>`;
}
