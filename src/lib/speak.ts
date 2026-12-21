// Read-aloud for low-literacy patients and caregivers. Uses the device's own voices (works offline).
import { useEffect, useState } from 'react';

export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  useEffect(() => () => void (supported && speechSynthesis.cancel()), [supported]);
  return {
    supported,
    speaking,
    toggle(text: string, lang = 'en') {
      if (!supported) return;
      if (speaking) {
        speechSynthesis.cancel();
        setSpeaking(false);
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
      if (voice) u.voice = voice;
      u.rate = 0.92;
      u.onend = u.onerror = () => setSpeaking(false);
      speechSynthesis.speak(u);
      setSpeaking(true);
    },
  };
}
