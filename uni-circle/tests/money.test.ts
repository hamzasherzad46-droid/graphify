import {
  afterSpending, confirmationKey, datesOf, makePlan, toDay, toIso, unsureItems, weekday, weeklyLows,
  type Direction, type Money, type MoneyItem, type Repeat,
} from '@/features/money/calculator';
import {
  dayText, gbp, headline, parseDate, parsePence, reason, runwayTitle, typeDate, verdict, whatsMissing,
} from '@/features/money/words';

const MON = toDay('2027-01-04'); // a Monday
let id = 0;
const item = (direction: Direction, name: string, amount: number, dueOn: string, repeats: Repeat = 'once', endsOn: string | null = null): MoneyItem =>
  ({ id: `i${++id}`, direction, name, amount, dueOn, repeats, endsOn });
const money = (amount: number, items: MoneyItem[] = [], more: Partial<Money> = {}): Money => ({
  balance: { amount, on: '2027-01-04', typedAt: null },
  foodWeekly: 0, cushion: 0, termStartsOn: null, items, log: [], confirmed: {}, ...more,
});
const shop = (spentOn: string, amount: number) => ({ id: `l${++id}`, kind: 'food' as const, amount, spentOn });

describe('the number', () => {
  it('spreads a bare balance evenly over ten weeks', () => {
    expect(weekday(MON)).toBe(0);
    const p = makePlan(money(70000), MON);
    expect(p.days).toHaveLength(70);
    expect(p.safe).toBe(1000);
  });

  it('has to last through the day the loan lands, not just until it', () => {
    const p = makePlan(money(10000, [item('in', 'Loan', 500000, '2027-01-13')]), MON);
    expect(p.safe).toBe(1000);
    expect(toIso(p.pinch.day)).toBe('2027-01-13');
  });

  it('isn’t fooled by a payday this week if rent then leaves you short before the next one', () => {
    const p = makePlan(money(100000, [
      item('in', 'Pay', 10000, '2027-01-06'), item('out', 'Rent', 95000, '2027-01-15'), item('in', 'Loan', 200000, '2027-01-20'),
    ]), MON);
    expect(toIso(p.pinch.day)).toBe('2027-01-20');
    expect(p.safe).toBe(Math.floor(15000 / 17));
  });

  it('needs rent covered before a loan that lands the same day', () => {
    const p = makePlan(money(30000, [item('in', 'Loan', 200000, '2027-01-13'), item('out', 'Rent', 45000, '2027-01-13')]), MON);
    expect(p.safe).toBe(0);
    expect(p.short).toBe(15000);
    expect(toIso(p.runsOut!.day)).toBe('2027-01-13');
  });

  it('looks past ten weeks when a dated loan is further off', () => {
    const p = makePlan(money(100000, [item('in', 'Loan', 150000, '2027-04-26')]), MON);
    expect(p.days).toHaveLength(113);
    expect(p.safe).toBe(Math.floor(100000 / 113));
  });

  it('never touches the cushion', () => expect(makePlan(money(75000, [], { cushion: 5000 }), MON).safe).toBe(1000));
  it('never counts an overdraft', () => expect(makePlan(money(-5000), MON).safe).toBe(0));
});

describe('food money', () => {
  it('is kept back for every day, week 10 included', () => {
    const p = makePlan(money(70000, [], { foodWeekly: 3500 }), MON);
    expect(p.safe).toBe(500);
    expect(p.days[69]!.free).toBeCloseTo(35000);
  });

  it('pays for food shops, so they don’t shrink the daily number', () => {
    const m = money(70000, [], { foodWeekly: 3500 });
    const before = makePlan(m, MON).safe;
    const p = makePlan({ ...m, log: [shop('2027-01-04', 3000)] }, MON);
    expect(p.safe).toBe(before);
    expect(p.inBank).toBe(67000);
  });

  it('works the same for a midweek shop', () => {
    const m = money(70000, [], { foodWeekly: 3500 });
    expect(makePlan({ ...m, log: [shop('2027-01-06', 2000)] }, MON + 2).safe).toBe(makePlan(m, MON + 2).safe);
  });
});

describe('already in the balance, or not yet?', () => {
  it('counts weekend money from Monday, and never twice', () => {
    const pay = item('in', 'Pay', 10000, '2027-01-09'); // Saturday
    expect(makePlan(money(5000, [pay]), MON).days.findIndex((d) => d.lands.length)).toBe(7);

    const sunday = toDay('2027-01-10');
    const m = money(15000, [pay]);
    const landings = (x: Money) => makePlan(x, sunday).days.flatMap((d) => d.lands).length;
    expect(unsureItems(m, sunday)).toHaveLength(1);
    expect(landings(m)).toBe(0);
    expect(landings({ ...m, confirmed: { [confirmationKey(pay.id, toDay('2027-01-09'))]: false } })).toBe(1);
  });

  it('treats a bill dated today as still to leave until told otherwise', () => {
    const rent = item('out', 'Rent', 40000, '2027-01-04', 'month');
    const m = money(50000, [rent]);
    expect(makePlan(m, MON).days[0]!.bills).toHaveLength(1);
    expect(makePlan({ ...m, confirmed: { [confirmationKey(rent.id, MON)]: true } }, MON).days[0]!.bills).toHaveLength(0);
  });
});

