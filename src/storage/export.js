const CSV_COLUMNS = [
  'id',
  'timestamp',
  'month',
  'roundIndex',
  'position',
  'tableSize',
  'stackDepth',
  'opponentType',
  'opponents',
  'heroCards',
  'board',
  'actions',
  'userJudgment',
  'direction',
  'tag',
  'freq',
  'evSign',
  'evEstimate',
  'evResult',
  'potFinal',
  'handOverReason',
  'corrected',
];

function csvCell(value) {
  if (value == null) return '';
  let text;
  if (Array.isArray(value)) text = value.join(' | ');
  else if (typeof value === 'object') text = JSON.stringify(value);
  else text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function handsToJSON(hands) {
  return JSON.stringify(hands, null, 2);
}

export function handsToCSV(hands) {
  const rows = [CSV_COLUMNS.map(csvCell).join(',')];
  for (const hand of hands) {
    rows.push(CSV_COLUMNS.map((col) => csvCell(hand[col])).join(','));
  }
  return '\uFEFF' + rows.join('\r\n');
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
