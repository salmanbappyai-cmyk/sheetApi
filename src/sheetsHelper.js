/**
 * src/sheetsHelper.js
 * ─────────────────────────────────────────────────────────────
 * Clean and robust helpers for Google Sheets operations.
 * ─────────────────────────────────────────────────────────────
 */

// Utility: Quotes sheet names to handle spaces/special chars
const q = (name) => `'${name.replace(/'/g, "''")}'`;

/**
 * Maps raw GS rows to an array of JSON objects.
 */
export function rowsToObjects(rows = []) {
  if (rows.length < 1) return [];
  const [headers, ...dataRows] = rows;
  return dataRows.map((row) =>
    headers.reduce((obj, key, i) => {
      if (key) obj[key] = row[i] ?? '';
      return obj;
    }, {})
  );
}

/**
 * Fetch all sheets (tabs) in a spreadsheet.
 */
export async function getSheetsMeta(sheets, spreadsheetId) {
  try {
    const { data } = await sheets.spreadsheets.get({ spreadsheetId });
    return data.sheets.map((s) => ({
      sheetId: s.properties.sheetId,
      title:   s.properties.title,
    }));
  } catch (err) {
    throwMappedError(err, spreadsheetId);
  }
}

/**
 * Find internal sheetId by tab title.
 */
export async function findSheetId(sheets, spreadsheetId, sheetName) {
  const meta = await getSheetsMeta(sheets, spreadsheetId);
  return meta.find((s) => s.title === sheetName)?.sheetId ?? null;
}

/**
 * Create a new tab.
 */
export async function createSheet(sheets, spreadsheetId, sheetName) {
  const { data } = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: sheetName } } }],
    },
  });
  return data.replies[0].addSheet.properties.sheetId;
}

/**
 * Ensure a tab exists (creates it if missing).
 */
export async function ensureSheet(sheets, spreadsheetId, sheetName) {
  const existing = await findSheetId(sheets, spreadsheetId, sheetName);
  if (existing !== null) return { sheetId: existing, created: false };
  const sheetId = await createSheet(sheets, spreadsheetId, sheetName);
  return { sheetId, created: true };
}

/**
 * Get headers (Row 1).
 */
export async function getHeaders(sheets, spreadsheetId, sheetName) {
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${q(sheetName)}!1:1`,
  });
  return data.values?.[0] ?? [];
}

/**
 * Ensure headers exist (initializes Row 1 if empty).
 */
export async function ensureHeaders(sheets, spreadsheetId, sheetName, keys) {
  const existing = await getHeaders(sheets, spreadsheetId, sheetName);
  if (existing.length > 0) return false;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${q(sheetName)}!A1`,
    valueInputOption: 'RAW',
    requestBody: { values: [keys] },
  });
  return true;
}

/**
 * Read current tab data.
 */
export async function readSheet(sheets, spreadsheetId, sheetName) {
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: q(sheetName),
  });
  const rows = data.values ?? [];
  return {
    headers: rows[0] ?? [],
    objects: rowsToObjects(rows),
  };
}

/**
 * Append single business record.
 */
export async function appendRow(sheets, spreadsheetId, sheetName, record) {
  await ensureSheet(sheets, spreadsheetId, sheetName);
  const keys = Object.keys(record);
  await ensureHeaders(sheets, spreadsheetId, sheetName, keys);
  
  const headers = await getHeaders(sheets, spreadsheetId, sheetName);
  const rowV = headers.map(h => record[h] ?? '');

  const { data } = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${q(sheetName)}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [rowV] },
  });
  return data.updates;
}

/**
 * Append batch records.
 */
export async function appendRowsBatch(sheets, spreadsheetId, sheetName, records) {
  if (!Array.isArray(records) || records.length === 0) return null;
  await ensureSheet(sheets, spreadsheetId, sheetName);
  
  const keys = Object.keys(records[0]);
  await ensureHeaders(sheets, spreadsheetId, sheetName, keys);
  
  const headers = await getHeaders(sheets, spreadsheetId, sheetName);
  const rows = records.map(rec => headers.map(h => rec[h] ?? ''));

  const { data } = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${q(sheetName)}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: rows },
  });
  return data.updates;
}

/**
 * Update Rows by number using JSON objects.
 */
export async function updateRowsByObject(sheets, spreadsheetId, sheetName, updates) {
  const headers = await getHeaders(sheets, spreadsheetId, sheetName);
  const payload = updates.map(u => ({
    range: `${q(sheetName)}!A${u.row}`,
    values: [headers.map(h => u.data[h] ?? '')]
  }));

  const { data } = await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: payload,
    },
  });
  return data;
}

/**
 * Delete rows by data index (Row 2 = index 1).
 */
export async function deleteRows(sheets, spreadsheetId, sheetName, rowIndices) {
  const sheetId = await findSheetId(sheets, spreadsheetId, sheetName);
  if (sheetId === null) throw new Error(`Tab "${sheetName}" not found.`);
  
  const sorted = [...new Set(rowIndices)].sort((a, b) => b - a);
  const requests = sorted.map(idx => ({
    deleteDimension: {
      range: {
        sheetId,
        dimension: 'ROWS',
        startIndex: idx,
        endIndex: idx + 1,
      },
    },
  }));

  return sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests },
  });
}

/**
 * Handle API errors elegantly.
 */
export function throwMappedError(err, spreadsheetId) {
  const code = err?.response?.status || err?.code;
  if (code === 404) {
    const error = new Error(`Spreadsheet not found: ${spreadsheetId}`);
    error.statusCode = 404;
    throw error;
  }
  if (code === 403) {
    const error = new Error(`Permission denied. Check if the Service Account is shared as Editor on sheet ${spreadsheetId}`);
    error.statusCode = 403;
    throw error;
  }
  throw err;
}
