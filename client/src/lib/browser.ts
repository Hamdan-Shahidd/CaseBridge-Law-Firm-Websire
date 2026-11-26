/** Full page loads, kept in one object so tests can replace them. */
export const browser = {
  loadPage(path: string): void {
    window.location.assign(path);
  },
};
