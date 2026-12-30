export type GameErrorCode =
  | 'GROUP_ONLY'
  | 'ACTIVE_GAME_EXISTS'
  | 'GAME_NOT_FOUND'
  | 'GAME_ALREADY_STARTED'
  | 'GAME_NOT_WAITING'
  | 'GAME_NOT_PLAYING'
  | 'GAME_FINISHED'
  | 'ALREADY_JOINED'
  | 'NOT_JOINED'
  | 'HOST_CANNOT_LEAVE'
  | 'HOST_ONLY'
  | 'NOT_ENOUGH_PLAYERS'
  | 'GAME_FULL'
  | 'INVALID_INVITE'
  | 'INVITE_EXPIRED'
  | 'INVITE_REVOKED'
  | 'NOT_YOUR_TURN'
  | 'PLAYER_ELIMINATED'
  | 'TURN_EXPIRED';

export class GameError extends Error {
  constructor(
    public readonly code: GameErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'GameError';
  }
}
