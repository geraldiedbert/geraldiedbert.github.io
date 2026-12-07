# ChitChat: listening-script studio

A small tool on this site (`/chitchat/`) for making listening material for your students:

1. Upload an MP3 and get an editable transcript.
2. Pick voices: two built-in ones (James and Sarah), plus up to two of your own (upload or record 10–15 seconds each, and rename them).
3. Edit the text. Start lines with a speaker (`James-default:`, `Sarah-default:`, `Voice 1:`, or a renamed voice like `Jason:`) to make conversations, and add tags like `[laugh]`, `[chuckle]`, `[cough]`, `[pause]` and `[pause 2s]`.
4. Generate one MP3 with every speaker in it, at 0.8×–1.1× speed, and download it.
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

The back-end URL is built into the page (`DEFAULT_BACKEND` in `src/scripts/chitchat.ts`: `https://geraldiedbert--chitchat-chitchat-web.us-east.modal.run`, the URL `modal deploy` gives for workspace `geraldiedbert`). Open `https://geraldiedbert.github.io/chitchat/`, enter your `APP_KEY` in the **Password** box at the top, then tap **Test & wake up**. It is remembered in that browser.

To test against `modal serve` instead, temporarily change `DEFAULT_BACKEND` to its `-dev.modal.run` URL and run `bun run dev`. Don't commit that change.

### Built-in voices (James and Sarah)

The two built-in voices are reference clips stored in the `chitchat-models` Modal volume, not in the repo (the repo is public). Each needs a 10–15 second clip of clear speech (WAV or MP3), from someone who agreed to it or that you have the rights to:

```sh
python3 -m modal volume put chitchat-models james.wav /voices/james.wav
python3 -m modal volume put chitchat-models sarah.wav /voices/sarah.wav
python3 -m modal volume ls chitchat-models /voices      # check
```

No redeploy is needed: the back end picks the files up on the next request. To replace one, add `--force` to `volume put`. Until a file is there, using that voice gives "James-default isn't set up on the server yet."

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
- **Voices:** James and Sarah are always there. Voice 1 and Voice 2 are your own: 10–15 seconds of natural, clear speech with no music or echo each (only the first 15 seconds are used). Record once and save the file; you can reuse it every time. Recordings aren't remembered after a reload; names are.
- **Conversations:** click a speaker button to start the current line with their name, e.g. `Sarah-default: Hello!`. Every following line keeps that voice until another name appears. Lines before the first name use Voice 1 if you added one, otherwise James. Renaming a voice in step 2 also renames it in the script. The name is never read aloud; any other `Something:` at the start of a line is.
- **Writing the script:**
  - A new line gives a short pause (0.35 s), and a blank line a longer one (0.7 s).
  - `[pause]` gives 0.8 s of silence, and `[pause 1.5s]` or `[pause 3]` any length you like. The website adds these itself, so they always work.
  - `[laugh]`, `[chuckle]` and `[cough]` are confirmed Chatterbox Turbo tags. Put them exactly where the sound should go.
  - Other tags (`[sigh]`, `[gasp]`…) may work. Test them on a short line first, because unsupported tags can be read aloud.
- **Speed:** 0.8× is handy for lower levels. It slows the audio without changing pitch.
- **Clean script:** downloads a `.txt` with all `[tags]` removed and `James-default:` shortened to `James:`, for handouts.

## Costs and limits

- Modal bills per second and charges nothing while idle. A T4 GPU is about $0.59 an hour, so making a few scripts a week normally fits inside the Starter plan's free monthly credit.
- `max_containers=1` in `backend/chitchat.py` means at most one GPU ever runs.
- Up to four voices per file: James, Sarah and two of your own.
- Very long scripts take a while. If one ever times out, split it into parts of a couple of minutes each.
- Chatterbox adds an inaudible Resemble AI watermark to everything it generates.
- Clone only your own voice, or voices you have permission to use.

## Troubleshooting

| Problem | Fix |
|---|---|
| Workflow fails at "Save the app's secrets" | the `APP_KEY` secret is missing, or the Modal token secrets are misnamed (must be `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`) |
| `modal: command not found` | use `python3 -m modal …` instead |
| Deploy log mentions a Hugging Face token / 401 | create a free read token at huggingface.co → Settings → Access Tokens, add it as `HF_TOKEN`, re-run the workflow |
| Site says "Wrong password." | the password box doesn't match `APP_KEY` |
| Site says `Failed to fetch` | wrong URL, or the back end is still waking up: wait a minute and try **Test & wake up** again |
| Generation sounds unlike you | use a cleaner, longer (10–15 s) recording with a natural speaking style |
| Something hangs on a phone (no DevTools) | open `/chitchat/?debug`: an on-screen log shows each step (recording format and size, request sent, response status, download progress, errors, page going to the background). Screenshot it |
| A tag is read out as words | that tag isn't supported. Remove it, or use `[pause]` instead |

You can change the settings at the top of `backend/chitchat.py` (GPU, gaps, pause length). Commit the change and GitHub redeploys it automatically.

---

## Files

| File | What it is |
|---|---|
| [`src/pages/chitchat.astro`](../src/pages/chitchat.astro) | Page markup and scoped styles |
| [`src/scripts/chitchat.ts`](../src/scripts/chitchat.ts) | Page behaviour: password/invite link, voice slots, speaker and sound tags, calls to the back end |
| [`backend/chitchat.py`](../backend/chitchat.py) | Modal back end: Whisper, Chatterbox Turbo, script parsing (speakers, pauses), settings at the top |
| [`.github/workflows/deploy-backend.yml`](../.github/workflows/deploy-backend.yml) | Deploys the back end to Modal when `backend/` changes |

### `/generate` request

| Form field | Meaning |
|---|---|
| `text` | the script |
| `speed` | 0.8–1.1 (clamped to 0.5–2.0) |
| `speakers` | JSON `{label: voice id}`, e.g. `{"James-default":"james","Sarah-default":"sarah","Jason":"voice_1","Voice 2":"voice_2"}` |
| `default_voice` | voice id for lines before the first label |
| `voice_1`, `voice_2` | uploaded recordings (optional; only needed if the script uses them) |

Voice ids: `voice_1`, `voice_2` (uploads), `james`, `sarah` (files in the volume under `/voices/`).
