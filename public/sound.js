/** Frequencies in hertz. */
const LOW_NOTE = 660;
const HIGH_NOTE = 990;
const NOTE_SECONDS = 0.22;
const VOLUME = 0.3;

/** Browsers keep a page silent until someone has clicked on it. A reload starts that over. */
export const canPlaySound = () => navigator.userActivation.hasBeenActive;

/** Two notes, played twice: rising for an entry up, falling for an entry down. */
export function playEntrySound(direction) {
  const audio = new AudioContext();
  const notes = direction > 0 ? [LOW_NOTE, HIGH_NOTE] : [HIGH_NOTE, LOW_NOTE];
  const melody = [...notes, ...notes];
  melody.forEach((frequency, position) => playNote(audio, frequency, position * NOTE_SECONDS));
  setTimeout(() => audio.close(), (melody.length + 1) * NOTE_SECONDS * 1000);
}

function playNote(audio, frequency, delay) {
  const startsAt = audio.currentTime + delay;
  const endsAt = startsAt + NOTE_SECONDS;
  const note = new OscillatorNode(audio, { frequency });
  const volume = new GainNode(audio, { gain: VOLUME });
  // Fades out, because a note that is cut off clicks. The ramp cannot reach zero itself.
  volume.gain.setValueAtTime(VOLUME, startsAt);
  volume.gain.exponentialRampToValueAtTime(0.001, endsAt);
  note.connect(volume).connect(audio.destination);
  note.start(startsAt);
  note.stop(endsAt);
}
