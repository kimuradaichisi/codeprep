# CodePrep CLI Reference

> **NOTE:** This document is automatically generated from the Canonical Command Catalog.
> Do not edit manually. Run `npm run cli:docs` to regenerate, or `npm run cli:docs:check` to verify.

## Recommended Agent Flow

When an AI Agent starts working on a task in a workspace, follow this standard sequential pattern:

```bash
# 1. Discover available commands and capabilities
codeprep commands --json

# 2. Inspect workspace binding and index readiness
codeprep status --format json

# 3. Prepare task-specific context candidates
codeprep context prepare --task "<your task description>" --format json

# 4. (Optional) Build bounded context pack for selected files
codeprep context pack --task "<task>" --file "<file1>" --file "<file2>" --format json
```

---

## Command Catalog Summary

| Command | Category | Purpose | MCP Equivalent |
| :--- | :--- | :--- | :--- |
| `codeprep commands` | `system` | List all available CodePrep CLI commands and their canonical metadata. | - |
| `codeprep status` | `repository` | Inspect workspace binding, repository scan, knowledge index, and semantic index state. | `codeprep_workspace_status` |
| `codeprep context prepare` | `context` | Prepare task-oriented context (candidate entry points and optional context pack). | `codeprep_prepare_context` |
| `codeprep context pack` | `context` | Build a bounded task context pack for specified file entry points. | `codeprep_build_context_pack` |
| `codeprep inspect` | `analysis` | Inspect a file or symbol definition, direct relations, and evidence. | `codeprep_inspect` |
| `codeprep related` | `analysis` | Find files or symbols related to the target with direction and evidence. | `codeprep_related` |
| `codeprep impact` | `analysis` | Analyze evidence-backed impact candidates if target file or symbol is changed. | `codeprep_impact` |

## Global Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `--help`, `-h` | `boolean` | - | Show help information. |
| `--version`, `-v` | `boolean` | - | Show version number. |
| `--json` | `boolean` | - | Report errors as structured JSON on stdout. |

---

## Detailed Command Specifications

### `codeprep commands`

**Purpose:** List all available CodePrep CLI commands and their canonical metadata.

Self-discovery interface for AI agents and human operators. Can output formatted terminal table or structured JSON.

**Syntax:** `codeprep commands [options]`

