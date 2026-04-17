/**
 * src/sheetsClient.js
 * ─────────────────────────────────────────────────────────────
 * Singleton Google Sheets API client authenticated via a
 * Service Account (JWT).  Credentials are pulled from .env so
 * this file never has to change when you swap projects.
 * ─────────────────────────────────────────────────────────────
 */

import { google } from 'googleapis';

let _sheets = null;

/**
 * Returns a memoised, authenticated google.sheets v4 client.
 * Throws a clear error if the required env-vars are missing.
 */
export function getSheetsClient() {
  if (_sheets) return _sheets;

  const { CLIENT_EMAIL, PRIVATE_KEY } = process.env;

  if (!CLIENT_EMAIL || !PRIVATE_KEY) {
    throw new Error(
      'Missing SERVICE ACCOUNT credentials. ' +
      'Make sure CLIENT_EMAIL and PRIVATE_KEY are set in your .env file.'
    );
  }

  const auth = new google.auth.JWT({
    email: CLIENT_EMAIL,
    // Formats the key: removes potential surrounding quotes then converts literal \n to real newlines
    key: PRIVATE_KEY.trim().replace(/^"(.*)"$/, '$1').replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  _sheets = google.sheets({ version: 'v4', auth });
  return _sheets;
}
