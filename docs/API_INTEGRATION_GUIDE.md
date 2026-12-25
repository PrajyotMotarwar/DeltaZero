# Local API
GET /api/v1/history/calendar returns dated events. Append /race/{race_id} to the history prefix for ordered rows of classification, driver, team, grid, points, best and median seconds. Tracks and replay use /tracks and /replay. Try /predict?previous=90&earlier=91&lap=4&field=20. Missing JSON returns 503. Run import then train. No keys required.
