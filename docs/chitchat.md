# ChitChat: listening-script studio

A small tool on this site (`/chitchat/`) for making listening material for your students:

1. Upload an MP3 and get an editable transcript.
2. Upload or record 10–15 seconds of your own voice.
3. Edit the text and add tags like `[laugh]`, `[chuckle]`, `[cough]`, `[pause]` and `[pause 2s]`.
4. Generate an MP3 read in your cloned voice, at 0.8×–1.1× speed, and download it.
5. Optional: download a clean, tag-free copy of the script as a student handout.

**How it fits together**

```
GitHub Pages: geraldiedbert.github.io/chitchat/  ──HTTPS──▶  Modal: backend/chitchat.py (T4 GPU)
   src/pages/chitchat.astro (built by Astro)                   Whisper "turbo"  → transcript
                                                               Chatterbox Turbo → your voice → MP3

push to main ─▶ deploy.yml          ─▶ builds the Astro site ─▶ GitHub Pages   (existing, unchanged)
push to main ─▶ deploy-backend.yml  ─▶ modal deploy backend/chitchat.py        (only when backend/ changes)
```

The back end sleeps when unused, so it costs nothing while idle. After a break, the first request takes a minute or two to wake it. It then stays warm for 5 minutes.

---

## How this fits the site's architecture

The original version of this doc assumed a separate repo serving a plain `index.html` from a branch. In this repo (see [architecture.md](architecture.md)) it is adapted as follows:

| Original | In this repo | Why |
|---|---|---|
| `index.html` at the repo root | `src/pages/chitchat.astro` → `/chitchat/` | The site is built by Astro; a root `index.html` would be ignored. |
| Inline `<style>` with its own `:root` palette | Scoped `<style>` in the page, using the tokens in `src/styles/global.css` where they fit | Plain CSS + global tokens is the site's convention. Astro scopes the styles to the page. |
| Inline `<script>` in an IIFE, runs once | `src/scripts/chitchat.ts`, imported from a `<script>` tag. Mounts on `astro:page-load`, tears down on `astro:before-swap` | `<ClientRouter />` swaps pages without a reload. Teardown must stop any active recording (mic tracks), clear the record timer, and revoke object URLs. |
| Page has its own `<html>` shell | Wrapped in `src/layouts/Base.astro` | Shared meta, nav and view transitions. |
| `backend.py` at the repo root | `backend/chitchat.py` | Keeps Python out of the Astro tree. |
| `.github/workflows/deploy.yml` | `.github/workflows/deploy-backend.yml` | `deploy.yml` is already the site's Pages workflow. |
| Settings → Pages → "Deploy from a branch" | **Do not change.** Pages Source stays **GitHub Actions** | Switching it would stop the Astro build from deploying. |
| `MODAL_TOKEN_ID` secret | Same name. The repo currently has `MODAL_TOKEN_NAME`, which nothing reads | The Modal CLI reads `MODAL_TOKEN_ID` from the environment. |

Runtime dependencies for the site stay `astro` and `gsap`. The page needs no new packages: it only uses `fetch`, `FormData`, `MediaRecorder` and `localStorage`.

`deploy.yml` has `paths-ignore` for `backend/**` and `deploy-backend.yml`, so a back-end-only change doesn't rebuild the site.

---

## One-time setup (step by step)

### 1. Install the Modal command-line tool

Your Mac has Python 3.13 with `pip3` (there is no plain `pip`):

```sh
pip3 install modal
```

Check it works: `modal --version`. If it says "command not found", use `python3 -m modal …` everywhere below.

### 2. Log in to Modal

```sh
modal token new
```

This opens your browser, and the token is saved to `~/.modal.toml`. That's for running `modal` from your Mac. GitHub needs its own copy (next step).

### 3. Fix the GitHub repository secrets

Run these in the repo folder (each one asks you to paste the value):

```sh
gh secret set MODAL_TOKEN_ID        # paste the ak-… token ID
gh secret delete MODAL_TOKEN_NAME   # the misnamed one; nothing reads it
gh secret set APP_KEY               # any password you invent, e.g. blue-tiger-42
gh secret list                      # should show MODAL_TOKEN_ID, MODAL_TOKEN_SECRET, APP_KEY
```

