import type { AppState } from './types';
import { isoIn, weekday } from '@/lib/date';
import { dayNo, ymdOf } from '@/lib/safe-spend';
import { summarise, flashcards, quiz, revisionPlan } from '@/ai/local';

/** The calendar day `n` days from today, as YYYY-MM-DD. */
const dayIn = (n: number) => ymdOf(dayNo(new Date()) + n);

const LECTURE_MEMORY = `Today we're looking at working memory, which is one of the most important ideas in cognitive psychology and it will definitely come up in the exam. Working memory is a limited-capacity system that temporarily holds and manipulates information during complex tasks such as reasoning, comprehension and learning. This is different from short-term memory, which is usually described as passive storage. Baddeley and Hitch proposed the multi-component model in 1974. The central executive is the attentional control system that coordinates the subsidiary slave systems. The phonological loop is a store for speech-based information that is refreshed by subvocal rehearsal. The visuospatial sketchpad is a component that holds visual and spatial information, for example when you mentally rotate an object. In 2000 Baddeley added the episodic buffer, which integrates information from the other components and long-term memory into coherent episodes. A key piece of evidence comes from dual-task studies. When two tasks use the same component, performance drops sharply, but when they use different components people can do both reasonably well. The word length effect is the finding that people recall more short words than long words, because long words take longer to rehearse in the phonological loop. Articulatory suppression is a technique where participants repeat an irrelevant word, which blocks rehearsal and removes the word length effect. Remember that capacity estimates have changed over time: Miller suggested seven plus or minus two items, but Cowan argued that the true limit is closer to four chunks. Chunking is the process of grouping items into meaningful units so they take up less capacity. Critics argue that the central executive is vague and risks becoming a homunculus that explains everything and nothing. In summary, the multi-component model remains influential because it explains a wide range of dual-task findings and has clear applications in education.`;

const LECTURE_STATS = `This week we move from describing data to making inferences about populations. A sampling distribution is the distribution of a statistic, such as the mean, across many possible samples from the same population. The standard error is the standard deviation of the sampling distribution, and it gets smaller as the sample size increases. The null hypothesis is the claim that there is no effect or no difference in the population. A p-value is the probability of obtaining results at least as extreme as yours if the null hypothesis were true. It is important to remember that a p-value is not the probability that the null hypothesis is true. A Type I error is rejecting the null hypothesis when it is actually true, and its rate is set by alpha, usually 0.05. A Type II error is failing to reject the null hypothesis when there really is an effect. Statistical power is the probability of detecting an effect when one truly exists, and most researchers aim for at least 0.8. Effect size describes how large an effect is, independent of sample size, and Cohen's d is the most common measure for differences between two means. Crucially, with a very large sample even a trivial effect can be statistically significant, which is why you must always report effect sizes alongside p-values. Confidence intervals give a range of plausible values for the population parameter. In the assessment you will need to interpret an independent samples t-test, so make sure you can explain each value in the output.`;

