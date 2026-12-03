export type TeamId = 'G1' | 'G2' | 'G3' | 'REGIE';
export const SCORED_TEAMS: TeamId[] = ['G1', 'G2', 'G3'];

export type EventSource = 'github' | 'telegram' | 'system' | 'admin' | 'community';

export type EventType =
  // GitHub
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
  // Telegram
  | 'photo'
  // Horloge et récit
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
  // Régie
  | 'announcement';

export const HIGHLIGHT_TYPES: EventType[] = ['pr_merged', 'objective_done', 'deploy'];
export const ADVERSARY_STRIKE_TYPES: EventType[] = ['ci_failed', 'deploy_failed'];
/** Types qui comptent comme « activité réelle de l'équipe » (et remettent à zéro les temps morts). */
export const ACTIVITY_TYPES: EventType[] = [
  'push',
  'pr_opened',
  'pr_merged',
  'branch_created',
  'objective_done',
  'deploy',
  'ci_failed',
  'deploy_failed',
  'repo_created',
  'review_approved',
  'ci_fixed',
  'photo',
];

export type CommentaryStatus = 'pending' | 'done' | 'fallback' | 'failed';

export interface LiveEvent {
  id: number;
  source: EventSource;
  type: EventType;
  team: TeamId | null;
  actorLogin: string | null;
  actorDisplay: string | null;
  repo: string | null;
  title: string;
  /** Faits bruts (jamais d'email). */
  rawSummary: string;
  commentary: string | null;
  commentaryStatus: CommentaryStatus;
  pointsTeam: number;
  pointsAdversary: number;
  isHighlight: boolean;
  hidden: boolean;
  externalId: string | null;
  photoId: number | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

export type NewEvent = Pick<LiveEvent, 'source' | 'type' | 'title'> & Partial<Omit<LiveEvent, 'id' | 'source' | 'type' | 'title'>>;

export type PhotoStatus = 'pending' | 'published' | 'rejected';
export interface Photo {
  id: number;
  eventId: number | null;
  status: PhotoStatus;
  mime: string;
  data: Buffer | null;
  width: number;
  height: number;
  proposedCaption: string | null;
  finalCaption: string | null;
  telegramMessageId: number | null;
  telegramChatId: number | null;
  telegramFileId: string | null;
  createdAt: string;
}

export interface Objective {
  id: number;
  repo: string;
  issueNumber: number;
  title: string;
  state: 'open' | 'closed';
  team: TeamId | null;
  closedAt: string | null;
}

export interface Prediction {
  id: number;
  templateId: string | null;
  question: string;
  options: string[];
  status: 'open' | 'resolved' | 'expired';
  answer: string | null;
  opensAt: string;
  votesCloseAt: string;
  closesAt: string;
  resolvedAt: string | null;
  votes: Record<string, number>;
  meta: Record<string, unknown>;
}

export interface Bulletin {
  id: number;
  hourBucket: string;
  content: string;
  createdAt: string;
}

export type FinalVoteKind = 'mvp' | 'moment';
