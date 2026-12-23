import { useEffect, useRef, useState } from "react";
import "./Phonema.css";

const DEMO_MODE = true;
const API = import.meta.env.VITE_API_URL || "/api";

const trainingPhrases = [
  { id: "p1", text: "I would like some water." },
  { id: "p2", text: "Please help me." },
  { id: "p3", text: "I am ready to go." },
  { id: "p4", text: "I am hungry." },
  { id: "p5", text: "Thank you." },
  { id: "p6", text: "I need to use the bathroom." },
];

const TEXT_SIZE_MIN = 100;
const TEXT_SIZE_MAX = 160;
const TEXT_SIZE_STEP = 15;

class OfflineError extends Error {}

// Plain-language errors for users. Technical details go to the console.
function friendlyError(e) {
  console.error(e);
  if (e instanceof OfflineError) {
    return "Can't reach Phonema right now. Check your connection and try again.";
  }
  if (/^Server error|^Request failed/.test(e?.message || "")) {
    return "Something went wrong on our side. Please try again.";
  }
  return e?.message || "Something went wrong. Please try again.";
}

async function request(path, options = {}) {
  let response;

  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        // Skips ngrok's free-tier HTML warning page, which otherwise
        // breaks JSON parsing. Don't set Content-Type yourself with FormData.
        "ngrok-skip-browser-warning": "true",
        ...options.headers,
      },
    });
  } catch {
    // Network failure or CORS block
    throw new OfflineError("Could not reach the backend.");
  }

  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new Error(
          `Server error ${response.status}: ${text.slice(0, 300)}`
        );
      }
      throw new OfflineError(
        `Non-JSON reply (status ${response.status}): ${text.slice(0, 200)}`
      );
    }
  }

  if (!response.ok) {
    const detail = data?.detail;
    throw new Error(
      data?.message ||
        (typeof detail === "string"
          ? detail
          : detail
            ? JSON.stringify(detail)
            : `Request failed (${response.status}).`)
    );
  }

  return data;
}

async function toWav(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();

  const rate = 16000;
  const offline = new OfflineAudioContext(
    1,
    Math.ceil(decoded.duration * rate),
    rate
  );
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const audio = await offline.startRendering();
  const samples = audio.getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset, s) =>
    [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));

  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);

  samples.forEach((v, i) => {
    const s = Math.max(-1, Math.min(1, v));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  });

  return new Blob([view], { type: "audio/wav" });
}

/* ---------- Icons (decorative; every button also has a text label) ---------- */

function Icon({ className = "icon", children }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const MicIcon = (props) => (
  <Icon {...props}>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
  </Icon>
);

const SpeakerIcon = (props) => (
  <Icon {...props}>
    <path d="M11 5 6 9H3v6h3l5 4V5z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </Icon>
);

const HomeIcon = (props) => (
  <Icon {...props}>
    <path d="M3 11l9-8 9 8" />
    <path d="M5 10v10h5v-6h4v6h5V10" />
  </Icon>
);

const HelpIcon = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" />
    <path d="M12 17h.01" />
  </Icon>
);

const CheckIcon = (props) => (
  <Icon {...props}>
    <path d="M5 12l4 4L19 6" />
  </Icon>
);

const UserIcon = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </Icon>
);

const FlagIcon = (props) => (
  <Icon {...props}>
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </Icon>
);

const GearIcon = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Icon>
);

const UndoIcon = (props) => (
  <Icon {...props}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
);

const ExpandIcon = (props) => (
  <Icon {...props}>
    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
  </Icon>
);

function StarIcon({ filled = false, className = "icon" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
    </svg>
  );
}

const ClockIcon = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icon>
);

const ListIcon = (props) => (
  <Icon {...props}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" />
    <circle cx="4.5" cy="12" r="1" />
    <circle cx="4.5" cy="18" r="1" />
  </Icon>
);

// The × button in the top-right corner of pages and popups.
function CloseButton({
  onClick,
  label = "Close",
  disabled = false,
  primary = false,
}) {
  return (
    <button
      type="button"
      className="close-x"
      data-primary={primary ? "true" : undefined}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon>
        <path d="M6 6l12 12M18 6 6 18" />
      </Icon>
    </button>
  );
}

const KeyboardIcon = (props) => (
  <Icon {...props}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
  </Icon>
);

// Small "Space" key badge on the button that the Space bar presses.
// Hidden on touch screens (see .key-hint in the CSS).
function KeyHint({ show = true, label = "Space" }) {
  if (!show) return null;
  return (
    <kbd className="key-hint" aria-hidden="true">
      {label}
    </kbd>
  );
}

/* ---------- Popup ---------- */

