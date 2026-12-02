import { ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import type { LocalTaskSummary } from '../../renderer/types/localTasks';

const TASKS_ROOT = path.join(os.homedir(), 'tasks');

function parseFrontmatter(content: string): { body: string; frontmatter: Record<string, string> } {
  const frontmatter: Record<string, string> = {};
  if (!content.startsWith('---')) {
    return { body: content, frontmatter };
  }
  const end = content.indexOf('\n---', 3);
  if (end === -1) {
    return { body: content, frontmatter };
  }
  const raw = content.slice(3, end).trim();
  for (const line of raw.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    frontmatter[key] = value;
  }
  return { body: content.slice(end + 4).trim(), frontmatter };
}

function parseTaskFile(filePath: string, status: 'active' | 'backlog'): LocalTaskSummary | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const { body } = parseFrontmatter(raw);

    const slug = path.basename(filePath, '.md');
    const idMatch = slug.match(/^(\d+)/);
    const id = idMatch ? idMatch[1] : slug;

    // Extract h1 title
    const titleMatch = body.match(/^#\s+(.+)$/m);
    const title = titleMatch ? titleMatch[1].trim() : slug;

    // Split into sections
    const successCriteriaMatch = body.match(/^##\s+Success Criteria\s*$([\s\S]*?)(?=^##\s|\s*$)/im);
    const successCriteria = successCriteriaMatch ? successCriteriaMatch[1].trim() : undefined;

    // Description: text between h1 and first h2
    const afterTitle = titleMatch ? body.slice(body.indexOf(titleMatch[0]) + titleMatch[0].length).trim() : '';
    const firstH2 = afterTitle.search(/^##\s/m);
    const description = firstH2 === -1 ? afterTitle.trim() || undefined : afterTitle.slice(0, firstH2).trim() || undefined;

    return { id, slug, title, status, filePath, description, successCriteria };
  } catch {
    return null;
  }
}

function readTasksFromDir(dir: string, status: 'active' | 'backlog'): LocalTaskSummary[] {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
    return files
      .map((f) => parseTaskFile(path.join(dir, f), status))
      .filter((t): t is LocalTaskSummary => t !== null)
      .sort((a, b) => a.slug.localeCompare(b.slug));
  } catch {
    return [];
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function getNextId(): string {
  const idFile = path.join(TASKS_ROOT, '.next-id');
  try {
    const raw = fs.readFileSync(idFile, 'utf8').trim();
    const n = parseInt(raw, 10);
    return isNaN(n) ? '001' : String(n).padStart(3, '0');
  } catch {
    return '001';
  }
}

function incrementNextId(current: string): void {
  const idFile = path.join(TASKS_ROOT, '.next-id');
  const next = String(parseInt(current, 10) + 1).padStart(3, '0');
  fs.writeFileSync(idFile, next, 'utf8');
}

export function registerLocalTasksIpc() {
  ipcMain.handle('localTasks:list', async () => {
    const active = readTasksFromDir(path.join(TASKS_ROOT, 'active'), 'active');
    const backlog = readTasksFromDir(path.join(TASKS_ROOT, 'backlog'), 'backlog');
    return { success: true, tasks: [...active, ...backlog] };
  });

  ipcMain.handle('localTasks:get', async (_event, filePath: string) => {
    if (!filePath || typeof filePath !== 'string') {
      return { success: false, error: 'File path required.' };
    }
    // Restrict to tasks root for safety
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(path.resolve(TASKS_ROOT))) {
      return { success: false, error: 'Path outside tasks directory.' };
    }
    const task = parseTaskFile(resolved, resolved.includes('/active/') ? 'active' : 'backlog');
    if (!task) return { success: false, error: 'Could not parse task file.' };
    return { success: true, task };
  });

  ipcMain.handle(
    'localTasks:create',
    async (_event, args: { name: string; description?: string }) => {
      if (!args?.name || typeof args.name !== 'string') {
        return { success: false, error: 'Task name is required.' };
      }

      try {
        const id = getNextId();
        const slug = `${id}-${slugify(args.name)}`;
        const filePath = path.join(TASKS_ROOT, 'backlog', `${slug}.md`);
        const today = new Date().toISOString().split('T')[0];

        const descriptionBlock = args.description?.trim()
          ? `\n${args.description.trim()}\n`
          : '\n';

        const content = [
          '---',
          `created: ${today}`,
          `updated: ${today}`,
          `tags: [emdash]`,
          '---',
          '',
          `# ${args.name}`,
          descriptionBlock,
          '## Success Criteria',
          '',
          '## Notes',
          '',
        ].join('\n');

        fs.mkdirSync(path.join(TASKS_ROOT, 'backlog'), { recursive: true });
        fs.writeFileSync(filePath, content, 'utf8');
        incrementNextId(id);

        // Commit to the tasks git repo (best-effort)
        try {
          const { execFileSync } = await import('child_process');
          execFileSync('git', ['-C', TASKS_ROOT, 'add', filePath], { timeout: 5000 });
          execFileSync(
            'git',
            ['-C', TASKS_ROOT, 'commit', '-m', `Add task ${id}: ${args.name}`],
            { timeout: 5000 }
          );
        } catch {
          // Non-fatal: file was written, git commit just failed
        }

        return { success: true, filePath, slug };
      } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Failed to create task file.' };
      }
    }
  );
}
