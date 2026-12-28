"use client";

import { Mic, RotateCcw, Send, Square, Timer, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import { analyseSpeech, highlightFillers, type Clarity } from "@/modules/mentor/clarity";
import {
  feedbackSpeech, MENTOR_LANGUAGES, MENTOR_MODES, MENTOR_MODE_KEYS, ROLEPLAY_PRESETS, ROLEPLAY_PRESET_KEYS,
  type MentorFeedback, type MentorLanguage, type MentorMode, type MentorReply, type RoleplayPreset,
} from "@/modules/mentor/modes";

// The Web Speech API is not in every TypeScript DOM library, so only the parts used here are described.
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void;
};
type RecognitionWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const recognitionClass = () => {
  const w = window as unknown as RecognitionWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const noChanges = () => () => {};

type Turn =
  | { role: "user"; content: string; clarity: Clarity; spoken: boolean }
  | { role: "mentor"; content: string; feedback: MentorFeedback | null; telugu: string | null; logged: string[]; ai: boolean };

/** A curriculum module or FDE principle the mock interviewer is asked to quiz on. */
export type MentorFocus = { id: string; label: string; kind: "module" | "principle" | "project" };
export type MentorStats = { readToday: number; unread: number; appliedToday: number; followUpsDue: number; streak: number };

const SOS_SECONDS = 5 * 60;
/** In hands-free mode, this much silence after you stop talking sends the answer. */
const SILENCE_MS = 2800;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The two-way voice mentor. The browser listens (SpeechRecognition) and speaks
 * (speechSynthesis); the server only decides what the mentor says next. No audio
 * leaves the device through this app: only the transcript text is sent.
 */
export function MentorChat({ stats, aiEnabled, sos, focus = null }: { stats: MentorStats; aiEnabled: boolean; sos: boolean; focus?: MentorFocus | null }) {
  const router = useRouter();
  const canListen = useSyncExternalStore(noChanges, () => Boolean(recognitionClass()), () => false);
  const canSpeak = useSyncExternalStore(noChanges, () => "speechSynthesis" in window, () => false);

  const [mode, setMode] = useState<MentorMode | null>(sos || focus ? "interview" : null);
  // The quiz topic stays until you change mode.
  const [quiz, setQuiz] = useState<MentorFocus | null>(focus);
  const [preset, setPreset] = useState<RoleplayPreset>("salary");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [heard, setHeard] = useState("");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [handsFree, setHandsFree] = useState(sos);
  const [rate, setRate] = useState<0.85 | 1>(1);
  const [language, setLanguage] = useState<MentorLanguage>("en-IN");
  const [sosLeft, setSosLeft] = useState<number | null>(sos ? SOS_SECONDS : null);

  // Callbacks from the speech engines fire long after render, so they read the latest values from here.
  const live = useRef({ turns, mode, preset, autoSpeak, handsFree, rate, language, sosOver: false, focus: focus?.id });
  const recognition = useRef<Recognition | null>(null);
  const isListening = useRef(false);
  const heardText = useRef({ final: "", all: "" });
  const startedAt = useRef(0);
  const silence = useRef<ReturnType<typeof setTimeout>>(undefined);
  const speakRun = useRef(0);
  const sosEndsAt = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const actions = useRef<{ listen: () => void; finish: (submit: boolean) => void }>({ listen: () => {}, finish: () => {} });

  useEffect(() => {
    Object.assign(live.current, { turns, mode, preset, autoSpeak, handsFree, rate, language });
  });

  const stopSpeaking = useCallback(() => {
    speakRun.current++;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  /** Speaks each sentence as its own utterance: Chrome cuts long ones off. */
  const speak = useCallback((segments: { text: string; lang: string }[], onDone: () => void) => {
    if (!("speechSynthesis" in window)) return onDone();
    const run = ++speakRun.current;
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const queue = segments.flatMap(({ text, lang }) => {
      const prefix = lang.slice(0, 2);
      const voice = voices.find((v) => v.lang.replace("_", "-") === lang) ?? voices.find((v) => v.lang.startsWith(prefix));
      // Without a Telugu voice the Telugu line is shown but not read: an English voice would garble it.
      if (prefix !== "en" && !voice) return [];
      return (text.match(/[^.!?।\n]+[.!?।]*/g) ?? [text]).map((s) => s.trim()).filter(Boolean).map((sentence) => ({ sentence, lang, voice }));
    });
    let index = 0;
    const next = () => {
      if (run !== speakRun.current) return;
      const item = queue[index++];
      if (!item) {
        setSpeaking(false);
        return onDone();
      }
      const utterance = new SpeechSynthesisUtterance(item.sentence);
      if (item.voice) utterance.voice = item.voice;
      utterance.lang = item.voice?.lang ?? item.lang;
      utterance.rate = live.current.rate;
      utterance.onend = next;
      utterance.onerror = () => {
        if (run !== speakRun.current) return;
        setSpeaking(false);
        onDone();
      };
      window.speechSynthesis.speak(utterance);
    };
    setSpeaking(true);
    next();
  }, []);

  /** Asks the server for the mentor's next line, shows it, and speaks it. */
  const ask = useCallback(async (history: Turn[], spokenSeconds: number, as: { mode: MentorMode; preset: RoleplayPreset }) => {
    setBusy(true);
    setError(null);
    try {
      const reply = await api<MentorReply>("/api/mentor/chat", "POST", {
        mode: as.mode, preset: as.preset, language: live.current.language, spokenSeconds: Math.round(spokenSeconds),
        focus: as.mode === "interview" ? live.current.focus : undefined,
        messages: history.map(({ role, content }) => ({ role, content })),
      });
      // The mode was changed while the answer was on its way.
      if (live.current.mode !== as.mode) return;
      const next: Turn[] = [...history, { role: "mentor", content: reply.say, feedback: reply.feedback, telugu: reply.telugu, logged: reply.logged, ai: reply.ai }];
      live.current.turns = next;
      setTurns(next);
      if (reply.logged.length) router.refresh();
      const afterSpeech = () => {
        if (live.current.handsFree && !live.current.sosOver && live.current.mode === as.mode) actions.current.listen();
      };
      if (live.current.autoSpeak) {
        // Feedback first, so the next question is the last thing you hear.
        speak([
          ...(reply.feedback ? [{ text: feedbackSpeech(reply.feedback), lang: "en-IN" }] : []),
          { text: reply.say, lang: "en-IN" },
          ...(reply.telugu ? [{ text: reply.telugu, lang: "te-IN" }] : []),
        ], afterSpeech);
      } else afterSpeech();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [speak, router]);

  const submit = useCallback((text: string, seconds: number) => {
    const { mode: current, preset: scene, turns: history } = live.current;
    const said = text.trim();
    if (!current || !said) return;
    const next: Turn[] = [...history, { role: "user", content: said, clarity: analyseSpeech(said, seconds), spoken: seconds > 0 }];
    live.current.turns = next;
    setTurns(next);
    setHeard("");
    void ask(next, seconds, { mode: current, preset: scene });
  }, [ask]);

  const finish = useCallback((send: boolean) => {
    if (!isListening.current) return;
    isListening.current = false;
    clearTimeout(silence.current);
    recognition.current?.stop();
    recognition.current = null;
    setListening(false);
    const seconds = (Date.now() - startedAt.current) / 1000;
    const said = heardText.current.all.trim();
    if (send && said) submit(said, seconds);
  }, [submit]);

  const listen = useCallback(() => {
    const Recognizer = recognitionClass();
    if (!Recognizer || isListening.current) return;
    stopSpeaking();
    setMicError(null);
    heardText.current = { final: "", all: "" };
    setHeard("");
    startedAt.current = Date.now();
    const instance = new Recognizer();
    instance.lang = live.current.language;
    instance.continuous = true;
    instance.interimResults = true;
    instance.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        if (result.isFinal) heardText.current.final = `${heardText.current.final} ${result[0].transcript}`.trim();
        else interim += result[0].transcript;
      }
      heardText.current.all = `${heardText.current.final} ${interim}`.trim();
      setHeard(heardText.current.all);
      if (live.current.handsFree) {
        clearTimeout(silence.current);
        silence.current = setTimeout(() => actions.current.finish(true), SILENCE_MS);
      }
    };
    instance.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      isListening.current = false;
      setListening(false);
      setMicError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "The microphone is blocked. Allow it for this site in your browser, or type your answer below." : event.error === "language-not-supported" ? "This browser cannot recognise that language. Switch to English or type your answer." : "Listening stopped. Tap the microphone to try again, or type your answer.");
    };
    // Chrome ends recognition after a pause; keep going until you press Done.
    instance.onend = () => {
      if (!isListening.current) return;
      try { instance.start(); } catch { isListening.current = false; setListening(false); }
    };
    isListening.current = true;
    recognition.current = instance;
    setListening(true);
    try { instance.start(); } catch { isListening.current = false; setListening(false); }
  }, [stopSpeaking]);

  useEffect(() => {
    actions.current = { listen, finish };
  }, [listen, finish]);

  const begin = useCallback((next: MentorMode, scene: RoleplayPreset) => {
    finish(false);
    stopSpeaking();
    live.current = { ...live.current, mode: next, preset: scene, turns: [], sosOver: false };
    setMode(next);
    setPreset(scene);
    setTurns([]);
    setTyped("");
    // Telugu is the natural starting language for the coach; every other mode is practised in English.
    const lang: MentorLanguage = next === "coach" ? "te-IN" : "en-IN";
    live.current.language = lang;
    setLanguage(lang);
    void ask([], 0, { mode: next, preset: scene });
  }, [ask, finish, stopSpeaking]);

  const leave = () => {
    finish(false);
    stopSpeaking();
    live.current = { ...live.current, mode: null, turns: [], sosOver: true, focus: undefined };
    setMode(null);
    setQuiz(null);
    setTurns([]);
    setSosLeft(null);
    setHandsFree(false);
  };

  // The 5-minute challenge starts by itself: the point is to be speaking before you can talk yourself out of it.
  useEffect(() => {
    if (!sos) return;
    sosEndsAt.current = Date.now() + SOS_SECONDS * 1000;
    const opening = setTimeout(() => void ask([], 0, { mode: "interview", preset: "salary" }), 0);
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((sosEndsAt.current - Date.now()) / 1000));
      setSosLeft(left);
      if (left === 0) {
        clearInterval(tick);
        live.current.sosOver = true;
        actions.current.finish(true);
      }
    }, 500);
    return () => {
      clearTimeout(opening);
      clearInterval(tick);
    };
  }, [sos, ask]);

  // A quiz opened from the curriculum starts by itself too.
  useEffect(() => {
    if (!focus || sos) return;
    const opening = setTimeout(() => void ask([], 0, { mode: "interview", preset: "salary" }), 0);
    return () => clearTimeout(opening);
  }, [focus, sos, ask]);

  // Leaving the page must stop the microphone and the voice.
  useEffect(() => () => {
    isListening.current = false;
    clearTimeout(silence.current);
    recognition.current?.stop();
    speakRun.current++;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns.length, heard]);

  const sendTyped = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !typed.trim()) return;
    submit(typed, 0);
    setTyped("");
  };

  const chips = [
    `${stats.readToday} read today`, `${stats.unread} unread`, `${stats.appliedToday} applied today`,
    `${stats.followUpsDue} follow-up${stats.followUpsDue === 1 ? "" : "s"} due`, `${stats.streak}-day streak`,
  ];

  if (!mode) {
    return (
      <section aria-labelledby="mentor">
        <div className="card mb-4 p-5">
          <h2 id="mentor" className="text-lg font-bold">Your voice mentor</h2>
          <p className="mt-0.5 text-muted">It talks, you answer out loud. It already knows today&apos;s numbers:</p>
          <ul className="mt-3 flex flex-wrap gap-1.5">{chips.map((c) => <li key={c} className="chip">{c}</li>)}</ul>
          {!aiEnabled && <p className="mt-3 rounded-lg bg-sunken px-3 py-2 text-sm">No AI key is set, so the built-in scripted mentor answers. Every mode works; add <code>LLM_API_KEY</code> for answers written for you and for Telugu translation.</p>}
          {!canListen && <p className="mt-3 rounded-lg bg-sunken px-3 py-2 text-sm">This browser has no speech recognition, so you will type your answers. Chrome and Edge on Android or desktop, and Safari, can listen.</p>}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {MENTOR_MODE_KEYS.map((key) => (
            <div key={key} className="card flex flex-col p-5">
              <h3 className="text-lg font-bold">{MENTOR_MODES[key].label}</h3>
              <p className="mt-1 leading-relaxed text-muted">{MENTOR_MODES[key].blurb}</p>
              <div className="mt-auto pt-4">
                {key === "roleplay" ? (
                  <div className="grid gap-2">{ROLEPLAY_PRESET_KEYS.map((scene) => <button key={scene} onClick={() => begin("roleplay", scene)} className="btn justify-start">{ROLEPLAY_PRESETS[scene].label}</button>)}</div>
                ) : <button onClick={() => begin(key, preset)} className="btn btn-primary"><Mic size={16} />Start talking</button>}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  const sosDone = sosLeft === 0;
  return (
    <section aria-label={`Mentor: ${MENTOR_MODES[mode].label}`} className="card flex flex-col overflow-hidden">
      {sosLeft !== null && (
        <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 ${sosDone ? "bg-accent text-on-accent" : "bg-ink text-page"}`}>
          <p className="flex items-center gap-2 font-bold"><Timer size={18} />{sosDone ? "Done. Five minutes of speaking instead of scrolling." : "5-minute anti-scroll challenge"}</p>
          <span role="timer" aria-label={`${sosLeft} seconds left`} className="text-2xl font-bold tabular-nums">{clock(sosLeft)}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="font-bold">{MENTOR_MODES[mode].label}{mode === "roleplay" && <span className="font-normal text-muted">: {ROLEPLAY_PRESETS[preset].label}</span>}{mode === "interview" && quiz && <span className="font-normal text-muted">: {quiz.kind === "module" ? "quiz on " : quiz.kind === "project" ? "explaining " : ""}{quiz.label}</span>}</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => begin(mode, preset)} disabled={busy} className="btn"><RotateCcw size={15} />Restart</button>
          <button onClick={leave} className="btn">Change mode</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-sunken px-4 py-2.5 text-sm sm:px-5">
        <label className="flex items-center gap-2">I speak in
          <select value={language} disabled={listening} onChange={(e) => setLanguage(e.target.value as MentorLanguage)} className="field w-auto py-1">
            {(Object.keys(MENTOR_LANGUAGES) as MentorLanguage[]).map((l) => <option key={l} value={l}>{MENTOR_LANGUAGES[l]}</option>)}
          </select>
        </label>
        {canSpeak && (
          <>
            <label className="flex items-center gap-2"><input type="checkbox" checked={autoSpeak} onChange={(e) => { setAutoSpeak(e.target.checked); if (!e.target.checked) stopSpeaking(); }} className="size-4 accent-accent" />Speak replies aloud</label>
            <button onClick={() => setRate(rate === 1 ? 0.85 : 1)} aria-label={`Voice speed ${rate}x. Change speed.`} className="rounded-lg border border-line bg-surface px-2.5 py-1 font-semibold tabular-nums">{rate === 1 ? "1.0x" : "0.85x"}</button>
          </>
        )}
        {canListen && <label className="flex items-center gap-2"><input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} className="size-4 accent-accent" />Hands-free: listen after each reply</label>}
        {speaking && <button onClick={stopSpeaking} className="btn ml-auto min-h-8 border-red text-red"><Square size={14} />Stop voice</button>}
      </div>

      <ol aria-live="polite" className="grid max-h-[60dvh] min-h-48 content-start gap-4 overflow-y-auto px-4 py-5 sm:px-5">
        {turns.map((turn, i) => turn.role === "mentor" ? (
          <li key={i} className="max-w-[92%] justify-self-start">
            <p className="mb-1 text-xs font-semibold text-muted">Mentor{!turn.ai && " (scripted)"}</p>
            {turn.feedback && <FeedbackCard feedback={turn.feedback} onHear={canSpeak ? () => speak([{ text: turn.feedback!.upgradedAnswer, lang: "en-IN" }], () => {}) : undefined} />}
            <p className="rounded-2xl rounded-tl-sm bg-sunken px-4 py-3 leading-relaxed">{turn.content}</p>
            {turn.telugu && <p lang="te" className="mt-1.5 rounded-xl border border-line px-4 py-2.5 leading-relaxed">{turn.telugu}</p>}
            {turn.logged.length > 0 && <p className="mt-1.5 text-sm font-medium text-accent">Saved to today&apos;s log: {turn.logged.join(", ")}</p>}
          </li>
        ) : (
          <li key={i} className="max-w-[92%] justify-self-end">
            <p className="rounded-2xl rounded-tr-sm bg-accent px-4 py-3 leading-relaxed text-on-accent">
              {highlightFillers(turn.content).map((part, j) => part.filler ? <mark key={j} className="rounded bg-amber px-1 text-surface">{part.text}</mark> : <span key={j}>{part.text}</span>)}
            </p>
            <ClarityLine clarity={turn.clarity} spoken={turn.spoken} />
          </li>
        ))}
        {busy && <li role="status" className="justify-self-start text-sm text-muted">The mentor is thinking…</li>}
        {listening && <li className="max-w-[92%] justify-self-end rounded-2xl rounded-tr-sm border border-dashed border-accent px-4 py-3 leading-relaxed text-muted">{heard || "Listening… start speaking."}</li>}
        <div ref={bottom} />
      </ol>

      <div className="border-t border-line px-4 py-4 sm:px-5">
        {micError && <p role="alert" className="mb-2 text-sm font-medium text-red">{micError}</p>}
        <ErrorText>{error}</ErrorText>
        {error && <button onClick={() => void ask(turns, 0, { mode, preset })} className="btn mt-2 mb-3">Try again</button>}
        <div className="flex flex-wrap items-center gap-2">
          {canListen && (listening
            ? <button onClick={() => finish(true)} className="btn btn-primary min-h-12 px-5"><Send size={18} />Done, send my answer</button>
            : <button onClick={listen} disabled={busy || sosDone} className="btn btn-primary min-h-12 px-5"><Mic size={18} />{speaking ? "Interrupt and answer" : "Tap and speak"}</button>)}
          {listening && <button onClick={() => finish(false)} className="btn min-h-12">Cancel</button>}
          {canSpeak && !speaking && turns.some((t) => t.role === "mentor") && !listening && (
            <button onClick={() => { const last = [...turns].reverse().find((t) => t.role === "mentor"); if (last) speak([{ text: last.content, lang: "en-IN" }], () => {}); }} className="btn min-h-12">{autoSpeak ? <Volume2 size={16} /> : <VolumeX size={16} />}Repeat</button>
          )}
        </div>
        <form onSubmit={sendTyped} className="mt-3 flex gap-2">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={4000} disabled={listening} aria-label="Type your answer instead" placeholder={canListen ? "Or type your answer" : "Type your answer"} className="field" />
          <button disabled={busy || listening || !typed.trim()} className="btn shrink-0"><Send size={16} />Send</button>
        </form>
      </div>
    </section>
  );
}

function ClarityLine({ clarity, spoken }: { clarity: Clarity; spoken: boolean }) {
  const parts = [
    clarity.wpm !== null ? `${clarity.wpm} words a minute: ${clarity.pace === "good" || clarity.pace === "calm" ? `${clarity.pace} pace` : clarity.pace === "fast" ? "too fast, slow down and pause" : "very slow, keep the sentence moving"}` : spoken ? `${clarity.words} words` : null,
    clarity.fillerCount ? `${clarity.fillerCount} filler word${clarity.fillerCount === 1 ? "" : "s"} (${clarity.fillers.map((f) => (f.count > 1 ? `${f.word} x${f.count}` : f.word)).join(", ")})` : clarity.words >= 8 ? "no filler words" : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  const good = clarity.fillerCount === 0 && (clarity.pace === null || clarity.pace === "good" || clarity.pace === "calm");
  return <p className={`mt-1 text-right text-xs font-medium ${good ? "text-accent" : "text-amber"}`}>{parts.join(" · ")}</p>;
}

function FeedbackCard({ feedback, onHear }: { feedback: MentorFeedback; onHear?: () => void }) {
  return (
    <div className="mb-2 rounded-2xl border border-line p-4">
      <p className="flex items-baseline gap-2"><span className={`text-3xl leading-none font-bold tabular-nums ${feedback.score >= 8 ? "text-accent" : feedback.score <= 4 ? "text-red" : ""}`}>{feedback.score}</span><span className="text-sm text-muted">out of 10</span></p>
      {feedback.strengths.length > 0 && <><p className="mt-3 text-sm font-semibold text-muted">What worked</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed marker:text-muted">{feedback.strengths.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {feedback.fixes.length > 0 && <><p className="mt-3 text-sm font-semibold text-muted">Fix next time</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed marker:text-muted">{feedback.fixes.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {feedback.upgradedAnswer && (
        <>
          <p className="mt-3 text-sm font-semibold text-muted">Upgraded answer: repeat it out loud</p>
          <p className="mt-1 rounded-lg bg-sunken px-3.5 py-3 text-sm leading-relaxed">{feedback.upgradedAnswer}</p>
          {onHear && <button onClick={onHear} className="btn mt-2"><Volume2 size={15} />Hear it</button>}
        </>
      )}
    </div>
  );
}
