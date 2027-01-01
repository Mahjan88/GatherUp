import { eq, and, or, desc, lt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { eventMessage } from '../../db/schema/event-messages.js';
import { getEventAccess, httpError } from '../../lib/event-access.js';
import { privateMessage } from '../../db/schema/private-messages.js';
import { users } from '../../db/schema/users.js';
import type { SendEventMessageInput, SendPrivateMessageInput } from './messaging.schema.js';

export class MessagingService {
  constructor(private app: FastifyInstance) {}

  // --- Event Messages ---

  async sendEventMessage(eventId: string, senderId: string, input: SendEventMessageInput) {
    const access = await getEventAccess(this.app, eventId, senderId);
    if (!access.isInvitee) {
      throw httpError(403, 'Only people invited to this event can chat');
    }
    if (!access.chat.enabled) {
      throw httpError(403, 'Chat is turned off for this event');
    }
    if (access.chat.audience === 'hosts' && !access.isHost) {
      throw httpError(403, 'Only hosts can post in this chat');
    }

    const [message] = await this.app.db
      .insert(eventMessage)
      .values({
        eventId,
        senderId,
        content: input.content,
        attachments: input.attachments ?? null,
      })
      .returning();

    return message;
  }

  async getEventMessages(
    eventId: string,
    userId: string,
    limit = 50,
    before?: string
  ) {
    const access = await getEventAccess(this.app, eventId, userId);
    if (!access.isInvitee) {
      throw httpError(403, 'Only people invited to this event can see the chat');
    }

    const conditions = [eq(eventMessage.eventId, eventId)];

    if (before) {
      conditions.push(lt(eventMessage.createdAt, new Date(before)));
    }

    const messages = await this.app.db
      .select({
        message: eventMessage,
        sender: users,
      })
      .from(eventMessage)
      .innerJoin(users, eq(eventMessage.senderId, users.id))
      .where(and(...conditions))
      .orderBy(desc(eventMessage.createdAt))
      .limit(limit);

    return messages.map((m) => ({
      ...m.message,
      sender: m.sender,
    }));
  }

  // --- Private Messages ---

  async sendPrivateMessage(senderId: string, input: SendPrivateMessageInput) {
    const [message] = await this.app.db
      .insert(privateMessage)
      .values({
        senderId,
        recipientId: input.recipientId,
        content: input.content,
      })
      .returning();

    return message;
  }

  async getPrivateMessages(userId: string, otherUserId: string, limit = 50, before?: string) {
    const conditions = [
      or(
        and(eq(privateMessage.senderId, userId), eq(privateMessage.recipientId, otherUserId)),
        and(eq(privateMessage.senderId, otherUserId), eq(privateMessage.recipientId, userId))
      ),
    ];

    if (before) {
      conditions.push(lt(privateMessage.createdAt, new Date(before)));
    }

    const messages = await this.app.db
      .select({
        message: privateMessage,
        sender: users,
      })
      .from(privateMessage)
      .innerJoin(users, eq(privateMessage.senderId, users.id))
      .where(and(...conditions))
      .orderBy(desc(privateMessage.createdAt))
      .limit(limit);

    return messages.map((m) => ({
      ...m.message,
      sender: m.sender,
    }));
  }

  async getConversations(userId: string) {
    // Get all private messages involving the user, ordered by most recent
    const allMessages = await this.app.db
      .select({
        message: privateMessage,
        sender: users,
      })
      .from(privateMessage)
      .innerJoin(users, eq(privateMessage.senderId, users.id))
      .where(
        or(
          eq(privateMessage.senderId, userId),
          eq(privateMessage.recipientId, userId)
        )
      )
      .orderBy(desc(privateMessage.createdAt));

    // Group by conversation partner and take the latest message
    const conversationMap = new Map<string, (typeof allMessages)[0]>();
    for (const msg of allMessages) {
      const otherUserId =
        msg.message.senderId === userId
          ? msg.message.recipientId
          : msg.message.senderId;

      if (!conversationMap.has(otherUserId)) {
        conversationMap.set(otherUserId, msg);
      }
    }

    // Enrich with the other user's profile
    const conversations = [];
    for (const [otherUserId, msg] of conversationMap) {
      const otherUser = await this.app.db.query.users.findFirst({
        where: eq(users.id, otherUserId),
      });

      conversations.push({
        ...msg.message,
        sender: msg.sender,
        otherUser,
      });
    }

    return conversations;
  }

  async markAsRead(userId: string, otherUserId: string) {
    await this.app.db
      .update(privateMessage)
      .set({ read: true })
      .where(
        and(
          eq(privateMessage.senderId, otherUserId),
          eq(privateMessage.recipientId, userId),
          eq(privateMessage.read, false)
        )
      );
  }
}
