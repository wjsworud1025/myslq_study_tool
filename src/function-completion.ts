import {completeFromList, ifNotIn, closeCompletion, type Completion} from '@codemirror/autocomplete';
import {MySQL, sql} from '@codemirror/lang-sql';
import {StateField, StateEffect, Prec} from '@codemirror/state';
import {showTooltip, keymap, type Tooltip} from '@codemirror/view';
import {functions, argumentKinds, signatureParts, activeFunction} from '../shared/function-catalog.mjs';

function guide(name: string, active = -1) {
  const entry = functions[name];
  const root = document.createElement('div'); root.className = 'function-guide';
  const heading = document.createElement('strong'); heading.textContent = entry.title; root.append(heading);
  for (const signature of entry.signatures) {
    const line = document.createElement('div'); line.className = 'function-signature';
    for (const part of signatureParts(name, signature)) {
      const span = document.createElement('span'); span.textContent = part.text;
      if (part.kind) {
        span.className = `argument-${part.kind}${active === part.index ? ' argument-active' : ''}`;
        span.title = argumentKinds[part.kind as keyof typeof argumentKinds];
      }
      line.append(span);
    }
    root.append(line);
  }
  const legend = document.createElement('div'); legend.className = 'argument-legend';
  for (const [kind, label] of Object.entries(argumentKinds)) {
    const chip = document.createElement('span'); chip.className = 'argument-' + kind; chip.textContent = label; legend.append(chip);
  }
  root.append(legend);
  const description = document.createElement('p'); description.textContent = entry.description; root.append(description);
  const note = document.createElement('small');
  note.textContent = `${active >= 0 ? `현재 ${active + 1}번째 인자 · ` : ''}대괄호: 생략 가능 · …: 반복 가능 · 색상은 인자 용도 안내입니다. MySQL ${entry.versions} 도움말 기준이며 서버 버전에 따라 지원이 다를 수 있습니다.`;
  root.append(note); return root;
}

// These names also introduce statements or data types: retain their keyword candidates.
const dualNames = new Set(['INSERT','REPLACE','TRUNCATE','CHAR','DATE','TIME','TIMESTAMP','IF','REPEAT']);
const options: Record<string, Completion> = Object.fromEntries(Object.values(functions).map(entry => [entry.name, {
  label:entry.name + (dualNames.has(entry.name) ? '()' : ''), type:'function', detail:entry.title.split(' — ')[1], boost:dualNames.has(entry.name) ? -3 : 1,
  info:() => guide(entry.name),
  apply:(view, _completion, from, to) => {
    const tail = view.state.doc.sliceString(to, Math.min(view.state.doc.length, to + 256));
    const existing = /^\s*\(/.exec(tail);
    const insert = entry.name + (existing ? '' : '()');
    const noArgs = entry.signatures.every(s => /\(\s*\)$/.test(s));
    view.dispatch({changes:{from,to,insert},selection:{anchor:from + insert.length + (existing ? existing[0].length : noArgs ? 0 : -1)},userEvent:'input.complete'});
  },
} satisfies Completion]));
const builtin = new Set([MySQL.spec.keywords, MySQL.spec.types, MySQL.spec.builtin].join(' ').toUpperCase().split(/\s+/));
const extraSource = ifNotIn(['QuotedIdentifier','String','LineComment','BlockComment','.'],
  completeFromList(Object.values(options).filter(option => !builtin.has(option.label))));

export function mysqlCompletion(schema: Record<string,string[]>) {
  return [sql({dialect:MySQL, schema, upperCaseKeywords:true,
    keywordCompletion:(label,type) => !dualNames.has(label) && options[label] || {label,type,boost:-1}}),
    MySQL.language.data.of({autocomplete:extraSource})];
}

export function functionHints(getMode: () => string) {
  const dismiss = StateEffect.define<null>();
  const hints = StateField.define<readonly Tooltip[]>({
    create:() => [],
    update(previous, transaction) {
      if (transaction.effects.some(e => e.is(dismiss))) return [];
      if (!transaction.docChanged && !transaction.selection) return previous;
      if (!transaction.state.selection.main.empty) return [];
      const position = transaction.state.selection.main.head;
      const current = activeFunction(transaction.state.doc.toString(), position, {noBackslashEscapes:getMode().includes('NO_BACKSLASH_ESCAPES')});
      return current?.name ? [{pos:position, above:false, create:() => ({dom:guide(current.name!, current.index)})}] : [];
    },
    provide:field => showTooltip.computeN([field], state => state.field(field)),
  });
  return [hints, Prec.highest(keymap.of([{key:'Escape',run:view => {
    const open = view.state.field(hints).length > 0;
    const completion = closeCompletion(view);
    if (open) view.dispatch({effects:dismiss.of(null)});
    return open || completion;
  }}]))];
}
