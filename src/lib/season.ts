// Seasonal touches on the home screens. Only Christmas for now: 15 December to
// 1 January by this phone's date, so it comes and goes without an update.
// The on/off choice is remembered on this phone; on by default.

/** `today` is yyyy-MM-dd. */
export function isChristmasTime(today: string) {
  const day = today.slice(5);
  return day >= "12-15" || day === "01-01";
}

/** A greeting for the day itself, in place of "Evening, Sonal". */
export function seasonGreeting(today: string) {
  return today.slice(5) === "12-25" ? "Merry Christmas" : null;
}

const key = (uid: string) => `swarna.seasonal.${uid}`;

export function seasonalOn(uid: string) {
  try {
    return localStorage.getItem(key(uid)) !== "off";
  } catch {
    return true;
  }
}

export function setSeasonalOn(uid: string, on: boolean) {
  try {
    if (on) localStorage.removeItem(key(uid));
    else localStorage.setItem(key(uid), "off");
  } catch {
    /* ignore */
  }
}