function Popup({ title, children, onClose, actions }) {
  const ref = useRef(null);
  const titleRef = useRef(null);

  useEffect(() => {
    const dialog = ref.current;

    if (!dialog.open) dialog.showModal();

    // Start at the top of the popup. Focusing the title (not the button at
    // the bottom) stops the popup from opening scrolled to the end.
    dialog.scrollTop = 0;
    titleRef.current?.focus();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="popup-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <CloseButton onClick={onClose} />
      <h2 id="popup-title" ref={titleRef} tabIndex={-1}>
        {title}
      </h2>
      <div className="popup-text">{children}</div>
      <div className="popup-actions">{actions}</div>
    </dialog>
  );
}

/* ---------- Recorder ---------- */

function Recorder({
  onRecorded,
  onPhase,
  disabled = false,
  autoFocus = false,
  showPlayback = true,
  idleText = "",
  readyText = "Recording done.",
  silenceSeconds = 0,
  keyHint = false,
  actions,
}) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");

  const recorder = useRef(null);
  const stream = useRef(null);
  const mounted = useRef(false);
  const button = useRef(null);
  const ring = useRef(null);
  const monitor = useRef(null);
  const callbacks = useRef({ onRecorded, onPhase });

  callbacks.current = { onRecorded, onPhase };

  useEffect(() => {
    mounted.current = true;

    if (autoFocus) button.current?.focus();

    return () => {
      mounted.current = false;
      stopMonitor();

      if (recorder.current?.state === "recording") {
        recorder.current.stop();
      }

      stream.current?.getTracks().forEach((track) => track.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  // After "Record again", the button that was pressed disappears. Put focus
  // on the Stop button so keyboard and switch users don't lose their place.
  useEffect(() => {
    if (
      status === "permission" &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      button.current?.focus();
    }
  }, [status]);

  function changePhase(value) {
    setStatus(value);
    callbacks.current.onPhase(value);
  }

  // Watches the microphone while recording. A soft ring around the mic
  // grows with the person's voice, so they can see they're being heard.
  //
  // Auto-stop is calm on purpose: there is no countdown and nothing on
  // screen changes while they pause. It only stops once they have spoken
  // for a bit and then been quiet for the whole of `silenceSeconds`.
  function startMonitor(input) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;

    const ctx = new Ctx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(input).connect(analyser);

    const data = new Float32Array(analyser.fftSize);
    const startedAt = performance.now();

    let smooth = 0; // smoothed loudness, so nothing jitters
    let noise = null; // background noise level, learned as we go
    let spokenMs = 0; // how long they've talked in total
    let quietSince = null;
    let lastTick = startedAt;

    const tick = () => {
      const now = performance.now();
      const dt = now - lastTick;
      lastTick = now;

      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);

      smooth = smooth * 0.85 + rms * 0.15;

      // Ring size: -60 dB is resting, -10 dB is biggest.
      const db = 20 * Math.log10(smooth || 1e-8);
      const level = Math.min(1, Math.max(0, (db + 60) / 50));
      if (ring.current) {
        ring.current.style.transform = `scale(${1 + level * 0.6})`;
        ring.current.style.opacity = String(0.25 + level * 0.5);
      }

      // Background noise level. It follows the room down quickly, but only
      // creeps up during near-silence, never while someone is talking, so
      // soft speech is never mistaken for background noise.
      if (noise === null) noise = smooth;
      else if (smooth < noise) noise = noise * 0.9 + smooth * 0.1;
      else if (smooth < noise * 3) noise += (smooth - noise) * 0.002;

      // "Quiet" means close to the room's background noise. Any sound above
      // that, even very soft or breathy speech, keeps the recording going.
      const quiet = smooth < Math.max(noise * 1.8, 0.002);
      const speaking = smooth > Math.max(noise * 3, 0.004);

      if (speaking) spokenMs += dt;

      if (!quiet) quietSince = null;
      else if (quietSince === null) quietSince = now;

      if (
        silenceSeconds > 0 &&
        spokenMs > 800 && // they've actually said something
        now - startedAt > 2000 && // never in the first 2 seconds
        quietSince !== null &&
        (now - quietSince) / 1000 >= silenceSeconds
      ) {
        stop();
        return;
      }

      monitor.current.raf = requestAnimationFrame(tick);
    };

    monitor.current = { ctx, raf: requestAnimationFrame(tick) };
  }

  function stopMonitor() {
    if (monitor.current) {
      cancelAnimationFrame(monitor.current.raf);
      monitor.current.ctx.close().catch(() => {});
      monitor.current = null;
    }
  }

  async function start() {
    setError("");
    window.speechSynthesis?.cancel();
    changePhase("permission");

    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder
      ) {
        throw new Error(
          "Recording isn't available in this browser. Try Chrome, Edge or Safari."
        );
      }

      const input = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      if (!mounted.current) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }

      stream.current = input;

      const media = new MediaRecorder(input);
      const chunks = [];
      let failed = false;

      recorder.current = media;

      media.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };

      media.onerror = () => {
        failed = true;
        stopMonitor();
        input.getTracks().forEach((track) => track.stop());

        if (mounted.current) {
          setError("Recording failed. Please try again.");
          changePhase("idle");
        }
      };

      media.onstop = () => {
        stopMonitor();
        input.getTracks().forEach((track) => track.stop());

        if (!mounted.current || failed) return;

        const audio = new Blob(chunks, {
          type: media.mimeType,
        });

        if (!audio.size) {
          setError("No sound was recorded. Please try again.");
          changePhase("idle");
          return;
        }

        setUrl(URL.createObjectURL(audio));
        changePhase("ready");
        callbacks.current.onRecorded(audio);
      };

      media.start();
      changePhase("recording");
      startMonitor(input);
    } catch (e) {
      stream.current?.getTracks().forEach((track) => track.stop());

      if (mounted.current) {
        setError(
          e?.name === "NotAllowedError"
            ? "Phonema needs your microphone. Allow microphone access in your browser, then try again."
            : e.message || "Couldn't start the microphone."
        );
        changePhase("idle");
      }
    }
  }

  function stop() {
    if (recorder.current?.state !== "recording") return;
    stopMonitor();
    changePhase("stopping");
    recorder.current.stop();
  }

  const pending = status === "permission" || status === "stopping";
  const recording = status === "recording";
  const ready = status === "ready";

  const statusText = recording
    ? "Listening…"
    : status === "permission"
      ? "Waiting for the microphone…"
      : status === "stopping"
        ? "Saving your recording…"
        : ready
          ? readyText
          : idleText;

  return (
    <div className="recorder">
      {!ready && (
        <div className={recording ? "mic-wrap live" : "mic-wrap"}>
          {recording && <span ref={ring} className="mic-ring" aria-hidden="true" />}
          <MicIcon className="microphone" />
        </div>
      )}

      {statusText && (
        <p role="status" className="recorder-status">
          {statusText}
        </p>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {ready && showPlayback && url && (
        <div className="playback">
          <audio controls src={url} aria-label="Listen to your recording" />
        </div>
      )}

      {ready ? (
        actions ? (
          actions({ recordAgain: start })
        ) : (
          <button onClick={start}>Record again</button>
        )
      ) : (
        // One button that changes its label, so focus stays put between
        // Start and Stop.
        <button
          ref={button}
          className={recording ? "record-button stop" : "record-button"}
          data-primary={pending ? undefined : "true"}
          aria-keyshortcuts={keyHint ? "Space" : undefined}
          disabled={disabled && !recording}
          aria-disabled={pending || undefined}
          onClick={() => {
            if (pending) return;
            if (recording) stop();
            else start();
          }}
        >
          <MicIcon />
          {recording
            ? "Stop recording"
            : pending
              ? "Please wait…"
              : "Start recording"}
          <KeyHint show={keyHint && !pending} />
        </button>
      )}
    </div>
  );
}


/* ---------- How Phonema works: three short steps ---------- */

function HowItWorks() {
  return (
    <ol className="steps" aria-label="How Phonema works">
      <li>
        <span className="step-icon" aria-hidden="true">
          <ListIcon />
        </span>
        <span>
          <strong>Record your phrases</strong>
          <span>So Phonema learns your voice.</span>
        </span>
      </li>
      <li>
        <span className="step-icon" aria-hidden="true">
          <MicIcon />
        </span>
        <span>
          <strong>Say a phrase</strong>
          <span>Phonema shows what it heard.</span>
        </span>
      </li>
      <li>
        <span className="step-icon" aria-hidden="true">
          <SpeakerIcon />
        </span>
        <span>
          <strong>Tap the right one</strong>
          <span>Phonema says it out loud.</span>
        </span>
      </li>
    </ol>
  );
}

/* ---------- Full-screen phrase ("Show on screen") ---------- */

function ShowScreen({ text, onClose, onSpeak }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="show-screen"
      aria-label="Phrase shown on screen"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <CloseButton onClick={onClose} />
      <p className="show-text">{text}</p>

      <div className="show-actions">
        <button className="secondary" onClick={onSpeak}>
          <SpeakerIcon />
          Say it
        </button>
        <button autoFocus data-primary="true" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}

/* ---------- Saved settings and session (this browser only) ---------- */

const SETTINGS_KEY = "phonema-settings";
const SESSION_KEY = "phonema-session";

// Recording stops by itself after this many seconds of quiet. Long enough
// for natural pauses in dysarthric speech; the Stop button always works too.
const AUTO_STOP_SECONDS = 5;

const THEMES = [
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
  { label: "High contrast", value: "contrast" },
];

const MAX_RECENT = 3;

const SPEEDS = [
  { label: "Slower", rate: 0.7 },
  { label: "Normal", rate: 0.9 },
  { label: "Faster", rate: 1.1 },
];

function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || null;
  } catch {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked; things just won't be remembered.
  }
}

