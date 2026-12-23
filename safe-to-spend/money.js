// The arithmetic behind the one number. No page code in here, so it can be tested on its own.
//
// Amounts are whole pence. A "day" is a whole number (days since 1 Jan 1970), so there are
// no time zones or clock changes to get wrong.
//
// The rule: find the most you could spend EVERY day, starting today, such that on no single
// day would the bank run dry, after bills and food. Each future day sets its own limit
// (money available by then / days until then). The lowest limit is the answer, and the day
// it falls on is the "pinch".
//
// When it's unclear, it errs on the side of a smaller number:
//   * On any given day, bills and spending leave BEFORE money lands.
//   * Money due at a weekend is counted from the Monday.
globalThis.Money = (() => {
  const toDay = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 864e5);
  };
  const toIso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  const weekday = (n) => (n + 3) % 7; // 0 = Monday
  const monday = (n) => n - weekday(n);
  const roll = (n) => (weekday(n) > 4 ? monday(n) + 7 : n); // Sat/Sun -> Monday

  const STEP = { week: 7, fortnight: 14, fourweek: 28 };
  const RUNWAY = 70; // always look at least ten weeks ahead
  const FURTHEST = 400;

  // Every date an item falls on between two days (inclusive).
  function dates(item, from, to) {
    const start = toDay(item.date);
    const last = item.rep !== 'once' && item.end ? Math.min(to, toDay(item.end)) : to;
    const out = [];
    if (item.rep === 'once') {
      if (start >= from && start <= last) out.push(start);
    } else if (item.rep === 'month') {
      const [y, m, d] = item.date.split('-').map(Number);
      for (let k = 0; k < 1200; k++) {
        const daysInMonth = new Date(Date.UTC(y, m + k, 0)).getUTCDate();
        const n = Math.round(Date.UTC(y, m - 1 + k, Math.min(d, daysInMonth)) / 864e5);
        if (n > last) break;
        if (n >= from) out.push(n);
      }
    } else {
      const step = STEP[item.rep];
      let n = start + Math.max(0, Math.ceil((from - start) / step)) * step;
      for (; n <= last; n += step) out.push(n);
    }
    return out;
  }

  const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);

  // Items due today (or over a weekend that hasn't cleared): is this already in the balance?
  function unsure(s, today) {
    const list = [];
    for (const item of s.items)
      for (const day of dates(item, today - 2, today))
        if (roll(day) >= today) {
          const key = item.id + '@' + day;
          list.push({ item, day, key, counted: s.done[key] ?? item.dir === 'in' });
        }
    return list;
  }

  function lastDay(s, today) {
    let end = today + RUNWAY - 1;
    if (s.term) {
      const tenth = monday(toDay(s.term)) + RUNWAY - 1;
      if (tenth - today < 200) end = Math.max(end, tenth);
    }
    for (const i of s.items) if (i.rep === 'once') end = Math.max(end, roll(toDay(i.date)));
    return Math.min(end, today + FURTHEST);
  }

  function work(s, today) {
    const end = lastDay(s, today);
    const N = end - today + 1;
    const todays = s.log.filter((l) => toDay(l.date) === today);
    const spent = sum(todays.filter((l) => l.kind === 'spend'), (l) => l.amt);
    const shopped = sum(todays.filter((l) => l.kind === 'food'), (l) => l.amt);

    const bills = Array.from({ length: N }, () => []);
    const lands = Array.from({ length: N }, () => []);
    for (const u of unsure(s, today)) {
      if (u.counted) continue;
      if (u.item.dir === 'out') bills[0].push(u.item);
      else lands[roll(u.day) - today].push(u.item);
    }
    for (const item of s.items)
      for (const day of dates(item, today + 1, end)) {
        if (item.dir === 'out') bills[day - today].push(item);
        else if (roll(day) <= end) lands[roll(day) - today].push(item);
      }

    // Food: this week's share for the days left. A logged shop covers the days from that shop
    // to Sunday first, so it isn't charged to the daily number as well.
    const weekly = s.food || 0;
    const left = 7 - weekday(today);
    const shops = s.log.filter((l) => l.kind === 'food' && toDay(l.date) >= monday(today));
    const first = Math.min(today, ...shops.map((l) => toDay(l.date)));
    const need = (weekly * (7 - weekday(first))) / 7;
    const thisWeek = Math.min((weekly * left) / 7, Math.max(0, need - sum(shops, (l) => l.amt)));

    // free[t]: what's available for spending by the end of day t, before money lands that day.
    const free = [];
    const after = []; // the same, once that day's money has landed
    let cash = s.bal.amt - shopped - (s.cushion || 0);
    for (let t = 0; t < N; t++) {
      cash -= sum(bills[t], (i) => i.amt) + (t < left ? thisWeek / left : weekly / 7);
      free.push(cash);
      cash += sum(lands[t], (i) => i.amt);
      after.push(cash);
    }

    let pinch = 0;
    let broke = -1;
    let worst = 0;
    for (let t = 0; t < N; t++) {
      if (free[t] / (t + 1) < free[pinch] / (pinch + 1) - 1e-9) pinch = t;
      if (free[t] < -1e-6 && broke < 0) broke = t;
      if (free[t] < free[worst]) worst = t;
    }
    const safe = Math.max(0, Math.floor(free[pinch] / (pinch + 1) + 1e-6));

    // If `total` is spent today, what's the daily number from tomorrow?
    function tomorrow(total) {
      let rate = Infinity;
      let bad = -1;
      let low = 0;
      for (let t = 0; t < N; t++) {
        const f = free[t] - total;
        if (f < -1e-6) {
          if (bad < 0) bad = t;
          low = Math.min(low, f);
        }
        if (t) rate = Math.min(rate, f / t);
      }
      return { rate: Math.max(0, Math.floor(rate + 1e-6)), bad, short: Math.ceil(-low - 1e-6) };
    }

    return {
      today, end, N, free, after, bills, lands, spent, shopped, safe, pinch, broke,
      short: broke < 0 ? 0 : Math.ceil(-free[worst] - 1e-6), worst,
      left: safe - spent, now: s.bal.amt - spent - shopped, tomorrow,
    };
  }

  return { toDay, toIso, weekday, monday, roll, dates, unsure, work };
})();
