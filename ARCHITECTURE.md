# Architecture

The full design plan is in [outputs/ARCHITECTURE.md](outputs/ARCHITECTURE.md).

This root file exists so the project follows the expected repository shape. The implementation preserves the same core contract:

- `src/sim` is deterministic, headless, fixed-tick, integer/fixed-point, command-driven, and render-free.
- `src/render`, `src/ui`, and `src/assets` handle Canvas2D presentation, input, audio, and placeholder art.
- `src/net` and `server` provide local/LAN lockstep command relay.
- Replays and tests use the same headless simulation entry point.