function loadSettings() {
  const saved = readJSON(SETTINGS_KEY) || {};

  // First visit: follow the device's own contrast / dark mode setting.
  let deviceTheme = "light";
  try {
    if (window.matchMedia("(prefers-contrast: more)").matches) {
      deviceTheme = "contrast";
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      deviceTheme = "dark";
    }
  } catch {
    // ignore
  }

  const oldTheme =
    saved.highContrast === true ? "contrast" : saved.highContrast === false ? "light" : null;

  const size = Number(saved.textSize);

  return {
    textSize:
      size >= TEXT_SIZE_MIN && size <= TEXT_SIZE_MAX ? size : TEXT_SIZE_MIN,
    // "light" | "dark" | "contrast"
    theme: saved.theme ?? oldTheme ?? deviceTheme,
    voiceURI: saved.voiceURI ?? "",
    rate: saved.rate ?? 0.9,
    guardTaps: saved.guardTaps ?? true,
    // Version 3: keyboard shortcuts are switched back on once for everyone.
    spaceBar: saved.v >= 3 ? saved.spaceBar ?? true : true,
    v: 3,
  };
}

export default function App() {
  // Restore a saved session from this browser, if there is one.
  const restored = useRef(readJSON(SESSION_KEY)).current;
  const hasRestored = Boolean(restored?.user);

  const [page, setPage] = useState(hasRestored ? "home" : "notice");
  const [user, setUser] = useState(hasRestored ? restored.user : null);
  const [username, setUsername] = useState("");
  const [isDemoSession, setIsDemoSession] = useState(
    hasRestored ? Boolean(restored.isDemoSession) : false
  );
  const [hideDemoNotice, setHideDemoNotice] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // popup = "guide" | "finished" | "switch" | "quit" | "restart" | null
  const [popup, setPopup] = useState(null);
  const [agreed, setAgreed] = useState(hasRestored);

  const [phrases, setPhrases] = useState(
    hasRestored ? restored.phrases || [] : []
  );
  const [index, setIndex] = useState(hasRestored ? restored.index || 0 : 0);
  const [session, setSession] = useState(
    hasRestored ? restored.session || null : null
  );
  const [inProgress, setInProgress] = useState(
    hasRestored ? Boolean(restored.inProgress) : false
  );

  const [repeats, setRepeats] = useState(hasRestored ? restored.repeats || 1 : 1);
  const [gender, setGender] = useState(hasRestored ? restored.gender || "" : "");
  const [customPhrases, setCustomPhrases] = useState(
    hasRestored ? restored.customPhrases || [] : []
  );
  const [customInput, setCustomInput] = useState("");
  const [enrolled, setEnrolled] = useState(
    hasRestored ? restored.enrolled || [] : []
  );

  const [blob, setBlob] = useState(null);
  const [phase, setPhase] = useState("idle");
  const [version, setVersion] = useState(0);

  const [modelStatus, setModelStatus] = useState(
    hasRestored ? restored.modelStatus || "none" : "none"
  );
  const [choices, setChoices] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showText, setShowText] = useState(null);

  // Favorites and recently said phrases (saved with the profile).
  const [favorites, setFavorites] = useState(
    hasRestored ? restored.favorites || [] : []
  );
  const [recent, setRecent] = useState(hasRestored ? restored.recent || [] : []);

  const [settings, setSettings] = useState(loadSettings);
  const [voices, setVoices] = useState([]);

  const heading = useRef(null);
  const settingsReturn = useRef("home");
  const speaking = useRef(null); // the phrase being spoken right now

  // The last saved recording waits here before it is uploaded, so "Redo the
  // last phrase" can replace it without the backend needing a delete.
  const pending = useRef(null);
  // Which phrase numbers have already been uploaded (prevents duplicates).
  const uploaded = useRef(new Set());

  const textSize = settings.textSize;

  const captureActive = ["recording", "permission", "stopping"].includes(
    phase
  );

  // Home shows the big record button once there's a voice profile.
  // The demo can try it straight away (its matches are examples).
  const canTestSpeech =
    isDemoSession || modelStatus === "submitted" || modelStatus === "ready";

  function updateSettings(changes) {
    setSettings((s) => ({ ...s, ...changes }));
  }

  /* ----- Effects ----- */

  // New page: start at the top, and move focus to the page heading.
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [page]);


  useEffect(() => {
    window.speechSynthesis?.cancel();
    return () => window.speechSynthesis?.cancel();
  }, [page, index]);

  // Apply and remember settings.
  useEffect(() => {
    // 112.5% of the browser's default size matches the 18px base look,
    // and still respects the browser's own font setting.
    document.documentElement.style.fontSize = `${(settings.textSize * 112.5) / 100}%`;
    const root = document.documentElement;
    root.classList.toggle("high-contrast", settings.theme === "contrast");
    root.classList.toggle("dark", settings.theme === "dark");
    writeJSON(SETTINGS_KEY, settings);
  }, [settings]);

  // Remember the session in this browser so people can take a break and
  // come back. Only recordings that were already uploaded count.
  useEffect(() => {
    if (!user) {
      writeJSON(SESSION_KEY, null);
      return;
    }

    writeJSON(SESSION_KEY, {
      user,
      isDemoSession,
      modelStatus,
      enrolled,
      gender,
      repeats,
      customPhrases,
      inProgress,
      phrases,
      session,
      favorites,
      recent,
      // A recording waiting in `pending` isn't uploaded yet, so a reload
      // resumes from that phrase.
      index: pending.current ? pending.current.index : index,
    });
  }, [
    user,
    isDemoSession,
    modelStatus,
    enrolled,
    gender,
    repeats,
    customPhrases,
    inProgress,
    phrases,
    session,
    index,
    favorites,
    recent,
  ]);

  // Load the voices this device can speak with.
  useEffect(() => {
    if (!window.speechSynthesis) return;

    function load() {
      const all = window.speechSynthesis.getVoices();
      const english = all.filter((v) => v.lang?.toLowerCase().startsWith("en"));
      setVoices(english.length ? english : all);
    }

    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () =>
      window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);

  // Ignore a second button press that comes right after the first one
  // (tremor or spasms can cause accidental double taps).
  useEffect(() => {
    if (!settings.guardTaps) return;

    let last = 0;

    function onClick(e) {
      if (!e.target.closest?.("button")) return;

      const now = performance.now();

      if (now - last < 600) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      last = now;
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [settings.guardTaps]);

  // Keyboard: Space presses the main button on whatever is on screen
  // (marked data-primary), so someone can go through everything with one
  // key. 1, 2 and 3 pick a match on the speech page. If someone has tabbed
  // to a different button, Space presses that one, as usual.
  useEffect(() => {
    if (!settings.spaceBar) return;

    // Was the current focus reached with the keyboard (Tab / arrow keys)?
    // Only counts when the key actually moved focus to another control,
    // so scrolling the page with the arrow keys doesn't count.
    let movedByKeyboard = false;
    let navKeyAt = 0;

    function onNavKey(e) {
      if (e.key === "Tab" || e.key.startsWith("Arrow")) {
        navKeyAt = performance.now();
      }
    }

    function onFocusIn() {
      movedByKeyboard = performance.now() - navKeyAt < 300;
    }

    function onPointer() {
      movedByKeyboard = false;
      navKeyAt = 0;
    }

    function onKey(e) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

      const focused = document.activeElement;

      // Typing in a text box: leave every key alone. (Checkboxes and radio
      // buttons are handled below, like buttons.)
      const isTickBox =
        focused?.tagName === "INPUT" &&
        (focused.type === "checkbox" || focused.type === "radio");
      if (
        !isTickBox &&
        focused?.closest?.("input, textarea, select, [contenteditable]")
      ) {
        return;
      }

      const dialog = document.querySelector("dialog[open]");

      // Number keys press whatever shows that number on screen
      // (matches 1-3, or options like Female = 1, Male = 2).
      if (/^[1-9]$/.test(e.key)) {
        const numbered = (dialog || document).querySelector(
          `[data-key="${e.key}"]`
        );
        if (numbered && !numbered.disabled) {
          e.preventDefault();
          numbered.click();
        }
        return;
      }

      if (e.key !== " ") return;

      // Only someone who moved here with Tab gets the usual behaviour (Space
      // presses or ticks what they're on). After a mouse click, Space goes
      // to the main button instead, so a clicked checkbox doesn't untick.
      const tabbedElsewhere =
        movedByKeyboard &&
        focused?.closest?.("button, summary, a, audio, input") &&
        focused.dataset?.primary !== "true";
      if (tabbedElsewhere) return;

      const target = (dialog || document).querySelector('[data-primary="true"]');
      if (!target || target.disabled) return;

      e.preventDefault();
      target.click();
    }

    window.addEventListener("keydown", onNavKey, true);
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onNavKey, true);
      window.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [settings.spaceBar]);

  // On the speech page, look for matches as soon as a recording is ready.
  useEffect(() => {
    if (page === "home" && blob && phase === "ready") findMatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, blob, phase]);


  /* ----- Navigation ----- */

  function navigate(next) {
    setError("");
    setBlob(null);
    setPhase("idle");
    setChoices([]);
    setSelected(null);
    setVersion((value) => value + 1);
    setPage(next);
    setPopup(null);
  }

  // Settings and Instructions open on top of wherever you are, and the ×
  // takes you back there.
  function openPage(name) {
    if (page !== "settings" && page !== "instructions") {
      settingsReturn.current = page;
    }
    navigate(name);
  }

  function closePage() {
    navigate(settingsReturn.current || (user ? "home" : "notice"));
  }

  function changeTextSize(step) {
    setSettings((s) => ({
      ...s,
      textSize: Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, s.textSize + step)),
    }));
  }

  /* ----- Profile ----- */

  function authenticate(e) {
    e.preventDefault();

    const profileName = username.trim();

    if (!profileName) {
      setError("Please type a profile name.");
      return;
    }

    setUser({ username: profileName });
    setIsDemoSession(false);
    setModelStatus("none");
    navigate("home");
  }

  function startDemo() {
    setUser({ username: "Demo" });
    setIsDemoSession(true);
    setModelStatus("none");
    navigate("home");
    setHideDemoNotice(false);
  }

  function logout() {
    pending.current = null;
    uploaded.current = new Set();
    setUser(null);
    setIsDemoSession(false);
    setUsername("");
    setModelStatus("none");
    setPhrases([]);
    setIndex(0);
    setSession(null);
    setInProgress(false);
    setCustomPhrases([]);
    setCustomInput("");
    setEnrolled([]);
    setGender("");
    setRepeats(1);
    setFavorites([]);
    setRecent([]);
    navigate("account");
  }

  /* ----- Speaking ----- */

  function speak(text, rate = settings.rate) {
    if (!text) return;

    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setError("This browser can't speak text out loud.");
      return;
    }

    const synth = window.speechSynthesis;
    const speech = new SpeechSynthesisUtterance(text);
    const voice = voices.find((v) => v.voiceURI === settings.voiceURI);

    if (voice) {
      speech.voice = voice;
      speech.lang = voice.lang;
    } else {
      speech.lang = "en-US";
    }

    speech.rate = rate;

    speech.onerror = (event) => {
      if (event.error !== "canceled" && event.error !== "interrupted") {
        setError("Couldn't play the sound. Check your volume and try again.");
      }
    };

    // Chrome workarounds:
    // - keep a reference, or Chrome can drop the speech before it plays
    // - if something is already speaking, cancel it and wait a moment;
    //   speaking straight after cancel() is sometimes silently ignored
    // - resume(), in case Chrome left speech paused
    speaking.current = speech;
    synth.resume();

    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(() => synth.speak(speech), 100);
    } else {
      synth.speak(speech);
    }
  }

  function hearPhrase() {
    // A little slower than normal, so it's easy to copy.
    speak(phrases[index]?.text, Math.max(0.5, settings.rate - 0.1));
  }

  /* ----- Setting up and recording phrases ----- */

  function train() {
    if (!user?.username) {
      setError("Choose a profile name first.");
      return;
    }

    // Recordings are only kept for a short time, so updating means
    // starting the recordings again. Say so first.
    if (modelStatus !== "none" || inProgress) {
      setPopup("restart");
      return;
    }

    navigate("setup");
  }

  function addCustomPhrase(e) {
    e.preventDefault();

    const text = customInput.trim().replace(/\s+/g, " ");

    if (!text) return;

    const existing = [...trainingPhrases, ...customPhrases].map((p) =>
      p.text.toLowerCase()
    );

    if (existing.includes(text.toLowerCase())) {
      setError("That phrase is already in the list.");
      return;
    }

    if (customPhrases.length >= 10) {
      setError("You can add up to 10 of your own phrases.");
      return;
    }

    setError("");
    setCustomPhrases((list) => [...list, { id: `c${Date.now()}`, text }]);
    setCustomInput("");
  }

  function removeCustomPhrase(id) {
    setCustomPhrases((list) => list.filter((p) => p.id !== id));
  }

  function beginRecording() {
    const all = [...trainingPhrases, ...customPhrases];

    // Record round by round: every phrase once, then every phrase again.
    const queue = Array.from({ length: repeats }, (_, t) =>
      all.map((p) => ({
        id: `${p.id}-${t + 1}`,
        text: p.text,
        take: t + 1,
        takes: repeats,
      }))
    ).flat();

    pending.current = null;
    uploaded.current = new Set();
    setSession(`recordings-${Date.now()}`);
    setPhrases(queue);
    setIndex(0);
    setInProgress(true);
    navigate("training");
  }

  async function upload(item) {
    if (isDemoSession || uploaded.current.has(item.index)) return;

    const form = new FormData();
    form.append("user_id", user.username);
    form.append("voice", gender);
    form.append("phrase", item.text);
    form.append("audio", await toWav(item.blob), "recording.wav");

    await request("/enroll", { method: "POST", body: form });
    uploaded.current.add(item.index);
  }

  // Upload whatever is waiting, start training, and go home.
  async function finishTraining(count) {
    if (pending.current) {
      await upload(pending.current);
      pending.current = null;
    }

    if (!isDemoSession && count > 0) {
      const body = new URLSearchParams();
      body.set("user_id", user.username);
      await request("/train", { method: "POST", body });
    }

    const counts = {};
    phrases.slice(0, count).forEach((p) => {
      counts[p.text] = (counts[p.text] || 0) + 1;
    });

    setEnrolled(Object.entries(counts).map(([text, takes]) => ({ text, takes })));
    setModelStatus(isDemoSession ? "demo" : "submitted");
    setInProgress(false);
    navigate("home");
    setPopup("finished");
  }

  // Save the current recording. The one before it gets uploaded now; this
  // one waits until the next save, so it can still be redone.
  async function savePhrase() {
    if (!blob || phase !== "ready") return;

    const isLast = index + 1 === phrases.length;

    setBusy(true);
    setError("");

    try {
      if (pending.current && pending.current.index !== index) {
        await upload(pending.current);
      }

      pending.current = { index, text: phrases[index].text, blob };

      if (isLast) {
        await finishTraining(index + 1);
      } else {
        setIndex((value) => value + 1);
        setBlob(null);
        setPhase("idle");
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  // "Redo the last phrase": drop the waiting recording and go back one.
  function redoLast() {
    pending.current = null;
    setError("");
    setBlob(null);
    setPhase("idle");
    setIndex((value) => Math.max(0, value - 1));
  }

  // "Finish early": end training at any point and keep what's saved.
  async function quitTraining() {
    setPopup(null);

    const hasUnsaved = blob && phase === "ready";

    if (!hasUnsaved && index === 0) {
      // Nothing saved: go home, the old profile stays as it was.
      pending.current = null;
      setInProgress(false);
      navigate("home");
      return;
    }

    setBusy(true);
    setError("");

    try {
      if (hasUnsaved) {
        if (pending.current && pending.current.index !== index) {
          await upload(pending.current);
        }
        pending.current = { index, text: phrases[index].text, blob };
        await finishTraining(index + 1);
      } else {
        await finishTraining(index);
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  /* ----- Speech recognition ----- */

  async function findMatches() {
    if (!blob || phase !== "ready") return;

    setBusy(true);
    setError("");
    setSelected(null);
    setChoices([]);

    try {
      let data;

      if (isDemoSession) {
        data = {
          candidates: [...trainingPhrases, ...customPhrases].map((p, i) => ({
            id: `d${i}`,
            text: p.text,
          })),
        };
      } else {
        const form = new FormData();

        form.append("user_id", user.username);
        form.append("audio", await toWav(blob), "recording.wav");

        data = await request("/predict", {
          method: "POST",
          body: form,
        });

        console.log("Prediction API response:", data);
      }

      if (Array.isArray(data?.predictions)) {
        data = {
          candidates: [...data.predictions]
            .sort((a, b) => b.confidence - a.confidence)
            .map((p, i) => ({
              id: `m${i}`,
              text: p.phrase,
              confidence: p.confidence,
            })),
        };
      }

      if (!Array.isArray(data?.candidates)) {
        console.error("Unexpected /predict response:", data);
        throw new Error("Something went wrong reading the result. Please try again.");
      }

      const candidates = data.candidates.slice(0, 3);

      if (
        candidates.some(
          (candidate) =>
            !candidate ||
            typeof candidate.text !== "string" ||
            candidate.id == null
        )
      ) {
        console.error("Unexpected /predict candidates:", data);
        throw new Error("Something went wrong reading the result. Please try again.");
      }

      setChoices(candidates);

      if (!candidates.length) {
        setError("No matches were found. Please record again.");
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  // Tapping a match says it out loud. Tapping it again repeats it.
  function choose(candidate) {
    setError("");
    setSelected(candidate.id);
    sayPhrase(candidate.text);
  }

  // Say a phrase and remember it in Recent.
  function sayPhrase(text) {
    speak(text);
    setRecent((list) =>
      [text, ...list.filter((t) => t !== text)].slice(0, MAX_RECENT)
    );
  }

  function toggleFavorite(text) {
    setFavorites((list) =>
      list.includes(text) ? list.filter((t) => t !== text) : [...list, text]
    );
  }

  function handlePhase(value) {
    setPhase(value);

    if (value === "permission" || value === "recording") {
      setBlob(null);
      setChoices([]);
      setSelected(null);
      setError("");
    }
  }

  const current = phrases[index];
  const isLastPhrase = index + 1 === phrases.length;
  const selectedChoice = choices.find((c) => c.id === selected) || null;
  const allPhrases = enrolled.length
    ? enrolled.map((p) => p.text)
    : [...trainingPhrases, ...customPhrases].map((p) => p.text);
  const recentToShow = recent.filter((t) => !favorites.includes(t));

  // One row in Quick phrases: tap the phrase to say it, tap the star to
  // add or remove it from Favorites.
  function quickRow(text) {
    const isFavorite = favorites.includes(text);

    return (
      <li key={text} className="quick-row">
        <button
          className="secondary quick-say"
          disabled={captureActive}
          onClick={() => sayPhrase(text)}
        >
          <SpeakerIcon />
          <span className="quick-text">{text}</span>
        </button>

        <button
          className={isFavorite ? "fav-toggle on" : "fav-toggle"}
          aria-pressed={isFavorite}
          aria-label={
            isFavorite
              ? `Remove "${text}" from favorites`
              : `Add "${text}" to favorites`
          }
          onClick={() => toggleFavorite(text)}
        >
          <StarIcon filled={isFavorite} />
        </button>
      </li>
    );
  }

  // Recordings kept if training stops now (includes one just recorded).
  const savedCount = index + (blob && phase === "ready" ? 1 : 0);

  const canRedo =
    page === "training" &&
    pending.current?.index === index - 1 &&
    phase === "idle" &&
    !busy;

  return (
    <main className={`app-shell page-${page}`}>
      {/* Top row: logo and text size. Both use fixed pixel sizes, so they
          stay the same size and in the same place at every text size. */}
      <header className="top-row">
        <h1 className="brand">
          {user ? (
            <button
              type="button"
              className="brand-button"
              aria-label="Phonema, go to home"
              disabled={busy || captureActive}
              onClick={() => navigate("home")}
            >
              <img src={`${import.meta.env.BASE_URL}FinalPhonema.png`} alt="" className="brand-logo" />
            </button>
          ) : (
            <img src={`${import.meta.env.BASE_URL}FinalPhonema.png`} alt="Phonema" className="brand-logo" />
          )}
        </h1>

        <div className="text-size" role="group" aria-labelledby="text-size-label">
          <span id="text-size-label" className="text-size-label">
            Text size
          </span>

          <button
            type="button"
            className="secondary"
            aria-disabled={textSize <= TEXT_SIZE_MIN || undefined}
            onClick={() => changeTextSize(-TEXT_SIZE_STEP)}
          >
            <span className="ts-a small" aria-hidden="true">A</span>
            Smaller
          </button>

          <span className="ts-value" aria-live="polite">
            {textSize}%
          </span>

          <button
            type="button"
            className="secondary"
            aria-disabled={textSize >= TEXT_SIZE_MAX || undefined}
            onClick={() => changeTextSize(TEXT_SIZE_STEP)}
          >
            <span className="ts-a big" aria-hidden="true">A</span>
            Bigger
          </button>
        </div>
      </header>

      <div className="nav-row">
        <nav aria-label="Main">
          {user && page !== "home" && (
            <button
              disabled={busy || captureActive}
              onClick={() => navigate("home")}
            >
              <HomeIcon />
              Home
            </button>
          )}

          {user && page !== "setup" && page !== "training" && (
            <button
              className="secondary"
              disabled={busy || captureActive}
              onClick={train}
            >
              <ListIcon />
              Voice profile
            </button>
          )}

          {page !== "settings" && (
            <button
              className="secondary"
              disabled={busy || captureActive}
              onClick={() => openPage("settings")}
            >
              <GearIcon />
              Settings
            </button>
          )}

          {page !== "instructions" && (
            <button
              className="secondary"
              disabled={busy || captureActive}
              onClick={() => openPage("instructions")}
            >
              <HelpIcon />
              Instructions
            </button>
          )}

          {user && (
            <button
              className="secondary"
              disabled={busy || captureActive}
              onClick={() => setPopup("switch")}
            >
              <UserIcon />
              Change profile
            </button>
          )}
        </nav>
      </div>

      {isDemoSession && page !== "account" && !hideDemoNotice && (
        <div className="demo-notice">
          <p>
            <strong>Demo:</strong> nothing is uploaded and matches are examples.
          </p>

          <button
            type="button"
            className="dismiss-demo"
            aria-label="Close demo message"
            onClick={() => setHideDemoNotice(true)}
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="error page-error">
          {error}
        </p>
      )}

      {page === "notice" && (
        <section className="card notice-card">
          <h2 ref={heading} tabIndex={-1}>
            Welcome to Phonema
          </h2>

          <h3>Before you begin</h3>

          <ul className="notice-list">
            <li>Your recordings are used to train our speech model.</li>
            <li>
              Recordings are only kept for a short time. Updating your profile
              later means recording your phrases again.
            </li>
            <li>
              There are no accounts. You can't view or delete recordings
              afterwards.
            </li>
            <li>
              Your voice type (female or male) is sent with your recordings to
              help the model.
            </li>
            <li>Please don't use your real name as your profile name.</li>
          </ul>

          <label className="option">
            <input
              type="checkbox"
              data-primary={!agreed ? "true" : undefined}
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span>
              <strong>I understand and agree.</strong>
            </span>
            <KeyHint show={settings.spaceBar && !agreed} />
          </label>

          <button
            data-primary="true"
            disabled={!agreed}
            onClick={() => navigate("account")}
          >
            Continue
            <KeyHint show={settings.spaceBar && agreed} />
          </button>

          {DEMO_MODE && (
            <button className="secondary" onClick={startDemo}>
              Try the demo (nothing is uploaded)
            </button>
          )}
        </section>
      )}

      {page === "account" && (
        <section className="card">
          <h2>Choose a profile name</h2>

          <form onSubmit={authenticate}>
            <label htmlFor="profile-name">Profile name</label>

            {/* Focus starts here so people can type straight away */}
            <input
              ref={heading}
              id="profile-name"
              name="profile-name"
              required
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />

            <button data-primary="true" disabled={busy}>
              Continue
              <KeyHint
                show={settings.spaceBar && Boolean(username.trim())}
                label="Enter"
              />
            </button>
          </form>

          {DEMO_MODE && (
            <button className="secondary" disabled={busy} onClick={startDemo}>
              Try the demo (nothing is uploaded)
            </button>
          )}
        </section>
      )}

      {page === "home" && !canTestSpeech && (
        <section className="card start-card">
          <h2 ref={heading} tabIndex={-1}>
            Welcome, {user?.username}
          </h2>

          {inProgress && phrases.length > 0 ? (
            <button
              className="home-action resume-action"
              data-primary="true"
              disabled={busy}
              onClick={() => navigate("training")}
            >
              <MicIcon className="action-icon" />
              <span className="action-title">Continue recording</span>
              <span className="action-description">
                Phrase {index + 1} of {phrases.length}
              </span>
            </button>
          ) : (
            <button
              className="home-action"
              data-primary="true"
              disabled={busy}
              onClick={train}
            >
              <ListIcon className="action-icon" />
              <span className="action-title">Set up your voice profile</span>
              <span className="action-description">
                Record a few phrases so Phonema can learn your voice.
              </span>
            </button>
          )}
        </section>
      )}

      {page === "home" && canTestSpeech && (
        <section className="card speak-card">
          <h2 ref={heading} tabIndex={-1}>
            Say a phrase
          </h2>

          {inProgress && phrases.length > 0 && (
            <button
              className="secondary resume-inline"
              disabled={busy || captureActive}
              onClick={() => navigate("training")}
            >
              <ListIcon />
              Continue recording your phrases (phrase {index + 1} of{" "}
              {phrases.length})
            </button>
          )}

          <Recorder
            key={version}
            autoFocus
            silenceSeconds={AUTO_STOP_SECONDS}
            keyHint={settings.spaceBar}
            disabled={busy}
            showPlayback={false}
            onPhase={handlePhase}
            onRecorded={setBlob}
            readyText={
              busy
                ? "Finding matches…"
                : choices.length
                  ? "Tap the one you meant:"
                  : "Recording done."
            }
            actions={({ recordAgain }) => (
              <>
                {choices.length > 0 && (
                  <div className="matches">
                    <ul className="match-list">
                      {choices.map((candidate, i) => {
                        const isSelected = selected === candidate.id;

                        return (
                          <li key={candidate.id}>
                            <button
                              data-primary={
                                i === 0 && !selectedChoice ? "true" : undefined
                              }
                              data-key={i + 1}
                              className={
                                isSelected ? "choice selected-choice" : "choice"
                              }
                              disabled={busy || captureActive}
                              onClick={() => choose(candidate)}
                            >
                              <span className="choice-rank" aria-hidden="true">
                                {i + 1}
                              </span>

                              <span className="choice-text">
                                {candidate.text}
                                {i === 0 && (
                                  <span className="choice-tag">Most likely</span>
                                )}
                              </span>

                              <KeyHint
                                show={settings.spaceBar && i === 0 && !selectedChoice}
                              />

                              <SpeakerIcon
                                className={isSelected ? "icon said" : "icon"}
                              />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {!busy && !choices.length && error && (
                  <button data-primary="true" onClick={findMatches}>
                    Try matching again
                  </button>
                )}

                {selectedChoice ? (
                  <div className="after-choice">
                    <button
                      className="secondary"
                      onClick={() => sayPhrase(selectedChoice.text)}
                    >
                      <SpeakerIcon />
                      Say it again
                    </button>

                    <button
                      className="secondary"
                      onClick={() => setShowText(selectedChoice.text)}
                    >
                      <ExpandIcon />
                      Show on screen
                    </button>

                    <button className="secondary" onClick={recordAgain}>
                      <UndoIcon />
                      Wrong? Try again
                    </button>

                    <button data-primary="true" onClick={recordAgain}>
                      <MicIcon />
                      Say another phrase
                      <KeyHint show={settings.spaceBar} />
                    </button>
                  </div>
                ) : (
                  <button
                    className={choices.length ? "secondary" : undefined}
                    disabled={busy}
                    onClick={recordAgain}
                  >
                    <MicIcon />
                    {choices.length ? "None of these? Record again" : "Record again"}
                  </button>
                )}
              </>
            )}
          />

          <span className="visually-hidden" role="status">
            {selectedChoice ? `Saying: ${selectedChoice.text}` : ""}
          </span>
        </section>
      )}

      {page === "home" && canTestSpeech && (
        <section className="card quick-card" aria-labelledby="quick-title">
          <h2 id="quick-title">Quick phrases</h2>

          {favorites.length > 0 && (
            <>
              <h3 className="quick-heading">
                <StarIcon filled /> Favorites
              </h3>
              <ul className="quick-list">{favorites.map(quickRow)}</ul>
            </>
          )}

          {recentToShow.length > 0 && (
            <>
              <h3 className="quick-heading">
                <ClockIcon /> Recent
              </h3>
              <ul className="quick-list">{recentToShow.map(quickRow)}</ul>
            </>
          )}

          {favorites.length || recentToShow.length ? (
            <details className="all-phrases">
              <summary>
                <ListIcon /> All my phrases ({allPhrases.length})
              </summary>
              <ul className="quick-list">{allPhrases.map(quickRow)}</ul>
            </details>
          ) : (
            <ul className="quick-list">{allPhrases.map(quickRow)}</ul>
          )}
        </section>
      )}

      {page === "setup" && (
        <section className="card setup-card">
          <CloseButton label="Close and go home" onClick={() => navigate("home")} />
          <h2 ref={heading} tabIndex={-1}>
            Set up your profile
          </h2>

          <fieldset className="option-group">
            <legend>Which voice type is closest to yours?</legend>

            <label className="option">
              <input
                type="radio"
                name="gender"
                data-key="1"
                checked={gender === "female"}
                onChange={() => setGender("female")}
              />
              <span>Female</span>
              <KeyHint show={settings.spaceBar} label="1" />
            </label>

            <label className="option">
              <input
                type="radio"
                name="gender"
                data-key="2"
                checked={gender === "male"}
                onChange={() => setGender("male")}
              />
              <span>Male</span>
              <KeyHint show={settings.spaceBar} label="2" />
            </label>
          </fieldset>

          <fieldset className="option-group">
            <legend>How many times to record each phrase?</legend>

            <label className="option">
              <input
                type="radio"
                name="repeats"
                data-key="3"
                checked={repeats === 1}
                onChange={() => setRepeats(1)}
              />
              <span>
                <strong>Once</strong> (quicker)
              </span>
              <KeyHint show={settings.spaceBar} label="3" />
            </label>

            <label className="option">
              <input
                type="radio"
                name="repeats"
                data-key="4"
                checked={repeats === 3}
                onChange={() => setRepeats(3)}
              />
              <span>
                <strong>3 times</strong> (more accurate)
              </span>
              <KeyHint show={settings.spaceBar} label="4" />
            </label>
          </fieldset>

          <h3>Add your own phrases (optional)</h3>

          <form onSubmit={addCustomPhrase}>
            <label htmlFor="custom-phrase">Your phrase</label>

            <input
              id="custom-phrase"
              name="custom-phrase"
              maxLength={80}
              autoComplete="off"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
            />

            <button
              type="submit"
              className="secondary"
              disabled={!customInput.trim()}
            >
              Add phrase
            </button>
          </form>

          {customPhrases.length > 0 && (
            <ul className="custom-list">
              {customPhrases.map((p) => (
                <li key={p.id}>
                  <span>{p.text}</span>

                  <button
                    type="button"
                    className="secondary"
                    aria-label={`Remove ${p.text}`}
                    onClick={() => removeCustomPhrase(p.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            data-primary="true"
            onClick={beginRecording}
            disabled={!gender}
          >
            <MicIcon />
            Start recording
            <KeyHint show={settings.spaceBar && Boolean(gender)} />
          </button>
        </section>
      )}

      {page === "training" && current && (
        <section className="card training-card">
          <CloseButton
            label="Finish early"
            disabled={busy || captureActive}
            onClick={() => setPopup("quit")}
          />
          <div className="progress">
            <div className="progress-row">
              <p className="progress-text">
                Phrase {index + 1} of {phrases.length}
                {current.takes > 1 &&
                  ` · Round ${current.take} of ${current.takes}`}
              </p>

              <button
                className="secondary finish-early-button"
                disabled={busy || captureActive}
                onClick={() => setPopup("quit")}
              >
                <FlagIcon />
                Finish early
              </button>
            </div>

            <div className="progress-bar" aria-hidden="true">
              <span style={{ width: `${(index / phrases.length) * 100}%` }} />
            </div>
          </div>

          <h2 ref={heading} tabIndex={-1}>
            Say this phrase
          </h2>

          <blockquote className="phrase">“{current.text}”</blockquote>

          <button
            className="secondary hear-phrase"
            disabled={busy || captureActive}
            onClick={hearPhrase}
          >
            <SpeakerIcon />
            Hear it first
          </button>

          <Recorder
            key={`${session}-${index}`}
            autoFocus
            silenceSeconds={AUTO_STOP_SECONDS}
            keyHint={settings.spaceBar}
            disabled={busy}
            onPhase={handlePhase}
            onRecorded={setBlob}
            readyText="Recording done."
            actions={({ recordAgain }) => (
              <div className="ready-actions">
                <button
                  autoFocus
                  data-primary="true"
                  disabled={busy}
                  onClick={savePhrase}
                >
                  <CheckIcon />
                  {busy
                    ? isLastPhrase
                      ? "Training your voice profile…"
                      : "Saving…"
                    : isLastPhrase
                      ? "Save and finish"
                      : "Save and continue"}
                  <KeyHint show={settings.spaceBar && !busy} />
                </button>

                <button
                  className="secondary"
                  disabled={busy}
                  onClick={recordAgain}
                >
                  <MicIcon />
                  Record again
                </button>
              </div>
            )}
          />

          {canRedo && (
            <button className="quiet redo-last" onClick={redoLast}>
              <UndoIcon />
              Redo the last phrase
            </button>
          )}
        </section>
      )}

      {page === "instructions" && (
        <section className="card instructions-card">
          <CloseButton label="Close instructions" primary onClick={closePage} />
          <h2 ref={heading} tabIndex={-1}>
            Instructions
          </h2>

          <HowItWorks />

          <h3>1. Set up your voice profile</h3>
          <ol className="how-list">
            <li>
              Press <strong>Voice profile</strong> in the menu.
            </li>
            <li>
              Choose the voice type closest to yours, and how many times to
              record each phrase.
            </li>
            <li>
              For each phrase, press <strong>Start recording</strong> and say
              it. Recording stops by itself after {AUTO_STOP_SECONDS} seconds
              of quiet, or press <strong>Stop recording</strong>.
            </li>
            <li>
              Press <strong>Save and continue</strong>. Tired? Press{" "}
              <strong>Finish early</strong> to use what you've recorded so far.
            </li>
          </ol>

          <h3>2. Say a phrase</h3>
          <ol className="how-list">
            <li>
              On Home, press <strong>Start recording</strong> and say one of
              your phrases.
            </li>
            <li>Tap the phrase you meant. Phonema says it out loud.</li>
            <li>
              None of them right? Press <strong>Record again</strong>, or tap
              any phrase under <strong>Quick phrases</strong>. Tap the star to
              keep a phrase at the top.
            </li>
          </ol>

          <h3>
            <KeyboardIcon /> Keyboard shortcuts
          </h3>
          <ul className="key-list">
            <li>
              <span className="keys"><kbd>Space</kbd></span>
              <span>
                Presses the main button, the one with a <kbd>Space</kbd> label.
              </span>
            </li>
            <li>
              <span className="keys"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></span>
              <span>Picks the choice with that number.</span>
            </li>
            <li>
              <span className="keys"><kbd>Esc</kbd></span>
              <span>Closes a popup.</span>
            </li>
            <li>
              <span className="keys"><kbd>Tab</kbd></span>
              <span>Moves to the next button. Space or Enter presses it.</span>
            </li>
          </ul>

          <label className="option">
            <input
              type="checkbox"
              checked={settings.spaceBar}
              onChange={(e) => updateSettings({ spaceBar: e.target.checked })}
            />
            <span>
              <strong>Use keyboard shortcuts</strong>
            </span>
          </label>
        </section>
      )}

      {page === "settings" && (
        <section className="card settings-card">
          <CloseButton label="Close settings" primary onClick={closePage} />
          <h2 ref={heading} tabIndex={-1}>
            Settings
          </h2>

          <div className="settings-grid">
          <div className="settings-col">
          <h3>Display</h3>

          <fieldset className="option-group">
            <legend>Colors</legend>

            {THEMES.map((t) => (
              <label className="option" key={t.value}>
                <input
                  type="radio"
                  name="theme"
                  checked={settings.theme === t.value}
                  onChange={() => updateSettings({ theme: t.value })}
                />
                <span>{t.label}</span>
              </label>
            ))}
          </fieldset>

          <h3>Controls</h3>

          <label className="option">
            <input
              type="checkbox"
              checked={settings.guardTaps}
              onChange={(e) => updateSettings({ guardTaps: e.target.checked })}
            />
            <span>
              <strong>Ignore accidental double taps</strong>
            </span>
          </label>

          <label className="option">
            <input
              type="checkbox"
              checked={settings.spaceBar}
              onChange={(e) => updateSettings({ spaceBar: e.target.checked })}
            />
            <span>
              <strong>Keyboard shortcuts</strong>
            </span>
          </label>


          </div>

          <div className="settings-col">
          <h3>Speaking voice</h3>

          <label htmlFor="voice">Voice</label>
          <select
            id="voice"
            value={settings.voiceURI}
            onChange={(e) => updateSettings({ voiceURI: e.target.value })}
          >
            <option value="">Device default</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>

          <fieldset className="option-group">
            <legend>Speed</legend>

            {SPEEDS.map((s) => (
              <label className="option" key={s.label}>
                <input
                  type="radio"
                  name="rate"
                  checked={settings.rate === s.rate}
                  onChange={() => updateSettings({ rate: s.rate })}
                />
                <span>{s.label}</span>
              </label>
            ))}
          </fieldset>

          <button
            className="secondary test-voice"
            onClick={() => speak("Hello, this is how I will sound.")}
          >
            <SpeakerIcon />
            Test voice
          </button>

          </div>

          </div>
        </section>
      )}

      {showText && (
        <ShowScreen
          text={showText}
          onSpeak={() => speak(showText)}
          onClose={() => setShowText(null)}
        />
      )}

      {popup === "restart" && (
        <Popup
          title="Start over?"
          onClose={() => setPopup(null)}
          actions={
            <>
              <button
                onClick={() => {
                  setPopup(null);
                  navigate("setup");
                }}
              >
                Yes, start over
              </button>
              <button
                className="secondary"
                data-primary="true"
                onClick={() => setPopup(null)}
              >
                Cancel
              </button>
            </>
          }
        >
          <p>
            Recordings are only stored for a short time, so updating your
            profile means recording your phrases again from the start.
          </p>
        </Popup>
      )}

      {popup === "quit" && (
        <Popup
          title={savedCount ? "Finish with what you have?" : "Leave without recording?"}
          onClose={() => setPopup(null)}
          actions={
            <>
              <button onClick={quitTraining}>
                {savedCount ? "Yes, finish now" : "Yes, leave"}
              </button>
              <button
                className="secondary"
                data-primary="true"
                onClick={() => setPopup(null)}
              >
                No, keep going
              </button>
            </>
          }
        >
          {savedCount ? (
            <p>
              Your profile will only use the{" "}
              {savedCount === 1 ? "1 phrase" : `${savedCount} phrases`} you've
              recorded. <strong>The other {phrases.length - savedCount} won't
              be saved</strong>, so to add them later you'll have to start
              over.
            </p>
          ) : (
            <p>You haven't recorded any phrases yet, so nothing will be saved.</p>
          )}
        </Popup>
      )}

      {popup === "switch" && (
        <Popup
          title="Switch to a different profile?"
          onClose={() => setPopup(null)}
          actions={
            <>
              <button
                onClick={() => {
                  setPopup(null);
                  logout();
                }}
              >
                Yes, switch profile
              </button>
              <button
                className="secondary"
                data-primary="true"
                onClick={() => setPopup(null)}
              >
                No, stay here
              </button>
            </>
          }
        >
          <p>You'll go back to the start to type a new profile name.</p>
        </Popup>
      )}

      {popup === "finished" && (
        <Popup
          title={isDemoSession ? "Demo profile ready" : "Your voice profile is ready"}
          onClose={() => setPopup(null)}
          actions={
            <button data-primary="true" onClick={() => setPopup(null)}>
              Got it
            </button>
          }
        >
          <p>Press Start recording and say one of your phrases.</p>
        </Popup>
      )}

    </main>
  );
}
