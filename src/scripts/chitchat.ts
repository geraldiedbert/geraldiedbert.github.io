/**
 * ChitChat page behaviour: talks to the Modal back end (backend/chitchat.py).
 *
 * Lifecycle (same rule as album.ts): pages swap without a full reload, so mount on
 * astro:page-load and tear down on astro:before-swap. Teardown aborts in-flight requests,
 * removes every listener, stops the microphone, and revokes object URLs.
 */

/** The deployed Modal back end (`modal deploy backend/chitchat.py`). Not secret: APP_KEY protects it. */
export const DEFAULT_BACKEND = 'https://geraldiedbert--chitchat-chitchat-web.us-east.modal.run';

const KEYS = { key: 'cc_key', script: 'cc_script', name: (n: number) => `cc_voice_name_${n}` } as const;
const MAX_RECORD_SECONDS = 20;

/** Built-in voices: script label → voice id understood by the back end. */
const BUILT_IN = [
  { label: 'James-default', id: 'james' },
  { label: 'Sarah-default', id: 'sarah' },
] as const;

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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ------------------------------------------------------------------ debug mode
// Open /chitchat/?debug to show an on-screen log of every step (for phones without DevTools).
const DEBUG = new URLSearchParams(location.search).has('debug');

function createDebugPanel(root: HTMLElement) {
  if (!DEBUG) return { log: (_: string) => {}, remove: () => {} };
  const t0 = performance.now();
  const panel = document.createElement('div');
  panel.setAttribute('aria-live', 'polite');
  panel.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:50;max-height:45vh;overflow:auto;' +
    'padding:8px 12px;background:#111;color:#b6f5c8;font:11px/1.45 ui-monospace,Menlo,monospace;' +
    'white-space:pre-wrap;word-break:break-word;border-top:2px solid #3c3';
  const head = document.createElement('div');
  head.style.cssText = 'color:#fff;font-weight:700;margin-bottom:4px';
  head.textContent = 'ChitChat debug log (screenshot this)';
  panel.append(head);
  root.append(panel);
  root.style.paddingBottom = '50vh';
  const log = (msg: string) => {
    const line = document.createElement('div');
    line.textContent = `[${((performance.now() - t0) / 1000).toFixed(1)}s] ${msg}`;
    panel.append(line);
    panel.scrollTop = panel.scrollHeight;
  };
  return { log, remove: () => panel.remove() };
}