If you don't have the `ak-…`/`as-…` pair to hand, make a new one at modal.com → Settings → API Tokens, and set `MODAL_TOKEN_SECRET` again too.

You can do the same in the browser: **Settings → Secrets and variables → Actions**.

| Name | Value | Needed? |
|---|---|---|
| `MODAL_TOKEN_ID` | Modal token ID (`ak-…`) | ✅ required (currently missing) |
| `MODAL_TOKEN_SECRET` | Modal token secret (`as-…`) | ✅ already set |
| `APP_KEY` | any password you invent | ✅ required (currently missing) |
| `HF_TOKEN` | a free Hugging Face *read* token | only if the deploy log says a token is needed |

`APP_KEY` stops strangers from using your back-end address and spending your Modal credits. You type the same password into the website once.

### 4. Create the Modal secret (for running from your Mac)

The GitHub workflow creates this secret on every deploy, but `modal serve` from your Mac needs it to exist first:

```sh
modal secret create chitchat-secrets APP_KEY=<same password as step 3> HF_TOKEN=none --force
```

### 5. Try the back end from your Mac (optional, once the files exist)

```sh
modal run backend/chitchat.py::download_models   # first time: builds the image + caches models (5–10 min)
modal serve backend/chitchat.py                  # prints a temporary https://…-dev.modal.run URL
```

`modal serve` keeps running and reloads when you save the file; Ctrl+C stops it. Check it from a second terminal:

```sh
curl -H "X-App-Key: <your APP_KEY>" https://<the-dev-url>/health    # → {"ok":true}
```

The GPU code runs on Modal, never on your Mac, so this works without a GPU.

### 6. Deploy the back end for real

Push a change to `backend/` or `.github/workflows/deploy-backend.yml` to `main`. You can also run it from **Actions → Deploy back end to Modal → Run workflow**, or from your Mac with `modal deploy backend/chitchat.py`.

- The first run takes about **5–10 minutes**. Later runs are faster.
- When it's green, open the **Deploy** step's log and copy the URL ending in `.modal.run`, e.g. `https://yourname--chitchat-chitchat-web.modal.run`. You can also find it in the Modal dashboard under **Apps → chitchat**. This URL never changes.

### 7. Connect the site

The back-end URL is built into the page (`DEFAULT_BACKEND` in `src/scripts/chitchat.ts`: `https://geraldiedbert--chitchat-chitchat-web.us-east.modal.run`, the URL `modal deploy` gives for workspace `geraldiedbert`). Open `https://geraldiedbert.github.io/chitchat/`, enter your `APP_KEY` as the **Password** in Connection settings, then tap **Test & wake up**. It is remembered in that browser.

To test against `modal serve` instead, paste its `-dev.modal.run` URL under **Use a different back end**. Clear the field to go back to the default.

### 8. Share it

Send people an invite link with the password after `#key=`:

```
https://geraldiedbert.github.io/chitchat/#key=<your APP_KEY>
```

The page saves the password in their browser and removes it from the address bar. The part after `#` is never sent to any server and is not in the code or repo. Or just tell them the password and let them type it in.

- They use your Modal credit. Set a monthly budget in the Modal dashboard (**Settings → Usage & Billing**) so a leaked password can't run past it. `max_containers=1` already caps spend at one T4 (≈ $0.59/h).
- To revoke everyone: `gh secret set APP_KEY` with a new password, re-run **Deploy back end to Modal**, and send new links.

---

## Using it

