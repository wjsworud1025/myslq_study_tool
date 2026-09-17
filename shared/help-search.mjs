import { help } from "./help.mjs";
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[_\s]+/g, " ")
    .trim();
const compact = (s) => normalize(s).replace(/\s/g, "");
const grams = (s) => {
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};
// Adjacent transpositions count as one typo (SEL ECT / SELETC).
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
const records = Object.entries(help).map(([key, item]) => ({
  key,
  item,
  name: compact(key),
  words: normalize(key).split(" "),
  text: normalize(`${item.title} ${item.description}`),
  compactText: compact(`${item.title} ${item.description}`),
}));
const index = new Map();
for (let i = 0; i < records.length; i++)
  for (const gram of new Set([
    ...grams(records[i].text),
    ...grams(records[i].compactText),
  ])) {
    if (!index.has(gram)) index.set(gram, new Set());
    index.get(gram).add(i);
  }
export function searchHelp(input, limit = 12) {
  const query = normalize(String(input).slice(0, 100));
  if (!query) return [];
  const q = compact(query),
    parts = query.split(" "),
    candidates = new Set();
  for (const gram of grams(query))
    for (const id of index.get(gram) || []) candidates.add(id);
  // Short names and edits with no shared bigram still get typo matching.
  records.forEach((r, i) => {
    if (r.name.startsWith(q) || Math.abs(r.name.length - q.length) <= 2)
      candidates.add(i);
  });
  const results = [];
  for (const id of candidates) {
    const r = records[id];
    let score = 0,
      reason = "관련 설명";
    if (r.name === q) {
      score = 1000;
      reason = "정확히 일치";
    } else if (r.name.startsWith(q)) {
      score = 800 - q.length * 0.01;
      reason = "이름으로 찾음";
    } else if (r.name.includes(q)) {
      score = 650;
      reason = "이름으로 찾음";
    } else if (parts.every((p) => r.text.includes(p))) {
      score = r.text.includes(query) ? 580 : 500;
      reason = "설명으로 찾음";
    } else if (/[가-힣]/.test(q) && r.compactText.includes(q)) {
      score = 560;
      reason = "설명으로 찾음";
    } else if (q.length >= 3 && q.length <= 50) {
      const tolerance = q.length < 6 ? 1 : 2;
      const targets = [r.name, ...r.words];
      const edit = Math.min(
        ...targets
          .filter((t) => Math.abs(t.length - q.length) <= tolerance)
          .map((t) => distance(q, t)),
      );
      if (edit <= tolerance) {
        score = 400 - edit * 50;
        reason = "비슷한 철자";
      }
    }
    if (score)
      results.push({
        key: r.key,
        title: r.item.title,
        description: r.item.description,
        reason,
        score,
      });
  }
  return results
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.key.length - b.key.length ||
        a.key.localeCompare(b.key),
    )
    .slice(0, limit);
}
