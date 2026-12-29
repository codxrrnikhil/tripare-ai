# Run in VS Code — Windows

1. Download StaySync.zip and extract it. Open PowerShell in the StaySync folder (package.json is here). You may instead clone the optional Git bundle to preserve commit history.
2. Install Node.js 24 LTS, Git for Windows, and VS Code if absent:
   - https://nodejs.org/en/download
   - https://git-scm.com/download/win
   - https://code.visualstudio.com/download
3. Confirm `node --version`, `npm --version`, `git --version`, `code --version`. Optional: `docker --version`, `temporal --version`.
4. Run:

```powershell
Copy-Item .env.example .env
npm ci
npm run build:shared
code .
```

5. In VS Code, choose **Terminal → New Terminal**. Start the official SDK's real Temporal development server:

```powershell
npm run temporal:dev
```

6. Open a second terminal using the plus button. From the repository root:

```powershell
npm run dev
```

7. Open http://127.0.0.1:5173 in your browser, and http://localhost:8233 to inspect Temporal. A third terminal can run:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
```

8. Stop application processes with Ctrl+C when finished. To run E2E, the normal web port 5173 must be free. Run `npx playwright install chromium` once and `npm test`. The test suite starts its own real Temporal environment.

9. Optional split terminals: start the Temporal server, then open one terminal per command: `npm run dev:api`, `npm run dev:worker`, `npm run dev:web` (build shared packages first). Never start duplicate servers on the same port.

10. If SDK download is unavailable, use the pinned Docker Compose alternative or install Temporal CLI from https://docs.temporal.io/cli/setup-cli. Docker Desktop must be running before docker compose up -d.

11. To submit, follow the GitHub section of README. Create an empty repository and push via Git; grant reviewer access at Settings → Collaborators and access (GitHub may label this differently). Verify access. Submit the normal repository URL, not a local ZIP path or a workflow URL.

No Windows execution environment was available during authoring; Linux verification is documented separately. The Windows commands are PowerShell-compatible.
