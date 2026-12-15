# UniCircle AI server

Keeps the Anthropic API key off students' phones. The app calls these endpoints when
`EXPO_PUBLIC_UNICIRCLE_API_URL` is set; otherwise it uses its on-device engine.

```bash
cd server && npm install
ANTHROPIC_API_KEY=sk-ant-... npm start     # http://localhost:8787
```

Uses Claude Opus 5.5 (`claude-opus-5-5`) with structured outputs, so each response matches the
shape the app expects. Server-side refusal fallback is on (`fallbacks: "default"`).

| Endpoint | Purpose |
|---|---|
| `POST /ai/summarise` | Overview, key points, flagged-important items, key terms |
| `POST /ai/flashcards` | Flashcards from lecture notes |
| `POST /ai/quiz` | Multiple-choice questions with explanations |
| `POST /ai/ask` | Answers grounded in the student's lectures |
| `POST /ai/assignment` | Dated plan, tips and draft feedback (never writes the work) |
| `POST /ai/revision-plan` | Day-by-day plan weighted to weaker topics |
| `POST /safety/photo` | Checks a profile photo (base64 JPEG) before anyone else sees it. Turns down nudity and sexual content, racism and hate symbols, violence, terrorist or extremist material, threatening weapons, self-harm and drugs. Fails closed, and limits each client to 20 checks an hour |
| `POST /ai/transcribe` | Returns 501 until you connect a speech-to-text provider |

**Transcription.** Claude does not take audio input, so `/ai/transcribe` needs a speech-to-text
service. Add one there and return `{ "transcript": "..." }`. Until then, the web build uses
the browser's live captions, and students can type or paste notes in the recorder.
