# Interactive apps

Select part of a prompt or reply in a project chat and choose **Make interactive**. For a table, select the header and the rows you want. Review the preview, give the app a name, choose a view and select **Create app**. Only the selected data enters the builder. The original chat stays intact.

You can also go to **Agent Studio → Apps** and choose **Try a sample**, paste your own data, or import a file. Use **New app** if you already have a saved app.

## Choose a view

- **Table** works well for comparing experiments. Select a header to sort, search across all fields or use the pencil to edit a full row.
- **Tracker** adds a completion checkbox to each row. Try pasting a checklist or a list of job openings. **Open only** hides finished items. Switching views preserves your checks.
- **Chart** draws a bar per numeric measurement. Select a label column and a measure, or choose **Count by label** to summarize categories. Search narrows the chart. A numeric measure can contain percentages or plain numbers. Use one convention throughout a column.

**Customize** lets you rename the app and its fields or add columns. **Append rows** accepts a new batch using the same column names, in any order. The app keeps existing rows, including duplicates. Check the preview before appending.

## Prepare data

Use Markdown tables, CSV or tab-separated text with a header, a JSON array of objects, or ordinary lines and checklists. For a JSON array of arrays, use the first row for column names. Select **One item per line** to treat prose as a list. Files and replies are processed as data. The app never evaluates HTML or scripts from a cell.

Each app supports 20 uniquely named columns, 500 rows and 5,000 characters per cell. The source and saved app each need to fit within 120,000 characters. Smaller files work best.

## Save, move or revise

Apps are saved in the current client profile for the selected project. Export important work before clearing browser or desktop data. **Export app** creates a `.t3app.json` file with all rows, checked states, names and view settings, even if a filter is active. It omits chat links and the agent prompt. Import the file to create a standalone copy on another device or project.

Creating, editing, charting and exporting work without a model. **Revise with AI** starts a new project chat only after you confirm. Review the model, full prompt and app contents before sending them. This uses your provider allowance. When the reply is complete, choose **Review as new app**. You can edit the proposed data, save it as a separate app or cancel. The original app stays available. **Unlink** removes the revision shortcut and leaves the chat and any active run untouched.
