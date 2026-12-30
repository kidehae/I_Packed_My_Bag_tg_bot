export interface AnswerValidationOptions {
  rejectDuplicateWords?: boolean;
}

export type AnswerValidationFailureReason =
  | 'EMPTY_ANSWER'
  | 'TOO_FEW_WORDS'
  | 'TOO_MANY_WORDS'
  | 'SEQUENCE_MISMATCH'
  | 'DUPLICATE_WORD';

export interface AnswerValidationSuccess {
  valid: true;
  submittedWords: string[];
  newWord: string;
  updatedSequence: string[];
}

export interface AnswerValidationFailure {
  valid: false;
  reason: AnswerValidationFailureReason;
  submittedWords: string[];
  expectedCount: number;
  mismatchIndex?: number;
  expectedWord?: string;
  actualWord?: string;
  duplicateWord?: string;
}

export type AnswerValidationResult = AnswerValidationSuccess | AnswerValidationFailure;

export interface TurnPlayer {
  id: string;
  turnOrder: number;
  status: 'active' | 'eliminated' | 'winner';
}

export type TurnResolution =
  | {
      type: 'continue';
      nextPlayer: TurnPlayer;
    }
  | {
      type: 'winner';
      winner: TurnPlayer;
    }
  | {
      type: 'no_winner';
    };