- **Transcribe:** pick an MP3 and tap Transcribe. The text appears in step 3. It is always transcribed as English (`LANGUAGE` in `backend/chitchat.py`). Whisper sometimes mishears names, so check them.
- **Your voice:** 10–15 seconds of natural, clear speech with no music or echo. Only the first 15 seconds are used. Record once and save the file; you can reuse it every time.
- **Writing the script:**
  - A new line gives a short pause (0.35 s), and a blank line a longer one (0.7 s).
  - `[pause]` gives 0.8 s of silence, and `[pause 1.5s]` or `[pause 3]` any length you like. The website adds these itself, so they always work.
  - `[laugh]`, `[chuckle]` and `[cough]` are confirmed Chatterbox Turbo tags. Put them exactly where the sound should go.
  - Other tags (`[sigh]`, `[gasp]`…) may work. Test them on a short line first, because unsupported tags can be read aloud.
  - Speaker names like `ANNA:` would be read aloud. Leave them out of the text you generate.
- **Speed:** 0.8× is handy for lower levels. It slows the audio without changing pitch.
- **Clean script:** downloads a `.txt` with all `[tags]` removed, for handouts.

## Costs and limits

- Modal bills per second and charges nothing while idle. A T4 GPU is about $0.59 an hour, so making a few scripts a week normally fits inside the Starter plan's free monthly credit.
- `max_containers=1` in `backend/chitchat.py` means at most one GPU ever runs.
- **One voice per file.** For dialogues, generate each speaker separately and join the clips in an audio editor. A multi-voice version is a possible upgrade.
- Very long scripts take a while. If one ever times out, split it into parts of a couple of minutes each.
- Chatterbox adds an inaudible Resemble AI watermark to everything it generates.
- Clone only your own voice, or voices you have permission to use.

## Troubleshooting

| Problem | Fix |
|---|---|
| Workflow fails at "Save the app's secrets" | the `APP_KEY` secret is missing, or the Modal token secrets are misnamed (must be `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`) |
| `modal: command not found` | use `python3 -m modal …` instead |
| Deploy log mentions a Hugging Face token / 401 | create a free read token at huggingface.co → Settings → Access Tokens, add it as `HF_TOKEN`, re-run the workflow |
| Site says `401: Wrong access key` | the key in Connection settings doesn't match `APP_KEY` |
| Site says `Failed to fetch` | wrong URL, or the back end is still waking up: wait a minute and try **Test & wake up** again |
| Generation sounds unlike you | use a cleaner, longer (10–15 s) recording with a natural speaking style |
| A tag is read out as words | that tag isn't supported. Remove it, or use `[pause]` instead |

You can change the settings at the top of `backend/chitchat.py` (GPU, gaps, pause length). Commit the change and GitHub redeploys it automatically.

---

## Files

