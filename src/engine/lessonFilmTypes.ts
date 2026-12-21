import type { GradeLevel, SubjectId } from './schema';

export type FilmLayerType =
  | 'matter_collision'
  | 'function_graph'
  | 'rough_board'
  | 'mermaid_diagram'
  | 'three_rocket'
  | 'worked_problem'
  | 'conspect_pause'
  | 'html5_sandbox';

export interface WorkedProblemStep {
  title: string;
  formulaLatex?: string;
  explanation: string;
}

export interface WorkedProblemSpec {
  difficulty: 'Базовая' | 'Средняя' | 'Повышенная';
  title: string;
  condition: string;
  given: string[];
  find: string;
  idea: string;
  steps: WorkedProblemStep[];
  answerLatex: string;
  sanityCheck: string;
  examTrap: string;
}

export interface FilmScene {
  id: string;
  actNumber: number;
  title: string;
  subtitle: string;
  voiceMinutes: number;
  layer: FilmLayerType;
  narration: string;
  conspectBullet?: string;
  conspectFormula?: string;
  mermaidCode?: string;
  roughSceneId?: 'impulse_vs_force' | 'rocket_principle' | 'closed_system';
  problem?: WorkedProblemSpec;
  graphMode?: 'impulse_area' | 'rocket_speed';
  quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
    hint: string;
    explanation: string;
  };
  calc?: {
    question: string;
    expectedValue: number;
    tolerance: number;
    unit: string;
    hint: string;
    explanation: string;
  };
  openQuestion?: {
    prompt: string;
    rubric: string;
  };
}

export interface LessonFilm {
  id: string;
  title: string;
  subject: SubjectId;
  grade: GradeLevel;
  description: string;
  author: string;
  updatedAt: string;
  targetVoiceMinutes: number;
  interactiveMinutes: number;
  scenes: FilmScene[];
}
