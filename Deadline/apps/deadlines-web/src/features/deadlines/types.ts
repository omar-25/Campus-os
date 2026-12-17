export type DeadlineInput = {
  title: string;
  course: string;
  kind: 'assignment' | 'exam';
  dueAt: string;
};

export type Deadline = DeadlineInput & {
  id: string;
  completedAt: string | null;
  reminderRaisedAt: string | null;
};

export type DeadlineStatus = 'ready' | 'signed-out' | 'forbidden' | 'unavailable';
