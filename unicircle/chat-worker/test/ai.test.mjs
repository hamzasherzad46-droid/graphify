// UniCircle AI: who may use it, monthly allowances counted on the server, refunds when AI fails,
// Plus-only tools, transcription minutes, and the diagnostic check. Uses the stand-in AI (fake).
import { api, cleanup, done, ok, reg, student, verify, ws } from './lib.mjs';

const NOTES = 'Working memory is a limited capacity store. The phonological loop holds sounds for a short time. The visuospatial sketchpad holds images and spatial information. The central executive directs attention between them. Baddeley and Hitch proposed the model in 1974.';
try {
  // Unverified accounts can't use AI: one university email, one allowance.
  const U = await reg('Una Unverified');
  const p0 = (await api(U.token, '/api/plan')).json;
  ok(p0.plan === 'free' && p0.ai === true && p0.aiNeedsVerify === true && p0.limits.summaries === 5, 'plan: Free, AI on, needs a university email first');
  const r0 = await api(U.token, '/api/ai/summarise', 'POST', { title: 'L1', text: NOTES });
  ok(r0.status === 403 && r0.json.code === 'verify', 'unverified: AI refused with code verify');
  ok((await api(null, '/api/ai/summarise', 'POST', { text: NOTES })).status === 401, 'no account: 401');

  // Free allowance: 5 summaries a month, counted on the server.
  const A = await student('Ava Free', 'ava@manchester.ac.uk');
  const s1 = await api(A.token, '/api/ai/summarise', 'POST', { title: 'Memory', text: NOTES });
  ok(s1.status === 200 && s1.json.overview && s1.json.keyPoints.length > 0 && Array.isArray(s1.json.topics), 'summary: overview, key points and topics');
  ok(s1.json.quota?.used?.summaries === 1, 'the reply carries the new usage: 1 summary used');
  const fail = await api(A.token, '/api/ai/summarise', 'POST', { title: 'x', text: NOTES + ' FAIL_AI' });
  ok(fail.status === 502 && fail.json.code === 'failed', 'a failed AI answer: 502 failed');
  const busy = await api(A.token, '/api/ai/summarise', 'POST', { title: 'x', text: NOTES + ' BUSY_AI' });
  ok(busy.status === 503 && busy.json.code === 'busy', 'AI out for the day: 503 busy');
  ok((await api(A.token, '/api/plan')).json.used.summaries === 1, 'failed tries cost nothing (still 1 used)');
  for (let i = 0; i < 4; i++) await api(A.token, '/api/ai/summarise', 'POST', { title: 'Memory', text: NOTES });
  const over = await api(A.token, '/api/ai/summarise', 'POST', { title: 'Memory', text: NOTES });
  ok(over.status === 429 && over.json.code === 'limit' && /all 5/.test(over.json.error), `6th summary refused: ${over.json.error}`);
  ok((await api(A.token, '/api/plan')).json.used.summaries === 5, 'usage stays at the limit (5)');
  const rp = await api(A.token, '/api/ai/revisionPlan', 'POST', { exam: { title: 'Exam', date: '2027-01-20', topics: [{ id: 't1', name: 'Memory', confidence: 1 }] } });
  ok(rp.status === 403 && rp.json.code === 'plus', 'revision planning with AI is Plus only');
  ok((await api(A.token, '/api/ai/revisionPack', 'POST', { lectures: [{ title: 'L', text: NOTES }] })).json.code === 'plus', 'revision packs are Plus only');
  ok((await api(A.token, '/api/ai/nonsense', 'POST', {})).status === 404, 'unknown task: 404');

  // Every task gives the shape the app expects.
  const B = await student('Ben Tasks', 'ben@manchester.ac.uk');
  const fc = await api(B.token, '/api/ai/flashcards', 'POST', { text: NOTES });
  ok(fc.status === 200 && fc.json.cards.length > 0 && fc.json.cards.every((c) => c.front && c.back), `flashcards: ${fc.json.cards?.length} cards`);
  const qz = await api(B.token, '/api/ai/quiz', 'POST', { text: NOTES });
  ok(qz.status === 200 && qz.json.questions.every((q) => q.options.length === 4 && q.answer >= 0 && q.answer < 4), `quiz: ${qz.json.questions?.length} questions with 4 options`);
  const ask = await api(B.token, '/api/ai/ask', 'POST', { question: 'What does the phonological loop do?', material: [{ title: 'Memory lecture', text: NOTES }] });
  ok(ask.status === 200 && ask.json.text && ask.json.sources[0] === 'Memory lecture' && ask.json.quotes[0]?.quote, 'ask: answer with the lecture it came from and a quote');
  const asg = await api(B.token, '/api/ai/assignment', 'POST', { assignment: { title: 'Essay', kind: 'Essay', due: '2027-01-10', brief: 'Discuss memory.' }, moduleName: 'Psych' });
  ok(asg.status === 200 && asg.json.plan.length && asg.json.tips.length, 'assignment guidance: plan and tips');
  const mock = await api(B.token, '/api/ai/mock', 'POST', { text: NOTES, minutes: 20 });
  ok(mock.status === 200 && mock.json.questions.some((q) => q.type === 'mcq') && mock.json.questions.some((q) => q.type === 'written' && q.markScheme.length), 'mock exam: multiple choice and written questions with a mark scheme');
  const mark = await api(B.token, '/api/ai/mark', 'POST', { questions: [{ prompt: 'Explain', marks: 4, modelAnswer: 'x', markScheme: ['a'], answer: 'My answer' }, { prompt: 'Blank', marks: 3, modelAnswer: 'y', answer: '' }] });
  ok(mark.status === 200 && mark.json.results[0].score === 2 && mark.json.results[1].score === 0 && mark.json.results[1].marks === 3, 'marking: scores within the marks, blank answers score 0');
  const used = (await api(B.token, '/api/plan')).json.used;
  ok(used.flashcardSets === 1 && used.quizzes === 2 && used.assistant === 3, `each kind counted separately ${JSON.stringify(used)}`);

  // Transcription minutes.
  const audio = new Uint8Array(5000);
  const tr = await api(B.token, '/api/ai/transcribe?seconds=120', 'POST', audio, { 'Content-Type': 'audio/mp4' });
  ok(tr.status === 200 && tr.json.text && tr.json.segments.length === 3 && tr.json.segments[1].start === 4.2, 'transcript with timestamps');
  ok(tr.json.minutes === 1 && tr.json.quota.used.transcribeMinutes === 1, 'charged for what was really transcribed (1 minute, not the 2 claimed)');
  const big = await api(B.token, '/api/ai/transcribe?seconds=1860', 'POST', audio, { 'Content-Type': 'audio/mp4' });
  ok(big.status === 429 && big.json.code === 'limit' && /31 minutes.*29 left/.test(big.json.error), `too long for what's left: ${big.json.error}`);
  ok((await api(B.token, '/api/ai/transcribe?seconds=60', 'POST', audio, { 'Content-Type': 'text/plain' })).status === 415, 'not audio: 415');
  ok((await api(B.token, '/api/ai/transcribe?seconds=60', 'POST', new Uint8Array(10), { 'Content-Type': 'audio/mp4' })).status === 400, 'empty recording: 400');
  ok((await api(B.token, '/api/plan')).json.used.transcribeMinutes === 1, 'refused recordings cost nothing');
  const D = await student('Dee Fails', 'dee@manchester.ac.uk');
  const bad = await api(D.token, '/api/ai/transcribe?seconds=60', 'POST', new Uint8Array(4242), { 'Content-Type': 'audio/mp4' });
  ok(bad.status === 200 && bad.json.code === 'failed' && bad.json.error, 'transcription failing part-way: the error comes in the reply body');
  ok((await api(D.token, '/api/plan')).json.used.transcribeMinutes === 0, 'a failed transcription costs nothing');

  // Too much at once.
  const C = await student('Cal Quick', 'cal@manchester.ac.uk');
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await api(C.token, '/api/ai/ask', 'POST', { question: 'What is memory?' })).json.code || 'ok');
  ok(codes.slice(0, 10).every((c) => c === 'ok') && codes[10] === 'busy', 'more than 10 in a minute: slowed down');

  // The app owner has Plus, to try everything.
  const O = await student('Owner Admin', 'owner@gmail.com');
  const po = (await api(O.token, '/api/plan')).json;
  ok(po.plan === 'plus' && po.limits.summaries === 30 && po.limits.transcribeMinutes === 300 && po.features.revisionPlan, 'owner: Plus allowances (30 summaries, 300 minutes)');
  const orp = await api(O.token, '/api/ai/revisionPlan', 'POST', { exam: { title: 'Exam', date: '2099-01-20', topics: [{ id: 't1', name: 'Memory', confidence: 1 }] } });
  ok(orp.status === 200 && orp.json.tasks[0].topicId === 't1', 'Plus: AI revision plan');
  const pack = await api(O.token, '/api/ai/revisionPack', 'POST', { title: 'Pack', lectures: [{ title: 'L', text: NOTES }] });
  ok(pack.status === 200 && pack.json.sections[0].questions.length, 'Plus: revision pack');

  // The snapshot carries the plan; export and delete include usage.
  const w = await ws(B.token);
  ok(w.snap.plan?.used?.quizzes === 2, 'snapshot carries this month’s usage');
  w.close();
  const ex = (await api(B.token, '/api/me/export')).json;
  ok(ex.plan === 'free' && ex.aiUsage.some((r) => r.kind === 'quizzes' && r.n === 2), 'export lists AI usage');

  // Diagnostic check: only with the key.
  ok((await api(null, '/api/diag/ai?task=summarise', 'POST', { text: NOTES })).status === 404, 'diagnostic check hidden without the key');
  const dg = await api(null, '/api/diag/ai?task=summarise', 'POST', { text: NOTES }, { 'X-Diag-Key': process.env.DIAG || '' });
  ok(dg.status === 200 && dg.json.provider === 'fake' && dg.json.result.overview, 'diagnostic check works with the key');
  const dt = await api(null, '/api/diag/ai?task=transcribe', 'POST', new Uint8Array(3000), { 'X-Diag-Key': process.env.DIAG || '', 'Content-Type': 'audio/mp4' });
  ok(dt.status === 200 && dt.json.text && dt.json.segments.length === 3 && dt.json.took >= 0, 'diagnostic transcription check streams the result');
  ok((await api(null, '/api/diag/ai?task=transcribe', 'POST', new Uint8Array(3000), { 'Content-Type': 'audio/mp4' })).status === 404, 'diagnostic transcription hidden without the key');
} finally {
  await cleanup();
  done();
}
