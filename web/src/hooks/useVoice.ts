import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveEvent } from '../lib/types';

/**
 * La voix du commentateur : lit à voix haute chaque nouveau commentaire, avec la synthèse vocale du navigateur
 * (gratuite, sans serveur). Le navigateur exige un clic avant de parler : d'où le bouton d'activation.
 */

const STORAGE_KEY = 'nuit-voice';
/** Au-delà, les commentaires en attente sont sautés : la voix reste en phase avec le direct. */
const MAX_QUEUE = 2;
/** On ne lit que les commentaires récents (pas l'historique au chargement). */
const MAX_AGE_MS = 3 * 60_000;

export const voiceSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Rend le texte agréable à l'oral : sans emojis, avec quelques prononciations corrigées. */
export function spokenText(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/\bLOCALHOST\b/g, 'Localhost')
    .replace(/\bCI\b/g, 'C.I.')
    .replace(/\bPR\b/g, 'P.R.')
    .replace(/\bMVP\b/g, 'M.V.P.')
    .replace(/\s+/g, ' ')
    .trim();
}

function frenchVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
  if (!voices.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|online|neural/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 3 : 0) + (v.lang === 'fr-FR' ? 2 : 0) + (v.localService ? 0 : 1);
  return [...voices].sort((a, b) => score(b) - score(a))[0];
}

export function useVoiceSetting(remember: boolean) {
  const [on, setOn] = useState(() => voiceSupported && remember && localStorage.getItem(STORAGE_KEY) === '1');
  const set = useCallback(
    (value: boolean) => {
      setOn(value);
      if (remember) localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
      if (!value && voiceSupported) window.speechSynthesis.cancel();
      // Une phrase vide, lancée pendant le clic, débloque la synthèse vocale sur mobile.
      if (value && voiceSupported) window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    },
    [remember],
  );
  return [on, set] as const;
}

export function useCommentaryVoice(events: LiveEvent[] | undefined, enabled: boolean) {
  const seen = useRef<Set<number> | null>(null);
  const queued = useRef(0);
  const voice = useRef<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    if (!voiceSupported) return;
    const pick = () => {
      voice.current = frenchVoice();
    };
    pick();
    window.speechSynthesis.addEventListener('voiceschanged', pick);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', pick);
  }, []);

  useEffect(() => {
    if (!events) return;
    const first = seen.current === null;
    seen.current ??= new Set();
    // Du plus ancien au plus récent, pour lire dans l'ordre du match.
    for (const e of [...events].reverse()) {
      if (!e.commentary || e.commentaryStatus === 'pending' || seen.current.has(e.id)) continue;
      seen.current.add(e.id);
      if (first || !enabled || !voiceSupported) continue;
      if (Date.now() - Date.parse(e.createdAt) > MAX_AGE_MS || queued.current >= MAX_QUEUE) continue;
      const text = spokenText(e.commentary);
      if (!text) continue;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      if (voice.current) u.voice = voice.current;
      u.rate = 1.05;
      u.pitch = e.isHighlight ? 1.15 : 1;
      queued.current += 1;
      u.onend = u.onerror = () => {
        queued.current = Math.max(0, queued.current - 1);
      };
      window.speechSynthesis.speak(u);
    }
  }, [events, enabled]);

  useEffect(() => {
    if (!enabled && voiceSupported) {
      window.speechSynthesis.cancel();
      queued.current = 0;
    }
  }, [enabled]);
}
