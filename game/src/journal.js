// The discovery log: a running list of what the ship found, bought, lost and heard, newest last.
// The HUD shows the last few lines; each line has a tone that picks its icon and colour.

export const TONES = {
  find: { icon: '◈', color: '#6fe8d2' },
  loot: { icon: '▲', color: '#ffd86b' },
  info: { icon: '•', color: '#9db4d8' },
  warn: { icon: '⚠', color: '#ff7a6a' },
  story: { icon: '✦', color: '#ff8fe0' },
  ping: { icon: '◌', color: '#6cc7ff' },
};

const LIMIT = 80;

/** Mission time as T+MM:SS. */
export function missionClock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `T+${String(minutes).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

/** Add a line to the log: tone is a key of TONES, text one short sentence. */
export function addEntry(game, tone, text) {
  game.journal.push({ time: game.time, tone, text });
  if (game.journal.length > LIMIT) game.journal.shift();
}

/** The last `count` lines, oldest first. */
export function recentEntries(game, count) {
  return game.journal.slice(Math.max(0, game.journal.length - count));
}

/** Tell the outside world something happened (the loop turns these into sounds): 'ping', 'discovery', 'loot', 'hit'... */
export function announce(game, name) {
  game.events.push(name);
}

/** A toast: a line that floats up on screen for a few seconds ("DISCOVERY", "REGION", ...). */
export function addToast(game, title, text, color) {
  const same = game.toasts.find((toast) => toast.title === title && toast.text === text);
  if (same) {
    same.age = Math.min(same.age, 0.5);
    return;
  }
  game.toasts.push({ title, text, color, age: 0, life: 4.2 });
  if (game.toasts.length > 4) game.toasts.shift();
}
