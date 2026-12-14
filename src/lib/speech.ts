import { useCallback } from 'react';

export function speechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakEnglish(text: string, rate = 0.92): boolean {
  if (!speechAvailable()) return false;
  const clean = text.replace(/_{3,}/g, ' blank ');
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'en-US';
    utterance.rate = rate;
    utterance.pitch = 1;
    const voices = synth.getVoices();
    const voice = voices.find((item) => item.lang.toLowerCase().startsWith('en') && /natural|google|samantha|daniel|aria|guy/i.test(item.name))
      ?? voices.find((item) => item.lang.toLowerCase().startsWith('en'));
    if (voice) utterance.voice = voice;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (speechAvailable()) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export function useSpeech() {
  const available = speechAvailable();
  const speak = useCallback((text: string, rate?: number) => {
    if (!available) return false;
    return speakEnglish(text, rate);
  }, [available]);
  return { available, speak, stop: stopSpeaking };
}
