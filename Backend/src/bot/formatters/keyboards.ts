import { Markup } from 'telegraf';
import type { LobbySnapshot } from '../../services/gameService';

export const CALLBACK_ACTIONS = {
  JOIN: 'lobby:join',
  START: 'lobby:start',
  CANCEL: 'lobby:cancel',
} as const;

export function buildLobbyKeyboard(lobby: LobbySnapshot) {
  const buttons: Array<ReturnType<typeof Markup.button.callback> | ReturnType<typeof Markup.button.url>>[] = [
    [
      Markup.button.callback('🙋 Join Game', CALLBACK_ACTIONS.JOIN),
      Markup.button.callback('🚀 Start Game', CALLBACK_ACTIONS.START),
    ],
    [Markup.button.callback('🛑 Cancel Game', CALLBACK_ACTIONS.CANCEL)],
  ];

  if (lobby.inviteLink) {
    buttons.push([Markup.button.url('🔗 Open Invite Link', lobby.inviteLink)]);
  }

  return Markup.inlineKeyboard(buttons);
}
