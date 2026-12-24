import { useCallback, useEffect, useRef, useState } from "react";
import { Music, Pause } from "lucide-react";
import {
  CHRISTMAS_BEAT_SECONDS,
  CHRISTMAS_MELODY,
  NOTE_FREQUENCIES,
} from "@/lib/christmas-music";

/**
 * Musiquinha de Natal 8-bit sintetizada no aparelho (WebAudio).
 * Nunca toca sozinha: só começa no toque do visitante e para ao pausar,
 * sair da vitrine ou desligar o Modo Natal (desmontagem do componente).
 */
export function ChristmasMusic() {
  const [playing, setPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const nextNoteRef = useRef(0);
  const nextTimeRef = useRef(0);

  const stop = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    masterRef.current?.disconnect();
    masterRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined);
    setPlaying(false);
  }, []);

  useEffect(() => stop, [stop]);

  const schedule = useCallback(() => {
    const ctx = ctxRef.current;
    const master = masterRef.current;
    if (!ctx || !master) return;
    while (nextTimeRef.current < ctx.currentTime + 0.35) {
      const [note, beats] = CHRISTMAS_MELODY[nextNoteRef.current];
      const start = nextTimeRef.current;
      const duration = beats * CHRISTMAS_BEAT_SECONDS;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = NOTE_FREQUENCIES[note];
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.012);
      gain.gain.setValueAtTime(0.045, start + Math.max(0.02, duration - 0.035));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.02);

      // Baixo 8-bit discreto a cada dois tempos.
      if (nextNoteRef.current % 4 === 0) {
        const bass = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bass.type = "triangle";
        bass.frequency.value = NOTE_FREQUENCIES[note.replace("5", "4")] / 2;
        bassGain.gain.setValueAtTime(0.0001, start);
        bassGain.gain.exponentialRampToValueAtTime(0.025, start + 0.015);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 1.8);
        bass.connect(bassGain).connect(master);
        bass.start(start);
        bass.stop(start + duration * 1.8 + 0.02);
      }

      nextTimeRef.current += duration;
      nextNoteRef.current = (nextNoteRef.current + 1) % CHRISTMAS_MELODY.length;
      if (nextNoteRef.current === 0) nextTimeRef.current += CHRISTMAS_BEAT_SECONDS * 2;
    }
  }, []);

  const toggle = useCallback(async () => {
    if (playing) {
      stop();
      return;
    }
    const AudioCtor = window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    ctxRef.current = ctx;
    masterRef.current = master;
    nextNoteRef.current = 0;
    nextTimeRef.current = ctx.currentTime + 0.06;
    await ctx.resume().catch(() => undefined);
    schedule();
    timerRef.current = window.setInterval(schedule, 120);
    setPlaying(true);
  }, [playing, schedule, stop]);

  return (
    <button
      type="button"
      data-ella-avoid
      onClick={() => void toggle()}
      aria-pressed={playing}
      aria-label={playing ? "Pausar musiquinha de Natal" : "Tocar musiquinha de Natal em 8-bit"}
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] left-4 z-[9999] flex min-h-11 items-center gap-2 rounded-full border border-[#f0cd82]/70 bg-[#7f1d1d]/95 px-4 py-2 text-sm font-bold text-white shadow-xl transition hover:bg-[#991b1b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cd82] md:bottom-5"
    >
      {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Music className="h-4 w-4" aria-hidden="true" />}
      {playing ? "Pausar" : "Musiquinha 8-bit"}
    </button>
  );
}
