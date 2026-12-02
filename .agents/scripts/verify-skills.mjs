#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..');

const EXPECTED_SKILLS = [
  'tingyu-performance',
  'tingyu-ui',
  'tingyu-architecture',
  'tingyu-lyrics',
  'tingyu-feedback',
  'tingyu-release',
  'tingyu-handoff',
  'tingyu-car',
];

const REQUIRED_SECTIONS = [
  '适用场景',
  '执行流程',
  '必须遵守的规则',
  '禁止事项',
  '验收要求',
  '真实源码',
];

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return null;
  const yaml = match[1];
  const body = match[2];
  const nameMatch = yaml.match(/^name:\s*(.+)$/m);
  const descMatch = yaml.match(/^description:\s*(.+)$/m);
  const licenseMatch = yaml.match(/^license:\s*(.+)$/m);
  return {
    name: nameMatch ? nameMatch[1].trim().replace(/^['"]|['"]$/g, '') : '',
    description: descMatch ? descMatch[1].trim().replace(/^['"]|['"]$/g, '') : '',
    license: licenseMatch ? licenseMatch[1].trim().replace(/^['"]|['"]$/g, '') : '',
    body,
  };
}

let errors = 0;
function fail(msg) {
  console.error(`FAIL: ${msg}`);
  errors++;
}
function pass(msg) {
  console.log(`PASS: ${msg}`);
}

for (const skill of EXPECTED_SKILLS) {
  const canonicalPath = path.join(repoRoot, '.agents', 'skills', skill, 'SKILL.md');
  if (!fs.existsSync(canonicalPath)) {
    fail(`Missing canonical skill: ${canonicalPath}`);
    continue;
  }
  const raw = fs.readFileSync(canonicalPath, 'utf8');
  const parsed = parseFrontmatter(raw);
  if (!parsed) {
    fail(`${skill}: Invalid or missing YAML frontmatter`);
    continue;
  }
  if (parsed.name !== skill) {
    fail(`${skill}: frontmatter name '${parsed.name}' does not match directory '${skill}'`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(parsed.name) || parsed.name.length > 64) {
    fail(`${skill}: name '${parsed.name}' violates Agent Skills naming standard`);
  }
  if (!parsed.description || parsed.description.length > 1024) {
    fail(`${skill}: description length (${parsed.description.length}) must be 1..1024`);
  }
  for (const sec of REQUIRED_SECTIONS) {
    if (!parsed.body.includes(sec)) {
      fail(`${skill}: missing required section containing '${sec}'`);
    }
  }
  const lineCount = raw.split(/\r?\n/).length;
  if (lineCount > 500) {
    fail(`${skill}: SKILL.md exceeds 500 lines (${lineCount})`);
  }

  // Check relative markdown links to references/
  const linkMatches = [...parsed.body.matchAll(/\]\((references\/[^)]+)\)/g)];
  for (const lm of linkMatches) {
    const refPath = path.join(path.dirname(canonicalPath), lm[1]);
    if (!fs.existsSync(refPath)) {
      fail(`${skill}: broken reference link '${lm[1]}'`);
    }
  }

  // Verify Claude Code mirror stub parity (no symlinks required)
  const claudePath = path.join(repoRoot, '.claude', 'skills', skill, 'SKILL.md');
  if (!fs.existsSync(claudePath)) {
    fail(`Missing Claude Code forwarding skill: ${claudePath}`);
  } else {
    const claudeRaw = fs.readFileSync(claudePath, 'utf8');
    const claudeParsed = parseFrontmatter(claudeRaw);
    if (!claudeParsed) {
      fail(`.claude/skills/${skill}: Invalid frontmatter`);
    } else {
      if (claudeParsed.name !== parsed.name) {
        fail(`.claude/skills/${skill}: name mismatch`);
      }
      if (claudeParsed.description !== parsed.description) {
        fail(`.claude/skills/${skill}: description out of sync with .agents/skills/${skill}`);
      }
      if (!claudeParsed.body.includes(`.agents/skills/${skill}/SKILL.md`)) {
        fail(`.claude/skills/${skill}: forwarding body must point to .agents/skills/${skill}/SKILL.md`);
      }
    }
  }

  pass(`${skill} (lines=${lineCount}, claude-mirror=ok)`);
}

// Check required root & docs files
const requiredFiles = [
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'tingyu-android/AGENTS.md',
  'tingyu-android/CLAUDE.md',
  'tingyu-android/GEMINI.md',
  'docs/development/ARCHITECTURE.md',
  'docs/development/PERFORMANCE.md',
  'docs/development/DESIGN.md',
  'docs/development/HANDOFF.md',
  'docs/development/TASKS.md',
  'docs/development/SKILL_SOURCES.md',
];
for (const rel of requiredFiles) {
  const full = path.join(repoRoot, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing required doc/entrypoint: ${rel}`);
  } else {
    pass(`doc/entrypoint exists: ${rel}`);
  }
}

if (errors > 0) {
  console.error(`\nVerification failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`\nAll ${EXPECTED_SKILLS.length} Tingyu skills and cross-AI entrypoints verified successfully.`);
