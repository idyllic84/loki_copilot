# loki_copilot

Connect **GitHub Copilot CLI** to Loki using your corporate Microsoft 365 account. Select Claude, GPT, and other Loki models and reasoning levels directly from Copilot's native `/model` picker, and search or read webpages through the built-in `loki-web` MCP server.

## Prerequisites

- A corporate Microsoft 365 account with access to the Loki service.
- Git, Node.js 22 or higher, and GitHub Copilot CLI (verified on `1.0.126-4`).
- On Windows, sign-in uses Windows WAM SSO by default (required for tenants with Entra Token Protection). On macOS, Linux, or Windows environments where WAM is unavailable, sign-in automatically falls back to **Browser PKCE** or **Device Code Flow**.

> This extension is not an official Microsoft or GitHub product. Installing it does not grant access to Loki; all requests are sent using your corporate identity and are subject to upstream service and organizational policies.

## Step 1: Install the Extension

Run in PowerShell:

```powershell
git clone https://github.com/idyllic84/loki_copilot.git
cd loki_copilot
npm install
npm run install:user
```

This installs a standalone copy of the extension to `~/.copilot/extensions/loki` and registers the **`loki-web`** MCP server.

## Step 2: Enable Experimental Features and Launch Copilot

Extensions in Copilot CLI require experimental features to be enabled once (the setting is persisted automatically):

```powershell
# Option 1: Persist the setting, then launch
copilot config experimental on
copilot

# Option 2: Launch with --experimental on first run (also persisted)
copilot --experimental
```

You can also enable it inside an open session with `/settings experimental on` (or `/experimental on`).

On first launch in Copilot CLI `>= 1.0.117`, Copilot displays a one-time confirmation prompt: `Launch extension "user:loki"?`. Select **`5. Yes, and always allow "user:loki" in any repository or folder`** so the extension loads automatically in every future session. You can verify that `loki` is **running** with `/extensions manage`.

## Step 3: Sign In to Loki

**Inside Copilot, run:**

```text
/loki-login
```

If your Windows machine is already signed in to your corporate account, sign-in usually completes silently via WAM and syncs the live model list. To specify an account, open the account picker, or explicitly select a non-WAM flow:

```text
/loki-login user@example.com
/loki-login picker
/loki-login browser
/loki-login device-code
```

## Step 4: Pick a Model and Reasoning Effort with `/model`

Once signed in, run:

```text
/model
```

1. Type **`loki`** in the search box.
2. Use **Up/Down arrows** to select a `[Loki]` model (e.g., `Claude Opus 5.5 [Loki]`, `GPT-6.2 Sol [Loki]`).
3. Use **Left/Right arrows** to adjust reasoning effort (`Low`, `Medium`, `High`, `Extra High`, `Max`).
4. Press **Enter** to apply and start chatting.

You can also switch models directly by ID:

```text
/model loki-anthropic/claude-opus-5.5
/model loki-openai/gpt-62-sol
```

## Other Common Features

### Check Cloud Usage

```text
/loki-usage
```

Shows `ai_credits` consumed in the current billing period, estimated USD value, quota status, and reset time.

### Switch Endpoints

The default endpoint is **prod** (production) and typically does not need to be changed.

```text
/loki-endpoint prod
/loki-endpoint msit
/loki-endpoint df
```

Switching endpoints immediately re-syncs the model catalog for that environment.

### Web Search and Webpage Reading (`/mcp`)

Installing the extension automatically registers the **`loki-web`** MCP server. Run `/mcp` inside Copilot to check its status. It provides two tools:

| Tool | Description |
|---|---|
| `web` | Search for webpage titles, URLs, and dates |
| `browse` | Fetch readable text from a single URL (up to 20,000 characters) |

## Updating

From your cloned `loki_copilot` directory:

```powershell
git pull --ff-only
npm install
npm run install:user
```

Then run `/extensions reload` (or `/clear`) in Copilot, or restart Copilot.

## Troubleshooting

### `/loki-login` command is not found

1. Confirm experimental features are enabled: run `copilot config experimental on` (or `/settings experimental on` inside a session).
2. Run `/extensions manage` to check that `loki` is enabled and `running`. If extensions were previously disabled, run `/extensions mode` and switch back to **Enabled** (or **Load & Augment** on older Copilot CLI versions).

### Loki models do not appear in `/model`

Run `/loki-login` and wait for model synchronization to finish, then reopen `/model` and search for `loki`.

### Sign-in fails or requests return HTTP 401

Run `/loki-login` again, or use `/loki-login picker` to select a corporate account with Loki access.

## Privacy & Uninstall

- Local configuration and cached tokens are stored in `~/.copilot/loki-state/config.json` (and `~/.copilot/loki-state/msal-cache.json` for non-WAM refresh tokens). Do not share or commit these files.
- Failed requests record non-sensitive trace metadata (`request-id`, `x-correlationid`, `ms-cv`, `conversation-id`) in `~/.copilot/loki-state/errors.log`.
- Do not include unauthorized data in prompts, search queries, or URLs.

To uninstall, remove the `loki-web` server in `/mcp`, close Copilot, and delete `~/.copilot/extensions/loki` and `~/.copilot/loki-state`.