const describeBlob = (b: Blob | null | undefined) =>
  b ? `${b.size} bytes, type "${b.type || '(none)'}"${b instanceof File ? `, file "${b.name}"` : ''}` : 'none';

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Strip [tags], turn "James-default:" into "James:", and tidy whitespace for a student handout. */
export function cleanScript(text: string) {
  return text
    .replace(/^(\s*)([^:\n]+?)-default\s*:/gim, '$1$2:')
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
  const $ = <T extends HTMLElement>(sel: string, scope: ParentNode = root) => {
    const el = scope.querySelector<T>(sel);
    if (!el) throw new Error(`ChitChat: ${sel} missing`);
    return el;
  };

  const ui = {
    key: $<HTMLInputElement>('#cc-key'),
    test: $<HTMLButtonElement>('#cc-test'),
    connStatus: $('#cc-conn-status'),
    src: $<HTMLInputElement>('#cc-src'),
    transcribe: $<HTMLButtonElement>('#cc-transcribe'),
    trStatus: $('#cc-tr-status'),
    speakerbar: $('#cc-speakerbar'),
    tagbar: $('#cc-tagbar'),
    script: $<HTMLTextAreaElement>('#cc-script'),
    clean: $<HTMLButtonElement>('#cc-clean'),
    speed: $<HTMLSelectElement>('#cc-speed'),
    generate: $<HTMLButtonElement>('#cc-generate'),
    genStatus: $('#cc-gen-status'),
    result: $<HTMLAudioElement>('#cc-result'),
    download: $<HTMLAnchorElement>('#cc-download'),
  };

  // One controller for every listener and fetch: aborting it is the whole teardown for those.
  const ac = new AbortController();
  const debug = createDebugPanel(root);
  const dbg = debug.log;
  if (DEBUG) {
    dbg(`page: ${location.href}`);
    dbg(`browser: ${navigator.userAgent}`);
    dbg(
      `MediaRecorder: ${typeof MediaRecorder !== 'undefined' ? 'yes' : 'NO'}, webm/opus: ${
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      }, mp4: ${typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')}`,
    );
    dbg(`online: ${navigator.onLine}, visible: ${document.visibilityState}`);
    const w = (type: string, fn: (e: Event) => void) => window.addEventListener(type, fn, { signal: ac.signal });
    w('error', (e) => dbg(`WINDOW ERROR: ${(e as ErrorEvent).message}`));
    w('unhandledrejection', (e) => dbg(`UNHANDLED REJECTION: ${String((e as PromiseRejectionEvent).reason)}`));
    w('online', () => dbg('network: online'));
    w('offline', () => dbg('network: OFFLINE'));
    w('pagehide', () => dbg('page hidden (pagehide)'));
    document.addEventListener('visibilitychange', () => dbg(`visibility: ${document.visibilityState}`), {
      signal: ac.signal,
    });
  }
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

  let resultUrl = '';

  function setStatus(el: HTMLElement, msg: string, isError = false) {
    el.textContent = msg;
    el.classList.toggle('is-error', isError);
  }

  const saveScript = () => store.set(KEYS.script, ui.script.value);

  // ---------------------------------------------------------------- password
  // Invite links look like /chitchat/#key=<password>. The fragment never reaches a server;
  // save the key and strip it from the address bar so it isn't left in history or screenshots.
  const invited = new URLSearchParams(location.hash.slice(1)).get('key');
  if (invited) {
    store.set(KEYS.key, invited);
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  ui.key.value = store.get(KEYS.key);
  ui.script.value = store.get(KEYS.script);
  if (invited) setStatus(ui.connStatus, 'Password saved from your invite link ✓');

  on(ui.key, 'input', () => store.set(KEYS.key, ui.key.value));
  on(ui.script, 'input', saveScript);

  async function call(path: string, init: RequestInit = {}) {
    if (!ui.key.value) {
      ui.key.focus();
      throw new Error('Enter the password at the top of the page first.');
    }
    dbg(`fetch ${init.method ?? 'GET'} ${path}: sending…`);
    const started = performance.now();
    const waiting = DEBUG
      ? window.setInterval(() => dbg(`  …still waiting for ${path} (${Math.round((performance.now() - started) / 1000)}s)`), 10000)
      : 0;
    let res: Response;
    try {
      res = await fetch(DEFAULT_BACKEND + path, {
        ...init,
        signal: ac.signal,
        headers: { 'X-App-Key': ui.key.value, ...(init.headers ?? {}) },
      });
    } catch (e) {
      dbg(`fetch ${path} FAILED after ${Math.round(performance.now() - started)}ms: ${(e as Error).name}: ${(e as Error).message}`);
      throw e;
    } finally {
      clearInterval(waiting);
    }
    dbg(
      `fetch ${path}: response ${res.status} after ${Math.round(performance.now() - started)}ms, ` +
        `type "${res.headers.get('content-type')}", length ${res.headers.get('content-length') ?? '?'}`,
    );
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
      dbg(`ERROR: ${(e as Error).name}: ${(e as Error).message}${ac.signal.aborted ? ' (page torn down)' : ''}`);
      if (ac.signal.aborted) return;
      let msg = (e as Error).message;
      if (msg.startsWith('401')) msg = 'Wrong password.';
      else msg = msg.replace(/^400: /, '');
      setStatus(status, `${fail}: ${msg}`, true);
    } finally {
      btn.disabled = false;
      dbg(`${btn.id}: finished, button enabled again`);
    }
  }

  /** Read a response body as a Blob; in debug mode, log download progress. */
  async function readBlob(res: Response): Promise<Blob> {
    if (!DEBUG || !res.body) return res.blob();
    const reader = res.body.getReader();
    const parts: BlobPart[] = [];
    let got = 0;
    let lastLog = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.byteLength;
      if (got - lastLog > 16384) {
        dbg(`  downloaded ${got} bytes…`);
        lastLog = got;
      }
    }
    dbg(`  download complete: ${got} bytes`);
    return new Blob(parts, { type: res.headers.get('content-type') ?? 'audio/mpeg' });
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
      const data: { text?: string } = await (await call('/transcribe', { method: 'POST', body: fd })).json();
      ui.script.value = data.text ?? '';
      saveScript();
      setStatus(ui.trStatus, 'Done ✓ Edit it in step 3.');
    });
  });

  // ---------------------------------------------------------------- 2. voices (two upload slots)
  interface Slot {
    n: number;
    id: string; // voice id sent to the back end
    name: string; // label used in the script
    blob: Blob | null;
    url: string;
    recorder: MediaRecorder | null;
    stream: MediaStream | null;
    timer: number;
    el: {
      name: HTMLInputElement;
      file: HTMLInputElement;
      rec: HTMLButtonElement;
      info: HTMLElement;
      preview: HTMLAudioElement;
    };
  }

  const slots: Slot[] = [1, 2].map((n) => {
    const box = $(`[data-slot="${n}"]`);
    return {
      n,
      id: `voice_${n}`,
      name: store.get(KEYS.name(n)) || `Voice ${n}`,
      blob: null,
      url: '',
      recorder: null,
      stream: null,
      timer: 0,
      el: {
        name: $<HTMLInputElement>('[data-name]', box),
        file: $<HTMLInputElement>('[data-file]', box),
        rec: $<HTMLButtonElement>('[data-rec]', box),
        info: $('[data-info]', box),
        preview: $<HTMLAudioElement>('[data-preview]', box),
      },
    };
  });

  function setVoice(slot: Slot, blob: Blob) {
    slot.blob = blob;
    if (slot.url) dropUrl(slot.url);
    slot.url = objectUrl(blob);
    slot.el.preview.src = slot.url;
    slot.el.preview.hidden = false;
    renderSpeakers();
  }

  function stopStream(slot: Slot) {
    slot.stream?.getTracks().forEach((t) => t.stop());
    slot.stream = null;
    clearInterval(slot.timer);
  }

  /** Rename a voice: validate, then rewrite "Old:" line labels in the script to "New:". */
  function rename(slot: Slot) {
    const input = slot.el.name;
    const next = input.value.replace(/[:\n\r[\]]/g, '').trim() || `Voice ${slot.n}`;
    const taken = [...BUILT_IN.map((b) => b.label), ...slots.filter((s) => s !== slot).map((s) => s.name)];
    if (taken.some((t) => t.toLowerCase() === next.toLowerCase())) {
      input.value = slot.name;
      slot.el.info.textContent = `"${next}" is already used by another voice.`;
      return;
    }
    if (next !== slot.name) {
      const re = new RegExp(`^(\\s*)${escapeRe(slot.name)}\\s*:`, 'gim');
      ui.script.value = ui.script.value.replace(re, `$1${next}:`);
      saveScript();
      slot.name = next;
    }
    input.value = next;
    store.set(KEYS.name(slot.n), next === `Voice ${slot.n}` ? '' : next);
    renderSpeakers();
  }

  for (const slot of slots) {
    slot.el.name.value = slot.name;
    on(slot.el.name, 'change', () => rename(slot));
    on(slot.el.name, 'keydown', (e) => {
      if (e.key === 'Enter') slot.el.name.blur();
    });

    on(slot.el.file, 'change', () => {
      const f = slot.el.file.files?.[0];
      if (f) {
        dbg(`voice ${slot.n}: file chosen, ${describeBlob(f)}`);
        setVoice(slot, f);
        slot.el.info.textContent = '';
      }
    });

    on(slot.el.rec, 'click', async () => {
      if (slot.recorder?.state === 'recording') {
        slot.recorder.stop();
        return;
      }
      // One microphone at a time.
      slots.forEach((s) => s !== slot && s.recorder?.state === 'recording' && s.recorder.stop());
      try {
        slot.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        dbg(`voice ${slot.n}: microphone error: ${(e as Error).name}: ${(e as Error).message}`);
        slot.el.info.textContent = `Microphone not available: ${(e as Error).message}`;
        return;
      }
      if (DEBUG) {
        const st = slot.stream.getAudioTracks()[0]?.getSettings();
        dbg(`voice ${slot.n}: microphone on, ${st?.sampleRate ?? '?'} Hz, ${st?.channelCount ?? '?'} ch`);
      }
      if (ac.signal.aborted) return stopStream(slot);

      const chunks: Blob[] = [];
      const r = new MediaRecorder(slot.stream);
      slot.recorder = r;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onerror = (e) => dbg(`voice ${slot.n}: recorder error: ${String((e as unknown as { error?: unknown }).error ?? e)}`);
      r.onstop = () => {
        stopStream(slot);
        if (ac.signal.aborted) return;
        slot.el.rec.textContent = '● Record again';
        const rec = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
        dbg(`voice ${slot.n}: recorded ${chunks.length} chunks, ${describeBlob(rec)}`);
        setVoice(slot, rec);
        slot.el.info.textContent = 'Recorded ✓';
      };
      r.start();
      dbg(`voice ${slot.n}: recording, mimeType "${r.mimeType}"`);

      let s = 0;
      const show = () => (slot.el.info.innerHTML = `<span class="cc-recording">Recording… ${s}s</span>`);
      slot.el.rec.textContent = '■ Stop';
      show();
      slot.timer = window.setInterval(() => {
        s += 1;
        show();
        if (s >= MAX_RECORD_SECONDS && r.state === 'recording') r.stop();
      }, 1000);
    });
  }

  // ---------------------------------------------------------------- 3. speakers, tags, clean script
  const speakerLabels = () => [...BUILT_IN.map((b) => b.label), ...slots.map((s) => s.name)];

  function renderSpeakers() {
    ui.speakerbar.replaceChildren(
      ...BUILT_IN.map((b) => speakerButton(b.label, false)),
      ...slots.map((s) => speakerButton(s.name, !s.blob)),
    );
  }

  function speakerButton(label: string, missing: boolean) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.speaker = label;
    b.textContent = `${label}:`;
    if (missing) {
      b.classList.add('is-missing');
      b.title = 'No recording yet: add one in step 2 before generating.';
    }
    return b;
  }

  /** Start the line the cursor is on with "Label: ", replacing any existing speaker label. */
  function insertSpeaker(label: string) {
    const ta = ui.script;
    const v = ta.value;
    const lineStart = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
    const nl = v.indexOf('\n', lineStart);
    const lineEnd = nl === -1 ? v.length : nl;
    const line = v.slice(lineStart, lineEnd);
    const known = speakerLabels().map(escapeRe).join('|');
    const body = line.replace(new RegExp(`^\\s*(?:${known})\\s*:\\s*`, 'i'), '').replace(/^\s+/, '');
    const prefix = `${label}: `;
    ta.value = v.slice(0, lineStart) + prefix + body + v.slice(lineEnd);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = lineStart + prefix.length + (body ? body.length : 0);
    saveScript();
  }

  /** Insert a sound tag at the cursor, padded with spaces. */
  function insertTag(tag: string) {
    const ta = ui.script;
    const start = ta.selectionStart;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(ta.selectionEnd);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    const ins = pad + tag + (after && /^\s/.test(after) ? '' : ' ');
    ta.value = before + ins + after;
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + ins.length;
    saveScript();
  }

  // mousedown keeps the textarea's selection while clicking a button.
  for (const bar of [ui.speakerbar, ui.tagbar]) {
    on(bar, 'mousedown', (e) => {
      const t = e.target as HTMLElement;
      if (t.dataset.tag || t.dataset.speaker) e.preventDefault();
    });
  }
  on(ui.speakerbar, 'click', (e) => {
    const label = (e.target as HTMLElement).dataset.speaker;
    if (label) insertSpeaker(label);
  });
  on(ui.tagbar, 'click', (e) => {
    const tag = (e.target as HTMLElement).dataset.tag;
    if (tag) insertTag(tag);
  });

  on(ui.clean, 'click', () => {
    download(new Blob([cleanScript(ui.script.value) + '\n'], { type: 'text/plain' }), `script-${stamp()}.txt`);
  });

  renderSpeakers();

  // ---------------------------------------------------------------- 4. generate
  on(ui.generate, 'click', () => {
    const text = ui.script.value.trim();
    if (!text) return setStatus(ui.genStatus, 'Write or transcribe a script first.', true);

    return run(ui.generate, ui.genStatus, 'Generation failed', async () => {
      ui.result.hidden = true;
      ui.download.hidden = true;
      setStatus(
        ui.genStatus,
        'Generating… roughly as long as the audio itself, plus a minute or two if the back end was asleep.',
      );
      const speakers: Record<string, string> = {};
      BUILT_IN.forEach((b) => (speakers[b.label] = b.id));
      slots.forEach((s) => (speakers[s.name] = s.id));
      // Lines before the first speaker label: first uploaded voice, otherwise James.
      const fallback = slots.find((s) => s.blob)?.id ?? BUILT_IN[0].id;

      const fd = new FormData();
      fd.append('text', text);
      fd.append('speed', ui.speed.value);
      fd.append('speakers', JSON.stringify(speakers));
      fd.append('default_voice', fallback);
      for (const s of slots) {
        if (!s.blob) continue;
        const ext = (s.blob.type.split('/')[1] || 'webm').split(';')[0];
        const filename = s.blob instanceof File ? s.blob.name : `${s.id}.${ext}`;
        dbg(`generate: attaching ${s.id} as "${filename}", ${describeBlob(s.blob)}`);
        fd.append(s.id, s.blob, filename);
      }
      dbg(`generate: ${text.length} chars, speed ${ui.speed.value}, default voice ${fallback}`);
      const blob = await readBlob(await call('/generate', { method: 'POST', body: fd }));
      dbg(`generate: got MP3, ${describeBlob(blob)}`);

      if (resultUrl) dropUrl(resultUrl);
      resultUrl = objectUrl(blob);
      ui.result.src = resultUrl;
      ui.result.hidden = false;
      ui.download.href = resultUrl;
      ui.download.download = `listening-${stamp()}.mp3`;
      ui.download.hidden = false;
      setStatus(ui.genStatus, 'Done ✓');
      dbg('generate: player and download link shown');
    });
  });

  if (DEBUG) {
    for (const ev of ['loadedmetadata', 'canplay', 'error', 'stalled'] as const) {
      on(ui.result, ev, () =>
        dbg(`result audio: ${ev}${ev === 'error' ? ` (code ${ui.result.error?.code})` : ''}${
          ev === 'loadedmetadata' ? `, ${ui.result.duration.toFixed(1)}s long` : ''
        }`),
      );
    }
    slots.forEach((s) =>
      on(s.el.preview, 'loadedmetadata', () =>
        dbg(`voice ${s.n}: preview is ${Number.isFinite(s.el.preview.duration) ? s.el.preview.duration.toFixed(1) + 's' : 'unknown length'}`),
      ),
    );
    dbg('ready');
  }

  return {
    root,
    destroy() {
      ac.abort();
      debug.remove();
      for (const s of slots) {
        if (s.recorder?.state === 'recording') s.recorder.stop();
        stopStream(s);
        s.el.preview.removeAttribute('src');
      }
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
