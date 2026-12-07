import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentConfig } from "../src/data/types";
import { writeSettings } from "./agentFiles";
import type { RepoInfo } from "./repo";
import { loadConfig, newAgent } from "./store";

const agent = (over: Partial<AgentConfig> = {}): AgentConfig => ({ ...newAgent("dwight", "Dwight", "Developer", "#fff", false), ...over });

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "hq-advisor-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const settingsFile = () => join(dir, ".claude", "settings.local.json");
const settings = () => JSON.parse(readFileSync(settingsFile(), "utf8"));
const write = (advisor?: string) => writeSettings(dir, agent({ advisor }), 7420, "token");

describe("advisor model in .claude/settings.local.json", () => {
  it("writes aliases in lowercase and passes full model ids through", () => {
    for (const [typed, written] of [["Opus", "opus"], ["SONNET", "sonnet"], ["Fable", "fable"], [" claude-Opus-5-5 ", "claude-Opus-5-5"]]) {
      write(typed);
      expect(settings().advisorModel).toBe(written);
    }
  });

  it("removes it when the advisor is cleared, keeping every other key", () => {
    mkdirSync(join(dir, ".claude"));
    const userHook = { hooks: [{ type: "command", command: "echo mine" }] };
    writeFileSync(settingsFile(), JSON.stringify({ theme: "dark", hooks: { Stop: [userHook] }, permissions: { allow: ["Bash(ls)"], deny: ["WebFetch"] } }));
    write("opus");
    for (const cleared of ["", undefined]) {
      write(cleared);
      const s = settings();
      expect(s).not.toHaveProperty("advisorModel");
      expect(s.theme).toBe("dark");
      expect(s.hooks.Stop[0]).toEqual(userHook);
      expect(s.hooks.SessionStart).toHaveLength(1);
      expect(s.permissions).toEqual({ allow: ["Bash(ls)", "mcp__hq"], deny: ["WebFetch"] });
    }
  });
});

describe("advisor model on config load", () => {
  const load = (over: Partial<AgentConfig>) => {
    mkdirSync(join(dir, ".jsmhq"), { recursive: true });
    writeFileSync(join(dir, ".jsmhq", "config.json"), JSON.stringify({ project: { id: "p", name: "P", repo: "o/p", path: "", hqPort: 7420 }, team: [agent(over)], workflow: {} }));
    return loadConfig({ root: dir } as RepoInfo, 7420).config.team[0];
  };

  it("keeps it for Claude Code on the default provider", () => {
    expect(load({ advisor: "opus" }).advisor).toBe("opus");
    expect(load({ advisor: "opus", provider: "default" }).advisor).toBe("opus");
  });

  it("drops it for other CLIs, Ollama, local servers and empty values", () => {
    for (const over of [{ cli: "codex" }, { cli: "gemini" }, { cli: "antigravity" }, { provider: "ollama" }, { provider: "local" }, { advisor: "  " }] as Partial<AgentConfig>[])
      expect(load({ advisor: "opus", ...over })).not.toHaveProperty("advisor");
  });
});
