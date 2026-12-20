## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.


<!-- CODEX-DEVELOPER-KIT:BEGIN v1.0 -->
# Aero — проектные правила
Windows desktop, Tauri/Rust и фактический frontend по package.json. Не предполагай React. Сначала изучи Graphify (если свежий), затем исходники. Не изменяй Graphify AGENTS-блок, индекс или hooks без указания пользователя.
Сохраняй функциональность острова, музыки/lyrics, погоды, фокуса, настроек, снега/маскота, системных контролов. Для яркости: иконка → ползунок → процент → ночной режим → выбор устройства. Проверяй компактное/расширенное состояние, отсутствие музыки, длинный текст, DPI, несколько мониторов, быстрые переходы, включённый/выключенный снег. Отдельно проверяй реальные Windows API, браузерные mocks не заменяют native smoke test.
Маршрут: dk-rust-tauri для IPC/native, dk-ui-designer и dk-motion-engineer для UI, dk-qa для регрессий. Команды бери из package.json/Cargo; не меняй ветку без согласия.
<!-- CODEX-DEVELOPER-KIT:END v1.0 -->

## Постоянный контекст

Aero — интерактивный рабочий остров Windows с системными контролами, музыкой, фокусом и атмосферой. Перед задачей проверь статус и diff, затем используй граф и читай только затронутые участки. Текущий пакет и ограничения указаны в [PROJECT_STATUS.md](PROJECT_STATUS.md), визуальные правила — в [DESIGN.md](DESIGN.md), инженерная среда и маршрутизация — в [аудите](docs/audits/engineering-foundation.md).

Для простой задачи достаточно основного агента. Когда пользователь или применимые инструкции запрашивают делегирование, назначь независимую область профильному агенту и передай пути, критерии и ограничения. Переиспользуй доступные Skills по задаче. Не меняй ветку, не коммить и не публикуй без отдельного согласия. Сохраняй пользовательский diff.

Задача готова, когда первопричина подтверждена, исправление проходит релевантные проверки, diff просмотрен и известные ограничения записаны. Для UI проверяй связанные состояния в браузере или WebView, для Windows API и геометрии окон нужен нативный прогон.
