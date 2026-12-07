/**
 * ChitChat page behaviour: talks to the Modal back end (backend/chitchat.py).
 *
 * Lifecycle (same rule as album.ts): pages swap without a full reload, so mount on
 * astro:page-load and tear down on astro:before-swap. Teardown aborts in-flight requests,
 * removes every listener, stops the microphone, and revokes object URLs.
 */

/** The deployed Modal back end (`modal deploy backend/chitchat.py`). Not secret: APP_KEY protects it. */
export const DEFAULT_BACKEND = 'https://geraldiedbert--chitchat-chitchat-web.us-east.modal.run';

const KEYS = { base: 'cc_base', key: 'cc_key', script: 'cc_script' } as const;
const MAX_RECORD_SECONDS = 20;

const store = {
  get(k: string, fallback = ''): string {
    try {
      return localStorage.getItem(k) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode etc. */
    }
  },
};

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Strip [tags] and tidy whitespace for a student handout. */
export function cleanScript(text: string) {
  return text
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([.,!?;:])/g, '$1')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mount(root: HTMLElement) {
  const $ = <T extends HTMLElement>(id: string) => {
    const el = root.querySelector<T>(`#${id}`);
    if (!el) throw new Error(`ChitChat: #${id} missing`);
    return el;
  };

  const ui = {
    settings: $<HTMLDetailsElement>('cc-settings'),
    base: $<HTMLInputElement>('cc-base'),
    key: $<HTMLInputElement>('cc-key'),
    test: $<HTMLButtonElement>('cc-test'),
    connStatus: $('cc-conn-status'),
    src: $<HTMLInputElement>('cc-src'),
    transcribe: $<HTMLButtonElement>('cc-transcribe'),
    trStatus: $('cc-tr-status'),
    voiceFile: $<HTMLInputElement>('cc-voice-file'),
    rec: $<HTMLButtonElement>('cc-rec'),
    recInfo: $('cc-rec-info'),
    voicePreview: $<HTMLAudioElement>('cc-voice-preview'),
    tagbar: $('cc-tagbar'),
    script: $<HTMLTextAreaElement>('cc-script'),
    clean: $<HTMLButtonElement>('cc-clean'),
    speed: $<HTMLSelectElement>('cc-speed'),
    generate: $<HTMLButtonElement>('cc-generate'),
    genStatus: $('cc-gen-status'),
    result: $<HTMLAudioElement>('cc-result'),
    download: $<HTMLAnchorElement>('cc-download'),
  };

  // One controller for every listener and fetch: aborting it is the whole teardown for those.
  const ac = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) => el.addEventListener(type, fn, { signal: ac.signal });

  const urls = new Set<string>();
  const objectUrl = (blob: Blob) => {
    const u = URL.createObjectURL(blob);
    urls.add(u);
    return u;
  };
  const dropUrl = (u: string) => {
    if (urls.delete(u)) URL.revokeObjectURL(u);
  };

  let voiceBlob: Blob | null = null;
  let voiceUrl = '';
  let resultUrl = '';

  // ---------------------------------------------------------------- settings
  // Invite links look like /chitchat/#key=<password>. The fragment never reaches a server;
  // save the key and strip it from the address bar so it isn't left in history or screenshots.
  const invited = new URLSearchParams(location.hash.slice(1)).get('key');
  if (invited) {
    store.set(KEYS.key, invited);
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  ui.base.placeholder = DEFAULT_BACKEND;
  ui.base.value = store.get(KEYS.base); // empty = use DEFAULT_BACKEND
  ui.key.value = store.get(KEYS.key);
  ui.script.value = store.get(KEYS.script);
  // A custom back end stays visible so it's obvious the default isn't in use.
  if (ui.base.value) ui.settings.open = true;
  if (invited) setStatus(ui.connStatus, 'Password saved from your invite link ✓');

  on(ui.base, 'change', () => store.set(KEYS.base, ui.base.value.trim()));
  on(ui.key, 'input', () => store.set(KEYS.key, ui.key.value));
  on(ui.script, 'input', () => store.set(KEYS.script, ui.script.value));

  const base = () => (ui.base.value.trim() || DEFAULT_BACKEND).replace(/\/+$/, '');

  function setStatus(el: HTMLElement, msg: string, isError = false) {
    el.textContent = msg;
    el.classList.toggle('is-error', isError);
  }

  async function call(path: string, init: RequestInit = {}) {
    if (!ui.key.value) {
      ui.key.focus();
      throw new Error('Enter the password at the top of the page first.');
    }
    const res = await fetch(base() + path, {
      ...init,
      signal: ac.signal,
      headers: { 'X-App-Key': ui.key.value, ...(init.headers ?? {}) },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const j = await res.json();
        detail = j.detail || detail;
      } catch {
        /* not JSON */
      }
      throw new Error(`${res.status}: ${detail}`);
    }
    return res;
  }

  /** Run an action with its button disabled; ignore errors caused by teardown. */
  async function run(btn: HTMLButtonElement, status: HTMLElement, fail: string, fn: () => Promise<void>) {
    btn.disabled = true;
    try {
      await fn();
    } catch (e) {
      if (ac.signal.aborted) return;
      let msg = (e as Error).message;
      if (msg.startsWith('401')) msg = 'Wrong password.';
      setStatus(status, `${fail}: ${msg}`, true);
    } finally {
      btn.disabled = false;
    }
  }

  function download(blob: Blob, name: string) {
    const a = document.createElement('a');
    const u = objectUrl(blob);
    a.href = u;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => dropUrl(u), 1000);
  }

  // ---------------------------------------------------------------- connection test
  on(ui.test, 'click', () =>
    run(ui.test, ui.connStatus, "Couldn't connect", async () => {
      setStatus(ui.connStatus, 'Waking the GPU up… this can take a minute or two after a break.');
      await call('/health');
      setStatus(ui.connStatus, 'Connected ✓ The back end stays warm for about 5 minutes.');
    }),
  );

  // ---------------------------------------------------------------- 1. transcribe
  on(ui.transcribe, 'click', () => {
    const file = ui.src.files?.[0];
    if (!file) return setStatus(ui.trStatus, 'Choose an MP3 first.', true);
    if (ui.script.value.trim() && !confirm('Replace the current script with the new transcript?')) return;
    return run(ui.transcribe, ui.trStatus, 'Transcription failed', async () => {
      setStatus(ui.trStatus, 'Transcribing… (the first request after a break also loads the models)');
      const fd = new FormData();
      fd.append('audio', file, file.name);
      const data: { text?: string } = await (
        await call('/transcribe', { method: 'POST', body: fd })
      ).json();
      ui.script.value = data.text ?? '';
      store.set(KEYS.script, ui.script.value);
      setStatus(ui.trStatus, 'Done ✓ Edit it in step 3.');
    });
  });

  // ---------------------------------------------------------------- 2. voice
  function showVoice(blob: Blob) {
    voiceBlob = blob;
    if (voiceUrl) dropUrl(voiceUrl);
    voiceUrl = objectUrl(blob);
    ui.voicePreview.src = voiceUrl;
    ui.voicePreview.hidden = false;
  }

  on(ui.voiceFile, 'change', () => {
    const f = ui.voiceFile.files?.[0];
    if (f) {
      showVoice(f);
      ui.recInfo.textContent = '';
    }
  });

  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let recTimer = 0;

  function stopStream() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    clearInterval(recTimer);
  }

  function showRecording(s: number) {
    ui.recInfo.innerHTML = `<span class="cc-recording">Recording… ${s}s</span>`;
  }

  on(ui.rec, 'click', async () => {
    if (recorder?.state === 'recording') {
      recorder.stop();
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      ui.recInfo.textContent = `Microphone not available: ${(e as Error).message}`;
      return;
    }
    if (ac.signal.aborted) return stopStream();

    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    recorder = r;
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    r.onstop = () => {
      stopStream();
      if (ac.signal.aborted) return;
      ui.rec.textContent = '● Record again';
      showVoice(new Blob(chunks, { type: r.mimeType || 'audio/webm' }));
      ui.recInfo.textContent = 'Recorded ✓';
    };
    r.start();

    let s = 0;
    ui.rec.textContent = '■ Stop';
    showRecording(s);
    recTimer = window.setInterval(() => {
      s += 1;
      showRecording(s);
      if (s >= MAX_RECORD_SECONDS && r.state === 'recording') r.stop();
    }, 1000);
  });

  // ---------------------------------------------------------------- 3. tags + clean script
  // mousedown keeps the textarea's selection while clicking a tag button.
  on(ui.tagbar, 'mousedown', (e) => {
    if ((e.target as HTMLElement).dataset.tag) e.preventDefault();
  });
  on(ui.tagbar, 'click', (e) => {
    const tag = (e.target as HTMLElement).dataset.tag;
    if (!tag) return;
    const ta = ui.script;
    const start = ta.selectionStart;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(ta.selectionEnd);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    const ins = pad + tag + (after && /^\s/.test(after) ? '' : ' ');
    ta.value = before + ins + after;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + ins.length;
    store.set(KEYS.script, ta.value);
  });

  on(ui.clean, 'click', () => {
    download(new Blob([cleanScript(ui.script.value) + '\n'], { type: 'text/plain' }), `script-${stamp()}.txt`);
  });

  // ---------------------------------------------------------------- 4. generate
  on(ui.generate, 'click', () => {
    const text = ui.script.value.trim();
    if (!text) return setStatus(ui.genStatus, 'Write or transcribe a script first.', true);
    const voice = voiceBlob;
    if (!voice) return setStatus(ui.genStatus, 'Add your voice recording in step 2.', true);

    return run(ui.generate, ui.genStatus, 'Generation failed', async () => {
      ui.result.hidden = true;
      ui.download.hidden = true;
      setStatus(
        ui.genStatus,
        'Generating… roughly as long as the audio itself, plus a minute or two if the back end was asleep.',
      );
      const fd = new FormData();
      fd.append('text', text);
      fd.append('speed', ui.speed.value);
      const ext = (voice.type.split('/')[1] || 'webm').split(';')[0];
      fd.append('voice', voice, voice instanceof File ? voice.name : `voice.${ext}`);
      const blob = await (await call('/generate', { method: 'POST', body: fd })).blob();

      if (resultUrl) dropUrl(resultUrl);
      resultUrl = objectUrl(blob);
      ui.result.src = resultUrl;
      ui.result.hidden = false;
      ui.download.href = resultUrl;
      ui.download.download = `listening-${stamp()}.mp3`;
      ui.download.hidden = false;
      setStatus(ui.genStatus, 'Done ✓');
    });
  });

  return {
    root,
    destroy() {
      ac.abort();
      if (recorder?.state === 'recording') recorder.stop();
      stopStream();
      ui.voicePreview.removeAttribute('src');
      ui.result.removeAttribute('src');
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    },
  };
}

// ------------------------------------------------------------------ Astro lifecycle

let current: ReturnType<typeof mount> | null = null;

function init() {
  const root = document.querySelector<HTMLElement>('[data-chitchat]');
  if (!root || current?.root === root) return;
  current?.destroy();
  current = mount(root);
}

function teardown() {
  current?.destroy();
  current = null;
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', teardown);
init();
