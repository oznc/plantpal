// The signed-in user, available to non-React code (repo, sync).
// Without a sync server, and until someone signs in, the id is LOCAL_USER_ID.

export const LOCAL_USER_ID = 'local-user';

export type CurrentUser = { id: string; email: string | null };
export const LOCAL: CurrentUser = { id: LOCAL_USER_ID, email: null };

let current: CurrentUser = LOCAL;

export function setCurrentUser(u: CurrentUser): void {
  current = u;
}

export function currentUser(): CurrentUser {
  return current;
}
