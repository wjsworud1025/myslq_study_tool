import catalog from './mysql-help.json' with {type:'json'};
import {help, helpMask} from './help.mjs';

export const argumentKinds = {
  number:'숫자', text:'문자열', date:'날짜·시간', json:'JSON', keyword:'단위·자료형', expression:'값·식',
};
// Only verified common signatures override neutral placeholders. Unknown types stay expressions.
const kinds = {
  ROUND:['number','number'], TRUNCATE:['number','number'], ABS:['number'], CEIL:['number'], CEILING:['number'], FLOOR:['number'], POW:['number','number'], POWER:['number','number'], MOD:['number','number'],
  DATE_FORMAT:['date','text'], STR_TO_DATE:['text','text'], TIMESTAMPDIFF:['keyword','date','date'], TIMESTAMPADD:['keyword','number','date'], DATEDIFF:['date','date'],
  CONCAT:['text'], CONCAT_WS:['text'], SUBSTRING:['text','number','number'], SUBSTR:['text','number','number'], MID:['text','number','number'], LEFT:['text','number'], RIGHT:['text','number'], REPLACE:['text','text','text'], LENGTH:['text'], CHAR_LENGTH:['text'], LOWER:['text'], UPPER:['text'],
};
export function argumentKind(name, token, index) {
  if (['SUBSTRING','SUBSTR','MID'].includes(name) && /^(pos|len)$/i.test(token)) return 'number';
  const defined = kinds[name];
  if (defined) return defined[index] || (name.startsWith('CONCAT') ? 'text' : 'expression');
  if (/^json_(doc|val|value)/i.test(token)) return 'json';
  if (/^(str\d*|string|substr|format|path\d*)$/i.test(token)) return 'text';
  if (/^(date\d*|datetime_expr\d*|time\d*)$/i.test(token)) return 'date';
  if (/^(unit|type)$/i.test(token)) return 'keyword';
  return 'expression';
}

/** @type {Record<string, {name:string, signatures:string[], title:string, description:string, source:string, versions:string}>} */
export const functions = {};
for (const [topicName, topic] of Object.entries(catalog.entries)) {
  const name = topicName.replace(/ FUNCTION$/, '');
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) continue;
  // Data type declarations such as ENUM(...) must not become callable functions.
  if (/data-type|data-types|type-syntax|enum\.html|set\.html/.test(topic.url)) continue;
  const head = topic.description.replace(/^Syntax:\s*/, '').split(/\n\s*\n/)[0].trim();
  if (!/^(?:[A-Z][A-Z0-9_]*\s*,\s*)?[A-Z][A-Z0-9_]*\s*\(/i.test(head)) continue;
  const signatures = [];
  const pattern = new RegExp('\\b' + name + '\\s*\\(', 'gi');
  for (const match of head.matchAll(pattern)) {
    const opening = match.index + match[0].length - 1;
    let depth = 1, end = opening + 1;
    while (end < head.length && depth) { if (head[end] === '(') depth++; if (head[end] === ')') depth--; end++; }
    if (!depth) signatures.push((name + head.slice(match.index + name.length, end)).replace(/\s+/g, ' '));
  }
  if (!signatures.length) continue;
  functions[name] = {name, signatures:[...new Set(signatures)], title:help[topicName]?.title || name,
    description:help[topicName]?.description || '', source:topic.url, versions:topic.series};
}

export function signatureParts(name, signature) {
  let index = 0, depth = 0;
  return signature.split(/([A-Za-z_][A-Za-z_0-9]*|[,()])/).filter(Boolean).map(text => {
    if (text === '(') depth++;
    if (text === ')') depth--;
    if (text === ',' && depth === 1) index++;
    if (depth === 1 && ((name === 'CAST' && text === 'AS') || (['SUBSTRING','SUBSTR','MID'].includes(name) && /^(FROM|FOR)$/.test(text)))) index++;
    const argument = depth >= 1 && /^[A-Za-z_]/.test(text) && text.toUpperCase() !== name;
    return {text, index, kind:argument ? (/^(AS|FROM|FOR|USING|INTERVAL|DISTINCT|ARRAY)$/i.test(text) ? 'keyword' : argumentKind(name, text, index)) : null};
  });
}

export function activeFunction(source, position, options = {}) {
  if (source.length > 100000) return null;
  const masked = helpMask(source, options).slice(0, position);
  const stack = [];
  let previous = null, beforePrevious = null;
  for (const token of masked.matchAll(/[\p{L}_][\p{L}\p{N}_$]*|[(),;.]/gu)) {
    const word = token[0].toUpperCase();
    if (word === '(') {
      const name = previous?.[0].toUpperCase();
      const adjacent = previous && !masked.slice(previous.index + previous[0].length, token.index).trim();
      stack.push({name:name && adjacent && functions[name] && beforePrevious?.[0] !== '.' ? name : null, index:0, from:token.index});
    } else if (word === ')') stack.pop();
    else if (word === ',' && stack.length) stack[stack.length - 1].index++;
    else if (word === ';') stack.length = 0;
    else if (stack.length) {
      const top = stack[stack.length - 1];
      if ((top.name === 'CAST' && word === 'AS') || (['SUBSTRING','SUBSTR','MID'].includes(top.name) && ['FROM','FOR'].includes(word))) top.index++;
    }
    beforePrevious = previous; previous = token;
  }
  return [...stack].reverse().find(s => s.name) || null;
}
