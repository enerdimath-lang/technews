"use client";

import { Pause, Play, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

type Track = { id: string; title: string; lines: string[] };

const noChanges = () => () => {};

/**
 * Reads summaries aloud with the browser's built-in voice. Each sentence is its
 * own utterance: Chrome cuts off long ones, and pause() is unreliable on
 * Android, so pausing stops speech and remembers the sentence instead.
 */
export function AudioPlayer({ tracks }: { tracks: Track[] }) {
  const supported = useSyncExternalStore(noChanges, () => "speechSynthesis" in window, () => true);
  const [playing, setPlaying] = useState(false);
  const [track, setTrack] = useState(0);
  const [rate, setRate] = useState(1);
  const position = useRef({ track: 0, line: 0 });
  // Cancelled utterances still fire "end"; the run number tells stale events apart.
  const runId = useRef(0);

  const stop = useCallback(() => {
    runId.current++;
    window.speechSynthesis?.cancel();
  }, []);

  const speak = useCallback((speed: number) => {
    stop();
    const run = runId.current;
    const next = () => {
      if (run !== runId.current) return;
      const { track: t, line } = position.current;
      const current = tracks[t];
      if (!current) {
        position.current = { track: 0, line: 0 };
        setTrack(0);
        setPlaying(false);
        return;
      }
      setTrack(t);
      const utterance = new SpeechSynthesisUtterance(current.lines[line]);
      const voices = window.speechSynthesis.getVoices();
      const voice = voices.find((v) => v.lang.replace("_", "-") === "en-IN") ?? voices.find((v) => v.lang.startsWith("en"));
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? "en-US";
      utterance.rate = speed;
      utterance.onend = () => {
        if (run !== runId.current) return;
        position.current = line + 1 < current.lines.length ? { track: t, line: line + 1 } : { track: t + 1, line: 0 };
        next();
      };
      utterance.onerror = () => run === runId.current && setPlaying(false);
      window.speechSynthesis.speak(utterance);
    };
    next();
  }, [tracks, stop]);

  useEffect(() => stop, [stop]);

  const toggle = () => {
    if (playing) stop();
    else speak(rate);
    setPlaying(!playing);
  };
  const skip = () => {
    position.current = { track: (position.current.track + 1) % tracks.length, line: 0 };
    setTrack(position.current.track);
    if (playing) speak(rate);
  };
  const changeRate = () => {
    const speed = rate === 1 ? 1.25 : 1;
    setRate(speed);
    if (playing) speak(speed);
  };

  if (!tracks.length) return null;
  if (!supported) return <p className="mb-6 text-sm text-muted">This browser cannot read the briefing aloud.</p>;
  return (
    <section aria-label="Audio briefing" className="sticky top-3 z-20 mb-8 flex items-center gap-2 rounded-2xl sm:gap-3 bg-ink py-2.5 pr-3 pl-2.5 text-page shadow-lg">
      <button onClick={toggle} aria-label={playing ? "Pause the audio briefing" : "Play the 3-minute audio briefing"} className="grid size-11 shrink-0 place-items-center rounded-xl bg-page text-ink">
        {playing ? <Pause size={20} /> : <Play size={20} />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{playing ? "Playing" : "Play"} 3-min audio briefing <span className="font-normal opacity-75">({track + 1} of {tracks.length})</span></p>
        <p className="truncate text-sm opacity-85">{tracks[track]?.title}</p>
      </div>
      <button onClick={changeRate} aria-label={`Speed ${rate}x. Change speed.`} className="min-h-10 min-w-12 shrink-0 rounded-lg px-1.5 text-sm font-semibold hover:bg-page/15">{rate}x</button>
      <button onClick={skip} aria-label="Next story" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-page/15"><SkipForward size={18} /></button>
    </section>
  );
}
