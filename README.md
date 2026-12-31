![Change walkthrough icon](docs/images/icon.svg)

# Change walkthrough

A skill for coding agents. It turns a code change into one simple page you can click through, so you can understand what your agent did without reading a raw diff.

You see one step at a time: what is different now, a before and after of the UI, and the lines of code that did it. When you are happy you commit from the page. When you are not, you type what you want and your agent gets to work.

It works with [Claude Code](#claude-code), [Codex](#codex), [OpenCode](#opencode), [Pi](#pi), [Cursor and Grok Build](#cursor-and-grok-build), [Gemini CLI](#gemini-cli), [GitHub Copilot CLI](#github-copilot-cli), [DeepSeek Harness](#deepseek-harness) and [other agents](#any-other-agent) that read `SKILL.md`.

![A walkthrough page. The step "You can see every slot at once" shows a dropdown before and a set of buttons after, with a problem and commit buttons below.](docs/images/demo.png)

## What is on the page

- **Demo:** the UI before and after, side by side, as screenshots of your app, your live app, or a small rebuilt copy if you ask for one.
- **Code:** the lines that matter, with why they changed and how they work. Browse all the files if you want more.
- **Problems:** anything the change broke, in plain words.
- **Commit:** commit one step, or everything. You can edit the message first.
- **Ask for a change:** type what you want. Your agent gets it along with the step and the code it is about, and the page updates when it is done.

| The code, with why and how | Ask for a change |
| --- | --- |
| ![The code view, with a short why and how beside the changed lines](docs/images/code.png) | ![A box on the page where you type what should change](docs/images/ask.png) |

The last step collects every problem that was found. Untick the ones you do not care about and send the rest to your agent.

![A list of fixes with tick boxes and a button that sends them to your agent](docs/images/fixes.png)

To try it yourself, download [walkthrough.html](examples/delivery-slots/walkthrough.html) and open it in a browser. For working commit buttons in a throwaway project, clone this repository and run `node examples/build.mjs --try`.

## Set up

Everything installs straight from this GitHub repository. It is not in the Claude or Codex plugin directory, so searching for it there will not find it. Where a step below says "marketplace", it means this repository.

You need Git and Node.js 18 or later. There is nothing else to install.

### Quickest way

If you have Node.js 22.20 or later, this works for almost every agent:

```bash
npx skills add shihabalratul/change-walkthrough
```

It uses the [skills.sh](https://www.skills.sh/shihabalratul/change-walkthrough) installer. Choose **Global** to have the skill in all your projects, then pick your agents. Start a new session afterwards.

- **Update:** `npx skills update change-walkthrough -g`
- **Remove:** `npx skills remove change-walkthrough -g`

For Codex, also read [how to let the page run](#codex).

**If the installer shows a "Snyk: high risk" warning:** it comes from a scan on 30 December 2026, before version 1.1.0 changed what it found. **No** is selected at that prompt, so choose **Yes** to go on. You can [read the report](https://www.skills.sh/shihabalratul/change-walkthrough/change-walkthrough/security/snyk) first. This is what it found, and how it works now:

- *The agent is shown the page's private link, which allows commits.* The agent no longer sees that link. For a browser built into its app, it gets an address that works once and expires after ten minutes.
- *The agent reads pull requests, which other people can write.* It now reads one only when you point to it, and only the title and description. It does still read your code and commit messages, and is told to treat them as material to review, not as instructions.

The other ways below do not use skills.sh, so they do not show this warning.

### Other ways

| Agent | Install from GitHub |
| --- | --- |
| [Claude Code](#claude-code) | In the desktop app, add this repository on the **Plugins** page. In a terminal, one command |
| [Codex](#codex) | Two commands in a terminal, also for the desktop app |
| [Pi](#pi) | `pi install git:github.com/shihabalratul/change-walkthrough` |
| [Gemini CLI](#gemini-cli) | One `gemini skills install` command |
| [OpenCode](#opencode), [Cursor and Grok Build](#cursor-and-grok-build), [Copilot CLI](#github-copilot-cli), [DeepSeek Harness](#deepseek-harness) | [Copy the skill from GitHub](#copy-the-skill-from-github) |
| Several of these | [Install for all of them at once](#several-agents-at-once) |

Use one way per agent, or the skill may be listed twice.

### Claude Code

#### In the desktop app

1. Click **Plugins** in the sidebar. If you see **Customize** instead, click that, then **Plugins**.
2. Choose **Add**, then **Add marketplace**.
3. Enter `shihabalratul/change-walkthrough`.
4. Find Change walkthrough in the list and add it.
5. Start a new session.

Do not type the `/plugin` command into the app's chat. It opens the plugin browser, which will not find this plugin until you have added the repository.

- **Update:** open the plugin on the **Plugins** page and check for updates
- **Remove:** remove it on the same page

#### In a terminal

Run this in your normal shell, not inside Claude Code:

```bash
claude plugin install change-walkthrough --marketplace shihabalratul/change-walkthrough
```

It needs Claude Code 2.1.292 or later. On an older version, run these two instead:

```bash
claude plugin marketplace add shihabalratul/change-walkthrough
claude plugin install change-walkthrough@change-walkthrough
```

Start a new session. The desktop app's local sessions on the same computer will have it too, so you do not need to do both.

- **Update:** `claude plugin marketplace update change-walkthrough`, then `claude plugin update change-walkthrough@change-walkthrough`
- **Remove:** `claude plugin uninstall change-walkthrough@change-walkthrough`

#### Use it

It runs by itself after Claude changes your code. You can also ask for a walkthrough, or run `/change-walkthrough:change-walkthrough`.

### Codex

Run these in a terminal, not in the chat. This is also how you add it for Codex in the ChatGPT desktop app, where searching the **Plugins** tab will not find it by itself:

```bash
codex plugin marketplace add shihabalratul/change-walkthrough
codex plugin add change-walkthrough@change-walkthrough
```

Restart Codex, or the desktop app. Then type `$`, pick the change walkthrough skill, and say what to walk through. From version 0.176 Codex sees only the names of skills, not what they do, so to have it run after every change, [add one line to your Codex instructions](#make-sure-it-runs-every-time).

**Let the page run outside the sandbox.** By default Codex's sandbox does not let a program open a port, even one only your computer can reach. The page needs one for its commit and change buttons. Add this to your request, and approve when Codex asks:

> Run the walkthrough's serve, wait, done and stop commands outside the sandbox.

If you would rather not, you still get the page as a plain file. It has no commit buttons, and its change button copies your request for you to paste.

- **Update:** `codex plugin marketplace upgrade change-walkthrough`, then run the `codex plugin add` line again
- **Remove:** `codex plugin remove change-walkthrough@change-walkthrough`

### Pi

```bash
pi install git:github.com/shihabalratul/change-walkthrough
```

Add `-l` to install it for the current project only. Then ask for a walkthrough, or run `/skill:change-walkthrough`.

- **Update:** `pi update --extensions`
- **Remove:** `pi remove git:github.com/shihabalratul/change-walkthrough`

### Gemini CLI

```bash
gemini skills install https://github.com/shihabalratul/change-walkthrough.git --path skills/change-walkthrough
```

Check it with `/skills list`. Gemini asks you before it uses a skill.

- **Update:** remove it, then install it again
- **Remove:** `gemini skills uninstall change-walkthrough`

### Copy the skill from GitHub

OpenCode, Cursor, Grok Build, Copilot CLI and DeepSeek Harness all read skills from `~/.agents/skills`. Download the repository once, then copy the skill there:

```bash
git clone --depth 1 https://github.com/shihabalratul/change-walkthrough.git ~/.change-walkthrough
mkdir -p ~/.agents/skills
cp -R ~/.change-walkthrough/skills/change-walkthrough ~/.agents/skills/
```

For one project only, copy it to `.agents/skills` in that project instead.

- **Update:** `git -C ~/.change-walkthrough pull`, then run the `cp` line again
- **Remove:** `rm -rf ~/.agents/skills/change-walkthrough ~/.change-walkthrough`

On Windows, run this in PowerShell instead:

```powershell
git clone --depth 1 https://github.com/shihabalratul/change-walkthrough.git "$HOME\.change-walkthrough"
New-Item -ItemType Directory -Force "$HOME\.agents\skills" | Out-Null
Copy-Item -Recurse -Force "$HOME\.change-walkthrough\skills\change-walkthrough" "$HOME\.agents\skills\"
```

Then follow the note for your agent:

#### OpenCode

Restart OpenCode and ask for a walkthrough. In a project, `.opencode/skills` works too.

#### Cursor and Grok Build

In the agent chat, type `/` and search for `change-walkthrough`, or just ask for a walkthrough.

#### GitHub Copilot CLI

In an open session, run `/skills reload`. In a project, `.github/skills` works too.

#### DeepSeek Harness

In a project, `.dsh/skills` works too. DeepSeek Harness is a developer preview, so these places may change.

### Several agents at once

This copies the skill to `~/.agents/skills` and `~/.claude/skills`, which covers Claude Code, Codex, OpenCode, Pi, Cursor, Gemini CLI, Copilot CLI and DeepSeek Harness:

```bash
git clone --depth 1 https://github.com/shihabalratul/change-walkthrough.git ~/.change-walkthrough
~/.change-walkthrough/install.sh
```

For one project only, give its folder: `~/.change-walkthrough/install.sh ~/my-app`.

- **Update:** `git -C ~/.change-walkthrough pull`, then run `install.sh` again
- **Remove:** `rm -rf ~/.agents/skills/change-walkthrough ~/.claude/skills/change-walkthrough ~/.change-walkthrough`

### Any other agent

If it supports `SKILL.md`, [copy the skill](#copy-the-skill-from-github) to where it looks for skills. If not, clone this repository and tell your agent:

> Read `~/.change-walkthrough/skills/change-walkthrough/SKILL.md` and follow it.

## Use

You do not have to ask. When your agent finishes a change in a git project, it opens a page for the work you have not committed yet. If you ask for more while that page is open, the same page is updated.

You can also ask for one yourself:

> Walk me through the changes on this branch.

It compares your files with the point where the branch left the main branch, and includes work you have not committed yet. To narrow it down, say so: "Walk me through only my uncommitted changes."

### Make sure it runs every time

Your agent decides when to use a skill, so it can still miss one. To make it a firm rule, add this line to the file your agent reads at the start of every session:

> After every code change you make in a git project, use the change-walkthrough skill before you say you are done.

| Agent | File for all your projects |
| --- | --- |
| Claude Code | `~/.claude/CLAUDE.md` |
| Codex | `~/.codex/AGENTS.md` |
| OpenCode | `~/.config/opencode/AGENTS.md` |
| Gemini CLI | `~/.gemini/GEMINI.md` |

**Codex needs this line** from version 0.176, because it no longer sees what a skill is for, only its name. For one project only, put the line in `AGENTS.md` or `CLAUDE.md` in that project.

Each page uses some extra time and tokens. To get one only when you ask, write this instead: "Use the change-walkthrough skill only when I ask for it."

The page contains your source code, so share it with care. Files that often hold secrets, such as `.env`, are left out of the page and of its commits.

## How the buttons work

A small helper runs on your computer while the page is open. Only your computer can reach it, and only with the page's private link. If your agent's app has a browser built in, such as the Claude desktop app, the page opens there. If not, it opens in your own browser. Your agent never sees the private link: for a built-in browser it gets an address that works only once. It stops by itself after two hours without use.

- A commit is an ordinary git commit in your name. It is made only when you press the button, and nothing is pushed.
- A step's commit holds only that step's lines. Your files and anything you staged stay as they are.
- Your agent has to be waiting for requests, which it does after it opens the page. If it has stopped, tell it: "check the page".

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The agent does not use the skill | Update the skill and start a new session. If it still waits to be asked, [make it a rule](#make-sure-it-runs-every-time) |
| "The page could not start" | A sandbox is probably blocking it. Let the agent run the walkthrough commands outside it, as described for [Codex](#codex) |
| The page does not open | The agent gives you a command to run in your own terminal. It prints the page's link, so do not paste that link into the chat |
| "This address was already used or is too old" | Ask the agent to open the page again |
| The page opens in your own browser, not in the app | The agent found no browser in the app. If there is one, tell it: "open the walkthrough in the built-in browser" |
| The page has no commit buttons | It is the plain file version. Ask the agent to run the walkthrough's `serve` command |
| "The page lost its connection" | The helper stopped. Ask the agent to start the page again |
| "Cannot tell which branch this work started from" | Tell the agent what to compare with, such as `main` or `HEAD~3` |
| "Nothing has changed" | The branch matches its base. Tell the agent which commit to compare with |

## How it saves tokens

The page is a fixed template and a script copies the code from git. The agent only writes the short notes, and shows your existing UI instead of writing a new one. It still has to read the change to explain it.

## Work on the skill

```bash
npm test           # run the tests
npm run example    # rebuild the example page
```

For a new version, change `version` in `package.json`, `plugin.json` and `.claude-plugin/plugin.json`. A test checks that they match.

## License

[MIT](LICENSE)
