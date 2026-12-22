// Is the "From your logs" line on? Remembered on this phone; on by default.

const key = (uid: string) => `swarna.discoveries.${uid}`;

export function discoveriesOn(uid: string) {
  try {
    return localStorage.getItem(key(uid)) !== "off";
  } catch {
    return true;
  }
}

export function setDiscoveriesOn(uid: string, on: boolean) {
  try {
    if (on) localStorage.removeItem(key(uid));
    else localStorage.setItem(key(uid), "off");
  } catch {
    /* ignore */
  }
}
