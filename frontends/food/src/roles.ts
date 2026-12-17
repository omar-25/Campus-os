import type { User } from '@campus-os/web-session';

/** Only students can order: the service refuses checkouts from anyone else. */
export const canOrder = (user: User) => user.roles.includes('student');

/** Restaurant staff run the shops they are assigned to; admins run all. */
export const canManage = (user: User) =>
  user.roles.includes('restaurant_staff') || isAdmin(user);

export const isAdmin = (user: User) => user.roles.includes('admin');
