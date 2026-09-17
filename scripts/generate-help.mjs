// Parse the vendored MySQL help data as text. Never execute its TRUNCATE/INSERT statements.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
function values(text) {
  const result = [];
  let i = 0;
  while (i < text.length) {
    if (/[\s,]/.test(text[i])) {
      i++;
      continue;
    }
    if (text[i] === "'") {
      let value = "";
      i++;
      while (i < text.length) {
        const c = text[i++];
        if (c === "\\") {
          const n = text[i++];
          value += { n: "\n", r: "\r", t: "\t", 0: "\0" }[n] ?? n;
        } else if (c === "'") {
          if (text[i] === "'") {
            value += "'";
            i++;
          } else break;
        } else value += c;
      }
      result.push(value);
    } else {
      const start = i;
      while (i < text.length && text[i] !== ",") i++;
      result.push(Number(text.slice(start, i)));
    }
  }
  return result;
}
const entries = {},
  aliases = {},
  sources = [],
  lexical = {};
for (const series of ["8.0", "8.4"]) {
  const source = readFileSync(`shared/vendor/mysql-${series}-help.sql`, "utf8");
  const generated = source.match(/-- File generation date: (.*)/)?.[1]?.trim();
  const lex = readFileSync(`shared/vendor/mysql-${series}-lex.h`, "utf8");
  for (const match of lex.matchAll(/SYM\w*\("([^"]+)"/g))
    lexical[match[1]] = series;
  const topics = {},
    keywords = {},
    relations = [];
  for (const match of source.matchAll(
    /^INSERT INTO help_(topic|keyword|relation) .*? VALUES \((.*)\);$/gm,
  )) {
    const row = values(match[2]);
    if (match[1] === "topic") {
      const [id, category, name, description, example, url] = row;
      topics[id] = { name, description, example, url, series, generated };
    }
    if (match[1] === "keyword") keywords[row[0]] = row[1];
    if (match[1] === "relation") relations.push(row);
  }
  for (const topic of Object.values(topics))
    if (!topic.name.startsWith("HELP_")) entries[topic.name] = topic;
  for (const [topicId, keywordId] of relations) {
    const key = keywords[keywordId],
      topic = topics[topicId]?.name;
    if (!key || !entries[topic]) continue;
    (aliases[key] ??= []).push(topic);
  }
  sources.push({
    series,
    generated,
    source: `https://github.com/mysql/mysql-server/blob/${series}/scripts/fill_help_tables.sql`,
    sha256: createHash("sha256").update(source).digest("hex"),
    topics: Object.values(topics).filter((t) => !t.name.startsWith("HELP_"))
      .length,
    keywords: Object.values(keywords).filter((k) => !k.startsWith("HELP_"))
      .length,
  });
}
for (const key of Object.keys(aliases))
  aliases[key] = [...new Set(aliases[key])];
const result = { sources, entries, aliases, lexical };
writeFileSync("shared/mysql-help.json", JSON.stringify(result));
console.log(
  `${Object.keys(entries).length} topics, ${Object.keys(aliases).length} keywords; source retained with license`,
);
