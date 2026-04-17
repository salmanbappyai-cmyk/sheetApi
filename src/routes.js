/**
 * src/routes.js
 * ─────────────────────────────────────────────────────────────
 * API endpoints with validation and error handling.
 * ─────────────────────────────────────────────────────────────
 */

import { getSheetsClient } from './sheetsClient.js';
import {
  getSheetsMeta,
  readSheet,
  appendRow,
  appendRowsBatch,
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

  // 1. Read All Tabs (converts each tab to array of objects)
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

  // 2. Append (Single Row)
  fastify.post('/append', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, data } = request.body;
      if (!spreadsheetId || !sheetName || !data) throw new Error("Missing spreadsheetId, sheetName or data in body.");
      
      const result = await appendRow(getSheetsClient(), spreadsheetId, sheetName, data);
      reply.code(201).send({ success: true, updates: result });
    } catch (err) { handleError(reply, err); }
  });

  // 3. Append Batch (Multiple Rows)
  fastify.post('/append-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, data } = request.body;
      if (!Array.isArray(data)) throw new Error("data must be an array of objects.");
      
      const result = await appendRowsBatch(getSheetsClient(), spreadsheetId, sheetName, data);
      reply.code(201).send({ success: true, updates: result });
    } catch (err) { handleError(reply, err); }
  });

  // 4. Update (Batch - Row based)
  fastify.put('/update-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, updates } = request.body;
      if (!sheetName) throw new Error("sheetName is required for updates.");
      if (!Array.isArray(updates)) throw new Error("updates must be an array.");
      
      const result = await updateRowsByObject(getSheetsClient(), spreadsheetId, sheetName, updates);
      reply.send({ success: true, totalUpdatedCells: result.totalUpdatedCells || 0 });
    } catch (err) { handleError(reply, err); }
  });

  // 5. Delete (Batch - Index based)
  fastify.delete('/delete-batch', async (request, reply) => {
    try {
      const { spreadsheetId, sheetName, rowIndices } = request.body;
      if (!rowIndices || !Array.isArray(rowIndices)) throw new Error("rowIndices must be an array.");
      
      await deleteRows(getSheetsClient(), spreadsheetId, sheetName, rowIndices);
      reply.send({ success: true, deletedRows: rowIndices.length });
    } catch (err) { handleError(reply, err); }
  });

  // Health check
  fastify.get('/health', async () => ({ status: 'online', time: new Date().toISOString() }));
}
