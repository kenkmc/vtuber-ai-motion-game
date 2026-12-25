import { DemoPoseKey } from './tracking';

export type AIMode = 'quiz' | 'chat' | 'teleprompter';

export interface OpenRouterModelOption {
  id: string;
  label: string;
}

export interface CampusQuizQuestion {
  topic: string;
  question: string;
  options: {
    A: string;
    B: string;
    C: string;
  };
  answer: 'A' | 'B' | 'C';
  explanation: string;
}

export interface CampusChatReply {
  reply: string;
  pose: DemoPoseKey;
  blackboardTitle?: string;
  blackboardBullets?: string[];
}

export interface CampusTeleprompterScript {
  blackboardTitle: string;
  blackboardBullets: string[];
  lines: string[];
}

export interface BlackboardContent {
  header?: string;
  leftTitle?: string;
  leftLines?: string[];
  rightTitle?: string;
  rightLines?: string[];
  slideImage?: HTMLImageElement | null;
  slideTitle?: string;
  slideVersion?: number;
  quizMode?: {
    question: string;
    optionA: string;
    optionB: string;
    optionC: string;
    selected?: 'A' | 'B' | 'C' | null;
    revealedAnswer?: 'A' | 'B' | 'C' | null;
    explanation?: string;
  };
}