These are the reference sources; the built versions live in the repo (`backend/chitchat.py` and the workflow are copied verbatim, so keep them in sync if you edit either). When building, they map to the repo as described in [How this fits the site's architecture](#how-this-fits-the-sites-architecture): the markup goes into `src/pages/chitchat.astro` inside `Base.astro`, the CSS into its scoped `<style>`, and the script into `src/scripts/chitchat.ts` with mount/teardown on the Astro lifecycle events.

### `index.html` → `src/pages/chitchat.astro` + `src/scripts/chitchat.ts`

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ChitChat · Listening Script Studio</title>
<style>
  :root {
    --bg: #f6f5f1; --card: #ffffff; --ink: #1d1d1b; --muted: #6b6a65;
    --line: #e3e1da; --accent: #2f6f5e; --accent-ink: #ffffff; --warn: #a33a2b;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #161615; --card: #20201e; --ink: #ecebe6; --muted: #9a998f;
            --line: #33332f; --accent: #5fb39b; --accent-ink: #0d1f1a; --warn: #e57b6a; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink);
         font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 64px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  .sub { color: var(--muted); margin: 0 0 24px; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 14px;
            padding: 18px; margin-bottom: 16px; }
  h2 { font-size: 1.05rem; margin: 0 0 12px; display: flex; gap: 10px; align-items: center; }
  .num { background: var(--accent); color: var(--accent-ink); border-radius: 50%;
         width: 26px; height: 26px; display: inline-grid; place-items: center; font-size: .85rem; }
  label { display: block; font-size: .9rem; color: var(--muted); margin: 10px 0 4px; }
  input[type=text], input[type=password], select, textarea {
    width: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px;
    background: var(--bg); color: var(--ink); font: inherit; }
  textarea { min-height: 280px; resize: vertical; line-height: 1.6; }
  button { font: inherit; border: 1px solid var(--line); background: var(--bg); color: var(--ink);
           padding: 9px 14px; border-radius: 10px; cursor: pointer; }
  button.primary { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); font-weight: 600; }
  button:disabled { opacity: .5; cursor: default; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }
  .tags button { padding: 6px 10px; font-size: .9rem; font-family: ui-monospace, Menlo, monospace; }
  .status { font-size: .9rem; color: var(--muted); margin-top: 8px; min-height: 1.3em; }
  .status.err { color: var(--warn); }
  .hint { font-size: .85rem; color: var(--muted); margin-top: 8px; }
  audio { width: 100%; margin-top: 10px; }
  details summary { cursor: pointer; font-weight: 600; }
  .rec { color: var(--warn); font-weight: 600; }
  a.dl { display: inline-block; margin-top: 10px; }
</style>
</head>
<body>
<main>
  <h1>ChitChat</h1>
  <p class="sub">Turn recordings into editable listening scripts, then read them back in your own voice.</p>

  <section>
    <details id="settingsBox">
      <summary>Connection settings</summary>
      <label for="baseUrl">Back-end URL (from Modal, ends in .modal.run)</label>
      <input type="text" id="baseUrl" placeholder="https://yourname--chitchat-chitchat-web.modal.run">
      <label for="appKey">Access key (your APP_KEY secret)</label>
      <input type="password" id="appKey">
      <div class="row">
        <button type="button" id="testBtn">Test &amp; wake up</button>
      </div>
      <div class="status" id="connStatus"></div>
    </details>
  </section>

  <section>
    <h2><span class="num">1</span> Transcribe an MP3</h2>
    <input type="file" id="srcAudio" accept="audio/*">
    <div class="row"><button type="button" class="primary" id="transcribeBtn">Transcribe</button></div>
    <div class="status" id="trStatus"></div>
    <p class="hint">Skip this step if you want to write a script from scratch.</p>
  </section>

  <section>
    <h2><span class="num">2</span> Your voice</h2>
    <p class="hint" style="margin-top:0">10–15 seconds of you speaking clearly, in a quiet room. Upload a file or record here.</p>
    <input type="file" id="voiceFile" accept="audio/*">
    <div class="row">
      <button type="button" id="recBtn">● Record</button>
      <span id="recInfo"></span>
    </div>
    <audio id="voicePreview" controls hidden></audio>
  </section>

  <section>
    <h2><span class="num">3</span> Edit &amp; annotate</h2>
    <div class="row tags" id="tagBar">
      <button type="button" data-tag="[laugh]">[laugh]</button>
      <button type="button" data-tag="[chuckle]">[chuckle]</button>
      <button type="button" data-tag="[cough]">[cough]</button>
      <button type="button" data-tag="[pause]">[pause]</button>
      <button type="button" data-tag="[pause 2s]">[pause 2s]</button>
    </div>
    <label for="script">Script</label>
    <textarea id="script" placeholder="Type or paste your script here. A new line = a short pause, a blank line = a longer one."></textarea>
    <p class="hint">
      Tags go right where the sound should happen, e.g. <code>Really? [laugh] I had no idea.</code>
      <code>[pause]</code> adds 0.8 s of silence; <code>[pause 2s]</code> any length you like.
      Other Chatterbox tags (e.g. <code>[sigh]</code>, <code>[gasp]</code>) can be typed in, but test them: unsupported ones may be read aloud.
    </p>
    <div class="row">
      <button type="button" id="cleanBtn">Download clean script (.txt)</button>
    </div>
  </section>

  <section>
    <h2><span class="num">4</span> Generate &amp; download</h2>
    <label for="speed">Speed</label>
    <select id="speed">
      <option value="0.8">0.8× (slow learners)</option>
      <option value="0.9">0.9×</option>
      <option value="1.0" selected>1.0× (natural)</option>
      <option value="1.1">1.1×</option>
    </select>
    <div class="row"><button type="button" class="primary" id="genBtn">Generate MP3</button></div>
    <div class="status" id="genStatus"></div>
    <audio id="result" controls hidden></audio>
    <a id="dlLink" class="dl" hidden>Download MP3</a>
  </section>
</main>

<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d = "") { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };

  let voiceBlob = null;

  // ---------- settings ----------
  $("baseUrl").value = store.get("cc_base");
  $("appKey").value = store.get("cc_key");
  $("script").value = store.get("cc_script");
  if (!$("baseUrl").value) $("settingsBox").open = true;
  $("baseUrl").addEventListener("change", () => store.set("cc_base", $("baseUrl").value.trim()));
  $("appKey").addEventListener("change", () => store.set("cc_key", $("appKey").value));
  $("script").addEventListener("input", () => store.set("cc_script", $("script").value));

  function base() { return $("baseUrl").value.trim().replace(/\/+$/, ""); }

  function setStatus(el, msg, isErr = false) {
    el.textContent = msg;
    el.classList.toggle("err", isErr);
  }

  async function call(path, opts = {}) {
    if (!base()) { $("settingsBox").open = true; throw new Error("Add your back-end URL in Connection settings first."); }
    const res = await fetch(base() + path, {
      ...opts,
      headers: { "X-App-Key": $("appKey").value, ...(opts.headers || {}) },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try { const j = await res.json(); detail = j.detail || detail; } catch {}
      throw new Error(`${res.status}: ${detail}`);
    }
    return res;
  }

  function busy(btn, on) { btn.disabled = on; }

  // ---------- connection test ----------
  $("testBtn").addEventListener("click", async () => {
    const st = $("connStatus");
    setStatus(st, "Waking the GPU up… this can take a minute or two after a break.");
    busy($("testBtn"), true);
    try { await call("/health"); setStatus(st, "Connected ✓ The back end stays warm for about 5 minutes."); }
    catch (e) { setStatus(st, "Couldn't connect: " + e.message, true); }
    finally { busy($("testBtn"), false); }
  });

  // ---------- 1. transcribe ----------
  $("transcribeBtn").addEventListener("click", async () => {
    const st = $("trStatus");
    const file = $("srcAudio").files[0];
    if (!file) return setStatus(st, "Choose an MP3 first.", true);
    if ($("script").value.trim() && !confirm("Replace the current script with the new transcript?")) return;
    busy($("transcribeBtn"), true);
    setStatus(st, "Transcribing… (first request after a break also loads the models)");
    try {
      const fd = new FormData();
      fd.append("audio", file, file.name);
      const res = await call("/transcribe", { method: "POST", body: fd });
      const data = await res.json();
      $("script").value = data.text || "";
      store.set("cc_script", $("script").value);
      setStatus(st, "Done ✓ Edit it in step 3.");
    } catch (e) { setStatus(st, "Transcription failed: " + e.message, true); }
    finally { busy($("transcribeBtn"), false); }
  });

  // ---------- 2. voice ----------
  function showVoice(blob) {
    voiceBlob = blob;
    const p = $("voicePreview");
    p.src = URL.createObjectURL(blob);
    p.hidden = false;
  }
  $("voiceFile").addEventListener("change", () => {
    const f = $("voiceFile").files[0];
    if (f) { showVoice(f); $("recInfo").textContent = ""; }
  });

  let recorder = null, chunks = [], recTimer = null;
  $("recBtn").addEventListener("click", async () => {
    if (recorder && recorder.state === "recording") { recorder.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recTimer);
        $("recBtn").textContent = "● Record again";
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        showVoice(blob);
        $("recInfo").textContent = "Recorded ✓";
      };
      recorder.start();
      let s = 0;
      $("recBtn").textContent = "■ Stop";
      $("recInfo").innerHTML = '<span class="rec">Recording… 0s</span>';
      recTimer = setInterval(() => {
        s += 1;
        $("recInfo").innerHTML = `<span class="rec">Recording… ${s}s</span>`;
        if (s >= 20) recorder.stop();
      }, 1000);
    } catch (e) {
      $("recInfo").textContent = "Microphone not available: " + e.message;
    }
  });

  // ---------- 3. tags ----------
  $("tagBar").addEventListener("mousedown", (e) => { if (e.target.dataset.tag) e.preventDefault(); });
  $("tagBar").addEventListener("click", (e) => {
    const tag = e.target.dataset.tag;
    if (!tag) return;
    const ta = $("script");
    const s = ta.selectionStart, end = ta.selectionEnd;
    const before = ta.value.slice(0, s), after = ta.value.slice(end);
    const pad = before && !/\s$/.test(before) ? " " : "";
    const ins = pad + tag + (after && /^\s/.test(after) ? "" : " ");
    ta.value = before + ins + after;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + ins.length;
    store.set("cc_script", ta.value);
  });

  function stamp() {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }
  function download(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  $("cleanBtn").addEventListener("click", () => {
    const clean = $("script").value
      .replace(/\[[^\]]*\]/g, "")
      .replace(/[ \t]+/g, " ")
      .replace(/ +([.,!?;:])/g, "$1")
      .split("\n").map((l) => l.trim()).join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    download(new Blob([clean + "\n"], { type: "text/plain" }), `script-${stamp()}.txt`);
  });

  // ---------- 4. generate ----------
  $("genBtn").addEventListener("click", async () => {
    const st = $("genStatus");
    const text = $("script").value.trim();
    if (!text) return setStatus(st, "Write or transcribe a script first.", true);
    if (!voiceBlob) return setStatus(st, "Add your voice recording in step 2.", true);
    busy($("genBtn"), true);
    $("result").hidden = true; $("dlLink").hidden = true;
    setStatus(st, "Generating… roughly as long as the audio itself, plus up to a minute or two if the back end was asleep.");
    try {
      const fd = new FormData();
      fd.append("text", text);
      fd.append("speed", $("speed").value);
      const ext = (voiceBlob.type.split("/")[1] || "webm").split(";")[0];
      fd.append("voice", voiceBlob, voiceBlob.name || `voice.${ext}`);
      const res = await call("/generate", { method: "POST", body: fd });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      $("result").src = url; $("result").hidden = false;
      const link = $("dlLink");
      link.href = url; link.download = `listening-${stamp()}.mp3`; link.hidden = false;
      setStatus(st, "Done ✓");
    } catch (e) { setStatus(st, "Generation failed: " + e.message, true); }
    finally { busy($("genBtn"), false); }
  });
})();
</script>
</body>
</html>
```

### `backend/chitchat.py`

```python
"""ChitChat back end: Whisper (transcription) + Chatterbox Turbo (voice-cloned TTS) on Modal.

Deployed automatically by .github/workflows/deploy-backend.yml.
Endpoints (all need the X-App-Key header when APP_KEY is set):
  GET  /health      -> {"ok": true}   (also wakes the GPU up)
  POST /transcribe  -> form: audio=<file>                      returns {"text", "language"}
  POST /generate    -> form: text, voice=<file>, speed=1.0      returns audio/mpeg
"""
import os
import re
import subprocess
import tempfile
import threading

