// Nigeria is UTC+1 all year, so "today" and "this week" use Lagos time.
export const lag = t => new Date(new Date(t).getTime() + 36e5).toISOString().slice(0, 10);
export const weekStart = t => { const d = new Date(new Date(t).getTime() + 36e5); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
export const MS = [{ id: "m1", target: 3, reward: 30 }, { id: "m2", target: 1, reward: 15 }, { id: "m3", target: 5000, reward: 40 }];
