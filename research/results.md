| Method | Faults caught | Precision | F1 | False alarms / hour / station | Spike | Shift | Freeze | City |
|---|---|---|---|---|---|---|---|---|
| Fixed limits (3 sigma) | 34.3% | 59.6% | 0.436 | 2.1 | 51.8% | 43.7% | 0.0% | 34.6% |
| Rolling z-score | 72.5% | 29.6% | 0.421 | 15.8 | 87.5% | 81.6% | 32.9% | 74.2% |
| Jump z-score | 96.5% | 61.1% | 0.748 | 9.5 | 100.0% | 100.0% | 67.1% | 100.0% |
| Sentinel, budget 0.5% | 98.0% | 91.2% | 0.945 | 1.4 | 100.0% | 95.4% | 100.0% | 97.7% |
| Sentinel, budget 1% | 99.0% | 80.4% | 0.888 | 3.6 | 100.0% | 97.7% | 100.0% | 98.8% |
| Sentinel, budget 2% | 99.9% | 60.3% | 0.752 | 9.9 | 100.0% | 98.9% | 100.0% | 100.0% |

Verdict "sensor or city" correct for 1350 of 1354 detected events (99.7%).
20 simulated hours, 5 stations, one value every 2 s.