import modal

app = modal.App("chitchat")

models = modal.Volume.from_name("chitchat-models", create_if_missing=True)
secrets = modal.Secret.from_name("chitchat-secrets")  # created by the GitHub workflow

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install(
        "chatterbox-tts",
        "openai-whisper",
        "soundfile",
        "fastapi[standard]",
        "python-multipart",
    )
    .env({"HF_HOME": "/models/hf"})
)

# ---------------------------------------------------------------- settings
GPU = "T4"                 # cheapest GPU; "L4" is faster
WHISPER_MODEL = "turbo"    # good accuracy, fast
LANGUAGE = "en"            # transcribe as English (skips auto-detection); None = auto-detect
REF_SECONDS = 15           # how much of your voice recording is used
LINE_GAP = 0.35            # silence between lines (seconds)
PARAGRAPH_GAP = 0.7        # silence at a blank line
SENTENCE_GAP = 0.12        # silence between generated chunks
DEFAULT_PAUSE = 0.8        # [pause] with no number
CHUNK_CHARS = 250          # max characters sent to the model at once

PAUSE_RE = re.compile(r"\[pause(?:\s+(\d+(?:\.\d+)?)\s*s?)?\]", re.IGNORECASE)


def _clean_env():
    # The workflow stores HF_TOKEN="none" when you didn't add one; hide it from huggingface_hub.
    if os.environ.get("HF_TOKEN", "").strip().lower() in ("", "none"):
        os.environ.pop("HF_TOKEN", None)