it('repeats on the right dates', () => {
  const list = (i: MoneyItem, a: string, b: string) => datesOf(i, toDay(a), toDay(b)).map(toIso);
  expect(list(item('out', 'x', 1, '2027-01-31', 'month'), '2027-01-01', '2027-04-30'))
    .toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  expect(list(item('in', 'x', 1, '2026-12-25', 'fortnight'), '2027-01-01', '2027-02-01')).toEqual(['2027-01-08', '2027-01-22']);
  expect(list(item('out', 'x', 1, '2027-01-05', 'week', '2027-01-15'), '2027-01-01', '2027-02-01')).toEqual(['2027-01-05', '2027-01-12']);
});

it('keeps its promise: spend the number every day and never run dry (2,000 made-up students)', () => {
  let x = 7;
  const rnd = (n: number) => (x = (x * 48271) % 2147483647) % n;
  const repeats: Repeat[] = ['once', 'week', 'fortnight', 'fourweek', 'month'];
  let solvent = 0;
  for (let k = 0; k < 2000; k++) {
    const today = MON + rnd(300);
    const items = Array.from({ length: rnd(7) }, () =>
      item(rnd(2) ? 'in' : 'out', 'x', 500 + rnd(90000), toIso(today + rnd(90) - 20), repeats[rnd(5)]));
    const m = money(rnd(300000), items, { foodWeekly: rnd(6000) });
    const p = makePlan(m, today);
    if (p.runsOut) {
      if (p.safe !== 0) throw new Error('gave a number while short');
      continue;
    }
    solvent++;
    const spare = (d: (typeof p.days)[number], rate: number) => d.free - rate * (d.day - today + 1);
    if (p.days.some((d) => spare(d, p.safe) < -1e-3)) throw new Error('ran dry');
    if (!p.days.some((d) => spare(d, p.safe + 1) < 1e-3)) throw new Error('too cautious: 1p more would have been fine');
    if (afterSpending(p, p.safe).rate < p.safe) throw new Error('spending the number shrank tomorrow’s');
    if (weeklyLows(m, p).some((w) => w.low < -1e-3)) throw new Error('chart dips below zero');
  }
  expect(solvent).toBeGreaterThan(300);
});

describe('words', () => {
  const m = money(64218, [item('out', 'Rent', 48000, '2027-01-15', 'month'), item('in', 'Wages', 11600, '2027-01-11', 'fortnight'),
    item('in', 'Student loan', 192000, '2027-02-01')], { foodWeekly: 3500 });

  it('says why', () => {
    expect(reason(m, makePlan(m, MON))).toBe('Your money has to last until Mon 25 Jan (Wages), with Rent (£480) to pay before then.');
    const short = money(40000, [item('out', 'Rent', 48000, '2027-01-15')]);
    expect(reason(short, makePlan(short, MON))).toMatch(/^You run out on Fri 15 Jan, when Rent leaves\. You need £80 more/);
  });

  it('answers “can I afford this?”', () => {
    const p = makePlan(m, MON);
    expect(verdict(p, 100)).toMatchObject({ title: 'Fine.', bad: false });
    expect(verdict(p, p.left + 500).title).toBe('£5 too much.');
    expect(verdict(p, 60000).title).toBe('Don’t.');
  });

  it('says when the number is too high to trust', () => {
    const says = (x: Money) => whatsMissing(x, makePlan(x, MON));
    expect(says(money(100))).toBe('Too high until you add your rent and bills, plus what you need for food, below.');
    expect(says(m)).toBeNull();
    // Never call £0 “too high”
    expect(says(money(100, [item('out', 'Rent', 48000, '2027-01-15')]))).toBe('And that’s before what you need for food. Add it below.');
  });

  it('counts week 10 from the start of term when it knows it', () => {
    expect(runwayTitle(m, makePlan(m, MON))).toBe('Food is covered to week 10');
    const inTerm = { ...m, termStartsOn: '2027-01-18' };
    const p = makePlan(inTerm, MON);
    expect(toIso(p.days[p.days.length - 1]!.day)).toBe('2027-03-28'); // Sunday of week 10
    expect(runwayTitle(inTerm, p)).toBe('Food is covered to week 10');
  });

  it('writes money and days', () => {
    expect([gbp(64218), gbp(48000), gbp(93), gbp(-250), gbp(0), gbp(1234567)]).toEqual(['£642.18', '£480', '93p', '−£2.50', '£0', '£12,345.67']);
    expect([headline(820), headline(1999)]).toEqual(['£8.20', '£19']);
    expect(dayText(MON)).toBe('Mon 4 Jan');
  });

  it('reads typed amounts, including keypads with a comma', () => {
    expect(['642.18', '£1,250.50', '1,250', '12,50', '.5'].map(parsePence)).toEqual([64218, 125050, 125000, 1250, 50]);
    expect(['', 'abc', '1.234', '-5', '12345678'].map(parsePence)).toEqual([null, null, null, null, null]);
  });

  it('reads typed dates', () => {
    expect([typeDate('1501'), typeDate('15012027'), typeDate('15/0')]).toEqual(['15/01', '15/01/2027', '15/0']);
    expect(parseDate('15/01', MON)).toBe('2027-01-15');
    expect(parseDate('01/01', MON)).toBe('2028-01-01');
    expect(parseDate('01/01', MON, 'nearest')).toBe('2027-01-01');
    expect(parseDate('31/02/2027', MON)).toBeNull();
    expect(parseDate('15/01/20', MON)).toBeNull();
  });
});
