type Recognition = {
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};

type RecognitionConstructor = new () => Recognition;

export async function dictate(signal: AbortSignal): Promise<string> {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!Speech) throw new Error('Dictation is unavailable in this browser.');
  const recognition = new Speech();
  const abort = () => recognition.abort();
  signal.addEventListener('abort', abort, { once: true });
  try {
    return await new Promise<string>((resolve, reject) => {
      recognition.onresult = event => resolve(event.results[0][0].transcript.trim());
      recognition.onerror = event => reject(new Error(event.error === 'not-allowed'
        ? 'Allow microphone access to dictate.'
        : 'Could not transcribe speech. Please try again.'));
      recognition.onend = () => resolve('');
      recognition.start();
    });
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
