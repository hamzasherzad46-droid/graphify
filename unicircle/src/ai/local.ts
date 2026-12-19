/**
 * On-device study engine.
 *
 * Runs entirely on the phone with no network, so every AI feature in UniCircle works offline
 * and before a backend is configured. It is extractive (it selects and restructures the
 * student's own material rather than inventing content), which also keeps it honest.
 * When UniCircle AI is available on the server, `src/ai/index.ts` uses it and falls back to
 * this engine when it can't (offline, email not confirmed, or the month's allowance used).
 */
import type { Assignment, Exam, Flashcard, LectureSummary, MockMark, MockQuestion, QuizQuestion, RevisionTask } from '@/data/types';
import { addDays, daysUntil, startOfDay } from '@/lib/date';
import { uid } from '@/lib/id';

const STOP = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just let like lot me more most my no nor not now of off on once only or other our out over own really right same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours okay ok so um uh yeah gonna kind sort thing things going get got one two three today we're you're it's that's there's let's i'm`.split(
    /\s+/,
  ),
);

const CUE = /\b(important|key|crucial(ly)?|remember|exam|assess|note that|in summary|to summarise|the main|significant(ly)?|must|essential|fundamental|definition|defined as)\b/i;

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z'-]+/g) || []).filter((w) => w.length > 2 && !STOP.has(w));
}

function frequencies(words: string[]): Map<string, number> {
  const f = new Map<string, number>();
  for (const w of words) f.set(w, (f.get(w) || 0) + 1);
  return f;
}

function scoreSentences(sentences: string[]) {
  const freq = frequencies(sentences.flatMap(tokens));
  const max = Math.max(1, ...freq.values());
  return sentences.map((s, i) => {
    const t = tokens(s);
    const base = t.reduce((acc, w) => acc + (freq.get(w) || 0) / max, 0) / Math.pow(Math.max(t.length, 1), 0.55);
    const cue = CUE.test(s) ? 0.6 : 0;
    const position = i < 2 ? 0.25 : 0;
    return { s, i, score: base + cue + position, cue: cue > 0 };
  });
}

