import { createContext, useContext } from "react";
import { isChristmasTime, seasonalOn } from "../../lib/season";
import { useToday } from "../../lib/useToday";

/** True only inside a home screen that is dressed up (see HomeStack). */
export const FestiveContext = createContext(false);
export const useFestive = () => useContext(FestiveContext);

/** Should this person's home screen be dressed up today? */
export function useFestiveToday(uid: string | undefined) {
  const today = useToday(); // this phone's date, also on the partner's phone
  return Boolean(uid) && isChristmasTime(today) && seasonalOn(uid!);
}
