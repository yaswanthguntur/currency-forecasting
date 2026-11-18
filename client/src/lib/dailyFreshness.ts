export function getUtcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function hasUtcDayChanged(previousDay: string, currentDate = new Date()) {
  return previousDay !== getUtcDayKey(currentDate);
}

export function getMillisecondsUntilNextUtcDay(currentDate = new Date()) {
  const nextDay = new Date(currentDate);
  nextDay.setUTCHours(24, 0, 0, 0);
  return Math.max(1_000, nextDay.getTime() - currentDate.getTime());
}
