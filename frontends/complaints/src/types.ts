export const categories = {
  facilities: 'Facilities',
  activities: 'Activities',
  courses: 'Courses',
} as const;

export const statuses = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
} as const;

export type Category = keyof typeof categories;
export type Status = keyof typeof statuses;
export type Role = 'student' | 'admin';

export type Reply = {
  id: string;
  message: string;
  createdAt: string;
};

export type Complaint = {
  id: string;
  subject: string;
  description: string;
  category: Category;
  courseCode: string | null;
  anonymous: boolean;
  status: Status;
  replies: Reply[];
  createdAt: string;
  updatedAt: string;
};

export type AdminComplaint = Complaint & { studentId: string | null };
