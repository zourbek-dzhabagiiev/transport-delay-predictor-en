# Synthetic demo data

The demo, the tests and the saved models run on data created by [scripts/generate_data.py](../scripts/generate_data.py). Everything in it is invented: routes, stop names, vehicle and device identifiers, tracks. The invented stops are laid over real streets of Toronto and do not match them.

```bash
python3 -m scripts.generate_data [--output DIR] [--seed 25]
```

The script uses only the Python standard library and creates identical files for the same `--seed` (16 MB, about 10 seconds). By default the output goes to `demo-data/` (listed in `.gitignore`). The command does not write into a non-empty directory that has no `SYNTHETIC.txt` file. The `DATASET_DIR` environment variable points all scripts, tests and the API to another directory. In Docker the data is created while the `api` image is built.

## What gets created

The format follows a typical city transit telematics export:

| File | Contents |
| --- | --- |
| `train/traffic.csv`, `test/traffic.csv`, `validate/traffic.csv` | Telemetry packets: `tr_id`, `unit_id`, `event_time`, `location_valid`, `lon`, `lat`, `speed`, `heading` and service fields |
| `train/schedule.csv`, `test/schedule.csv` | Scheduled stops (`time_begin`) and actual times (`time_fact_begin`) |
| `validate/schedule_plan.csv` | The planned timetable only |
| `labels/labels_train.csv`, `labels/labels_test.csv` | Forecast points with the answer `target_delay_s` |
| `validate/points.csv` | Forecast points without the answer |
| `sample_submission.csv` | Sample submission: `sample_id;prediction` |
| `SYNTHETIC.txt` | Marks the directory as created by the generator |

## How the data is built

- 4 loop routes and 16 vehicles (identifiers from 7001, devices from 500001), one leaving every 10 minutes, 06:00 to 11:00.
- Days: `train` is March 2 to 4, 2026, `test` is March 5, `validate` is March 6. Forecast points come every 5 minutes (`validate`: 07:30 to 09:00). In total 2172 points in `train`, 724 in `test`, 285 in `validate`.
- Delay is made up of the timetable speed of each leg, dwell time at stops and random incidents; layovers at the terminus absorb part of it. About 2% of packets have an invalid GPS fix.
- On the `validate` day, demo vehicle 7001 follows a script: it stops for about 4.5 minutes at 07:36, then drives slowly until 07:52. No other vehicle on that day or any other day has such a script. So the demo repeats exactly: the alert for vehicle 7001 appears at 07:40.

## Limitations

This checks that the pipeline works from a packet to an alert. It does not estimate quality. The generator itself sets how features relate to delay, so MAE figures on this data do not carry over to real data. The figures, and which data they were measured on, are in [DEMO.md](../DEMO.md#how-quality-was-measured).
