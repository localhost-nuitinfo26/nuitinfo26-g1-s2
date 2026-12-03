import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ROOT_DIR } from '../paths.js';
import type { TeamId } from './types.js';

const memberSchema = z.object({ display: z.string().min(1), github: z.string().default('TODO') });
const teamSchema = z.object({
  id: z.enum(['G1', 'G2', 'G3', 'REGIE']),
  name: z.string(),
  color: z.string().default('#A0AEC0'),
  scored: z.boolean().default(true),
  repos: z.array(z.string()).default([]),
  members: z.array(memberSchema).default([]),
});
const fileSchema = z.object({ teams: z.array(teamSchema) });

export type TeamConfig = z.infer<typeof teamSchema>;

export interface Member {
  /** Identifiant stable pour les votes, ex. « G1:maaloum ». */
  id: string;
  display: string;
  github: string | null;
  team: TeamId;
}

/** Dépôt de ce projet : rattaché à la Régie, ne compte jamais dans le score. */
export const MAKING_OF_REPO = 'nuitinfo26-making-of';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export class Teams {
  readonly list: TeamConfig[];
  readonly members: Member[];
  private byLogin = new Map<string, { team: TeamId; display: string }>();
  private byRepo = new Map<string, TeamId>();

  constructor(teams: TeamConfig[]) {
    this.list = teams;
    this.members = [];
    for (const t of teams) {
      for (const r of t.repos) this.byRepo.set(r.toLowerCase(), t.id);
      for (const m of t.members) {
        const github = m.github && m.github !== 'TODO' ? m.github : null;
        this.members.push({ id: `${t.id}:${slug(m.display)}`, display: m.display, github, team: t.id });
        if (github) this.byLogin.set(github.toLowerCase(), { team: t.id, display: m.display });
      }
    }
    if (!this.byRepo.has(MAKING_OF_REPO)) this.byRepo.set(MAKING_OF_REPO, 'REGIE');
  }

  static fromObject(data: unknown): Teams {
    return new Teams(fileSchema.parse(data).teams);
  }

  /** Lit config/teams.json, ou config/teams.example.json à défaut. */
  static load(dir = path.join(ROOT_DIR, 'config')): Teams {
    for (const name of ['teams.json', 'teams.example.json']) {
      const file = path.join(dir, name);
      if (existsSync(file)) return Teams.fromObject(JSON.parse(readFileSync(file, 'utf8')));
    }
    return new Teams([]);
  }

  /** Équipe d'un événement : d'abord le login de l'auteur, sinon le dépôt, sinon null (« LOCALHOST »). */
  resolve(login: string | null | undefined, repo: string | null | undefined): TeamId | null {
    if (login) {
      const hit = this.byLogin.get(login.toLowerCase());
      if (hit) return hit.team;
    }
    if (repo) {
      const hit = this.byRepo.get(repo.toLowerCase());
      if (hit) return hit;
    }
    return null;
  }

  teamOfRepo(repo: string | null | undefined): TeamId | null {
    return repo ? (this.byRepo.get(repo.toLowerCase()) ?? null) : null;
  }

  /** Nom affiché d'un membre à partir de son login GitHub (sinon le login lui-même). */
  displayName(login: string | null | undefined): string | null {
    if (!login) return null;
    return this.byLogin.get(login.toLowerCase())?.display ?? login;
  }

  isScored(team: TeamId | null): boolean {
    if (team === null) return true;
    return this.list.find((t) => t.id === team)?.scored ?? team !== 'REGIE';
  }

  get(team: TeamId): TeamConfig | undefined {
    return this.list.find((t) => t.id === team);
  }

  publicInfo() {
    return this.list.map((t) => ({ id: t.id, name: t.name, color: t.color, scored: t.scored && t.id !== 'REGIE' }));
  }
}
