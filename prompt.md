# AI Blueprint: Universal Google Sheets JSON-DB API

**Role**: Senior Node.js Engineer & Google API Architect.

**Objective**: Build a robust, high-performance CRUD API using **Node.js** and **Fastify** that treats any Google Spreadsheet as a real-time JSON database.

---

## 🚀 Core Functionalities

### 1. Unified Authentication
- Use `googleapis` v4 with a **Google Service Account (JWT)**.
- Load all credentials (`CLIENT_EMAIL`, `PRIVATE_KEY`) strictly from a `.env` file.
- Handle `PRIVATE_KEY` formatting (convert `\n` to real newlines and strip potential quotes).

### 2. Smart Tab & Header Management
- **Auto-Discovery**: If a `sheetName` (tab) is provided in a request but doesn't exist, create it automatically.
- **Auto-Headers**: If a tab is empty, use the keys of the JSON object from the first request to initialize **Row 1** as headers.
- **Dynamic Mapping**: Automatically map JSON objects to spreadsheet columns based on Row 1 headers.

### 3. Smart CRUD & Logic
- **Duplicate Prevention**: Before appending any row, check if the value of the **first column** already exists. If yes, block the insertion and return a "Duplicate" error.
- **Index Shifting Protection**: When deleting multiple rows, sort indices in **descending order** before executing to prevent row shifting issues.
- **Smart Updates**: Support updating rows using a simple `rowIdx` and a JSON object. No manual range strings (like "A2:C2") should be required from the user.

---

## 📡 API Endpoints

### `GET /read/:spreadsheetId`
- Fetch all tabs from the spreadsheet.
- Convert raw "Array of Arrays" into a clean "Array of Objects" for each tab.

### `POST /append`
- **Body**: `{ spreadsheetId, sheetName, data: { key: val } }`
- Logic: Ensure tab exists -> ensure headers exist -> **Check Duplicate** -> Append row.

### `POST /append-batch`
- **Body**: `{ spreadsheetId, sheetName, data: [{ obj1 }, { obj2 }] }`
- Append multiple rows with individual duplicate checks for each.

### `PUT /update-batch`
- **Body**: `{ spreadsheetId, sheetName, updates: [{ row: 2, data: { ... } }] }`
- Update specific row numbers using JSON objects. Map keys to the correct columns automatically.

### `DELETE /delete-batch`
- **Body**: `{ spreadsheetId, sheetName, rowIndices: [1, 5] }`
- Delete multiple rows simultaneously by their data index (Row 2 = Index 1).

---

## 📂 Technical Requirements
- **Framework**: Fastify (latest stable).
- **Library**: `googleapis`, `dotenv`, `pino-pretty`.
- **Structure**: Modular (separate Auth, Helper Logic, and Route Handlers).
- **Resilience**: Wrap all ranges in single quotes (e.g. `'Sheet Name'!A1`) to support tab names with spaces.
- **Error Handling**: Detailed HTTP status codes (403 for Permission, 404 for Spreadsheet missing, 400 for Bad Input).

---

## 📝 Output Structure
- `package.json` (ESM type, optimized scripts).
- `server.js` (Entry point with logging).
- `src/sheetsClient.js` (Auth logic).
- `src/sheetsHelper.js` (Detailed Google API logic).
- `src/routes.js` (Clean route definitions).
- `.env.template` (Template for credentials).
