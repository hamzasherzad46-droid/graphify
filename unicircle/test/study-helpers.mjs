/** Short ways to write a made-up student's work for the tests. */
process.env.TZ = 'Europe/London';
export const at = (ymd, h = 9, min = 0) => new Date(`${ymd}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`);
export const plus = (d, n, h = d.getHours(), m = d.getMinutes()) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, m);
export const student = (x = {}) => ({ modules: [{ id: 'psy', code: 'PSY', name: 'Psychology' }, { id: 'sta', code: 'STA', name: 'Statistics' }], sessions: [], assignments: [], exams: [], decks: [], focus: [], lectures: [], quizzes: [], reminders: [], ...x });
/** `hours` still to do, said by the student, so sums come out exact. */
export const essay = (id, due, hours, x = {}) => ({ id, moduleId: 'psy', title: id, kind: 'Essay', due: due.toISOString(), weight: 40, brief: '', milestones: [], draft: '', submitted: false, ...(hours === undefined ? {} : { workLeft: { min: hours * 60, at: '2020-01-01T00:00:00.000Z', done: 0 } }), ...x });
export const exam = (id, date, hours, x = {}) => ({ id, moduleId: 'sta', title: id, date: date.toISOString(), room: 'Hall', format: '', topics: [], plan: [], ...(hours === undefined ? {} : { workLeft: { min: hours * 60, at: '2020-01-01T00:00:00.000Z', done: 0 } }), ...x });
/** A weekly class: 0 = Monday. */
export const lesson = (id, day, start, end, x = {}) => ({ id, moduleId: 'psy', title: id, kind: 'Lecture', day, start, end, room: 'A1', source: 'manual', ...x });
export const focus = (start, minutes, x = {}) => ({ id: `f${+start}${Math.random()}`, startedAt: start.toISOString(), endedAt: new Date(+start + minutes * 60000).toISOString(), minutes, planned: minutes, completed: true, ...x });
export const deck = (id, n, due) => ({ id, moduleId: 'psy', title: id, cards: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, front: 'a', back: 'b', box: 0, due: due.toISOString() })) });
