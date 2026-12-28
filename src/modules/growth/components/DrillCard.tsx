"use client";

import { Check, Mic, MicOff, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, useAction } from "@/modules/shared/components/client";
import { ErrorText } from "@/modules/shared/components/ui";
import { DRILL_SECONDS } from "@/modules/shared/constants";
import type { Prompt } from "@/modules/growth/prompts";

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

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * One speaking drill: a question, a two-minute countdown and an optional live
 * transcript from the browser's own speech recognition. Nothing is recorded or
 * uploaded as audio; only the text you choose to log is saved.
 */
export function DrillCard({ heading, prompts, startIndex, doneToday }: { heading: string; prompts: Prompt[]; startIndex: number; doneToday: boolean }) {
  const { run, busy, error } = useAction();
  const canTranscribe = useSyncExternalStore(noChanges, () => Boolean(recognitionClass()), () => false);
  const [index, setIndex] = useState(startIndex);
  const [left, setLeft] = useState(DRILL_SECONDS);
  const [running, setRunning] = useState(false);
  const [wantTranscript, setWantTranscript] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [logged, setLogged] = useState(false);
  const endsAt = useRef(0);
  const finalText = useRef("");
  const recognition = useRef<Recognition | null>(null);
  const listening = useRef(false);
  const prompt = prompts[index % prompts.length]!;

  const stopListening = useCallback(() => {
    listening.current = false;
    recognition.current?.stop();
    recognition.current = null;
  }, []);

  const startListening = useCallback(() => {
    const Recognizer = recognitionClass();
    if (!Recognizer) return;
    const instance = new Recognizer();
    instance.lang = "en-IN";
    instance.continuous = true;
    instance.interimResults = true;
    instance.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!;
        if (result.isFinal) finalText.current = `${finalText.current} ${result[0].transcript}`.trim();
        else interim += result[0].transcript;
      }
      setTranscript(`${finalText.current} ${interim}`.trim());
    };
    instance.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      listening.current = false;
      setMicError(event.error === "not-allowed" || event.error === "service-not-allowed" ? "The microphone is blocked. Allow it for this site, or practise without the transcript." : "The live transcript stopped. The timer still works.");
    };
    // Chrome ends recognition after a pause in speech; keep going until the drill stops.
    instance.onend = () => {
      if (!listening.current) return;
      try { instance.start(); } catch { listening.current = false; }
    };
    listening.current = true;
    recognition.current = instance;
    try { instance.start(); } catch { listening.current = false; }
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        setRunning(false);
        stopListening();
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, stopListening]);

  useEffect(() => stopListening, [stopListening]);

  const start = () => {
    endsAt.current = Date.now() + left * 1000;
    setMicError(null);
    setRunning(true);
    if (wantTranscript) startListening();
  };
  const pause = () => {
    setRunning(false);
    stopListening();
  };
  const reset = () => {
    pause();
    setLeft(DRILL_SECONDS);
    setTranscript("");
    finalText.current = "";
    setLogged(false);
  };
  const next = () => {
    reset();
    setIndex((i) => (i + 1) % prompts.length);
  };
  const spoken = DRILL_SECONDS - left;
  const save = async () => {
    if (await run(() => api("/api/growth/practice", "POST", { promptId: prompt.id, prompt: prompt.question, seconds: Math.max(1, spoken), transcript }))) setLogged(true);
  };

  return (
    <section className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-muted">{heading} <span className="font-normal">from {prompt.from}</span></p>
        {(doneToday || logged) && <span className="chip bg-accent text-on-accent"><Check size={12} className="mr-1" />Done today</span>}
      </div>
      <h3 className="mt-2 text-xl leading-snug font-bold text-balance">{prompt.question}</h3>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span role="timer" aria-label={`${left} seconds left`} className={`mr-2 text-4xl font-bold tabular-nums ${left === 0 ? "text-accent" : left <= 15 && running ? "text-red" : ""}`}>{clock(left)}</span>
        {running
          ? <button onClick={pause} className="btn btn-primary"><Pause size={16} />Pause</button>
          : <button onClick={start} disabled={left === 0} className="btn btn-primary"><Play size={16} />{spoken > 0 ? "Resume" : "Start 2-minute timer"}</button>}
        {spoken > 0 && <button onClick={reset} aria-label="Reset the timer" title="Reset" className="btn-icon"><RotateCcw size={16} /></button>}
        <button onClick={next} aria-label="Show another question" title="Another question" className="btn-icon"><SkipForward size={16} /></button>
      </div>
      <p className="mt-2 text-sm text-muted">{left === 0 ? "Time. Check yourself against the points below, then log it." : running ? "Speak out loud, in full sentences. Slow is fine." : "Stand up, press start and answer out loud."}</p>

      {canTranscribe && (
        <label className="mt-4 flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={wantTranscript} disabled={running} onChange={(e) => setWantTranscript(e.target.checked)} className="size-4 accent-accent" />
          {wantTranscript ? <Mic size={15} /> : <MicOff size={15} />}Show a live transcript while I speak
        </label>
      )}
      {micError && <p role="alert" className="mt-2 text-sm font-medium text-red">{micError}</p>}
      {(wantTranscript || transcript) && (
        <textarea aria-label="Transcript of your answer" rows={4} value={transcript} readOnly={running} onChange={(e) => { finalText.current = e.target.value; setTranscript(e.target.value); }} placeholder="Your words appear here. Read them back to spot filler words and unfinished sentences." className="field mt-2 leading-relaxed" />
      )}

      <details className="mt-4 text-sm">
        <summary className="font-medium text-muted">Check yourself: three points a strong answer makes</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed marker:text-muted">{prompt.points.map((p) => <li key={p}>{p}</li>)}</ul>
      </details>

      <div className="mt-auto pt-4">
        <button onClick={save} disabled={busy || running || spoken < 10 || logged} className="btn">{logged ? "Logged for today" : busy ? "Saving…" : spoken < 10 ? "Speak for 10 seconds to log it" : `Log this practice (${clock(spoken)})`}</button>
        <ErrorText>{error}</ErrorText>
      </div>
    </section>
  );
}
