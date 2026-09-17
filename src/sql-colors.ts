import {HighlightStyle, syntaxHighlighting, syntaxTree} from '@codemirror/language';
import {tags} from '@lezer/highlight';
import {Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate} from '@codemirror/view';
import {functions} from '../shared/function-catalog.mjs';
import type {Tree} from '@lezer/common';

const highlighting = HighlightStyle.define([
  {tag:tags.keyword, class:'sql-keyword'},
  {tag:tags.typeName, class:'sql-type'},
  {tag:[tags.string,tags.special(tags.string)], class:'sql-string'},
  {tag:tags.special(tags.string), class:'sql-identifier'},
  {tag:[tags.number,tags.integer,tags.float], class:'sql-number'},
  {tag:[tags.bool,tags.null], class:'sql-special'},
  {tag:[tags.lineComment,tags.blockComment], class:'sql-comment'},
  {tag:[tags.name,tags.special(tags.name),tags.standard(tags.name)], class:'sql-identifier'},
  {tag:[tags.operator,tags.punctuation,tags.paren,tags.squareBracket,tags.brace], class:'sql-symbol'},
]);

type Token = {from:number;to:number;name:string;text:string};
export function semanticColors(tree:Tree, read:(from:number,to:number)=>string) {
  const tokens:Token[]=[];
  tree.iterate({enter:node => {
    if (!node.node.firstChild && !/Comment/.test(node.name)) tokens.push({from:node.from,to:node.to,name:node.name,text:read(node.from,node.to).toUpperCase()});
  }});
  const marks:{from:number;to:number;className:string}[]=[];
  const stack:{functionName:string;commas:number;depth:number;char:string}[]=[];
  let firstWord='', updateClause=false;
  const objectKeywords=new Set(['FROM','JOIN','INTO','UPDATE','TABLE','VIEW','DATABASE','SCHEMA','FUNCTION','PROCEDURE']);
  for(let i=0;i<tokens.length;i++) {
    const token=tokens[i], previous=tokens[i-1], next=tokens[i+1], frame=stack.at(-1);
    if(token.name===';' || token.text===';') {stack.length=0;firstWord='';updateClause=false;continue;}
    if(!firstWord && token.name==='Keyword') firstWord=token.text;
    if(token.text==='UPDATE') updateClause=true;
    if(token.name==='(' || token.name==='[' || token.name==='{') {
      const depth=stack.length;
      stack.push({functionName:previous?.text || '',commas:0,depth,char:token.text});
      marks.push({...token,className:'sql-bracket-'+depth%3});continue;
    }
    if(token.name===')' || token.name===']' || token.name==='}') {
      if(frame && ({')':'(',']':'[','}':'{'} as Record<string,string>)[token.text]===frame.char) {
        marks.push({...token,className:'sql-bracket-'+frame.depth%3}); stack.pop();
      }
      continue;
    }
    if(token.text===',' && frame) frame.commas++;
    if(!['Identifier','Keyword','Type','Builtin'].includes(token.name)) continue;
    const objectName=previous && objectKeywords.has(previous.text) && previous.name==='Keyword' && token.text!=='JSON_TABLE';
    const qualified=previous?.text==='.';
    const castType=(frame?.functionName==='CAST' && previous?.text==='AS') || (frame?.functionName==='CONVERT' && frame.commas>0);
    const declaredType=token.name==='Type' && (previous?.name==='Identifier' || previous?.name==='QuotedIdentifier');
    const alias=previous?.text==='AS' && !castType;
    if(objectName || qualified || alias) marks.push({...token,className:'sql-identifier'});
    else if(functions[token.text] && next?.name==='(' && !castType && !declaredType && !(token.text==='VALUES' && ['INSERT','REPLACE'].includes(firstWord) && !updateClause))
      marks.push({...token,className:'sql-function'});
  }
  return marks;
}

function decorations(view:EditorView) {
  // Bound supplementary work on unusually large scripts; standard syntax colors still apply.
  if(view.state.doc.length>200000) return Decoration.none;
  return Decoration.set(semanticColors(syntaxTree(view.state),(from,to)=>view.state.doc.sliceString(from,to))
    .map(mark=>Decoration.mark({class:mark.className}).range(mark.from,mark.to)),true);
}
export const sqlColors=[syntaxHighlighting(highlighting),ViewPlugin.fromClass(class {
  decorations:DecorationSet;
  constructor(view:EditorView){this.decorations=decorations(view);}
  update(update:ViewUpdate){
    if(update.docChanged || update.viewportChanged || syntaxTree(update.startState)!==syntaxTree(update.state)) this.decorations=decorations(update.view);
  }
},{decorations:value=>value.decorations})];
