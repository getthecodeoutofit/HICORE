# HICORE CAN v2

500 kbit/s, standard 11-bit data frames, DLC 8. Four little-endian words, unsigned unless stated. Sequence wraps modulo 256. All frames in a cycle arrive in order. Default 1000 ms, configurable 100–1000 ms. Flow and thermal values hold for one second. Heartbeat closes the batch.

| ID | bytes 0–1 | 2–3 | 4–5 | 6 | 7 |
|---|---|---|---|---|---|
| 0x101 | signed °C × 100 | L/min × 100 | pulses/s | seq | flags |
| 0x102 | LDR ADC | echo µs | vibration RMS counts | seq | flags |
| 0x103 | filter ADC | pump ADC | sensor_ok | 0 | 0 |
| 0x104 | uptime ms low | uptime ms high | schema 2 | seq | flags |
| 0x1F0 | reserved | reserved | reserved | reserved | reserved |

Bit 0 of flags means pump running. All other flags zero. sensor_ok bits 0–6 mean valid temperature, flow, LDR, echo, vibration, filter and pump. A complete batch is required. After an unexpected ID, bad format or sequence mismatch the receiver waits for 0x101. It reconstructs DS18B20 ticks by rounding signed centidegrees × 0.16. No complete batch for 3000 ms triggers local yellow. Command and acknowledgment are not enabled.
