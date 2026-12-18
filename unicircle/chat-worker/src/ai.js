/**
 * UniCircle AI: the study tasks (summaries, flashcards, quizzes, the assistant, transcription and
 * the rest) and the providers that run them.
 *
 * Providers (AI_PROVIDER):
 *   workers  Cloudflare Workers AI through the AI binding (the default when the binding exists)
 *   openai   OpenAI's API, when OPENAI_API_KEY is set (ready for later; models in OPENAI_MODEL and
 *            OPENAI_TRANSCRIBE_MODEL)
 *   fake     made-up but well-formed answers, for automated tests only
 *
 * Every task asks for JSON in a fixed shape, then checks and trims what came back, so the app only
 * ever gets the shapes it expects. Nothing here counts usage: the Hub does that before calling.
 */
import { Buffer } from 'node:buffer';

export const TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';

const SYSTEM = `You are UniCircle's study assistant for university students in the UK, across every subject and level.
Write in clear British English. Be accurate, concise and encouraging. Ground everything in the student's own material when it is provided, and say plainly when something is not covered by it.
Support learning rather than replacing it: never write assessed work (essays, reports, coursework answers) for the student. For coursework, give plans, guidance and feedback only.
Always reply with a single JSON object in exactly the shape asked for, and nothing else.`;

