# Frontend organization

The frontend stays framework-free. `index.html` is the page shell; `js/loader.js` fetches the HTML partials, then loads classic scripts in dependency order.

## HTML

- `partials/header.html` and `partials/navigation.html`: shared page chrome
- `partials/screens/`: one file per main screen
- `partials/panels/`: request panels, lookup/SLA settings, bulk/email dialogs, import wizard, and authentication dialogs

Add new screen markup under `partials/screens/` and add its include to the `<main>` section in `index.html`.

## JavaScript

- `js/runtime.js`: shared state, lookup data, and common helpers
- `js/follow-up.js` and `js/stage-sla.js`: workflow and SLA screens
- `js/calendar.js`: calendar screen (month/week views of stage end dates)
- `js/request-table.js`, `js/request-form.js`, `js/request-details.js`: request list, editing, and details
- `js/lookups-sla.js`: lookup and SLA settings
- `js/table-tools.js`: copy and export helpers
- `js/import.js`: import and merge workflow
- `js/app-init.js`: event wiring, authentication, and startup; it loads last
- `js/loader.js`: loads all partials first, then scripts in order

Add feature scripts to the ordered list in `js/loader.js`. These files use classic scripts so existing shared globals remain available without a build step. Keep the loader last in the page shell and keep `app-init.js` last in its script list.
