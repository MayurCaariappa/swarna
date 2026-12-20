import {
  energyLabel,
  exerciseLabel,
  flowLabel,
  MOODS,
  sexLabel,
  symptomLabel,
} from "../../lib/dailyLog";
import { MoodFace } from "../ui/PixelIcon";

/** Any day's log — her full entry or the partner's shared copy. */
interface LogLike {
  flow: string | null;
  symptoms: string[] | null;
  mood: string | null;
  energy: number | null;
  exercise?: string | null;
  exercise_types?: string[] | null;
  sex: string | null;
  notes: string | null;
  weight_kg?: number | null;
}

/** Compact read-only chips for a day's log (her Today card, partner views). */
export default function LogSummary({ log }: { log: LogLike }) {
  const items: string[] = [];
  const flow = flowLabel(log.flow);
  if (flow) items.push(`Flow: ${flow}`);
  const mood = MOODS.find((m) => m.value === log.mood);
  if (mood) items.push(mood.label);
  const energy = energyLabel(log.energy);
  if (energy) items.push(`Energy: ${energy}`);
  const exercise = exerciseLabel(
    log.exercise ?? null,
    log.exercise_types ?? null,
  );
  if (exercise) items.push(`Exercise: ${exercise}`);
  for (const s of log.symptoms ?? []) items.push(symptomLabel(s));
  const sex = sexLabel(log.sex);
  if (sex) items.push(`Sex: ${sex}`);
  if (log.weight_kg) items.push(`${log.weight_kg} kg`);

  return (
    <div className="stack" style={{ gap: 8 }}>
      {items.length > 0 && (
        <div className="chips">
          {items.map((t) => (
            <span key={t} className="chip">
              {t === mood?.label && <MoodFace mood={mood.value} size={16} />}
              {t}
            </span>
          ))}
        </div>
      )}
      {log.notes?.trim() && (
        <p className="small note-text">“{log.notes.trim()}”</p>
      )}
    </div>
  );
}
