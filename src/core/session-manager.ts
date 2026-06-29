import { Session, Message, SessionConfig } from '../types';
import { Logger } from '../utils/logger';

// Use fs.promises for async operations
const fs = require('fs').promises;
const path = require('path');
const fsSync = require('fs');

export class SessionManager {
  private sessions: Map<string, Session> = new Map();
  private config: SessionConfig;
  private logger: Logger;
  private cleanupInterval?: NodeJS.Timeout;
  private sessionsDir: string;
  private saveQueue: Map<string, Promise<void>> = new Map();

  constructor(config: SessionConfig, logger?: Logger, sessionsDir?: string) {
    this.config = config;
    this.logger = logger || new Logger();
    this.sessionsDir = sessionsDir || path.join(process.cwd(), 'data', 'sessions');

    // Create sessions directory if it doesn't exist (synchronous for constructor)
    if (!fsSync.existsSync(this.sessionsDir)) {
      fsSync.mkdirSync(this.sessionsDir, { recursive: true });
      this.logger.info(`Sessions directory created: ${this.sessionsDir}`);
    }

    // Load existing sessions from disk (async, but don't wait)
    this.loadAllSessions().catch(err => {
      this.logger.error('Failed to load sessions during initialization', err);
    });

    // Start TTL cleanup if configured
    if (config.sessionTTL && config.sessionTTL > 0) {
      this.startCleanup();
    }
  }

  /**
   * Create a new session
   */
  createSession(sessionId?: string): Session {
    const id = sessionId || this.generateSessionId();

    if (this.sessions.has(id)) {
      throw new Error('Session already exists');
    }

    const session: Session = {
      id,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    this.sessions.set(id, session);
    this.logger.info(`Session created: ${id}`);

    // Save to file (async, fire-and-forget)
    this.saveToFileAsync(id);

    return session;
  }

  /**
   * Get an existing session
   */
  getSession(sessionId: string): Session {
    this.checkSessionExists(sessionId);
    this.checkSessionTTL(sessionId);

    const session = this.sessions.get(sessionId)!;
    return { ...session, messages: [...session.messages] }; // Return copy
  }

  /**
   * Add a message to a session
   */
  addMessage(sessionId: string, message: Message): void {
    this.checkSessionExists(sessionId);
    this.checkSessionTTL(sessionId);

    const session = this.sessions.get(sessionId)!;
    session.messages.push(message);
    session.updatedAt = Date.now();

    // Limit history length
    if (session.messages.length > this.config.maxHistoryLength) {
      const excess = session.messages.length - this.config.maxHistoryLength;
      session.messages = session.messages.slice(excess);
      this.logger.debug(`Trimmed ${excess} messages from session ${sessionId}`);
    }

    this.logger.debug(`Message added to session ${sessionId}`, {
      role: message.role,
      messageCount: session.messages.length
    });

    // Save to file (async, fire-and-forget)
    this.saveToFileAsync(sessionId);
  }

  /**
   * Clear session messages
   */
  clearSession(sessionId: string): void {
    this.checkSessionExists(sessionId);
    this.checkSessionTTL(sessionId);

    const session = this.sessions.get(sessionId)!;
    session.messages = [];
    session.updatedAt = Date.now();

    this.logger.info(`Session cleared: ${sessionId}`);

    // Save to file (async, fire-and-forget)
    this.saveToFileAsync(sessionId);
  }

  /**
   * Delete a session
   */
  deleteSession(sessionId: string): void {
    this.checkSessionExists(sessionId);

    this.sessions.delete(sessionId);

    // Delete file (async, fire-and-forget)
    this.deleteFileAsync(sessionId);

    this.logger.info(`Session deleted: ${sessionId}`);
  }

  /**
   * Clear all sessions
   */
  clearAllSessions(): void {
    const count = this.sessions.size;
    this.sessions.clear();
    this.logger.info(`All sessions cleared (${count} sessions)`);
  }

  /**
   * Get session message history
   */
  getSessionHistory(sessionId: string): Message[] {
    this.checkSessionExists(sessionId);
    this.checkSessionTTL(sessionId);

    const session = this.sessions.get(sessionId)!;
    return [...session.messages]; // Return copy
  }

  /**
   * Get all session IDs
   */
  getAllSessionIds(): string[] {
    return Array.from(this.sessions.keys());
  }

  /**
   * Get session count
   */
  getSessionCount(): number {
    return this.sessions.size;
  }

  /**
   * Check if session exists
   */
  private checkSessionExists(sessionId: string): void {
    if (!this.sessions.has(sessionId)) {
      throw new Error('Session not found');
    }
  }

  /**
   * Check session TTL and expire if needed
   */
  private checkSessionTTL(sessionId: string): void {
    if (!this.config.sessionTTL || this.config.sessionTTL <= 0) {
      return;
    }

    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }

    const now = Date.now();
    const age = (now - session.updatedAt) / 1000; // seconds

    if (age > this.config.sessionTTL) {
      // Delete file (async)
      this.deleteFileAsync(sessionId);

      this.sessions.delete(sessionId);
      this.logger.info(`Session expired: ${sessionId} (age: ${age}s)`);
      throw new Error('Session expired');
    }
  }

