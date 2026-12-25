# Historical experiments

Additional app.performance random forest backtests through 2023 use grid and rolling prior driver, team and circuit histories. Require complete features. Results for 2024 use earlier 2024 events as observed history.

|Target|Rows|MAE|Baseline MAE|
|---|---:|---:|---:|
|Finishing order vs grid|474|3.009 places|3.141|
|Median pace vs prior circuit median|460|2.628 s|2.864|
|Median pit duration vs prior circuit median|452|118.135 s|99.104|

Pit durations include interruptions. Prefer the baseline. Only the evaluation tables are exported for these three models.
Dataset af21ea750379c25c. Fit 2018–23 and inspect 2024 (25,646 laps and 24 races). Predict next recorded duration from two consecutive prior times and lap number. Ridge MAE 10.394 s. Huber selected after inspecting errors, MAE 5.480 s, RMSE 61.348 s. Previous time MAE 5.412 s. Retain interruptions. Use a new holdout before promotion.
Grid-only logistic regression normalizes driver probabilities per race. Grid zero maps to 21 in evaluation. Brier 0.03514 versus uniform 0.04759. Interactive scenario assumes consecutive occupied slots. No calibration or team effects. Separate setup forest uses simulated labels.
