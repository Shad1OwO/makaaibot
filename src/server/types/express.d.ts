import type { StoredSession } from "../auth/session.js";
import type { GuildResources } from "../bot.js";

declare global {
  namespace Express {
    interface Request {
      session?: StoredSession | null;
      guildResources?: GuildResources;
      guildManageable?: boolean;
      guildId?: string;
    }
  }
}

export {};