**Category:** `system`
**Default Output Format:** `text` (Supported: `text`, `json`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `--json` | `boolean` | - | Output machine-readable catalog as structured JSON (alias for --format json). |
| `--format` | `string` | `text` | Output format (json, text). |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |

#### Examples

- **Discover all commands as JSON for automated agent planning**:
  ```bash
  codeprep commands --json
  ```
- **View human-readable command list**:
  ```bash
  codeprep commands
  ```

---

### `codeprep status`

**Purpose:** Inspect workspace binding, repository scan, knowledge index, and semantic index state.

Validates repository accessibility and reports readiness of structural/semantic knowledge stores. Parity with MCP codeprep_workspace_status.

**Syntax:** `codeprep status [options]`

**Category:** `repository`
**Default Output Format:** `json` (Supported: `json`, `text`)
**MCP Equivalent:** `codeprep_workspace_status` (Shared UseCase: `checkMcpStatus`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `--workspace`, `-w` | `string` | - | Target workspace root directory (default: current directory). |
| `--format` | `string` | `json` | Output format (json, text). |
| `--output`, `-o` | `string` | - | File path to save the output. |
| `--quiet` | `boolean` | - | Suppress non-essential progress output on stderr. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |

#### Examples

- **Check workspace readiness as JSON**:
  ```bash
  codeprep status
  ```
- **Check workspace readiness as plain text**:
  ```bash
  codeprep status --format text
  ```

---

### `codeprep context prepare`

**Purpose:** Prepare task-oriented context (candidate entry points and optional context pack).

Primary agent context entry point. Analyzes task goals, scores relevant repository files, and generates structured context.

**Syntax:** `codeprep context prepare [options]`

**Category:** `context`
**Default Output Format:** `json` (Supported: `json`, `markdown`)
**MCP Equivalent:** `codeprep_prepare_context` (Shared UseCase: `PrepareTaskContextUseCase`)
**Legacy Aliases:** `codeprep context`

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `task` | `string` | - | Task text as a positional argument (`context prepare` only; same as --task). |
| `--task` | `string` | - | Task or bug description (required unless --task-file or --stdin is used). After the task text, append 3 to 8 English words or identifiers likely to appear in the code to change (e.g. "候補の並び順を直す candidate ranking score sort"). Leave out general words such as code, fix or add, and do not repeat English already in the task. |
| `--task-file` | `string` | - | Path to a file containing the task description. |
| `--goal` | `string` | - | Explicit goal description (synonym for --task). |
| `--stdin` | `boolean` | - | Read task description from standard input. |
| `--format` | `string` | `json` | Output format (json, markdown). |
| `--pack` | `boolean` | - | Include packed file contents alongside candidate metadata. |
| `--file`, `--anchor-file` | `string` | - | Workspace-relative file to pin as a candidate (can be specified multiple times). |
| `--explicit-path` | `string` | - | Synonym for --file. |
| `--max-files` | `number` | `10` | Maximum number of candidate files to return. |
| `--max-tokens` | `number` | `40000` | Limit on the estimated tokens of the context pack (used with --pack). Files other than the entry points are left out from the lowest priority to fit it. |
| `--workspace`, `-w` | `string` | - | Target workspace root directory. |
| `--output`, `-o` | `string` | - | Write output directly to file path. |
| `--quiet` | `boolean` | - | Suppress non-essential progress output on stderr. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |
| `6` | `ENTITY_NOT_FOUND` | Specified file or symbol anchor could not be located. |

#### Examples

- **Prepare context for a change task in JSON**:
  ```bash
  codeprep context prepare --task "Fix payment retry policy"
  ```
- **Prepare context via pipeline from stdin**:
  ```bash
  echo "Add validation to user auth" | codeprep context prepare --stdin
  ```

---

### `codeprep context pack`

**Purpose:** Build a bounded task context pack for specified file entry points.

Packages specified files with dependencies and budgets into a structured context bundle. Parity with MCP codeprep_build_context_pack.

**Syntax:** `codeprep context pack [options]`

**Category:** `context`
**Default Output Format:** `json` (Supported: `json`, `markdown`)
**MCP Equivalent:** `codeprep_build_context_pack` (Shared UseCase: `BuildTaskContextUseCase`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `--task` **(required)** | `string` | - | Task or bug description. |
| `--file`, `-f` **(required)** | `string` | - | Relative path of file to pack (can be specified multiple times). |
| `--token-limit` | `number` | - | Limit on the estimated tokens of the pack content (default: 40000). Files other than --file are left out from the lowest priority to fit it. |
| `--strategy` | `string` | `standard` | Packaging strategy (fast, standard, expanded). |
| `--format` | `string` | `json` | Output format (json, markdown). |
| `--workspace`, `-w` | `string` | - | Target workspace root directory. |
| `--output`, `-o` | `string` | - | Write output directly to file path. |
| `--quiet` | `boolean` | - | Suppress non-essential progress output on stderr. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |
| `6` | `ENTITY_NOT_FOUND` | Specified file or symbol anchor could not be located. |

#### Examples

- **Build context pack for explicit files**:
  ```bash
  codeprep context pack --task "Refactor checkout" --file src/checkout.ts
  ```

---

### `codeprep inspect`

**Purpose:** Inspect a file or symbol definition, direct relations, and evidence.

Analysis API to inspect target metadata, direct outgoing/incoming dependencies, related tests, and evidence.

**Syntax:** `codeprep inspect [options]`

**Category:** `analysis`
**Default Output Format:** `json` (Supported: `json`)
**MCP Equivalent:** `codeprep_inspect` (Shared UseCase: `InspectRepositoryTargetUseCase`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `target` **(required)** | `string` | - | Target file path or symbol name. |
| `--type` | `string` | `file` | Target type (file, symbol). |
| `--file` | `string` | - | Declaring file path (only with --type symbol). |
| `--workspace`, `-w` | `string` | - | Target workspace root directory. |
| `--format` | `string` | `json` | Output format (json). |
| `--target`, `-t` | `string` | - | Target file path or symbol name (same as the positional target). |
| `--output`, `-o` | `string` | - | Write output directly to file path. |
| `--quiet` | `boolean` | - | Suppress stderr diagnostics. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |
| `6` | `ENTITY_NOT_FOUND` | Specified file or symbol target could not be resolved or found. |

#### Examples

- **Inspect a file and its relations**:
  ```bash
  codeprep inspect src/order.ts
  ```
- **Inspect a symbol definition**:
  ```bash
  codeprep inspect OrderService --type symbol
  ```
- **Inspect a symbol within a specific file**:
  ```bash
  codeprep inspect readConfig --type symbol --file packages/config/src/parse.ts
  ```

---

### `codeprep related`

**Purpose:** Find files or symbols related to the target with direction and evidence.

Analysis API to discover related entities via outgoing, incoming, or bidirectional structural relations.

**Syntax:** `codeprep related [options]`

**Category:** `analysis`
**Default Output Format:** `json` (Supported: `json`)
**MCP Equivalent:** `codeprep_related` (Shared UseCase: `RelatedRepositoryTargetsUseCase`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `target` **(required)** | `string` | - | Target file path or symbol name. |
| `--type` | `string` | `file` | Target type (file, symbol). |
| `--direction` | `string` | `both` | Traversal direction. |
| `--limit` | `number` | `20` | Max related candidates to return. |
| `--file` | `string` | - | Declaring file path (only with --type symbol). |
| `--workspace`, `-w` | `string` | - | Target workspace root directory. |
| `--format` | `string` | `json` | Output format (json). |
| `--target`, `-t` | `string` | - | Target file path or symbol name (same as the positional target). |
| `--output`, `-o` | `string` | - | Write output directly to file path. |
| `--quiet` | `boolean` | - | Suppress stderr diagnostics. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |
| `6` | `ENTITY_NOT_FOUND` | Specified file or symbol target could not be resolved or found. |

#### Examples

- **Find all related files with evidence**:
  ```bash
  codeprep related src/order.ts
  ```
- **Find only incoming dependencies**:
  ```bash
  codeprep related src/order.ts --direction incoming
  ```
- **Find related for a qualified symbol**:
  ```bash
  codeprep related readConfig --type symbol --file packages/config/src/parse.ts
  ```

---

### `codeprep impact`

**Purpose:** Analyze evidence-backed impact candidates if target file or symbol is changed.

Analysis API to identify potentially affected dependents, tests, co-change files, and docs.

**Syntax:** `codeprep impact [options]`

**Category:** `analysis`
**Default Output Format:** `json` (Supported: `json`)
**MCP Equivalent:** `codeprep_impact` (Shared UseCase: `AnalyzeImpactUseCase`)

#### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `target` **(required)** | `string` | - | Target file path or symbol name. |
| `--type` | `string` | `file` | Target type (file, symbol). |
| `--limit` | `number` | `25` | Max impact candidates to return. |
| `--file` | `string` | - | Declaring file path (only with --type symbol). |
| `--workspace`, `-w` | `string` | - | Target workspace root directory. |
| `--format` | `string` | `json` | Output format (json). |
| `--target`, `-t` | `string` | - | Target file path or symbol name (same as the positional target). |
| `--output`, `-o` | `string` | - | Write output directly to file path. |
| `--quiet` | `boolean` | - | Suppress stderr diagnostics. |

#### Exit Codes

| Code | Meaning | Description |
| :--- | :--- | :--- |
| `0` | `SUCCESS` | Command executed successfully. |
| `1` | `UNEXPECTED_FAILURE` | Internal runtime error or unhandled exception. |
| `2` | `INVALID_ARGUMENTS` | Missing required options or invalid argument values. |
| `5` | `REPOSITORY_UNAVAILABLE` | Target workspace directory not found or unreadable. |
| `6` | `ENTITY_NOT_FOUND` | Specified file or symbol target could not be resolved or found. |

#### Examples

- **Analyze impact for a file change**:
  ```bash
  codeprep impact src/order.ts
  ```
- **Analyze impact for a symbol change**:
  ```bash
  codeprep impact OrderService --type symbol
  ```
- **Analyze impact for a qualified symbol**:
  ```bash
  codeprep impact readConfig --type symbol --file packages/config/src/parse.ts
  ```

---

