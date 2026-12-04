/** Types des données renvoyées par l'API (miroir du serveur). */

export type TeamId = 'G1' | 'G2' | 'G3' | 'REGIE';
export type NightState = 'before' | 'live' | 'ended';

export type EventType =
  | 'push'
  | 'pr_opened'
  | 'pr_merged'
  | 'branch_created'
  | 'objective_done'
  | 'deploy'
  | 'ci_failed'
  | 'deploy_failed'
  | 'repo_created'
  | 'review_approved'
  | 'ci_fixed'
  | 'player_entry'
  | 'photo'
  | 'bulletin'
  | 'idle_comment'
  | 'stat_moment'
  | 'fatigue_alert'
  | 'flashback'
  | 'night_wear'
  | 'kickoff'
  | 'final_whistle'
  | 'energy_max'
  | 'prediction_result'
  | 'announcement';

export interface LiveEvent {
  id: number;
  source: string;
  type: EventType;
  team: TeamId | null;
  actor: string | null;
  repo: string | null;
  title: string;
  facts: string;
  commentary: string | null;
  commentaryStatus: 'pending' | 'done' | 'fallback' | 'failed';
  pointsTeam: number;
  pointsAdversary: number;
  isHighlight: boolean;
  photoUrl: string | null;
  /** Pour une vidéo : photoUrl est sa vignette, videoUrl la vidéo. */
  videoUrl?: string | null;
  reactions: Record<string, number>;
  meta: Record<string, unknown>;
  createdAt: string;
  hidden?: boolean;
}

export interface Score {
  team: number;
  adversary: number;
}

export interface Contribution {
  team: TeamId | 'LOCALHOST';
  points: number;
}

export interface TeamInfo {
  id: TeamId;
  name: string;
  color: string;
  scored: boolean;
}

export interface Objective {
  id: number;
  title: string;
  state: 'open' | 'closed';
  team: TeamId | null;
  repo: string;
  closedAt: string | null;
}

export interface Mission {
  done: number;
  total: number;
  ratio: number;
  objectives: Objective[];
}

export interface Stats {
  commits: number;
  bugsSquashed: number;
  features: number;
  prsMerged: number;
  objectivesDone: number;
  deploys: number;
  ciFailures: number;
  reviewsApproved: number;
  ciFixes: number;
  photos: number;
  pushes: number;
  latestCommit: string | null;
  busiestHour: string | null;
  busiestHourCount: number;
  lastActivityAt: string | null;
  perTeam: Record<string, { commits: number; lastActivityAt: string | null; highlights: number }>;
}

export interface Prediction {
  id: number;
  question: string;
  options: string[];
  status: 'open' | 'resolved' | 'expired';
  answer: string | null;
  votes: Record<string, number>;
  total: number;
  percentRight: number | null;
  votingOpen: boolean;
  opensAt: string;
  votesCloseAt: string;
  closesAt: string;
  resolvedAt: string | null;
}

export interface Bulletin {
  id: number;
  hourBucket: string;
  content: string;
  createdAt: string;
  hourLabel?: string;
}

export interface Photo {
  id: number;
  eventId: number;
  url: string;
  /** Présent pour une vidéo : `url` est alors sa vignette. */
  videoUrl?: string;
  caption: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface Encouragement {
  id: string;
  text: string;
  count: number;
}

export interface Rules {
  team: { label: string; points: string }[];
  adversary: { label: string; points: string }[];
  notes: string[];
}

export interface Candidate {
  id: string;
  label: string;
  team?: TeamId | null;
}

export interface NightSummary {
  text: string;
  generatedAt: string;
  score: Score;
  winners: { mvp: (Candidate & { votes: number }) | null; moment: { id: number; label: string; votes: number } | null };
  stats: string[];
}

export interface NightInfo {
  state: NightState;
  start: string;
  end: string;
  tz: string;
  now: string;
  votesOpen?: boolean;
}

export interface Overview {
  night: NightInfo & { votesOpen: boolean };
  score: Score;
  contributions: Contribution[];
  teams: TeamInfo[];
  mission: Mission;
  energy: { value: number; alert: boolean };
  stats: Stats;
  ticker: string[];
  prediction: Prediction | null;
  bulletin: Bulletin | null;
  photos: Photo[];
  encouragements: Encouragement[];
  reactionEmojis: string[];
  rules: Rules;
  finalVotes: {
    open: boolean;
    mvpCandidates: Candidate[];
    momentCandidates: Candidate[];
    winners: NightSummary['winners'] | null;
  };
  summary: NightSummary | null;
  viewers: Viewers;
  scoreTimeline: ScorePoint[];
  events: LiveEvent[];
}

export interface ScorePoint {
  t: string;
  team: number;
  adversary: number;
}

export interface Viewers {
  count: number;
  peak: number;
}

export type CelebrationKind =
  | 'ci_fixed'
  | 'pr_merged'
  | 'objective_done'
  | 'deploy'
  | 'adversary'
  | 'fatigue'
  | 'energy_max'
  | 'kickoff'
  | 'final_whistle'
  | 'announcement';

export interface Celebration {
  kind: CelebrationKind;
  title?: string;
  team?: TeamId | null;
  key: number;
}