const DEF = /^(?:the |a |an )?([A-Za-z][\w'’ -]{2,48}?)\s+(?:is|are|refers to|is defined as|describes|means)\s+(.{12,220})$/i;

export function extractTerms(text: string): { term: string; definition: string }[] {
  const out: { term: string; definition: string }[] = [];
  const seen = new Set<string>();
  for (const s of splitSentences(text)) {
    const m = s.replace(/[.!?]$/, '').match(DEF);
    if (!m) continue;
    const term = m[1].trim().replace(/^(so|now|and|but)\s+/i, '');
    const words = term.split(/\s+/);
    if (words.length > 5 || STOP.has(term.toLowerCase()) || /^(this|that|it|there|which|what|he|she|they|we)\b/i.test(term)) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const def = m[2].trim();
    out.push({ term: term[0].toUpperCase() + term.slice(1), definition: def[0].toUpperCase() + def.slice(1) + '.' });
  }
  return out.slice(0, 10);
}

export function summarise(transcript: string): LectureSummary {
  const sentences = splitSentences(transcript);
  if (sentences.length === 0) {
    return { overview: 'Add a transcript or notes to generate a summary.', keyPoints: [], important: [], terms: [], generatedBy: 'device' };
  }
  const scored = scoreSentences(sentences);
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const keyPoints = ranked
    .slice(0, Math.min(6, Math.max(3, Math.round(sentences.length / 5))))
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
  const overviewIdx = new Set(ranked.slice(0, 2).map((x) => x.i));
  const important = scored
    .filter((x) => x.cue && !overviewIdx.has(x.i))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
  const overview = ranked
    .slice(0, 2)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s)
    .join(' ');
  return { overview, keyPoints, important, terms: extractTerms(transcript), generatedBy: 'device' };
}

function keywordOf(sentence: string, freq: Map<string, number>): string | null {
  const candidates = (sentence.match(/[A-Za-z][a-z'-]{4,}/g) || []).filter((w) => !STOP.has(w.toLowerCase()));
  if (!candidates.length) return null;
  return candidates.sort((a, b) => (freq.get(b.toLowerCase()) || 0) - (freq.get(a.toLowerCase()) || 0))[0];
}

export function flashcards(text: string, limit = 12): Omit<Flashcard, 'id'>[] {
  const now = new Date().toISOString();
  const cards: Omit<Flashcard, 'id'>[] = extractTerms(text).map((t) => ({
    front: `What is meant by “${t.term}”?`,
    back: t.definition,
    box: 0,
    due: now,
  }));
  const sentences = splitSentences(text);
  const freq = frequencies(sentences.flatMap(tokens));
  const used = new Set(cards.map((c) => c.back));
  for (const { s } of [...scoreSentences(sentences)].sort((a, b) => b.score - a.score)) {
    if (cards.length >= limit) break;
    if (used.has(s)) continue;
    const kw = keywordOf(s, freq);
    if (!kw) continue;
    cards.push({ front: s.replace(new RegExp(`\\b${kw}\\b`), '_____'), back: kw, box: 0, due: now });
    used.add(s);
  }
  return cards.slice(0, limit);
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function quiz(text: string, limit = 6): Omit<QuizQuestion, 'id'>[] {
  const terms = extractTerms(text);
  const out: Omit<QuizQuestion, 'id'>[] = [];
  if (terms.length >= 4) {
    for (const t of terms.slice(0, limit)) {
      const distractors = shuffle(terms.filter((x) => x.term !== t.term))
        .slice(0, 3)
        .map((x) => x.definition);
      const options = shuffle([t.definition, ...distractors]);
      out.push({
        prompt: `Which statement best describes ${t.term}?`,
        options,
        answer: options.indexOf(t.definition),
        explanation: `${t.term}: ${t.definition}`,
      });
    }
  }
  const sentences = splitSentences(text);
  const freq = frequencies(sentences.flatMap(tokens));
  const pool = [...freq.entries()]
    .filter(([w]) => w.length > 4)
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);
  for (const { s } of [...scoreSentences(sentences)].sort((a, b) => b.score - a.score)) {
    if (out.length >= limit) break;
    const kw = keywordOf(s, freq);
    if (!kw) continue;
    const distractors = shuffle(pool.filter((w) => w !== kw.toLowerCase())).slice(0, 3);
    if (distractors.length < 3) continue;
    const options = shuffle([kw.toLowerCase(), ...distractors]);
    out.push({
      prompt: `Fill the gap: ${s.replace(new RegExp(`\\b${kw}\\b`), '_____')}`,
      options,
      answer: options.indexOf(kw.toLowerCase()),
      explanation: s,
    });
  }
  return out;
}

/** Retrieval-based answer over the student's own lecture material. */
export function answer(question: string, material: { title: string; text: string }[]): { text: string; sources: string[] } {
  const q = new Set(tokens(question));
  const lower = question.toLowerCase();
  if (!material.length) {
    return {
      text: 'I don’t have any lecture material yet. Record or paste a lecture in Study and I’ll answer from your own notes.',
      sources: [],
    };
  }
  if (/\b(quiz|test) me\b/.test(lower)) {
    const all = material.map((m) => m.text).join(' ');
    const qs = quiz(all, 1);
    if (qs[0]) {
      const q0 = qs[0];
      return {
        text: `Quick question:\n\n${q0.prompt}\n\n${q0.options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}\n\nReply with your answer — it’s ${'ABCD'[q0.answer]}, but have a go first!`,
        sources: material.map((m) => m.title).slice(0, 1),
      };
    }
  }
  const scored: { s: string; title: string; score: number }[] = [];
  for (const m of material) {
    for (const s of splitSentences(m.text)) {
      const t = tokens(s);
      const overlap = t.filter((w) => q.has(w) || [...q].some((qw) => qw.length > 4 && (w.startsWith(qw.slice(0, 5)) || qw.startsWith(w.slice(0, 5))))).length;
      if (overlap) scored.push({ s, title: m.title, score: overlap / Math.sqrt(t.length + 1) + (CUE.test(s) ? 0.2 : 0) });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 3);
  if (!top.length) {
    return {
      text: 'I couldn’t find that in your lecture material. Try rephrasing with terms your lecturer used, or add the relevant lecture first.',
      sources: [],
    };
  }
  const term = material.flatMap((m) => extractTerms(m.text)).find((t) => lower.includes(t.term.toLowerCase()));
  const simple = /\b(simple|simply|eli5|like i'?m|easy)\b/.test(lower);
  const parts: string[] = [];
  if (term) parts.push(`**${term.term}** — ${term.definition}`);
  parts.push(simple ? 'In plain terms, your notes say:' : 'Here’s what your lectures say:');
  parts.push(top.map((t) => `• ${t.s}`).join('\n'));
  parts.push('Want me to turn this into flashcards or quiz you on it?');
  return { text: parts.join('\n\n'), sources: [...new Set(top.map((t) => t.title))] };
}

const KIND_TIPS: Record<string, string[]> = {
  Essay: [
    'Turn the question into a one-sentence thesis before reading further.',
    'Plan paragraphs as claim → evidence → analysis → link back to the question.',
    'Leave 48 hours between finishing the draft and final edit.',
  ],
  Report: ['Agree your section headings first (Intro, Method, Findings, Discussion).', 'Write the method and results before the introduction.', 'Put the executive summary last.'],
  'Lab report': ['Write the method while the practical is fresh.', 'Check every figure has a numbered caption and units.', 'Discuss limitations honestly — markers reward it.'],
  'Problem set': ['Attempt every question once before going deep on any.', 'Show your working; method marks add up.', 'Use office hours for the one you are most stuck on.'],
  Presentation: ['One idea per slide; talk to the audience, not the slides.', 'Rehearse out loud twice and time it.', 'Prepare two likely questions and answers.'],
  Project: [
    'Define a minimum deliverable you could hand in tomorrow, then improve it.',
    'Keep a decision log — it writes your reflection for you.',
    'Book check-ins with your supervisor now.',
  ],
  Dissertation: ['Agree scope with your supervisor in writing.', 'Write a little every day rather than in bursts.', 'Keep references in a manager from day one.'],
  Portfolio: ['Collect evidence continuously; curate at the end.', 'Annotate every piece with what it shows.', 'Map pieces to the marking criteria.'],
};

export function assignmentGuidance(a: Assignment): { plan: { title: string; due: string }[]; tips: string[]; feedback: string[] } {
  const days = Math.max(1, daysUntil(a.due));
  const phases = ['Understand the brief & marking criteria', 'Research & gather sources', 'Outline structure', 'Write first draft', 'Revise, reference & proofread'];
  const weights = [0.08, 0.27, 0.12, 0.35, 0.18];
  let acc = 0;
  const plan = phases.map((title, i) => {
    acc += weights[i];
    return { title, due: addDays(startOfDay(new Date()), Math.max(0, Math.round(days * acc) - (i === phases.length - 1 ? 1 : 0))).toISOString() };
  });
  const feedback: string[] = [];
  const words = a.draft.trim() ? a.draft.trim().split(/\s+/).length : 0;
  if (words) {
    if (a.wordCount) {
      const pct = Math.round((words / a.wordCount) * 100);
      feedback.push(`Your draft is ${words} words — ${pct}% of the ${a.wordCount}-word limit.${pct > 110 ? ' Most UK departments penalise going over 10%, so trim.' : ''}`);
    }
    const sentences = splitSentences(a.draft);
    const long = sentences.filter((s) => s.split(/\s+/).length > 35).length;
    if (long) feedback.push(`${long} sentence${long > 1 ? 's are' : ' is'} over 35 words. Splitting them will improve clarity.`);
    const briefTerms = new Set(tokens(a.brief));
    const covered = [...briefTerms].filter((t) => a.draft.toLowerCase().includes(t));
    const missing = [...briefTerms].filter((t) => !a.draft.toLowerCase().includes(t)).slice(0, 5);
    if (briefTerms.size)
      feedback.push(`You address ${covered.length} of ${briefTerms.size} key terms from the brief.${missing.length ? ` Not yet mentioned: ${missing.join(', ')}.` : ''}`);
    if (!/\(\w[\w\s&.,]*\d{4}\)|\[\d+\]/.test(a.draft)) feedback.push('No citations detected yet. Support key claims with referenced sources (e.g. Harvard: Author, 2021).');
    if (/\b(I think|I feel|very|really|a lot)\b/i.test(a.draft)) feedback.push('Swap informal phrases (“I think”, “really”, “a lot”) for precise academic language.');
  } else {
    feedback.push('Paste or write your draft below and I’ll check length, structure, coverage of the brief and referencing.');
  }
  return { plan, tips: KIND_TIPS[a.kind] || KIND_TIPS.Essay, feedback };
}

export function revisionPlan(exam: Exam): Omit<RevisionTask, 'id'>[] {
  const days = Math.max(1, daysUntil(exam.date));
  const topics = [...exam.topics].sort((a, b) => a.confidence - b.confidence);
  if (!topics.length) return [];
  // Weaker topics get more sessions: weight = 4 - confidence.
  const queue: string[] = [];
  const maxSessions = Math.min(days * 2, 28);
  let round = 0;
  while (queue.length < maxSessions && round < 6) {
    for (const t of topics) if (4 - t.confidence > round && queue.length < maxSessions) queue.push(t.id);
    round++;
  }
  const tasks = ['Active recall: write everything you remember', 'Flashcards + past-paper question', 'Teach it back in 5 minutes', 'Timed practice question'];
  return queue.map((topicId, i) => {
    const day = Math.min(days - 1, Math.floor((i / queue.length) * days));
    return { topicId, date: addDays(startOfDay(new Date()), day).toISOString(), task: tasks[Math.floor(i / topics.length) % tasks.length], done: false };
  });
}

// ---------------------------------------------------------------------------------------------
// Mock exams

const stem = (w: string) => w.slice(0, 5);

/**
 * A mock exam from your own notes: multiple choice from the quiz maker, and written questions on
 * the terms and ideas your notes stress most, each with a model answer and the points that earn marks.
 */
export function mock(text: string, mcq = 8, written = 2): Omit<MockQuestion, 'id'>[] {
  const out: Omit<MockQuestion, 'id'>[] = quiz(text, mcq).map((q) => ({ type: 'mcq', prompt: q.prompt, options: q.options, answer: q.answer, explanation: q.explanation, marks: 1 }));
  const sentences = splitSentences(text);
  const freq = frequencies(sentences.flatMap(tokens));
  const about = (word: string) => sentences.filter((s) => s.toLowerCase().includes(word.toLowerCase()));
  const used = new Set<string>();
  const add = (topic: string, prompt: string, first?: string) => {
    if (used.has(topic.toLowerCase())) return;
    // Leave out sentences that say the same as a point already in (such as where a definition came from).
    const points: string[] = [];
    for (const p of [...(first ? [first] : []), ...about(topic)]) {
      const t = new Set(tokens(p));
      const same = (x: string) => {
        const xs = new Set(tokens(x));
        return [...xs].filter((w) => t.has(w)).length >= 0.8 * Math.min(t.size, xs.size);
      };
      if (points.some(same)) continue;
      points.push(p);
      if (points.length === 4) break;
    }
    if (points.length < 2 && !first) return;
    used.add(topic.toLowerCase());
    out.push({ type: 'written', prompt, marks: Math.min(8, Math.max(2, points.length * 2)), modelAnswer: points.join(' '), markScheme: points });
  };
  for (const t of extractTerms(text)) {
    if (out.filter((q) => q.type === 'written').length >= written) break;
    add(t.term, `Explain what is meant by “${t.term}”, and why it matters in this topic.`, `${t.term}: ${t.definition}`);
  }
  for (const { s } of [...scoreSentences(sentences)].sort((a, b) => b.score - a.score)) {
    if (out.filter((q) => q.type === 'written').length >= written) break;
    const kw = keywordOf(s, freq);
    if (kw) add(kw, `Discuss the role of ${kw.toLowerCase()} in this topic. Use points from your lectures.`);
  }
  return out;
}

/**
 * Marks written answers on the phone by checking which of the mark scheme's points they cover
 * (shared key words). It can't judge how well an argument is made, and the app says so.
 */
export function mark(questions: { marks: number; modelAnswer?: string; markScheme?: string[]; answer: string }[]): MockMark[] {
  return questions.map((q) => {
    const marks = Math.max(1, q.marks);
    const answer = q.answer.trim();
    if (!answer) return { score: 0, marks, feedback: 'No answer given.' };
    const have = new Set(tokens(answer).map(stem));
    const points = (q.markScheme?.length ? q.markScheme : [q.modelAnswer || '']).filter(Boolean);
    if (!points.length) return { score: 0, marks, feedback: 'Compare your answer with the model answer.' };
    const missed: string[] = [];
    let covered = 0;
    for (const p of points) {
      const keys = [...new Set(tokens(p).filter((w) => w.length > 3).map(stem))];
      const hits = keys.filter((k) => have.has(k)).length;
      if (keys.length && hits >= Math.max(1, Math.ceil(keys.length * 0.4))) covered++;
      else missed.push(p);
    }
    const score = Math.round((marks * covered) / points.length);
    const short = (p: string) => (p.length > 90 ? `${p.slice(0, 87).trimEnd()}…` : p);
    const feedback =
      covered === points.length
        ? `Covers all ${points.length} key points.`
        : `Covers ${covered} of ${points.length} key points. Not yet mentioned: “${short(missed[0])}”${missed.length > 1 ? ` and ${missed.length - 1} more` : ''}.`;
    return { score, marks, feedback };
  });
}
