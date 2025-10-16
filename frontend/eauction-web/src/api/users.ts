export async function getUserIdByUsername(username: string): Promise<number> {
  const res = await fetch(`/api/users/lookup?username=${encodeURIComponent(username)}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("Δεν βρέθηκε χρήστης με αυτό το username.");
  }
  const data = await res.json(); // { id: number }
  return data.id;
}