export function buildSeed(withSampleSemester: boolean): AppState {
  const today = weekday(new Date());
  const lectures = withSampleSemester
    ? [
        {
          id: 'lec_wm',
          moduleId: 'mod_cog',
          title: 'Working memory: the multi-component model',
          date: isoIn(-2, 10),
          durationSec: 2940,
          transcript: LECTURE_MEMORY,
          summary: summarise(LECTURE_MEMORY),
          highlights: [],
        },
        {
          id: 'lec_inf',
          moduleId: 'mod_stats',
          title: 'Inference, p-values and power',
          date: isoIn(-1, 14),
          durationSec: 3180,
          transcript: LECTURE_STATS,
          summary: summarise(LECTURE_STATS),
          highlights: [],
        },
      ]
    : [];

  const exam = {
    id: 'exam_cog',
    moduleId: 'mod_cog',
    title: 'Cognitive Neuroscience — Semester 1 exam',
    date: isoIn(24, 9, 30),
    room: 'Exam Hall A',
    format: '2 hours · 2 essays from 6 · closed book',
    topics: [
      { id: 't1', name: 'Working memory', confidence: 2 },
      { id: 't2', name: 'Long-term memory systems', confidence: 1 },
      { id: 't3', name: 'Attention & perception', confidence: 1 },
      { id: 't4', name: 'Language & the brain', confidence: 0 },
      { id: 't5', name: 'Neuroimaging methods', confidence: 2 },
    ],
    plan: [] as AppState['exams'][number]['plan'],
  };
  exam.plan = revisionPlan(exam).map((t, i) => ({ ...t, id: `rt_${i}`, done: i < 3 }));

  return {
    profile: { name: '', university: '', course: '', year: '', level: 'Undergraduate', onboarded: false },
    modules: withSampleSemester
      ? [
          { id: 'mod_cog', code: 'PSYC2010', name: 'Cognitive Neuroscience', color: '#7B6CF6' },
          { id: 'mod_stats', code: 'PSYC2020', name: 'Research Methods & Statistics', color: '#3D5BFF' },
          { id: 'mod_soc', code: 'PSYC2030', name: 'Social Psychology', color: '#1FA38A' },
          { id: 'mod_dev', code: 'PSYC2040', name: 'Developmental Psychology', color: '#E07A5F' },
        ]
      : [],
    sessions: withSampleSemester
      ? [
          { id: 's1', moduleId: 'mod_cog', title: 'Memory systems', kind: 'Lecture', day: 0, start: '10:00', end: '11:00', room: 'Main Lecture Theatre 21', source: 'manual' },
          { id: 's2', moduleId: 'mod_stats', title: 'Statistical inference', kind: 'Lecture', day: 0, start: '14:00', end: '15:00', room: 'Arts Building LG.04', source: 'manual' },
          { id: 's3', moduleId: 'mod_soc', title: 'Group processes', kind: 'Seminar', day: 1, start: '11:00', end: '12:00', room: 'Psychology 1.07', source: 'manual' },
          { id: 's4', moduleId: 'mod_stats', title: 'SPSS practical', kind: 'Lab', day: 1, start: '13:00', end: '15:00', room: 'Computer Cluster 9.58', source: 'manual' },
          { id: 's5', moduleId: 'mod_dev', title: 'Theory of mind', kind: 'Lecture', day: 2, start: '09:00', end: '10:00', room: 'Main Lecture Theatre 7', source: 'manual' },
          { id: 's6', moduleId: 'mod_cog', title: 'Attention', kind: 'Lecture', day: 3, start: '10:00', end: '11:00', room: 'Main Lecture Theatre 21', source: 'manual' },
          { id: 's7', moduleId: 'mod_dev', title: 'Personal tutorial', kind: 'Tutorial', day: 3, start: '15:00', end: '15:30', room: 'Psychology 2.14', source: 'manual' },
          { id: 's8', moduleId: 'mod_soc', title: 'Attitudes & persuasion', kind: 'Lecture', day: 4, start: '12:00', end: '13:00', room: 'Social Sciences LT 1', source: 'manual' },
          // Make sure "today" always has something on it for the demo, even at weekends.
          ...(today >= 5
            ? [
                {
                  id: 's9',
                  moduleId: 'mod_stats',
                  title: 'Drop-in stats clinic',
                  kind: 'Workshop' as const,
                  day: today,
                  start: '13:00',
                  end: '14:00',
                  room: 'Main Library Room 2',
                  source: 'manual' as const,
                },
              ]
            : []),
        ]
      : [],
    assignments: withSampleSemester
      ? [
          {
            id: 'as_essay',
            moduleId: 'mod_cog',
            title: 'Critically evaluate the multi-component model of working memory',
            kind: 'Essay',
            due: isoIn(9, 12),
            weight: 40,
            wordCount: 2000,
            brief:
              'Critically evaluate the multi-component model of working memory with reference to experimental evidence. Consider dual-task studies, the episodic buffer and alternative accounts such as embedded-processes models.',
            milestones: [
              { id: 'm1', title: 'Read the brief & marking criteria', done: true },
              { id: 'm2', title: 'Gather 8–10 sources', done: true },
              { id: 'm3', title: 'Essay plan', done: false },
              { id: 'm4', title: 'First draft', done: false },
              { id: 'm5', title: 'Edit, reference & submit', done: false },
            ],
            draft:
              'Working memory is a central concept in cognitive psychology. Baddeley and Hitch (1974) proposed that working memory is made of several components. I think the model is really useful because it explains a lot of findings from dual-task studies.',
            submitted: false,
          },
          {
            id: 'as_lab',
            moduleId: 'mod_stats',
            title: 'Lab report: Stroop interference',
            kind: 'Lab report',
            due: isoIn(4, 16),
            weight: 30,
            wordCount: 1500,
            brief: 'Write up the Stroop practical in APA format, including an independent samples t-test, effect size and a discussion of limitations.',
            milestones: [
              { id: 'm1', title: 'Analyse data in SPSS', done: true },
              { id: 'm2', title: 'Method & results', done: true },
              { id: 'm3', title: 'Introduction & discussion', done: false },
              { id: 'm4', title: 'APA check & submit', done: false },
            ],
            draft: '',
            submitted: false,
          },
          {
            id: 'as_pres',
            moduleId: 'mod_soc',
            title: 'Group presentation: conformity in online spaces',
            kind: 'Presentation',
            due: isoIn(16, 11),
            weight: 20,
            brief: 'In groups of four, present a 10-minute analysis of conformity in an online community, drawing on classic and contemporary research.',
            milestones: [
              { id: 'm1', title: 'Agree topic & roles', done: true },
              { id: 'm2', title: 'Research my section', done: false },
              { id: 'm3', title: 'Build slides', done: false },
              { id: 'm4', title: 'Rehearse together', done: false },
            ],
            draft: '',
            submitted: false,
          },
        ]
      : [],
    lectures,
    decks: withSampleSemester
      ? [
          { id: 'deck_wm', moduleId: 'mod_cog', title: 'Working memory', lectureId: 'lec_wm', cards: flashcards(LECTURE_MEMORY).map((c, i) => ({ ...c, id: `fc_${i}` })) },
          {
            id: 'deck_inf',
            moduleId: 'mod_stats',
            title: 'Inference & power',
            lectureId: 'lec_inf',
            reviewedAt: isoIn(-1, 20),
            // Reviewed once yesterday: most cards come back later in the week, a few are due today.
            cards: flashcards(LECTURE_STATS).map((c, i) => ({ ...c, id: `fi_${i}`, box: i % 3 === 0 ? 0 : 1, due: i % 3 === 0 ? isoIn(0, 0) : isoIn(1, 0) })),
          },
        ]
      : [],
    quizzes: withSampleSemester
      ? [
          {
            id: 'quiz_inf',
            moduleId: 'mod_stats',
            title: 'Inference & power',
            lectureId: 'lec_inf',
            questions: quiz(LECTURE_STATS).map((q, i) => ({ ...q, id: `q_${i}` })),
            attempts: [{ date: isoIn(-1, 20), score: 4, total: 6 }],
          },
          {
            id: 'quiz_wm',
            moduleId: 'mod_cog',
            title: 'Working memory',
            lectureId: 'lec_wm',
            questions: quiz(LECTURE_MEMORY).map((q, i) => ({ ...q, id: `qw_${i}` })),
            attempts: [],
          },
        ]
      : [],
    exams: withSampleSemester ? [exam] : [],
    assistant: [],
    // Friends, messages and flatmate listings come from real accounts on the UniCircle server.
    people: [],
    friends: [],
    friendRequests: [],
    sentRequests: [],
    threads: [],
    flatmates: [],
    savedFlatmates: [],
    money: withSampleSemester
      ? {
          flows: [
            { id: 'mf1', kind: 'in', label: 'Student loan', amount: 1900, date: dayIn(20), every: 'once' },
            { id: 'mf2', kind: 'in', label: 'Wages', amount: 90, date: dayIn(3), every: 'week' },
            { id: 'mf3', kind: 'out', label: 'Rent', amount: 480, date: dayIn(9), every: 'month' },
            { id: 'mf4', kind: 'out', label: 'Phone', amount: 12, date: dayIn(5), every: 'month' },
          ],
          checks: [
            { id: 'bc1', amount: 612, at: isoIn(-1, 21), from: isoIn(-9, 20), out: 152 },
            { id: 'bc2', amount: 674, at: isoIn(-9, 20) },
          ],
          foodWeekly: 35,
          lines: [],
          saveMonthly: 0,
          spends: [
            { id: 'sp1', amount: 24.6, category: 'Food shop', note: 'Big shop', at: isoIn(-1, 18) },
            { id: 'sp2', amount: 12.5, category: 'Eating out', note: 'Brunch with Mia', at: isoIn(-1, 11) },
            { id: 'sp3', amount: 3.2, category: 'Coffee & snacks', note: 'Coffee', at: isoIn(-1, 9) },
            { id: 'sp4', amount: 3.2, category: 'Coffee & snacks', note: 'Coffee', at: isoIn(-2, 9) },
            { id: 'sp5', amount: 8, category: 'Takeaway', at: isoIn(-2, 21) },
          ],
          saves: [
            { id: 'sv1', amount: 20, at: isoIn(-6, 12) },
            { id: 'sv2', amount: 10, at: isoIn(-13, 12) },
            { id: 'sv3', amount: 50, at: isoIn(-20, 12) },
          ],
          goal: { name: 'Summer trip', amount: 400 },
        }
      : { lines: [], saveMonthly: 0, spends: [] },
    reminders: withSampleSemester
      ? [
          { id: 'rem1', text: 'Return library books', due: isoIn(0), done: false, createdAt: isoIn(-1, 18) },
          { id: 'rem2', text: 'Email my personal tutor about the essay', due: isoIn(0, 17), timed: true, done: false, createdAt: isoIn(-1, 18) },
          { id: 'rem3', text: 'Pay this month’s gym membership', due: isoIn(2), done: false, createdAt: isoIn(-1, 18) },
        ]
      : [],
    studyStreak: withSampleSemester ? 4 : 0,
    lastStudyDay: withSampleSemester ? isoIn(-1) : undefined,
  };
}
