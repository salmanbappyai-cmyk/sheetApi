/**
 * src/routes.js
 * ─────────────────────────────────────────────────────────────
 * Fastify routes for Sheets CRUD.
 * ─────────────────────────────────────────────────────────────
 */

import { getSheetsClient } from './sheetsClient.js';
import {
  getSheetsMeta,
  readSheet,
  appendRow,
  updateRowsByObject,
  deleteRows,
} from './sheetsHelper.js';

function handleError(reply, err) {
  const statusCode = err.statusCode || 500;
  reply.code(statusCode).send({
    success: false,
    error: err.message || 'Internal Server Error',
  });
}

export default async function routes(fastify) {

  // 1. READ
  fastify.get('/read/:spreadsheetId', async (request, reply) => {
    try {
      const { spreadsheetId } = request.params;
      const sheets = getSheetsClient();
      const meta = await getSheetsMeta(sheets, spreadsheetId);
      
      const tabs = await Promise.all(meta.map(async ({ title }) => {
        const { objects, headers } = await readSheet(sheets, spreadsheetId, title);
        return { tab: title, headers, rows: objects };
      }));

      reply.send({ success: true, spreadsheetId, tabs });
    } catch (err) { handleError(reply, err); }
  });

  // 2. APPEND (Single)
  fastify.post('/append', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, data } = request.body;
      if (!spreadsheetId || !sheetName || !data) throw new Error("Missing parameters.");
      
      const result = await appendRow(getSheetsClient(), spreadsheetId, sheetName, data);
      reply.code(201).send({ success: true, updates: result });
    } catch (err) { handleError(reply, err); }
  });

  // 3. APPEND BATCH (Multiple)
  fastify.post('/append-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, data } = request.body;
      if (!Array.isArray(data)) throw new Error("Field 'data' must be an array.");
      
      const sheets = getSheetsClient();
      const results = [];
      
      // We loop through each to ensure duplicate check is applied to every entry
      for (const item of data) {
        try {
          const res = await appendRow(sheets, spreadsheetId, sheetName, item);
          results.push({ item, success: true, res });
        } catch (e) {
          results.push({ item, success: false, error: e.message });
        }
      }
      
      reply.code(201).send({ success: true, results });
    } catch (err) { handleError(reply, err); }
  });

  // 4. UPDATE (Row Based)
  fastify.put('/update-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, updates } = request.body;
      if (!sheetName || !Array.isArray(updates)) throw new Error("Invalid request body.");
      
      const result = await updateRowsByObject(getSheetsClient(), spreadsheetId, sheetName, updates);
      reply.send({ success: true, totalUpdatedCells: result.totalUpdatedCells || 0 });
    } catch (err) { handleError(reply, err); }
  });

  // 5. DELETE (Index Based)
  fastify.delete('/delete-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, rowIndices } = request.body;
      const indices = rowIndices || request.body.rows;
      if (!Array.isArray(indices)) throw new Error("rowIndices must be an array.");
      
      await deleteRows(getSheetsClient(), spreadsheetId, sheetName, indices);
      reply.send({ success: true, deletedRows: indices.length });
    } catch (err) { handleError(reply, err); }
  });

  fastify.get('/health', async () => ({ status: 'ok' }));
}
