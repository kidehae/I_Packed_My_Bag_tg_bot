import { Markup } from 'telegraf';
import type { LobbySnapshot } from '../../services/gameService';

export const CALLBACK_ACTIONS = {
  JOIN: 'lobby:join',
  START: 'lobby:start',
  CANCEL: 'lobby:cancel',
} as const;

export function buildLobbyKeyboard(lobby: LobbySnapshot, miniAppUrl?: string) {
  const buttons: Array<
    ReturnType<typeof Markup.button.callback> |
      ReturnType<typeof Markup.button.url> |
      ReturnType<typeof Markup.button.webApp>
  >[] = [
    [
      Markup.button.callback('🙋 Join Game', CALLBACK_ACTIONS.JOIN),
      Markup.button.callback('🚀 Start Game', CALLBACK_ACTIONS.START),
    ],
    [Markup.button.callback('🛑 Cancel Game', CALLBACK_ACTIONS.CANCEL)],
  ];

  if (lobby.inviteLink) {
    buttons.push([Markup.button.url('🔗 Open Invite Link', lobby.inviteLink)]);
  }

  if (miniAppUrl && lobby.game.invite_token) {
    // Note: Telegram Bot API forbids web_app inline buttons inside group chats (BUTTON_TYPE_INVALID),
    // so use a standard URL button in group lobby messages.
    const appLink = `${miniAppUrl}?invite=${encodeURIComponent(lobby.game.invite_token)}`;
    buttons.push([Markup.button.url('🎮 Open Game UI', appLink)]);
  }

  return Markup.inlineKeyboard(buttons);
}

export function buildWelcomeKeyboard(miniAppUrl?: string, isPrivateChat = true) {
  if (!miniAppUrl) return undefined;
  return Markup.inlineKeyboard([
    [
      isPrivateChat
        ? Markup.button.webApp('🎮 Open I Packed My Bag UI', miniAppUrl)
        : Markup.button.url('🎮 Open I Packed My Bag UI', miniAppUrl),
    ],
  ]);
}
