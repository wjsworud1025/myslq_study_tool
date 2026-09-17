import { MySQL } from 'dt-sql-parser/dist/parser/mysql';
import { checkSQL } from '../shared/sql-checker.mjs';
const parser = new MySQL();
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, diagnostics: checkSQL(data.sql, data.mode, parser) });
  } catch {
    self.postMessage({ id: data.id, diagnostics: [], failed: true });
  }
};
