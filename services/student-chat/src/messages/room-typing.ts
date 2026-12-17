export interface Typist {
  studentId: string;
  displayName?: string;
}

interface TypingEntry extends Typist {
  active: boolean;
  checking: boolean;
  nextRefresh: number;
  timeout?: NodeJS.Timeout;
}

export class RoomTyping {
  private readonly rooms = new Map<string, Map<string, TypingEntry>>();

  constructor(
    private readonly publish: (
      roomId: string,
      typist: Typist,
      typing: boolean,
    ) => void,
  ) {}

  async start(
    roomId: string,
    socketId: string,
    studentId: string,
    authorize: () => Promise<string | undefined>,
  ) {
    const entries = this.rooms.get(roomId) ?? new Map<string, TypingEntry>();
    const entry = entries.get(socketId) ?? {
      studentId,
      active: false,
      checking: false,
      nextRefresh: 0,
    };
    if (entry.checking || Date.now() < entry.nextRefresh) return;
    entries.set(socketId, entry);
    this.rooms.set(roomId, entries);
    entry.checking = true;
    try {
      const displayName = await authorize();
      if (entries.get(socketId) !== entry) return;
      const wasTyping = this.hasTypist(entries, studentId);
      entry.active = true;
      entry.displayName = displayName;
      entry.nextRefresh = Date.now() + 500;
      clearTimeout(entry.timeout);
      entry.timeout = setTimeout(() => this.stop(roomId, socketId), 3000);
      entry.timeout.unref();
      if (!wasTyping) this.publish(roomId, { studentId, displayName }, true);
    } catch (error) {
      if (entries.get(socketId) === entry) this.stop(roomId, socketId);
      throw error;
    } finally {
      entry.checking = false;
    }
  }

  stop(roomId: string, socketId: string) {
    const entries = this.rooms.get(roomId);
    const entry = entries?.get(socketId);
    if (!entries || !entry) return;
    clearTimeout(entry.timeout);
    entries.delete(socketId);
    if (entries.size === 0) this.rooms.delete(roomId);
    if (entry.active && !this.hasTypist(entries, entry.studentId)) {
      this.publish(roomId, { studentId: entry.studentId }, false);
    }
  }

  clearSocket(socketId: string) {
    for (const roomId of this.rooms.keys()) this.stop(roomId, socketId);
  }

  clearRoom(roomId: string, studentId?: string) {
    const entries = this.rooms.get(roomId);
    if (!entries) return;
    for (const [socketId, entry] of entries) {
      if (studentId === undefined || entry.studentId === studentId)
        this.stop(roomId, socketId);
    }
  }

  snapshot(roomId: string) {
    const typists = new Map<string, Typist>();
    for (const entry of this.rooms.get(roomId)?.values() ?? []) {
      if (entry.active)
        typists.set(entry.studentId, {
          studentId: entry.studentId,
          displayName: entry.displayName,
        });
    }
    return [...typists.values()];
  }

  private hasTypist(entries: Map<string, TypingEntry>, studentId: string) {
    return [...entries.values()].some(
      (entry) => entry.active && entry.studentId === studentId,
    );
  }
}
