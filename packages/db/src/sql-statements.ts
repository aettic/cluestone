/**
 * Splits a block of SQL into single statements, for databases that run one
 * statement per call (PowerSync's do). Semicolons inside quotes, comments and a
 * trigger's BEGIN … END body don't split.
 */
export function splitStatements(source: string): string[] {
  const statements: string[] = [];
  let current = '';
  let index = 0;
  // Words of the current statement so far, to spot CREATE TRIGGER … BEGIN … END.
  let words: string[] = [];
  let inTriggerBody = false;
  // CASE … END inside a trigger body also ends with END.
  let caseDepth = 0;

  const finish = () => {
    const statement = current.trim();
    if (statement && statement !== ';') statements.push(statement);
    current = '';
    words = [];
    inTriggerBody = false;
    caseDepth = 0;
  };

  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (char === '-' && next === '-') {
      const end = source.indexOf('\n', index);
      index = end === -1 ? source.length : end + 1;
      current += '\n';
      continue;
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end === -1 ? source.length : end + 2;
      current += ' ';
      continue;
    }
    if (char === "'" || char === '"' || char === '`' || char === '[') {
      const close = char === '[' ? ']' : char;
      let end = index + 1;
      while (end < source.length) {
        if (source[end] === close) {
          // A doubled quote is an escaped quote, not the end.
          if (close !== ']' && source[end + 1] === close) {
            end += 2;
            continue;
          }
          break;
        }
        end++;
      }
      current += source.slice(index, end + 1);
      index = end + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let end = index + 1;
      while (end < source.length && /[A-Za-z0-9_$]/.test(source[end]!)) end++;
      const word = source.slice(index, end);
      current += word;
      index = end;
      const upper = word.toUpperCase();
      words.push(upper);
      if (upper === 'BEGIN' && words.includes('TRIGGER') && words[0] === 'CREATE') inTriggerBody = true;
      if (inTriggerBody && upper === 'CASE') caseDepth++;
      else if (inTriggerBody && upper === 'END') {
        if (caseDepth > 0) caseDepth--;
        else inTriggerBody = false;
      }
      continue;
    }
    if (char === ';' && !inTriggerBody) {
      current += ';';
      index++;
      finish();
      continue;
    }
    current += char;
    index++;
  }
  finish();
  return statements;
}
