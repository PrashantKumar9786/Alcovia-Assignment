// FAQ matching. Simple word matching, no AI: easy to explain and to test.
const STOP = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "do",
  "does",
  "can",
  "i",
  "my",
  "we",
  "our",
  "you",
  "to",
  "of",
  "for",
  "how",
  "what",
  "when",
  "where",
  "there",
  "it",
  "in",
  "on",
  "me",
  "be",
  "get",
  "will",
  "if",
  "who",
  "which",
]);

// Different words people use for the same thing
const SAME = {
  move: "reschedule",
  postpone: "reschedule",
  shift: "reschedule",
  cancel: "reschedule",
  money: "refund",
};

function words(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => SAME[w] ?? w)
    .map((w) => w.replace(/(ing|ed|es|s)$/, "")); // sessions -> session
}

// Older FAQ with the same question as a newer one is out of date: keep the newest only
function currentOnly(faqs) {
  const newest = new Map();
  for (const f of faqs) {
    const key = f.question.trim().toLowerCase();
    if (!newest.has(key) || f.updated_at > newest.get(key).updated_at)
      newest.set(key, f);
  }
  return [...newest.values()];
}

function search(faqs, query) {
  const wanted = [...new Set(words(query))];
  if (wanted.length === 0) return [];

  const scored = faqs.map((f) => {
    const inQuestion = new Set(words(f.question));
    const inAnswer = new Set(words(f.answer));
    let matched = 0;
    let score = 0;
    for (const w of wanted) {
      if (inQuestion.has(w)) {
        matched++;
        score += 2;
      } else if (inAnswer.has(w)) {
        matched++;
        score += 1;
      }
    }
    return { f, score, share: matched / wanted.length };
  });

  // Weak matches are dropped: "no answer" is better than a wrong answer
  return scored
    .filter((x) => x.share >= 0.5 && x.score >= 2)
    .sort(
      (a, b) =>
        b.score - a.score || b.f.updated_at.localeCompare(a.f.updated_at),
    )
    .slice(0, 3)
    .map((x) => x.f);
}

module.exports = { currentOnly, search };