export class AiError extends Error {
  /** code: busy (AI has run out for today), failed (a bad answer or an error), off (no provider) */
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---------------------------------------------------------------------------------------------
// Small helpers

const str = (v, max = 600) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const strs = (v, n, max = 400) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

/** Reads JSON out of a model's reply even when it is wrapped in a code fence or has words around it. */
export function looseJson(text) {
  if (text && typeof text === 'object') return text;
  const s = String(text || '').replace(/```(?:json)?/gi, '');
  try {
    return JSON.parse(s);
  } catch {}
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(s.slice(a, b + 1));
    } catch {}
  }
  throw new AiError('failed', 'The AI answer couldn’t be read. Try again.');
}

function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

const STOP = new Set('the a an and or of to in on at for is are was were be been it this that with as by from what how why when which who do does did can could would should about into your you my i we they their there than then so if not no yes'.split(' '));
const words = (t) => (String(t).toLowerCase().match(/[a-z0-9][a-z0-9'-]+/g) || []).filter((w) => !STOP.has(w));

/** Cuts material into numbered passages and keeps the ones that best match the question. */
export function pickPassages(material, question, budget = 9000) {
  const passages = [];
  for (const m of material) {
    let cur = '';
    for (const s of sentences(m.text).length ? sentences(m.text) : [String(m.text || '')]) {
      if ((cur + ' ' + s).length > 700 && cur) {
        passages.push({ title: m.title, text: cur.trim() });
        cur = '';
      }
      cur += ' ' + s;
    }
    if (cur.trim()) passages.push({ title: m.title, text: cur.trim() });
  }
  const q = new Set(words(question));
  const df = new Map();
  for (const p of passages) for (const w of new Set(words(p.text))) df.set(w, (df.get(w) || 0) + 1);
  const scored = passages.map((p, i) => {
    let score = 0;
    for (const w of new Set(words(p.text))) if (q.has(w)) score += Math.log(1 + passages.length / (df.get(w) || 1));
    return { ...p, i, score };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const out = [];
  let used = 0;
  for (const p of scored) {
    if (used + p.text.length > budget) continue;
    out.push(p);
    used += p.text.length;
  }
  return out.sort((a, b) => a.i - b.i);
}

// ---------------------------------------------------------------------------------------------
// Providers

function quotaError(e) {
  const m = String(e?.message || e);
  return /4006|daily free allocation|neurons|capacity|rate limit|429/i.test(m);
}

function workersProvider(env) {
  const textModel = env.AI_TEXT_MODEL || TEXT_MODEL;
  const speechModel = env.AI_SPEECH_MODEL || SPEECH_MODEL;
  return {
    name: 'workers',
    async json({ user, schema, maxTokens = 1500 }) {
      const messages = [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: user },
      ];
      let res;
      try {
        res = await env.AI.run(textModel, { messages, max_tokens: maxTokens, temperature: 0.2, response_format: { type: 'json_schema', json_schema: schema } });
      } catch (e) {
        if (quotaError(e)) throw new AiError('busy', 'UniCircle AI has reached today’s limit. Try again tomorrow.', 503);
        // Some models don't take a schema: ask again in plain JSON mode, with the shape in the prompt.
        try {
          res = await env.AI.run(textModel, { messages, max_tokens: maxTokens, temperature: 0.2 });
        } catch (e2) {
          if (quotaError(e2)) throw new AiError('busy', 'UniCircle AI has reached today’s limit. Try again tomorrow.', 503);
          console.error('ai text', e2);
          throw new AiError('failed', 'UniCircle AI couldn’t answer just now. Try again.');
        }
      }
      const raw = typeof res === 'string' ? res : res?.response;
      this.lastRaw = raw;
      return looseJson(raw);
    },
    async transcribe({ bytes, contentType }) {
      let res;
      try {
        res = await env.AI.run(speechModel, { audio: Buffer.from(bytes).toString('base64'), task: 'transcribe', vad_filter: true, condition_on_previous_text: false });
      } catch (e) {
        if (quotaError(e)) throw new AiError('busy', 'UniCircle AI has reached today’s limit. Try again tomorrow.', 503);
        console.error('ai speech', contentType, e);
        throw new AiError('failed', 'That recording couldn’t be transcribed. Try again, or type your notes.');
      }
      return {
        text: str(res?.text, 400_000),
        segments: (res?.segments || []).map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: str(s.text, 2000) })).filter((s) => s.text),
        duration: Number(res?.transcription_info?.duration) || 0,
      };
    },
  };
}

/** OpenAI, for later: switch with AI_PROVIDER=openai and an OPENAI_API_KEY secret. */
function openaiProvider(env) {
  const base = (env.OPENAI_BASE || 'https://api.openai.com/v1').replace(/\/$/, '');
  const auth = { Authorization: `Bearer ${env.OPENAI_API_KEY}` };
  return {
    name: 'openai',
    async json({ user, schema, maxTokens = 1500 }) {
      const r = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || 'gpt-4.1-mini',
          max_tokens: maxTokens,
          temperature: 0.2,
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: user },
          ],
          response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
        }),
      });
      if (r.status === 429) throw new AiError('busy', 'UniCircle AI is busy. Try again in a minute.', 503);
      if (!r.ok) throw new AiError('failed', 'UniCircle AI couldn’t answer just now. Try again.');
      const j = await r.json();
      return looseJson(j.choices?.[0]?.message?.content);
    },
    async transcribe({ bytes, contentType }) {
      const form = new FormData();
      form.append('file', new Blob([bytes], { type: contentType || 'audio/mp4' }), 'lecture.m4a');
      form.append('model', env.OPENAI_TRANSCRIBE_MODEL || 'whisper-1');
      form.append('response_format', 'verbose_json');
      const r = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers: auth, body: form });
      if (r.status === 429) throw new AiError('busy', 'UniCircle AI is busy. Try again in a minute.', 503);
      if (!r.ok) throw new AiError('failed', 'That recording couldn’t be transcribed. Try again, or type your notes.');
      const j = await r.json();
      return {
        text: str(j.text, 400_000),
        segments: (j.segments || []).map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: str(s.text, 2000) })).filter((s) => s.text),
        duration: Number(j.duration) || 0,
      };
    },
  };
}

/** Well-formed made-up answers for automated tests. "FAIL_AI" in the input makes it fail. */
const fakeProvider = {
  name: 'fake',
  async json({ task, user }) {
    if (user.includes('FAIL_AI')) throw new AiError('failed', 'UniCircle AI couldn’t answer just now. Try again.');
    if (user.includes('BUSY_AI')) throw new AiError('busy', 'UniCircle AI has reached today’s limit. Try again tomorrow.', 503);
    const s = sentences(user.split('MATERIAL:').pop() || user);
    const first = s[0] || 'The material covers one main idea.';
    switch (task) {
      case 'summarise':
        return { overview: `Overview: ${first}`, keyPoints: s.slice(0, 4).length ? s.slice(0, 4) : [first], important: s.slice(0, 1), terms: [{ term: 'Working memory', definition: 'A short-term store for information in use.' }], topics: ['Main topic', 'Second topic'] };
      case 'notes':
        return { points: s.slice(0, 5) };
      case 'flashcards':
        return { cards: (s.length ? s : [first]).slice(0, 6).map((x, i) => ({ front: `Question ${i + 1} about: ${x.slice(0, 60)}`, back: x })) };
      case 'quiz':
        return { questions: [0, 1, 2].map((i) => ({ prompt: `Fake question ${i + 1}?`, options: ['Right answer', 'Wrong one', 'Also wrong', 'Not this'], answer: 0, explanation: 'Because the notes say so.' })) };
      case 'ask':
        return { answer: 'A fake answer, from passage 1.', citations: [1] };
      case 'assignment':
        return { plan: [{ title: 'Research', due: new Date(Date.now() + 86_400_000).toISOString() }], tips: ['Start early.'], feedback: ['Clear structure.'] };
      case 'revisionPlan':
        return { tasks: [{ date: new Date().toISOString().slice(0, 10), topic: 1, task: 'Active recall' }] };
      case 'revisionPack':
        return { title: 'Revision pack', sections: [{ heading: 'Topic one', summary: first, keyTerms: ['Term'], questions: [{ q: 'What is it?', a: 'This.' }] }] };
      case 'mock':
        return {
          questions: [
            { type: 'mcq', prompt: 'Fake MCQ?', options: ['Right', 'Wrong', 'Not this', 'Nor this'], answer: 0, marks: 1, explanation: 'Right is right.' },
            { type: 'written', prompt: 'Explain the main idea.', marks: 4, modelAnswer: first, markScheme: ['States the idea', 'Gives an example'] },
          ],
        };
      case 'mark':
        return { results: [{ question: 1, score: 2, feedback: 'Good start; add an example.' }] };
      default:
        return {};
    }
  },
  async transcribe({ bytes }) {
    if (bytes.byteLength === 4242) throw new AiError('failed', 'That recording couldn’t be transcribed. Try again, or type your notes.');
    const text = 'Today we look at working memory. The phonological loop holds sounds. The visuospatial sketchpad holds images.';
    const n = Math.max(1, Math.round(bytes.byteLength / 1000));
    return { text, segments: [{ start: 0, end: 4.2, text: 'Today we look at working memory.' }, { start: 4.2, end: 9, text: 'The phonological loop holds sounds.' }, { start: 9, end: 14, text: 'The visuospatial sketchpad holds images.' }], duration: n };
  },
};

export function providerFor(env) {
  const kind = String(env.AI_PROVIDER || (env.AI ? 'workers' : '')).toLowerCase();
  if (kind === 'fake') return fakeProvider;
  if (kind === 'openai') return env.OPENAI_API_KEY ? openaiProvider(env) : null;
  if (kind === 'workers') return env.AI ? workersProvider(env) : null;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Tasks: prompt, schema, and a check of what came back

const S = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const ARR = (items, min = 0, max) => ({ type: 'array', items, ...(min ? { minItems: min } : {}), ...(max ? { maxItems: max } : {}) });
const STR = { type: 'string' };
const INT = { type: 'integer' };

/** Long material is condensed in parts first, so the whole of a long lecture counts. */
async function condense(p, text, limit = 36_000) {
  if (text.length <= limit) return text;
  const parts = [];
  for (let i = 0; i < text.length && parts.length < 4; i += 18_000) parts.push(text.slice(i, i + 18_000));
  const notes = [];
  for (const [i, part] of parts.entries()) {
    const r = await p.json({
      task: 'notes',
      schema: S({ points: ARR(STR, 3, 12) }),
      maxTokens: 900,
      user: `Part ${i + 1} of ${parts.length} of a lecture. Write up to 10 detailed bullet points that keep every fact, definition, example and anything flagged as important or examinable. Reply as {"points": ["..."]}.\n\nMATERIAL:\n${part}`,
    });
    notes.push(...strs(r.points, 12, 500));
  }
  return notes.join('\n');
}

export const TASKS = {
  async summarise(p, { title, text }) {
    const material = await condense(p, String(text || ''));
    const r = await p.json({
      task: 'summarise',
      maxTokens: 1400,
      schema: S({ overview: STR, keyPoints: ARR(STR, 3, 8), important: ARR(STR, 0, 4), terms: ARR(S({ term: STR, definition: STR }), 0, 10), topics: ARR(STR, 2, 8) }),
      user: `Summarise this lecture${title ? ` ("${str(title, 120)}")` : ''} for revision.
Reply as {"overview": "2-3 sentences", "keyPoints": ["4-7 one-sentence key points"], "important": ["up to 4 things flagged as important or examinable"], "terms": [{"term": "...", "definition": "concise"}] (up to 10), "topics": ["3-8 short key topic names"]}.
Use only what is in the material.

MATERIAL:
${material}`,
    });
    const out = {
      overview: str(r.overview, 900),
      keyPoints: strs(r.keyPoints, 8),
      important: strs(r.important, 4),
      terms: (Array.isArray(r.terms) ? r.terms : []).map((t) => ({ term: str(t?.term, 80), definition: str(t?.definition, 300) })).filter((t) => t.term && t.definition).slice(0, 10),
      topics: strs(r.topics, 8, 80),
    };
    if (!out.overview && !out.keyPoints.length) throw new AiError('failed', 'The AI summary came back empty. Try again.');
    return out;
  },

  async flashcards(p, { text, count = 12 }) {
    const n = Math.min(30, Math.max(3, Number(count) || 12));
    const material = await condense(p, String(text || ''));
    const r = await p.json({
      task: 'flashcards',
      maxTokens: 2200,
      schema: S({ cards: ARR(S({ front: STR, back: STR }), Math.min(3, n), n) }),
      user: `Make ${n} flashcards for active recall from this material. Each front is a clear question or cue; each back is a short, accurate answer from the material. Cover the most important ideas, no duplicates.
Reply as {"cards": [{"front": "...", "back": "..."}]}.

MATERIAL:
${material}`,
    });
    const cards = (Array.isArray(r.cards) ? r.cards : []).map((c) => ({ front: str(c?.front, 300), back: str(c?.back, 600) })).filter((c) => c.front && c.back).slice(0, n);
    if (!cards.length) throw new AiError('failed', 'No flashcards came back. Try again.');
    return { cards };
  },

  async quiz(p, { text, count = 6 }) {
    const n = Math.min(15, Math.max(3, Number(count) || 6));
    const material = await condense(p, String(text || ''));
    const r = await p.json({
      task: 'quiz',
      maxTokens: 2400,
      schema: S({ questions: ARR(S({ prompt: STR, options: ARR(STR, 4, 4), answer: INT, explanation: STR }), Math.min(3, n), n) }),
      user: `Write ${n} multiple-choice questions that test understanding of this material, not trivia. Each has exactly 4 options, one correct; "answer" is the 0-based index of the correct option; vary its position. Give a one-sentence explanation.
Reply as {"questions": [{"prompt": "...", "options": ["a","b","c","d"], "answer": 0, "explanation": "..."}]}.

MATERIAL:
${material}`,
    });
    const questions = (Array.isArray(r.questions) ? r.questions : [])
      .map((q) => ({ prompt: str(q?.prompt, 400), options: strs(q?.options, 4, 200), answer: Number(q?.answer), explanation: str(q?.explanation, 500) }))
      .filter((q) => q.prompt && q.options.length === 4 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4 && new Set(q.options).size === 4)
      .slice(0, n);
    if (!questions.length) throw new AiError('failed', 'No quiz questions came back. Try again.');
    return { questions };
  },

  async ask(p, { question, history = [], material = [] }) {
    const q = str(question, 2000);
    if (!q) throw new AiError('failed', 'Ask a question first.', 400);
    const mats = (Array.isArray(material) ? material : []).slice(0, 40).map((m) => ({ title: str(m?.title, 140) || 'Notes', text: String(m?.text || '').slice(0, 120_000) }));
    const passages = mats.length ? pickPassages(mats, q) : [];
    const chat = (Array.isArray(history) ? history : [])
      .slice(-6)
      .map((h) => `${h?.role === 'assistant' ? 'Assistant' : 'Student'}: ${str(h?.text, 600)}`)
      .join('\n');
    const r = await p.json({
      task: 'ask',
      maxTokens: 1100,
      schema: S({ answer: STR, citations: ARR(INT, 0, 4) }),
      user: `${passages.length ? `The student's own notes, as numbered passages:\n${passages.map((x, i) => `[${i + 1}] (${x.title}) ${x.text}`).join('\n')}\n\n` : 'The student has no notes on this yet.\n\n'}${chat ? `Conversation so far:\n${chat}\n\n` : ''}Student's question: ${q}

Answer helpfully in plain British English (up to about 200 words, short paragraphs or a short list). Base the answer on the passages and cite the passage numbers you used in "citations". If the notes don't cover it, say so in one sentence, then give a brief general explanation and cite nothing.
Reply as {"answer": "...", "citations": [1, 2]}.`,
    });
    const answer = String(r.answer || '').trim().slice(0, 4000);
    if (!answer) throw new AiError('failed', 'The AI answer came back empty. Try again.');
    const cited = [...new Set((Array.isArray(r.citations) ? r.citations : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= passages.length).slice(0, 4);
    const quotes = cited.map((n) => ({ title: passages[n - 1].title, quote: passages[n - 1].text.slice(0, 280) }));
    return { text: answer, sources: [...new Set(quotes.map((x) => x.title))], quotes };
  },

  async assignment(p, { assignment = {}, moduleName = '', today }) {
    const a = assignment || {};
    const draft = String(a.draft || '').slice(0, 30_000);
    const r = await p.json({
      task: 'assignment',
      maxTokens: 1400,
      schema: S({ plan: ARR(S({ title: STR, due: STR }), 3, 8), tips: ARR(STR, 2, 6), feedback: ARR(STR, 2, 8) }),
      user: `Help a student plan this coursework. Do not write any of it for them.
Module: ${str(moduleName, 120)}
Title: ${str(a.title, 200)} (${str(a.kind, 40)}, ${Number(a.wordCount) || 'no'} word limit, worth ${Number(a.weight) || '?'}%)
Due: ${str(a.due, 40)}. Today: ${str(today, 40) || new Date().toISOString()}
Brief: ${str(a.brief, 4000)}
${draft ? `Their draft so far:\n${draft}` : 'No draft yet.'}

Reply as {"plan": [{"title": "a step", "due": "ISO date before the deadline"}] (4-7 steps), "tips": ["3-5 specific tips for this brief"], "feedback": ["3-6 points of feedback on the draft: structure, argument, use of the brief, referencing; or what to do first if there is no draft"]}.`,
    });
    const plan = (Array.isArray(r.plan) ? r.plan : []).map((x) => ({ title: str(x?.title, 160), due: str(x?.due, 40) })).filter((x) => x.title && !Number.isNaN(Date.parse(x.due))).slice(0, 8);
    const out = { plan: plan.map((x) => ({ ...x, due: new Date(x.due).toISOString() })), tips: strs(r.tips, 6), feedback: strs(r.feedback, 8) };
    if (!out.plan.length && !out.feedback.length) throw new AiError('failed', 'The AI guidance came back empty. Try again.');
    return out;
  },

  async revisionPlan(p, { exam = {}, today }) {
    const topics = (Array.isArray(exam?.topics) ? exam.topics : []).slice(0, 30).map((t, i) => ({ n: i + 1, id: String(t?.id || ''), name: str(t?.name, 120), confidence: Number(t?.confidence) || 0 }));
    if (!topics.length) throw new AiError('failed', 'Add some topics first.', 400);
    const start = str(today, 40) || new Date().toISOString();
    const r = await p.json({
      task: 'revisionPlan',
      maxTokens: 1800,
      schema: S({ tasks: ARR(S({ date: STR, topic: INT, task: STR }), Math.min(4, topics.length * 2), 28) }),
      user: `Plan revision for an exam: ${str(exam?.title, 160)} on ${str(exam?.date, 40)} (format: ${str(exam?.format, 80) || 'not given'}). Today is ${start}.
Topics, with the student's confidence from 0 (none) to 3 (confident):
${topics.map((t) => `${t.n}. ${t.name} (confidence ${t.confidence})`).join('\n')}
Spread up to 2 short sessions a day from today until the day before the exam, more for weaker topics, with spaced repetition and practice questions near the end. Each task is one specific, active activity (under 15 words).
Reply as {"tasks": [{"date": "YYYY-MM-DD", "topic": 1, "task": "..."}]} with at most 28 tasks.`,
    });
    const examDay = Date.parse(exam?.date) || Infinity;
    const tasks = (Array.isArray(r.tasks) ? r.tasks : [])
      .map((x) => ({ date: str(x?.date, 40), topic: topics[Number(x?.topic) - 1], task: str(x?.task, 160) }))
      .filter((x) => x.topic && x.task && !Number.isNaN(Date.parse(x.date)) && Date.parse(x.date) < examDay)
      .slice(0, 28)
      .map((x) => ({ date: new Date(x.date).toISOString(), topicId: x.topic.id, task: x.task, done: false }));
    if (!tasks.length) throw new AiError('failed', 'The AI plan came back empty. Try again.');
    return { tasks };
  },

  async revisionPack(p, { title, lectures = [] }) {
    const ls = (Array.isArray(lectures) ? lectures : []).slice(0, 12).map((l) => ({ title: str(l?.title, 140), text: String(l?.text || '').slice(0, 60_000) }));
    if (!ls.length) throw new AiError('failed', 'Choose some lectures first.', 400);
    const material = await condense(p, ls.map((l) => `## ${l.title}\n${l.text}`).join('\n\n'), 30_000);
    const r = await p.json({
      task: 'revisionPack',
      maxTokens: 3000,
      schema: S({ title: STR, sections: ARR(S({ heading: STR, summary: STR, keyTerms: ARR(STR, 1, 10), questions: ARR(S({ q: STR, a: STR }), 2, 4) }), 2, 8) }),
      user: `Make a revision pack${title ? ` called "${str(title, 120)}"` : ''} from these lecture notes. One section per main topic (3-8 sections): a short summary paragraph, key terms, and 2-3 practice questions with model answers.
Reply as {"title": "...", "sections": [{"heading": "...", "summary": "...", "keyTerms": ["..."], "questions": [{"q": "...", "a": "..."}]}]}.

MATERIAL:
${material}`,
    });
    const sections = (Array.isArray(r.sections) ? r.sections : [])
      .map((s) => ({
        heading: str(s?.heading, 140),
        summary: str(s?.summary, 1500),
        keyTerms: strs(s?.keyTerms, 10, 120),
        questions: (Array.isArray(s?.questions) ? s.questions : []).map((q) => ({ q: str(q?.q, 400), a: str(q?.a, 1200) })).filter((q) => q.q && q.a).slice(0, 4),
      }))
      .filter((s) => s.heading && s.summary)
      .slice(0, 10);
    if (!sections.length) throw new AiError('failed', 'The revision pack came back empty. Try again.');
    return { title: str(r.title, 140) || str(title, 140) || 'Revision pack', sections };
  },

  /** A timed mock exam paper: multiple choice (marked automatically) and written questions (marked against a scheme). */
  async mock(p, { text, title, minutes = 30, written = 2, mcq = 8 }) {
    const nW = Math.min(5, Math.max(0, Number(written) || 0));
    const nM = Math.min(20, Math.max(nW ? 0 : 3, Number(mcq) || 0));
    const material = await condense(p, String(text || ''));
    const r = await p.json({
      task: 'mock',
      maxTokens: 3200,
      schema: S({ questions: ARR(S({ type: { type: 'string', enum: ['mcq', 'written'] }, prompt: STR, options: ARR(STR, 0, 4), answer: INT, marks: INT, explanation: STR, modelAnswer: STR, markScheme: ARR(STR, 0, 12) }, ['type', 'prompt', 'marks']), Math.max(2, Math.min(nM + nW, 4)), nM + nW || 25) }),
      user: `Write a ${Number(minutes) || 30}-minute mock exam${title ? ` for "${str(title, 120)}"` : ''} from this material, in the style of a UK university exam: ${nM} multiple-choice questions and ${nW} written questions.
Multiple choice: {"type": "mcq", "prompt": "...", "options": ["a","b","c","d"], "answer": 0-based index of the correct option, "marks": 1, "explanation": "one sentence"}.
Written: {"type": "written", "prompt": "...", "marks": 4 to 10, "modelAnswer": "a strong answer", "markScheme": ["one mark-worthy point per item"]}.
Reply as {"questions": [...]}.

MATERIAL:
${material}`,
    });
    const qs = [];
    for (const q of Array.isArray(r.questions) ? r.questions : []) {
      if (q?.type === 'mcq') {
        const options = strs(q.options, 4, 200);
        const answer = Number(q.answer);
        if (str(q.prompt) && options.length === 4 && new Set(options).size === 4 && Number.isInteger(answer) && answer >= 0 && answer < 4)
          qs.push({ type: 'mcq', prompt: str(q.prompt, 500), options, answer, marks: 1, explanation: str(q.explanation, 400) });
      } else if (q?.type === 'written') {
        const marks = Math.min(20, Math.max(1, Math.round(Number(q.marks) || 4)));
        const scheme = strs(q.markScheme, 12, 300);
        if (str(q.prompt) && str(q.modelAnswer)) qs.push({ type: 'written', prompt: str(q.prompt, 800), marks, modelAnswer: str(q.modelAnswer, 3000), markScheme: scheme });
      }
    }
    if (!qs.length) throw new AiError('failed', 'The mock exam came back empty. Try again.');
    return { questions: qs.slice(0, nM + nW || 25) };
  },

  /** Marks written answers against their mark schemes. */
  async mark(p, { questions = [] }) {
    const qs = (Array.isArray(questions) ? questions : []).slice(0, 10).map((q, i) => ({
      n: i + 1,
      prompt: str(q?.prompt, 800),
      marks: Math.min(20, Math.max(1, Math.round(Number(q?.marks) || 4))),
      modelAnswer: str(q?.modelAnswer, 3000),
      markScheme: strs(q?.markScheme, 12, 300),
      answer: String(q?.answer || '').slice(0, 6000),
    }));
    if (!qs.length) throw new AiError('failed', 'Nothing to mark.', 400);
    const r = await p.json({
      task: 'mark',
      maxTokens: 1500,
      schema: S({ results: ARR(S({ question: INT, score: INT, feedback: STR }), qs.length, qs.length) }),
      user: `Mark these exam answers fairly, like a UK university examiner, using the mark scheme. Give whole marks only, and up to 2 sentences of specific feedback on how to gain more marks. A blank answer scores 0.
${qs.map((q) => `Question ${q.n} (${q.marks} marks): ${q.prompt}\nMark scheme: ${q.markScheme.join('; ') || 'use the model answer'}\nModel answer: ${q.modelAnswer}\nStudent answer: ${q.answer.trim() || '(blank)'}`).join('\n\n')}

Reply as {"results": [{"question": 1, "score": 0, "feedback": "..."}]}.`,
    });
    const byN = new Map((Array.isArray(r.results) ? r.results : []).map((x) => [Number(x?.question), x]));
    return {
      results: qs.map((q) => {
        const x = byN.get(q.n);
        const blank = !q.answer.trim();
        const score = blank ? 0 : Math.min(q.marks, Math.max(0, Math.round(Number(x?.score) || 0)));
        return { score, marks: q.marks, feedback: blank ? 'No answer given.' : str(x?.feedback, 600) || 'Compare your answer with the model answer.' };
      }),
    };
  },
};

/** The kind of allowance each task uses, how much, and whether it needs Plus. */
export const COSTS = {
  summarise: { kind: 'summaries' },
  flashcards: { kind: 'flashcardSets' },
  quiz: { kind: 'quizzes' },
  mock: { kind: 'quizzes' },
  ask: { kind: 'assistant' },
  assignment: { kind: 'assistant' },
  mark: { kind: 'assistant' },
  revisionPlan: { kind: 'assistant', feature: 'revisionPlan' },
  revisionPack: { kind: 'summaries', feature: 'revisionPack' },
};

