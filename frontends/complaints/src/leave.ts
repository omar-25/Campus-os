/**
 * Leaves this frontend for a page another Campus OS frontend serves (sign-in,
 * the account page). A full page load, since they are separate apps. An
 * object, so tests can replace `to`.
 */
export const leave = {
  to(url: string) {
    window.location.replace(url);
  },
};