def _ffmpeg_to_wav(src_bytes: bytes, dst: str, seconds=None):
    with tempfile.NamedTemporaryFile(delete=False) as f:
        f.write(src_bytes)
        src = f.name
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1"]
    if seconds:
        cmd += ["-t", str(seconds)]
    cmd.append(dst)
    try:
        subprocess.run(cmd, check=True)
    finally:
        os.unlink(src)


def _chunks(text: str):
    """Split one line into sentence groups of at most CHUNK_CHARS."""
    text = " ".join(text.split())
    if not text:
        return []
    sentences = re.split(r"(?<=[.!?…])\s+", text)
    out, cur = [], ""
    for s in sentences:
        if cur and len(cur) + 1 + len(s) > CHUNK_CHARS:
            out.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        out.append(cur)
    return out


def parse_script(text: str):
    """Turn the edited script into [("speech", str) | ("silence", seconds), ...]."""
    items = []
    paragraphs = [p for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    for pi, para in enumerate(paragraphs):
        if pi:
            items.append(("silence", PARAGRAPH_GAP))
        lines = [l for l in para.split("\n") if l.strip()]
        for li, line in enumerate(lines):
            if li:
                items.append(("silence", LINE_GAP))
            pos = 0
            for m in PAUSE_RE.finditer(line):
                items += [("speech", c) for c in _chunks(line[pos:m.start()])]
                items.append(("silence", float(m.group(1) or DEFAULT_PAUSE)))
                pos = m.end()
            items += [("speech", c) for c in _chunks(line[pos:])]
    return items


@app.function(image=image, volumes={"/models": models}, secrets=[secrets], timeout=1800)
def download_models():
    """Run once after deploy so the first real request doesn't have to download weights."""
    _clean_env()
    import whisper

    whisper.load_model(WHISPER_MODEL, device="cpu", download_root="/models/whisper")
    try:
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        ChatterboxTurboTTS.from_pretrained(device="cpu")
    except Exception as e:  # weights are cached before loading, so this is usually harmless
        print("Chatterbox load on CPU raised (weights may still be cached):", repr(e))
    models.commit()
    print("Models cached.")


@app.cls(
    image=image,
    gpu=GPU,
    volumes={"/models": models},
    secrets=[secrets],
    scaledown_window=300,   # stay warm 5 min after the last request
    timeout=1200,
    max_containers=1,       # never run more than one GPU at a time
)
class ChitChat:
    @modal.enter()
    def load(self):
        _clean_env()
        import whisper
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        self.lock = threading.Lock()
        self.whisper = whisper.load_model(WHISPER_MODEL, device="cuda", download_root="/models/whisper")
        self.tts = ChatterboxTurboTTS.from_pretrained(device="cuda")

    def _transcribe(self, data: bytes, filename: str):
        suffix = os.path.splitext(filename or "")[1] or ".mp3"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
            f.write(data)
            path = f.name
        try:
            with self.lock:
                result = self.whisper.transcribe(path, fp16=True, language=LANGUAGE)
        finally:
            os.unlink(path)
        # Join Whisper's fragments; start a new paragraph after a gap of > 1.2 s.
        paras, cur, last_end = [], "", None
        for s in result.get("segments", []):
            if last_end is not None and s["start"] - last_end > 1.2 and cur:
                paras.append(cur.strip())
                cur = ""
            cur += " " + s["text"].strip()
            last_end = s["end"]
        if cur.strip():
            paras.append(cur.strip())
        return {"text": "\n\n".join(paras), "language": result.get("language")}

    def _generate(self, text: str, voice: bytes, speed: float) -> bytes:
        import soundfile as sf
        import torch

        items = parse_script(text)
        if not any(k == "speech" for k, _ in items):
            raise ValueError("The script has no text to read.")
        workdir = tempfile.mkdtemp()
        ref = os.path.join(workdir, "ref.wav")
        _ffmpeg_to_wav(voice, ref, seconds=REF_SECONDS)

        sr = self.tts.sr
        parts = []
        with self.lock:
            for kind, val in items:
                if kind == "silence":
                    parts.append(torch.zeros(1, int(sr * val)))
                    continue
                w = self.tts.generate(val, audio_prompt_path=ref).detach().cpu().float()
                if w.dim() == 1:
                    w = w.unsqueeze(0)
                parts.append(w)
                parts.append(torch.zeros(1, int(sr * SENTENCE_GAP)))
        audio = torch.cat(parts, dim=1).squeeze(0).numpy()

        wav_path = os.path.join(workdir, "out.wav")
        mp3_path = os.path.join(workdir, "out.mp3")
        sf.write(wav_path, audio, sr)
        speed = min(max(speed, 0.5), 2.0)
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path]
        if abs(speed - 1.0) > 0.01:
            cmd += ["-filter:a", f"atempo={speed}"]
        cmd += ["-ac", "1", "-b:a", "128k", mp3_path]
        subprocess.run(cmd, check=True)
        with open(mp3_path, "rb") as f:
            return f.read()

    @modal.asgi_app()
    def web(self):
        from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
        from fastapi.middleware.cors import CORSMiddleware
        from fastapi.responses import Response

        api = FastAPI(title="ChitChat")
        api.add_middleware(
            CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
        )
        app_key = os.environ.get("APP_KEY", "")

        def check(key: str):
            if app_key and key != app_key:
                raise HTTPException(status_code=401, detail="Wrong access key")

        @api.get("/health")
        def health(x_app_key: str = Header(default="")):
            check(x_app_key)
            return {"ok": True}

        @api.post("/transcribe")
        def transcribe(audio: UploadFile = File(...), x_app_key: str = Header(default="")):
            check(x_app_key)
            return self._transcribe(audio.file.read(), audio.filename)

        @api.post("/generate")
        def generate(
            text: str = Form(...),
            voice: UploadFile = File(...),
            speed: float = Form(1.0),
            x_app_key: str = Header(default=""),
        ):
            check(x_app_key)
            try:
                mp3 = self._generate(text, voice.file.read(), speed)
            except ValueError as e:
                raise HTTPException(status_code=400, detail=str(e))
            return Response(content=mp3, media_type="audio/mpeg")

        return api
```

### `.github/workflows/deploy-backend.yml`

```yaml
name: Deploy back end to Modal

on:
  push:
    branches: [main]
    paths:
      - "backend/**"
      - ".github/workflows/deploy-backend.yml"
  workflow_dispatch: {}

concurrency:
  group: modal-backend
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    env:
      MODAL_TOKEN_ID: ${{ secrets.MODAL_TOKEN_ID }}
      MODAL_TOKEN_SECRET: ${{ secrets.MODAL_TOKEN_SECRET }}
    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Install Modal
        run: pip install modal

      - name: Save the app's secrets in Modal
        env:
          APP_KEY: ${{ secrets.APP_KEY }}
          HF_TOKEN: ${{ secrets.HF_TOKEN }}
        run: |
          if [ -z "$APP_KEY" ]; then echo "::error::Add an APP_KEY repository secret first"; exit 1; fi
          modal secret create chitchat-secrets APP_KEY="$APP_KEY" HF_TOKEN="${HF_TOKEN:-none}" --force

      - name: Deploy
        run: modal deploy backend/chitchat.py

      - name: Download models into storage (first deploy takes a few minutes)
        run: modal run backend/chitchat.py::download_models
```
