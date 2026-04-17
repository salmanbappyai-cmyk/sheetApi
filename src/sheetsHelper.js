/**
 * src/sheetsHelper.js
 * ─────────────────────────────────────────────────────────────
 * Google Sheets API helpers with Duplicate Detection & CRUD logic.
 * ─────────────────────────────────────────────────────────────
 */

// Helper: Quote sheet names for ranges
const q = (name) => `'${name.replace(/'/g, "''")}'`;

/**
 * Maps Spreadsheet Rows to JSON Objects using headers.
 */
export function rowsToObjects(rows = []) {
  if (rows.length < 1) return [];
  const [headers, ...dataRows] = rows;
  return dataRows.map((row) => {
    const obj = {};
    headers.forEach((key, i) => {
      if (key) obj[key] = row[i] ?? '';
    });
    return obj;
  });
}

// ── Authentication & Meta ─────────────────────────────────────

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

export async function findSheetId(sheets, spreadsheetId, sheetName) {
  const meta = await getSheetsMeta(sheets, spreadsheetId);
  return meta.find((s) => s.title === sheetName)?.sheetId ?? null;
}

export async function ensureSheet(sheets, spreadsheetId, sheetName) {
  const existingId = await findSheetId(sheets, spreadsheetId, sheetName);
  if (existingId !== null) return existingId;

  const { data } = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: sheetName } } }],
    },
  });
  return data.replies[0].addSheet.properties.sheetId;
}

// ── Header management ─────────────────────────────────────────

export async function getHeaders(sheets, spreadsheetId, sheetName) {
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${q(sheetName)}!1:1`,
  });
  return data.values?.[0] ?? [];
}

export async function ensureHeaders(sheets, spreadsheetId, sheetName, keys) {
  const existing = await getHeaders(sheets, spreadsheetId, sheetName);
  if (existing.length > 0) return existing;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${q(sheetName)}!A1`,
    valueInputOption: 'RAW',
    requestBody: { values: [keys] },
  });
  return keys;
}

// ── CRUD Logic ────────────────────────────────────────────────

/**
 * READ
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
 * APPEND (with DUPLICATE CHECK)
 * Checks the first column for duplicates before appending.
 */
export async function appendRow(sheets, spreadsheetId, sheetName, record) {
  await ensureSheet(sheets, spreadsheetId, sheetName);
  const keys = Object.keys(record);
  const headers = await ensureHeaders(sheets, spreadsheetId, sheetName, keys);

  // --- Duplicate Check ---
  const { objects } = await readSheet(sheets, spreadsheetId, sheetName);
  const firstKey = headers[0];
  const newValue = String(record[firstKey] ?? '');

  if (newValue && objects.some(obj => String(obj[firstKey]) === newValue)) {
    throw new Error(`Duplicate entry found for "${firstKey}": ${newValue}`);
  }

  const rowData = headers.map(h => record[h] ?? '');
  const { data } = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${q(sheetName)}!A1`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [rowData] },
  });
  return data.updates;
}

/**
 * UPDATE (Row basis using JSON object - PARTIAL UPDATE supported)
 */
export async function updateRowsByObject(sheets, spreadsheetId, sheetName, updates) {
  // 1. Get headers to know column positions
  const headers = await getHeaders(sheets, spreadsheetId, sheetName);
  
  // 2. Fetch all current data to preserve existing values during partial update
  // We read the whole range to make merging efficient
  const { data: currentData } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: q(sheetName),
  });
  const allRows = currentData.values ?? [];

  const payload = updates.map(u => {
    const rowIndex = u.row - 1; // row 1 is headers (index 0)
    const existingRow = allRows[rowIndex] ?? [];
    
    // Merge: Use existing value if new value is not provided in 'u.data'
    const updatedRowValues = headers.map((header, i) => {
      // If the key is present in updates, use it; otherwise, keep existing
      if (Object.prototype.hasOwnProperty.call(u.data, header)) {
        return u.data[header] ?? '';
      }
      return existingRow[i] ?? '';
    });

    return {
      range: `${q(sheetName)}!A${u.row}`,
      values: [updatedRowValues]
    };
  });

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
 * DELETE (Batch by Row Numbers - e.g. [2, 5, 10])
 * Row 1 is header, Row 2 is first data row.
 */
export async function deleteRows(sheets, spreadsheetId, sheetName, rowNumbers) {
  const sheetId = await findSheetId(sheets, spreadsheetId, sheetName);
  if (!sheetId) throw new Error(`Tab "${sheetName}" not found.`);
  
  // Convert visual Row Numbers (2, 3...) to 0-based indices (1, 2...)
  const indices = rowNumbers.map(num => parseInt(num, 10) - 1);

  // Sort Descending to prevent index shifting during deletion
  const sorted = [...new Set(indices)].sort((a,b) => b - a);
  const requests = sorted.map(idx => {
    if (idx < 1) return null; // Protect header (row 1 / index 0)
    return {
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: idx,
          endIndex: idx + 1,
        }
      }
    };
  }).filter(Boolean);

  if (requests.length === 0) return { success: true, message: "No valid data rows to delete." };

  return sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests }
  });
}

// ── Error Handling ────────────────────────────────────────────

export function throwMappedError(err, spreadsheetId) {
  const code = err?.response?.status || err?.code;
  if (code === 404) {
    const e = new Error(`Spreadsheet not found: ${spreadsheetId}`);
    e.statusCode = 404;
    throw e;
  }
  if (code === 403) {
    const e = new Error(`Access Denied. Share your sheet with the Service Account email.`);
    e.statusCode = 403;
    throw e;
  }
  throw err;
}