  /**
   * Generate a unique session ID
   */
  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Start TTL cleanup interval
   */
  private startCleanup(): void {
    // Run cleanup every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredSessions();
    }, 60000);

    this.logger.info('Session TTL cleanup started');
  }

  /**
   * Clean up expired sessions
   */
  private cleanupExpiredSessions(): void {
    if (!this.config.sessionTTL || this.config.sessionTTL <= 0) {
      return;
    }

    const now = Date.now();
    let expiredCount = 0;

    for (const [sessionId, session] of this.sessions.entries()) {
      const age = (now - session.updatedAt) / 1000; // seconds

      if (age > this.config.sessionTTL) {
        // Delete file (async)
        this.deleteFileAsync(sessionId);

        this.sessions.delete(sessionId);
        expiredCount++;
      }
    }

    if (expiredCount > 0) {
      this.logger.info(`Cleaned up ${expiredCount} expired sessions`);
    }
  }

  /**
   * Stop cleanup interval
   */
  stopCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
      this.logger.info('Session TTL cleanup stopped');
    }
  }

  /**
   * Destroy - cleanup resources
   */
  destroy(): void {
    this.stopCleanup();
    this.clearAllSessions();
    this.logger.info('SessionManager destroyed');
  }

  /**
   * Save session to file (async, fire-and-forget)
   * Uses queue to prevent concurrent writes to the same file
   */
  private saveToFileAsync(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      this.logger.error(`Session not found: ${sessionId}`);
      return;
    }

    // If there's already a save in progress for this session, wait for it
    const existingSave = this.saveQueue.get(sessionId);
    const savePromise = (existingSave || Promise.resolve())
      .then(() => this.performSave(sessionId, session))
      .catch(err => {
        this.logger.error(`Failed to save session ${sessionId}`, err);
      })
      .finally(() => {
        // Remove from queue when done
        if (this.saveQueue.get(sessionId) === savePromise) {
          this.saveQueue.delete(sessionId);
        }
      });

    this.saveQueue.set(sessionId, savePromise);
  }

  /**
   * Perform the actual save operation
   */
  private async performSave(sessionId: string, session: Session): Promise<void> {
    const filePath = path.join(this.sessionsDir, `${sessionId}.json`);
    const data = {
      id: session.id,
      messages: session.messages,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt
    };

    try {
      await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
      this.logger.debug(`Session saved to file: ${filePath}`);
    } catch (error) {
      this.logger.error(`Failed to save session to file: ${filePath}`, error);
      throw error;
    }
  }

  /**
   * Load session from file (async)
   */
  private async loadFromFileAsync(sessionId: string): Promise<Session | null> {
    const filePath = path.join(this.sessionsDir, `${sessionId}.json`);

    try {
      // Check if file exists
      await fs.access(filePath);
    } catch (error) {
      this.logger.debug(`Session file not found: ${filePath}`);
      return null;
    }

    try {
      const content = await fs.readFile(filePath, 'utf8');
      const data = JSON.parse(content);

      const session: Session = {
        id: data.id,
        messages: data.messages || [],
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      };

      this.logger.debug(`Session loaded from file: ${filePath}`);
      return session;
    } catch (error) {
      this.logger.error(`Failed to load session from file: ${filePath}`, error);
      return null;
    }
  }

  /**
   * Load all sessions from disk (async)
   */
  private async loadAllSessions(): Promise<void> {
    try {
      // Check if directory exists
      try {
        await fs.access(this.sessionsDir);
      } catch (error) {
        this.logger.info(`Sessions directory does not exist: ${this.sessionsDir}`);
        return;
      }

      const files = await fs.readdir(this.sessionsDir);
      let loadedCount = 0;

      for (const file of files) {
        if (!file.endsWith('.json')) {
          continue;
        }

        const sessionId = file.replace('.json', '');
        const session = await this.loadFromFileAsync(sessionId);

        if (session) {
          this.sessions.set(sessionId, session);
          loadedCount++;
        }
      }

      this.logger.info(`Loaded ${loadedCount} sessions from disk`);
    } catch (error) {
      this.logger.error('Failed to load sessions from disk', error);
    }
  }

  /**
   * Delete session file (async)
   */
  private async deleteFileAsync(sessionId: string): Promise<void> {
    const filePath = path.join(this.sessionsDir, `${sessionId}.json`);

    try {
      await fs.unlink(filePath);
      this.logger.info(`Session file deleted: ${filePath}`);
    } catch (error) {
      // File might not exist, that's okay
      this.logger.debug(`Failed to delete session file (might not exist): ${filePath}`);
    }
  }

  /**
   * Wait for all pending saves to complete (useful for testing)
   */
  async waitForSavesToComplete(): Promise<void> {
    const saves = Array.from(this.saveQueue.values());
    await Promise.all(saves);
  }
}
